import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeMesh } from '@babylonjs/core/Physics/v2/physicsShape';
import type { Scene } from '@babylonjs/core/scene';
import type { TerrainChunkSpec, Vec3 } from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import {
  fbm2D,
  type MountainHeightField,
  type WaterCrossingSpec,
  type WaterQueryResult,
} from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';

export const CHUNK_SIZE_M = 256;

export interface BuiltTerrainChunk {
  spec: TerrainChunkSpec;
  worldCenter: Vec3;
  mesh: Mesh;
  physicsBody: PhysicsBody | null;
  physicsShape: PhysicsShapeMesh | null;
  childMeshes: Mesh[];
  vertexCount: number;
  unregisterOrigin: (() => void) | null;
  dispose: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function seededRandom(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

export function chunkIdFor(gridX: number, gridZ: number): string {
  return `chunk_x${gridX}_z${gridZ}`;
}

/**
 * Builds 256x256 m Himalayan terrain chunks at LOD 0/1/2 with carved single-lane road shelves,
 * sheer cliff dropoffs (strictly ZERO guardrails/barriers), Havok PhysicsShapeMesh colliders
 * at lodLevel=0, animated water-crossing fords (0.35-0.55 m deep), and ThinInstance foliage/boulders.
 */
export class TerrainChunkBuilder {
  private readonly scene: Scene;
  private readonly heightField: MountainHeightField;
  private readonly materials: ProceduralPBRMaterials;
  private readonly originManager: FloatingOriginManager;

  constructor(
    scene: Scene,
    heightField: MountainHeightField,
    materials: ProceduralPBRMaterials,
    originManager: FloatingOriginManager,
  ) {
    this.scene = scene;
    this.heightField = heightField;
    this.materials = materials;
    this.originManager = originManager;
  }

  public getWaterCrossingDepth(worldPos: Vec3): WaterQueryResult {
    return this.heightField.getWaterCrossingAt(worldPos);
  }

  public buildChunk(
    gridX: number,
    gridZ: number,
    lodLevel: 0 | 1 | 2,
    vegetationDensity = 0.85,
  ): BuiltTerrainChunk {
    const sizeM = CHUNK_SIZE_M;
    const minX = gridX * sizeM;
    const maxX = minX + sizeM;
    const minZ = gridZ * sizeM;
    const maxZ = minZ + sizeM;
    const centerX = minX + sizeM * 0.5;
    const centerZ = minZ + sizeM * 0.5;
    const centerBaseY = this.heightField.corridorStateAtZ(centerZ).y;

    const worldCenter: Vec3 = { x: centerX, y: centerBaseY, z: centerZ };
    const chunkId = chunkIdFor(gridX, gridZ);

    const subdivisions = lodLevel === 0 ? 48 : lodLevel === 1 ? 24 : 12;
    const stride = subdivisions + 1;
    const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
    const edges: number[] = [], indices: number[] = [];
    let minY = Infinity;
    let maxY = -Infinity;
    const outcrops: number[] = [];
    const vertex = (wx: number, wz: number) => {
        const vIdx = edges.length;
        const info = this.heightField.sampleSurfaceInfo(wx, wz);
        const wy = info.height;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;

        edges.push(info.distToRoadEdgeM);
        positions[vIdx * 3] = wx - worldCenter.x;
        positions[vIdx * 3 + 1] = wy - worldCenter.y;
        positions[vIdx * 3 + 2] = wz - worldCenter.z;

        // World-space alignment keeps the texture continuous across chunk seams.
        uvs[vIdx * 2] = (wx - wy * 0.63) / 108;
        uvs[vIdx * 2 + 1] = (wz + wy * 0.48) / 108;

        // Vertex color splatting: road surface vs rock wall vs alpine tundra/snow
        const n = fbm2D(wx * 0.045, wz * 0.045, 2) * 0.08;
        let r = 0.42;
        let g = 0.41;
        let b = 0.39;

        if (info.isRoad || info.distToRoadEdgeM < 0.75) {
          if (info.surface === 'mud') {
            r = 0.34 + n * 0.5;
            g = 0.25 + n * 0.4;
            b = 0.17 + n * 0.3;
          } else if (info.surface === 'water_crossing') {
            r = 0.31 + n * 0.3;
            g = 0.34 + n * 0.3;
            b = 0.36 + n * 0.3;
          } else if (info.surface === 'rock') {
            r = 0.45 + n * 0.6;
            g = 0.43 + n * 0.6;
            b = 0.4 + n * 0.5;
          } else {
            // gravel
            r = 0.5 + n * 0.6;
            g = 0.46 + n * 0.6;
            b = 0.39 + n * 0.5;
          }
        } else {
          // Estimate local slope quickly from adjacent macro/surface height
          const hDx = this.heightField.sampleGroundHeight(wx + 2.5, wz) - wy;
          const hDz = this.heightField.sampleGroundHeight(wx, wz + 2.5) - wy;
          const slopeApprox = Math.hypot(hDx, hDz) / 2.5;

          // Anchor exposed strata to actual terrain vertices on the uphill
          // bank. Keep the full road shoulder and the valley side clear.
          if (lodLevel === 0 && info.distToRoadEdgeM > 2.4 && info.distToRoadEdgeM < 14 &&
              wy > info.roadY + 1 && slopeApprox > 0.8 && wx < maxX && wz < maxZ) {
            outcrops.push(vIdx);
          }
          const snowMask = clamp01((wy - 3440) / 260) * clamp01(1.15 - slopeApprox * 0.75);
          const grassMask =
            clamp01(1 - slopeApprox * 1.35) * clamp01(1 - (wy - 3320) / 380) * clamp01(info.distToRoadEdgeM / 3.0);

          // Base dark Himalayan schist rock
          const fault = fbm2D(wx * 0.23, wz * 0.23, 2);
          const layer = Math.sin(wy * 2.1 + wx * 0.38 + wz * 0.25 + fault * 2);
          const seam = Math.max(0, layer - 0.58) * 0.26;
          const stone = 0.31 + n * 1.5 + fault * 0.22 - seam;
          r = stone + 0.04 * layer;
          g = stone;
          b = stone - 0.025 * layer;

          // Blend alpine lichen/grass on gentler slopes
          if (grassMask > 0.01) {
            r = lerp(r, 0.28 + n * 0.4, grassMask * 0.85);
            g = lerp(g, 0.36 + n * 0.5, grassMask * 0.85);
            b = lerp(b, 0.21 + n * 0.3, grassMask * 0.85);
          }

          // Blend high-altitude frost/snow on high peaks
          if (snowMask > 0.01) {
            r = lerp(r, 0.86, snowMask * 0.82);
            g = lerp(g, 0.89, snowMask * 0.82);
            b = lerp(b, 0.94, snowMask * 0.82);
          }
        }

        colors[vIdx * 4] = clamp01(r);
        colors[vIdx * 4 + 1] = clamp01(g);
        colors[vIdx * 4 + 2] = clamp01(b);
        colors[vIdx * 4 + 3] = 1.0;
        if (info.isRoad) {
          // Compacted wheel paths on loose surfaces follow the sampled centre line.
          const track = Math.max(0, 1 - Math.abs((info.roadCenterDistanceM ?? 0) - 0.96) / 0.46);
          const loose = info.surface === 'gravel' || info.surface === 'mud';
          const tint = 1 + 0.24 * fbm2D(wx * 2, wz * 2, 2) - (loose ? 0.29 * track : 0);
          colors[vIdx * 4] *= 1.65 * tint;
          colors[vIdx * 4 + 1] *= 1.46 * tint;
          colors[vIdx * 4 + 2] *= 1.24 * tint;
        }
        return vIdx;
    };
    for (let row = 0; row <= subdivisions; row++) {
      for (let col = 0; col <= subdivisions; col++) {
        vertex(minX + col * sizeM / subdivisions, minZ + row * sizeM / subdivisions);
      }
    }

    // Both triangles sharing an edge apply the same split criterion, including
    // across active chunk boundaries. Havok consumes this exact triangulation.
    const midpoints = new Map<number, number>();
    const refine = (a: number, b: number, c: number): void => {
      if (lodLevel === 0) {
        let longest = 0.49, start = -1;
        const corners = [a,b,c];
        for (let i = 0; i < 3; i++) {
          const u = corners[i], v = corners[(i+1)%3];
          const d2 = (positions[u*3]-positions[v*3])**2
            + (positions[u*3+2]-positions[v*3+2])**2;
          if (d2 > longest && Math.min(edges[u],edges[v]) < Math.sqrt(d2) + 0.5) {
            longest = d2;
            start = i;
          }
        }
        if (start >= 0) {
          const u = corners[start], v = corners[(start+1)%3], w = corners[(start+2)%3];
          const key = Math.min(u,v) * 2**26 + Math.max(u,v);
          let m = midpoints.get(key);
          if (m === undefined) {
            m = vertex(centerX + (positions[u*3]+positions[v*3])/2,
              centerZ + (positions[u*3+2]+positions[v*3+2])/2);
            midpoints.set(key,m);
          }
          refine(u,m,w);
          refine(m,v,w);
          return;
        }
      }
      indices.push(a,b,c);
    };
    for (let row = 0; row < subdivisions; row++) {
      for (let col = 0; col < subdivisions; col++) {
        const tl = row * stride + col;
        refine(tl+1,tl+stride+1,tl+stride);
        refine(tl,tl+1,tl+stride);
      }
    }
    const vertexCount = edges.length;
    const normals = new Float32Array(vertexCount * 3);
    VertexData.ComputeNormals(positions, indices, normals);

    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.indices = indices;
    vertexData.normals = normals;
    vertexData.uvs = uvs;
    vertexData.colors = colors;

    const mesh = new Mesh(`${chunkId}_lod${lodLevel}`, this.scene);
    vertexData.applyToMesh(mesh, false);
    mesh.material = this.materials.terrainMaterial;
    mesh.receiveShadows = true;
    mesh.isPickable = lodLevel === 0;

    const localPos = this.originManager.worldToLocal(worldCenter);
    mesh.position.set(localPos.x, localPos.y, localPos.z);
    mesh.rotationQuaternion = Quaternion.Identity();
    mesh.computeWorldMatrix(true);

    // Attach Havok PhysicsShapeMesh + static PhysicsBody for active lodLevel = 0 chunks
    let physicsShape: PhysicsShapeMesh | null = null;
    let physicsBody: PhysicsBody | null = null;
    if (lodLevel === 0 && this.scene.getPhysicsEngine()) {
      physicsShape = new PhysicsShapeMesh(mesh, this.scene);
      physicsShape.material = { friction: 0.82, restitution: 0.04 };
      physicsBody = new PhysicsBody(mesh, PhysicsMotionType.STATIC, false, this.scene);
      physicsBody.shape = physicsShape;
      physicsBody.disablePreStep = true;
    }

    const childMeshes: Mesh[] = [];

    // Spawn animated water-crossing ford meshes inside this chunk
    if (lodLevel <= 1) {
      for (const ford of this.heightField.getWaterCrossings()) {
        const fx = ford.centerWorldPos.x;
        const fz = ford.centerWorldPos.z;
        if (fx >= minX && fx < maxX && fz >= minZ && fz < maxZ) {
          const fordMesh = this.buildWaterFordMesh(ford, worldCenter, mesh, chunkId);
          childMeshes.push(fordMesh);
        }
      }
    }

    // Spawn ThinInstance mountain pines, alpine shrubs, and off-road boulders
    if (lodLevel <= 1 && vegetationDensity > 0.01) {
      const propMeshes = this.buildThinInstancedProps(
        gridX,
        gridZ,
        minX,
        minZ,
        sizeM,
        worldCenter,
        mesh,
        lodLevel as 0 | 1,
        vegetationDensity, positions, edges, outcrops,
      );
      childMeshes.push(...propMeshes);
    }

    const unregisterOrigin = this.originManager.registerStaticChunk(mesh, physicsBody);

    const spec: TerrainChunkSpec = {
      chunkId,
      gridX,
      gridZ,
      sizeM,
      lodLevel,
      boundsMin: { x: minX, y: minY, z: minZ },
      boundsMax: { x: maxX, y: maxY, z: maxZ },
    };

    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      unregisterOrigin();
      for (const child of childMeshes) {
        child.dispose(false, false);
      }
      physicsBody?.dispose();
      physicsShape?.dispose();
      mesh.dispose(false, false);
    };

    return {
      spec,
      worldCenter,
      mesh,
      physicsBody,
      physicsShape,
      childMeshes,
      vertexCount,
      unregisterOrigin,
      dispose,
    };
  }

  private buildWaterFordMesh(
    ford: WaterCrossingSpec,
    chunkCenter: Vec3,
    parent: Mesh,
    chunkId: string,
  ): Mesh {
    const fordMesh = MeshBuilder.CreateBox(
      `${chunkId}_${ford.id}`,
      {
        width: ford.widthM * 1.35,
        height: 0.05,
        depth: ford.lengthM * 0.92,
      },
      this.scene,
    );
    fordMesh.parent = parent;
    fordMesh.position.set(
      ford.centerWorldPos.x - chunkCenter.x,
      ford.waterSurfaceY - chunkCenter.y,
      ford.centerWorldPos.z - chunkCenter.z,
    );
    const yaw = Math.atan2(ford.tangent.x, ford.tangent.z);
    fordMesh.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
    fordMesh.material = this.materials.waterCrossingMaterial;
    fordMesh.isPickable = false;
    fordMesh.receiveShadows = true;
    return fordMesh;
  }

  private buildThinInstancedProps(
    gridX: number,
    gridZ: number,
    minX: number,
    minZ: number,
    sizeM: number,
    chunkCenter: Vec3,
    parent: Mesh,
    lodLevel: 0 | 1,
    vegetationDensity: number,
    positions: number[],
    edges: number[],
    outcrops: number[],
  ): Mesh[] {
    const created: Mesh[] = [];
    const seed = ((gridX * 73856093) ^ (gridZ * 19349663) ^ 0x5f3759df) | 0;
    const rng = seededRandom(seed);
    const density = clamp(vegetationDensity, 0.1, 1.4);

    const maxTrees = Math.round((lodLevel === 0 ? 48 : 20) * density);
    const maxShrubs = lodLevel === 0 ? Math.round(52 * density) : 0;
    const maxBoulders = Math.round((lodLevel === 0 ? 34 : 14) * density);

    const treeMatrices: Matrix[] = [];
    const shrubMatrices: Matrix[] = [];
    const boulderMatrices: Matrix[] = [];

    // Mountain pine placement (never on road shelf or passing bays)
    for (let i = 0; i < maxTrees * 2 && treeMatrices.length < maxTrees; i++) {
      const wx = minX + 4 + rng() * (sizeM - 8);
      const wz = minZ + 4 + rng() * (sizeM - 8);
      const info = this.heightField.sampleSurfaceInfo(wx, wz);
      if (info.isRoad || info.distToRoadEdgeM < 4.5 || info.height > 3480) continue;

      const hDx = this.heightField.sampleGroundHeight(wx + 2, wz) - info.height;
      const hDz = this.heightField.sampleGroundHeight(wx, wz + 2) - info.height;
      if (Math.hypot(hDx, hDz) / 2 > 0.78) continue;

      const scale = 0.75 + rng() * 0.95;
      const yaw = rng() * Math.PI * 2;
      const mat = Matrix.Compose(
        new Vector3(scale, scale * (0.9 + rng() * 0.3), scale),
        Quaternion.FromEulerAngles(0, yaw, 0),
        new Vector3(wx - chunkCenter.x, info.height - chunkCenter.y - 0.15, wz - chunkCenter.z),
      );
      treeMatrices.push(mat);
    }

    // Alpine shrubs (lodLevel 0 only)
    for (let i = 0; i < maxShrubs * 2 && shrubMatrices.length < maxShrubs; i++) {
      const wx = minX + 3 + rng() * (sizeM - 6);
      const wz = minZ + 3 + rng() * (sizeM - 6);
      const info = this.heightField.sampleSurfaceInfo(wx, wz);
      if (info.isRoad || info.distToRoadEdgeM < 3.4 || info.height > 3560) continue;

      const hDx = this.heightField.sampleGroundHeight(wx + 1.5, wz) - info.height;
      const hDz = this.heightField.sampleGroundHeight(wx, wz + 1.5) - info.height;
      if (Math.hypot(hDx, hDz) / 1.5 > 0.95) continue;

      const sx = 0.6 + rng() * 0.9;
      const sy = 0.45 + rng() * 0.55;
      const yaw = rng() * Math.PI * 2;
      shrubMatrices.push(
        Matrix.Compose(
          new Vector3(sx, sy, sx * (0.85 + rng() * 0.3)),
          Quaternion.FromEulerAngles(0, yaw, 0),
          new Vector3(wx - chunkCenter.x, info.height - chunkCenter.y + 0.12, wz - chunkCenter.z),
        ),
      );
    }

    // Off-road mountain boulders (zero guardrail/barrier alignment, purely natural scatter)
    for (let i = 0; i < maxBoulders * 2 && boulderMatrices.length < maxBoulders; i++) {
      const wx = minX + 3 + rng() * (sizeM - 6);
      const wz = minZ + 3 + rng() * (sizeM - 6);
      const info = this.heightField.sampleSurfaceInfo(wx, wz);
      if (info.isRoad || info.distToRoadEdgeM < 4.2 || info.height < info.roadY - 3) continue;

      const scale = 0.65 + rng() * 1.75;
      const mat = Matrix.Compose(
        new Vector3(scale * (0.8 + rng() * 0.5), scale * (0.65 + rng() * 0.45), scale * (0.8 + rng() * 0.5)),
        Quaternion.FromEulerAngles(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6),
        new Vector3(wx - chunkCenter.x, info.height - chunkCenter.y + scale * 0.15, wz - chunkCenter.z),
      );
      boulderMatrices.push(mat);
    }

    const prefix = `chunk_x${gridX}_z${gridZ}_lod${lodLevel}`;

    if (treeMatrices.length > 0) {
      const trunk = MeshBuilder.CreateCylinder(
        `${prefix}_pine_trunks`,
        { height: 2.6, diameterTop: 0.22, diameterBottom: 0.38, tessellation: 6 },
        this.scene,
      );
      trunk.material = this.materials.pineTrunkMaterial;
      trunk.parent = parent;
      trunk.isPickable = false;
      const trunkOffset = Matrix.Translation(0, 1.3, 0);

      const canopy = MeshBuilder.CreateCylinder(
        `${prefix}_pine_canopies`,
        { height: 6.2, diameterTop: 0.1, diameterBottom: 3.1, tessellation: 7 },
        this.scene,
      );
      canopy.material = this.materials.pineFoliageMaterial;
      canopy.parent = parent;
      canopy.isPickable = false;
      const canopyOffset = Matrix.Translation(0, 4.6, 0);

      for (const m of treeMatrices) {
        trunk.thinInstanceAdd(trunkOffset.multiply(m));
        canopy.thinInstanceAdd(canopyOffset.multiply(m));
      }
      created.push(trunk, canopy);
    }

    if (shrubMatrices.length > 0) {
      const shrub = MeshBuilder.CreateIcoSphere(
        `${prefix}_shrubs`,
        { radius: 0.75, subdivisions: 1 },
        this.scene,
      );
      shrub.material = this.materials.shrubMaterial;
      shrub.parent = parent;
      shrub.isPickable = false;
      for (const m of shrubMatrices) {
        shrub.thinInstanceAdd(m);
      }
      created.push(shrub);
    }

    // Vary slab proportions and bedding angle in clusters. Reuse the
    // boulder batch and upload the transforms in one buffer per chunk.
    const rockRng = seededRandom(seed ^ 0x54a6);
    const stride = Math.max(1, Math.ceil(outcrops.length / (120 * density)));
    for (let i = 0; i < outcrops.length; i += stride) {
      const v = outcrops[i];
      const x = positions[v*3], y = positions[v*3+1], z = positions[v*3+2];
      const size = Math.min(edges[v] * 0.58, 0.48 + rockRng() * 2.1);
      const bedding = 0.26 + Math.sin((z + chunkCenter.z) * 0.08) * 0.22;
      boulderMatrices.push(Matrix.Compose(
        new Vector3(size, size * (0.24 + rockRng()*0.46), size * (0.7 + rockRng()*0.65)),
        Quaternion.FromEulerAngles(bedding, rockRng()*1.3, -0.22 + rockRng()*0.4),
        new Vector3(x, y - size * 0.17, z),
      ));
    }
    if (boulderMatrices.length > 0) {
      const boulder = MeshBuilder.CreateIcoSphere(
        `${prefix}_boulders`,
        { radius: 0.88, subdivisions: lodLevel === 0 ? 3 : 2, flat: false },
        this.scene,
      );
      const rock = VertexData.ExtractFromMesh(boulder);
      const points = rock.positions!;
      const tones = new Float32Array(points.length / 3 * 4);
      for (let j = 0; j < points.length; j += 3) {
        const x = points[j], y = points[j+1], z = points[j+2];
        const split = Math.sin(x*11 + y*7 + z*6) * Math.cos(z*9 - y*4);
        const scale = 0.94 + 0.19 * split + 0.07 * Math.sin(x*23 + z*14);
        points[j] = x * scale + y * 0.14;
        points[j+1] = clamp(y * scale, -0.62, 0.64) + x * 0.12;
        points[j+2] = z * scale;
        const tone = 0.72 + 0.25 * split + y * 0.14;
        tones.set([tone, tone * 0.96, tone * 0.9, 1], j / 3 * 4);
      }
      rock.colors = tones;
      VertexData.ComputeNormals(points, rock.indices!, rock.normals!);
      rock.applyToMesh(boulder);
      boulder.material = this.materials.boulderMaterial;
      boulder.parent = parent;
      boulder.isPickable = false;
      const transforms = new Float32Array(boulderMatrices.length * 16);
      boulderMatrices.forEach((matrix, index) => matrix.copyToArray(transforms, index * 16));
      boulder.thinInstanceSetBuffer('matrix', transforms, 16, true);
      created.push(boulder);
    }

    return created;
  }
}
