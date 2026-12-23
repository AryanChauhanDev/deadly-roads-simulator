import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeMesh } from '@babylonjs/core/Physics/v2/physicsShape';
import type { Scene } from '@babylonjs/core/scene';
import type { LevelSpec, TerrainChunkSpec, Vec3 } from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import {
  fbm2D,
  type MountainHeightField,
  type WaterCrossingSpec,
  type WaterQueryResult,
} from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';
import { buildOpeningPineCanopy, useOpeningPineCanopy } from './OpeningPineCanopy.ts';
import { getLevelById } from './LevelCatalog.ts';
import {
  broadleafCanopyMesh,
  buildRoadsideDetail,
  cactusMesh,
  buildWaterCrossingDetail,
  displacedRockMesh,
  grassTuftMesh,
  innerSideSign,
  pineCanopyMesh,
  pineTrunkMesh,
  registerPropShadowCasters,
  scanRoadCenterline,
  shrubMesh,
  type RoadCenterlineSample,
} from './HeroRouteDetail.ts';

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
  /** Active level environment (M8); defaults to the Himalayan level. */
  private readonly level: LevelSpec;
  private readonly baseElevationM: number;

  constructor(
    scene: Scene,
    heightField: MountainHeightField,
    materials: ProceduralPBRMaterials,
    originManager: FloatingOriginManager,
    level: LevelSpec = getLevelById('himalayan-pass'),
  ) {
    this.scene = scene;
    this.heightField = heightField;
    this.materials = materials;
    this.originManager = originManager;
    this.level = level;
    this.baseElevationM = heightField.getRouteStart()?.y ?? level.route.baseElevationM;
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

        // ~3.5 m texture repeat (gravel tex uScale 18): fine aggregate
        // instead of 8 m leopard-spot pebble patches. V follows altitude so
        // cliff faces don't stretch the detail vertically.
        uvs[vIdx * 2] = wx / 64;
        uvs[vIdx * 2 + 1] = (wz + wy * 0.5) / 64;

        // Vertex-color geology. Terrain vertices sit ~5.3 m apart (finer only
        // near the road), so every color feature here is >= ~45 m wavelength:
        // the old 2.5 m speckle aliased into leopard spots across whole
        // mountainsides. Fine detail belongs to the PBR texture (now ~3.5 m
        // repeat via the UV scale above), identity/contrast to these colors:
        // warm pale road vs cool dark cliff vs green valley floor.
        const macro = fbm2D(wx * 0.006, wz * 0.006, 2); // ~160 m landform patches
        const meso = fbm2D(wx * 0.021 + 7.3, wz * 0.021 - 2.1, 2); // ~48 m
        const moisture = fbm2D(wx * 0.009 - 4.2, wz * 0.009 + 9.1, 2);
        let r = 0.34;
        let g = 0.33;
        let b = 0.32;
        const innerSide = wy > info.roadY + 0.15;

        if (info.isRoad || info.distToRoadEdgeM < 2.4) {
          // distToRoadEdgeM is negative inside the road: depth from the edge.
          const depthFromEdge = clamp(-info.distToRoadEdgeM, 0, 2.6);
          const rutBand = info.isRoad
            ? Math.exp(-Math.pow((depthFromEdge - 0.85) / 0.3, 2))
            : 0;
          // Dark compacted edge band + pale loose crown: this contrast pair
          // is what makes the shelf read as a road against the cliff.
          const edgeBand = info.isRoad ? Math.exp(-Math.pow(depthFromEdge / 0.34, 2)) : 0;
          const crown = info.isRoad ? clamp01((depthFromEdge - 1.25) / 0.8) : 0;
          // M6 shoulder: 2.4 m apron with a noise-wobbled boundary so the
          // road melts into the slope instead of ending in a hard ribbon
          // edge. Wobble wavelength ~7 m (meso) breaks the straight line.
          const wobbledDist = info.distToRoadEdgeM + meso * 1.1 + macro * 0.5;
          const shoulderT = info.isRoad
            ? 0
            : clamp01(wobbledDist / 2.4);
          const shoulderFade = 1 - shoulderT * shoulderT * (3 - 2 * shoulderT);

          const pal = this.level.palette;
          if (info.surface === 'mud') {
            r = pal.roadMud[0] + meso * 0.03;
            g = pal.roadMud[1] + meso * 0.022;
            b = pal.roadMud[2] + meso * 0.012;
            const rutDark = 1 - rutBand * 0.52; // wet, churned wheel lines
            r *= rutDark;
            g *= rutDark;
            b *= 1 - rutBand * 0.34;
          } else if (info.surface === 'water_crossing') {
            r = 0.25 + meso * 0.02;
            g = 0.3 + meso * 0.02;
            b = 0.33 + meso * 0.02;
          } else if (info.surface === 'tarmac') {
            r = pal.roadTarmac[0] + meso * 0.015;
            g = pal.roadTarmac[1] + meso * 0.015;
            b = pal.roadTarmac[2] + meso * 0.015;
            const edgeLine = Math.exp(-Math.pow((depthFromEdge - 0.38) / 0.13, 2));
            r += edgeLine * 0.3; // worn painted edge line
            g += edgeLine * 0.29;
            b += edgeLine * 0.24;
          } else if (info.surface === 'rock') {
            r = pal.roadGravel[0] * 0.8 + meso * 0.035;
            g = pal.roadGravel[1] * 0.92 + meso * 0.03;
            b = pal.roadGravel[2] * 1.08 + meso * 0.025;
            const rutDark = 1 - rutBand * 0.3;
            r *= rutDark;
            g *= rutDark;
            b *= rutDark;
          } else {
            // gravel: saturated warm ochre (M6; was pale beige 0.57/0.49/
            // 0.38 which washed to cream under sun+ACES), dark wheel ruts.
            r = pal.roadGravel[0] + meso * 0.045 + macro * 0.03;
            g = pal.roadGravel[1] + meso * 0.035 + macro * 0.02;
            b = pal.roadGravel[2] + meso * 0.022;
            const rutDark = 1 - rutBand * 0.5;
            r *= rutDark;
            g *= rutDark * 0.97;
            b *= 1 - rutBand * 0.36;
          }
          const edgeDark = 1 - edgeBand * 0.46;
          r *= edgeDark;
          g *= edgeDark;
          b *= 1 - edgeBand * 0.36;
          const crownPale = 1 + crown * 0.07;
          r *= crownPale;
          g *= crownPale;
          b *= 1 + crown * 0.04;

          if (!info.isRoad) {
            // Shoulder apron grading into terrain tones by 2.4 m: dark
            // damp ditch soil on the inner (cut) side, ochre scree berm
            // on the cliff side with a pale loose-gravel ridge ~0.4 m out.
            const apron = innerSide ? pal.shoulderInner : pal.shoulderOuter;
            const apronR = apron[0];
            const apronG = apron[1];
            const apronB = apron[2];
            r = lerp(apronR + meso * 0.03, r, shoulderFade);
            g = lerp(apronG + meso * 0.026, g, shoulderFade);
            b = lerp(apronB + meso * 0.018, b, shoulderFade);
            if (!innerSide) {
              const berm = Math.exp(-Math.pow((info.distToRoadEdgeM - 0.42) / 0.34, 2));
              r += berm * 0.07;
              g += berm * 0.055;
              b += berm * 0.035;
            }
          }
          if (this.level.terrain.snowlineAboveBaseM < 0) {
            // Snowbound level: packed snow over road + shoulder, wheel
            // ruts already darkened above keep the driving line readable.
            const snowBlend = info.isRoad ? 0.52 : 0.72;
            r = lerp(r, pal.snow[0], snowBlend);
            g = lerp(g, pal.snow[1], snowBlend);
            b = lerp(b, pal.snow[2], snowBlend);
          }
        } else {
          const hDx = this.heightField.sampleGroundHeight(wx + 3, wz) - wy;
          const hDz = this.heightField.sampleGroundHeight(wx, wz + 3) - wy;
          const slope = Math.hypot(hDx, hDz) / 3;
          const relY = wy - this.heightField.corridorStateAtZ(wz).y;

          // Sedimentary strata: altitude bands warped by landform noise,
          // with occasional rust-ochre beds. Steep faces are darker/fresher
          // and cool-toned; moderate slopes carry pale scree/talus.
          const band = Math.sin(wy * 0.075 + macro * 3.4 + meso * 0.9) * 0.5 + 0.5;
          // Finer secondary bedding so valley walls keep strata detail at range.
          const bandFine = Math.sin(wy * 0.21 + macro * 5.1 + meso * 1.7) * 0.5 + 0.5;
          const rust = Math.pow(Math.max(0, Math.sin(wy * 0.021 + macro * 2.2)), 6);
          const steep = clamp01((slope - 0.72) / 0.95);
          const scree = clamp01(1 - Math.abs(slope - 0.55) / 0.48);
          // Vertical gully streaks down steep faces (noise stretched in Y).
          const gully = clamp01((-fbm2D((wx + wz) * 0.016, wy * 0.0035, 2) - 0.06) * 1.9);
          // Photorealistic Himalayan granite/schist cliff tone: lifted mid-grey
          // rock with sedimentary ochre/slate strata instead of dark muddy brown.
          const pal = this.level.palette;
          const rockLum =
            0.465 + meso * 0.075 + macro * 0.06 - steep * 0.075 + scree * 0.11;
          r = rockLum * (0.93 + band * 0.18 + bandFine * 0.08 + rust * 0.24) * pal.rockTint[0];
          g = rockLum * (0.95 + band * 0.1 + bandFine * 0.05 + rust * 0.09) * pal.rockTint[1];
          b = rockLum * (1.06 - band * 0.14 - bandFine * 0.06 - rust * 0.2) * pal.rockTint[2];
          const gullyAmt = gully * clamp01((slope - 0.42) / 0.85);
          const gullyDark = 1 - gullyAmt * 0.34;
          r *= gullyDark;
          g *= gullyDark;
          b *= 1 - gullyAmt * 0.24;

          // Alpine grass / dry scrub on gentler ground, patchy by moisture,
          // yellowing and thinning toward the snowline.
          const altitudeFade = clamp01(1 - (wy - (this.baseElevationM + this.level.terrain.grasslineAboveBaseM)) / 300);
          const grassMask =
            clamp01(1 - slope / 0.78) *
            altitudeFade *
            clamp01(moisture * 1.7 + 0.72) *
            clamp01((info.distToRoadEdgeM - 1.2) / 3.5);
          if (grassMask > 0.01) {
            const dry = clamp01((wy - (this.baseElevationM + 220)) / 340) * 0.65 + clamp01(meso * 1.4 + 0.2) * 0.35;
            r = lerp(r, lerp(pal.grass[0], pal.dryGrass[0], dry), grassMask * 0.96);
            g = lerp(g, lerp(pal.grass[1], pal.dryGrass[1], dry), grassMask * 0.96);
            b = lerp(b, lerp(pal.grass[2], pal.dryGrass[2], dry), grassMask * 0.96);
          }
          // Olive scrub clinging to moderate slopes below the grass line.
          const scrubMask =
            clamp01(1 - Math.abs(slope - 0.72) / 0.58) *
            altitudeFade *
            clamp01(moisture * 1.5 + 0.45) *
            clamp01((info.distToRoadEdgeM - 1.2) / 4);
          if (scrubMask > 0.01) {
            r = lerp(r, pal.scrub[0], scrubMask * 0.62);
            g = lerp(g, pal.scrub[1], scrubMask * 0.62);
            b = lerp(b, pal.scrub[2], scrubMask * 0.62);
          }

          // Valley floor far below the shelf: deep forest-green tint, then
          // pale riverine gravel with teal wet patches at the gorge bottom.
          if (relY < -110 && slope < 0.85) {
            const forest = clamp01((-relY - 110) / 130) * clamp01(moisture * 1.6 + 0.7);
            r = lerp(r, pal.valleyFloor[0], forest * 0.8);
            g = lerp(g, pal.valleyFloor[1], forest * 0.8);
            b = lerp(b, pal.valleyFloor[2], forest * 0.8);
          }
          if (relY < -245 && slope < 0.5) {
            const river = clamp01((-relY - 245) / 70);
            const wet = clamp01(moisture * 2.2 - 0.15);
            r = lerp(r, lerp(pal.riverBank[0], pal.riverBank[0] * 0.58, wet), river * 0.8);
            g = lerp(g, lerp(pal.riverBank[1], pal.riverBank[1] * 0.86, wet), river * 0.8);
            b = lerp(b, lerp(pal.riverBank[2], pal.riverBank[2] * 0.93, wet), river * 0.8);
          }

          // Road-edge definition beyond the shoulder: dark drainage ditch
          // on the inner cut, pale scree lip on the cliff side.
          if (info.distToRoadEdgeM < 5.2) {
            if (innerSide) {
              const ditch =
                Math.exp(-Math.pow((info.distToRoadEdgeM - 3.0) / 0.85, 2)) * 0.7;
              r = lerp(r, 0.2, ditch);
              g = lerp(g, 0.19, ditch);
              b = lerp(b, 0.135, ditch);
            } else {
              const lip = clamp01(1 - (info.distToRoadEdgeM - 2.4) / 2.4) * 0.5;
              r = lerp(r, 0.47, lip);
              g = lerp(g, 0.42, lip);
              b = lerp(b, 0.34, lip);
            }
          }

          // Patchy snowline with soft transition; north-facing slopes
          // (rising toward +Z, face turned from the sun) hold snow lower.
          const northFacing = clamp01(hDz / 3);
          const snowline = this.baseElevationM + this.level.terrain.snowlineAboveBaseM + macro * 95 - northFacing * 65;
          const snowSlopeTolerance =
            this.level.terrain.snowlineAboveBaseM < 0 ? clamp01(1.5 - slope * 0.52) : clamp01(1.3 - slope * 0.88);
          const snowMask =
            clamp01((wy - snowline) / 175) * snowSlopeTolerance;
          if (snowMask > 0.01) {
            const fresh = clamp01(snowMask * 1.7 - 0.4);
            r = lerp(r, lerp(pal.snow[0] * 0.7, pal.snow[0], fresh), snowMask * 0.92);
            g = lerp(g, lerp(pal.snow[1] * 0.76, pal.snow[1], fresh), snowMask * 0.92);
            b = lerp(b, lerp(pal.snow[2] * 0.88, pal.snow[2], fresh), snowMask * 0.92);
          }
        }

        if (lodLevel > 0 && !info.isRoad) {
          // Distant chunks: pre-compensate aerial/fog wash with extra
          // saturation + contrast so ridges keep rock/grass/snow identity
          // instead of collapsing to one flat blue-grey (fog itself is
          // owned by the sky/lighting track).
          const sat = lodLevel === 1 ? 1.18 : 1.38;
          const lum = r * 0.299 + g * 0.587 + b * 0.114;
          const contrast = lodLevel === 1 ? 1.06 : 1.14;
          r = (lum + (r - lum) * sat) * contrast;
          g = (lum + (g - lum) * sat) * contrast;
          b = (lum + (b - lum) * sat) * contrast;
        }
        colors[vIdx * 4] = clamp01(r);
        colors[vIdx * 4 + 1] = clamp01(g);
        colors[vIdx * 4 + 2] = clamp01(b);
        colors[vIdx * 4 + 3] = 1.0;
        if (info.isRoad) {
          // Warm boost compensates texture x vertex-color double darkening on
          // the driving surface. Slightly reduced from 1.65/1.46/1.24 so the
          // pale gravel crown doesn't clip under ACES tone mapping.
          const tint = 1 + 0.06 * fbm2D(wx * 0.35, wz * 0.35, 2);
          colors[vIdx * 4] *= 1.42 * tint;
          colors[vIdx * 4 + 1] *= 1.3 * tint;
          colors[vIdx * 4 + 2] *= 1.1 * tint;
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

    // Downward perimeter skirt closes T-junction cracks between adjacent chunks
    // of differing LOD (LOD 0 refined 48 vs LOD 1 24 vs LOD 2 12). Kept as a
    // visual-only child mesh so Havok's PhysicsShapeMesh stays strictly the road surface.
    const skirtMesh = this.buildChunkPerimeterSkirt(
      chunkId,
      lodLevel,
      sizeM,
      positions,
      uvs,
      colors,
      mesh,
    );
    if (skirtMesh) {
      childMeshes.push(skirtMesh);
    }

    // Spawn animated water-crossing ford meshes inside this chunk
    if (lodLevel === 0) {
      for (const ford of this.heightField.getWaterCrossings()) {
        const fx = ford.centerWorldPos.x;
        const fz = ford.centerWorldPos.z;
        if (fx >= minX && fx < maxX && fz >= minZ && fz < maxZ) {
          const fordMesh = this.buildWaterFordMesh(ford, worldCenter, mesh, chunkId);
          childMeshes.push(fordMesh);
          // Foam streaks + margin rocks so crossings read as moving water.
          const fordRng = seededRandom(
            ((gridX * 2246822519) ^ (gridZ * 3266489917) ^ 0x9e3779b9) | 0,
          );
          childMeshes.push(
            ...buildWaterCrossingDetail(
              this.scene, this.materials, ford, worldCenter, mesh, chunkId, fordRng,
            ),
          );
        }
      }
    }

    // Hero-route detail: road-biased thin-instance vegetation/boulders plus
    // (LOD0 only) retaining wall, milestones, signage and prayer flags.
    // LOD2 vista chunks stay bare terrain; detail is a near-field feature.
    let unregisterShadowCasters: () => void = () => undefined;
    if (lodLevel === 0 && vegetationDensity > 0.01) {
      const centerline = scanRoadCenterline(
        this.heightField,
        minX,
        minZ,
        sizeM,
        lodLevel === 0 ? 6 : 12,
      );
      const propMeshes = this.buildThinInstancedProps(
        gridX,
        gridZ,
        minX,
        minZ,
        sizeM,
        worldCenter,
        mesh,
        lodLevel as 0 | 1,
        vegetationDensity,
        centerline,
      );
      childMeshes.push(...propMeshes);
      if (lodLevel === 0) {
        const detailRng = seededRandom(((gridX * 2654435761) ^ (gridZ * 40503) ^ 0x27d4eb2d) | 0);
        const roadside = buildRoadsideDetail(
          this.scene,
          this.heightField,
          this.materials,
          centerline,
          worldCenter,
          mesh,
          chunkId,
          detailRng,
          { propSet: this.level.props },
        );
        childMeshes.push(...roadside.meshes);
        unregisterShadowCasters = registerPropShadowCasters(this.scene, childMeshes);
      }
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
      unregisterShadowCasters();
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

  private buildChunkPerimeterSkirt(
    chunkId: string,
    lodLevel: 0 | 1 | 2,
    sizeM: number,
    positions: readonly number[],
    uvs: readonly number[],
    colors: readonly number[],
    parent: Mesh,
  ): Mesh | null {
    const half = sizeM * 0.5;
    const eps = 1e-3;
    const skirtDepth = lodLevel === 0 ? 60 : lodLevel === 1 ? 120 : 200;
    const vCount = Math.floor(positions.length / 3);

    const north: number[] = []; // z === +half
    const south: number[] = []; // z === -half
    const west: number[] = [];  // x === -half
    const east: number[] = [];  // x === +half

    for (let i = 0; i < vCount; i++) {
      const x = positions[i * 3];
      const z = positions[i * 3 + 2];
      if (Math.abs(z - half) <= eps) north.push(i);
      if (Math.abs(z + half) <= eps) south.push(i);
      if (Math.abs(x + half) <= eps) west.push(i);
      if (Math.abs(x - half) <= eps) east.push(i);
    }

    north.sort((a, b) => positions[a * 3] - positions[b * 3]);
    south.sort((a, b) => positions[b * 3] - positions[a * 3]);
    west.sort((a, b) => positions[a * 3 + 2] - positions[b * 3 + 2]);
    east.sort((a, b) => positions[b * 3 + 2] - positions[a * 3 + 2]);

    const sPos: number[] = [];
    const sNorm: number[] = [];
    const sUv: number[] = [];
    const sCol: number[] = [];
    const sIdx: number[] = [];

    const pushEdge = (verts: number[], nx: number, nz: number): void => {
      if (verts.length < 2) return;
      const base = sPos.length / 3;
      for (const v of verts) {
        const px = positions[v * 3];
        const py = positions[v * 3 + 1];
        const pz = positions[v * 3 + 2];
        const u = uvs[v * 2];
        const vv = uvs[v * 2 + 1];
        const cr = colors[v * 4];
        const cg = colors[v * 4 + 1];
        const cb = colors[v * 4 + 2];
        const ca = colors[v * 4 + 3];

        // Top vertex hugging terrain border (tiny -0.05m drop avoids z-fighting at crest)
        sPos.push(px, py - 0.05, pz);
        sNorm.push(nx, 0.15, nz);
        sUv.push(u, vv);
        sCol.push(cr, cg, cb, ca);

        // Bottom vertex dropped straight down into the mountain/valley
        sPos.push(px, py - skirtDepth, pz);
        sNorm.push(nx, 0.15, nz);
        sUv.push(u, vv + skirtDepth / 64);
        sCol.push(cr * 0.9, cg * 0.9, cb * 0.92, ca);
      }
      for (let i = 0; i < verts.length - 1; i++) {
        const t0 = base + i * 2;
        const b0 = t0 + 1;
        const t1 = t0 + 2;
        const b1 = t0 + 3;
        // Outward-facing CW winding matching Babylon LH convention
        sIdx.push(t0, t1, b0, b0, t1, b1);
      }
    };

    // Each edge array is ordered counter-clockwise around the chunk exterior from above (+Y):
    // looking at each edge from outside the chunk, the next vertex runs LEFT-to-RIGHT.
    pushEdge(south, 0, -1); // z=-half, x descending -> right when looking +Z
    pushEdge(east, 1, 0);   // x=+half, z descending -> right when looking -X
    pushEdge(north, 0, 1);  // z=+half, x ascending  -> right when looking -Z
    pushEdge(west, -1, 0);  // x=-half, z ascending  -> right when looking +X

    if (sIdx.length === 0) return null;

    const skirt = new Mesh(`${chunkId}_skirt`, this.scene);
    const vd = new VertexData();
    vd.positions = sPos;
    vd.normals = sNorm;
    vd.uvs = sUv;
    vd.colors = sCol;
    vd.indices = sIdx;
    vd.applyToMesh(skirt, false);
    skirt.parent = parent;
    skirt.material = this.materials.terrainMaterial;
    skirt.isPickable = false;
    skirt.receiveShadows = true;
    return skirt;
  }

  private buildWaterFordMesh(
    ford: WaterCrossingSpec,
    chunkCenter: Vec3,
    parent: Mesh,
    chunkId: string,
  ): Mesh {
    // Slope-following water ribbon (instead of a flat horizontal box that juts
    // out of steep 10-14% mountain roads like a giant cyan guardrail).
    const rows = 10;
    const cols = 2;
    const halfLen = ford.lengthM * 0.48;
    const halfW = ford.widthM * 0.56;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const horizLen = Math.max(1e-4, Math.hypot(ford.tangent.x, ford.tangent.z));
    const tx = ford.tangent.x / horizLen;
    const tz = ford.tangent.z / horizLen;
    const rx = ford.right.x;
    const rz = ford.right.z;

    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const along = (v - 0.5) * (halfLen * 2);
      const centerX = ford.centerWorldPos.x + tx * along;
      const centerZ = ford.centerWorldPos.z + tz * along;
      const centerY = this.heightField.sampleGroundHeight(centerX, centerZ) + 0.08;
      // Taper depth softly at entry/exit ends so water merges smoothly into dirt.
      const endFade = Math.sin(v * Math.PI);
      const waterY = centerY - 0.04 + endFade * 0.05;

      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const lat = (u - 0.5) * (halfW * 2);
        const wx = centerX + rx * lat;
        const wz = centerZ + rz * lat;
        const groundAtEdge = this.heightField.sampleGroundHeight(wx, wz);
        // Never poke more than 0.14 m above local terrain bank so edges hug the shelf.
        const wy = Math.min(waterY, groundAtEdge + 0.12);

        positions.push(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z);
        normals.push(0, 1, 0);
        uvs.push(u, v * Math.max(1, ford.lengthM / 8));
      }
    }

    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    const fordMesh = new Mesh(`${chunkId}_${ford.id}`, this.scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.normals = normals;
    vd.uvs = uvs;
    vd.indices = indices;
    vd.applyToMesh(fordMesh, false);
    fordMesh.parent = parent;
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
    centerline: readonly RoadCenterlineSample[],
  ): Mesh[] {
    const created: Mesh[] = [];
    const seed = ((gridX * 73856093) ^ (gridZ * 19349663) ^ 0x5f3759df) | 0;
    const rng = seededRandom(seed);
    const veg = this.level.vegetation;
    const density = clamp(vegetationDensity * veg.densityScale, 0.05, 1.9);
    const near = lodLevel === 0;

    // Instance budgets per chunk at density 1.0 (preset vegetationDensity
    // scales them: Low 0.25 … Ultra 1.2). All thin-instanced: 5 draw calls
    // at LOD0 (trunk/canopy/shrub/tuft/boulder), 4 at LOD1 (no tufts).
    const maxTrees = Math.round((near ? 130 : 72) * density);
    const maxShrubs = Math.round((near ? 155 : 68) * density);
    const maxTufts = near ? Math.round(420 * density) : 0;
    const maxBoulders = Math.round((near ? 88 : 54) * density);

    const slopeAt = (wx: number, wz: number, h: number): number => {
      const hDx = this.heightField.sampleGroundHeight(wx + 2, wz) - h;
      const hDz = this.heightField.sampleGroundHeight(wx, wz + 2) - h;
      return Math.hypot(hDx, hDz) / 2;
    };
    const inChunk = (wx: number, wz: number): boolean =>
      wx >= minX + 2 && wx < minX + sizeM - 2 && wz >= minZ + 2 && wz < minZ + sizeM - 2;

    /**
     * Road-biased proposal: pick a centerline sample, offset laterally.
     * The old uniform scatter put ~zero vegetation where the driver looks —
     * the shelf walls are too steep for its slope gate and the road band is
     * a sliver of a 256 m chunk. Himalayan pines/shrubs do grow from steep
     * cut pockets, so road-biased plants tolerate slope ~1.7 with the base
     * buried deeper as slope rises.
     */
    const proposeNearRoad = (
      minEdgeM: number,
      maxEdgeM: number,
      innerBias: number,
    ): { wx: number; wz: number } | null => {
      if (centerline.length === 0) return null;
      const s = centerline[Math.floor(rng() * centerline.length)];
      const inner = innerSideSign(s.cliffSide);
      const side =
        inner === 0 ? (rng() < 0.5 ? -1 : 1) : rng() < innerBias ? inner : -inner;
      const edge = minEdgeM + Math.pow(rng(), 1.5) * (maxEdgeM - minEdgeM);
      const along = (rng() - 0.5) * 13;
      return {
        wx: s.x + s.rightX * side * (s.halfWidth + edge) + s.tangentX * along,
        wz: s.z + s.rightZ * side * (s.halfWidth + edge) + s.tangentZ * along,
      };
    };
    const proposeUniform = (): { wx: number; wz: number } => ({
      wx: minX + 3 + rng() * (sizeM - 6),
      wz: minZ + 3 + rng() * (sizeM - 6),
    });

    // --- Mountain pines: clustered, elevation/slope/moisture gated --------
    const treeMatrices: Matrix[] = [];
    const treeColors: number[] = [];
    const treeSpots: Array<{ wx: number; wz: number }> = [];
    for (let i = 0; i < maxTrees * 4 && treeMatrices.length < maxTrees; i++) {
      let p: { wx: number; wz: number } | null;
      const roll = rng();
      if (roll < 0.34 && treeSpots.length > 0) {
        // Cluster offspring around an established tree (natural groves).
        const c = treeSpots[Math.floor(rng() * treeSpots.length)];
        const ang = rng() * Math.PI * 2;
        const rad = 3 + rng() * 8;
        p = { wx: c.wx + Math.cos(ang) * rad, wz: c.wz + Math.sin(ang) * rad };
      } else if (roll < 0.82) {
        p = proposeNearRoad(4.5, 58, 0.62);
      } else {
        p = proposeUniform();
      }
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 5.8 || info.height > this.baseElevationM + veg.treelineAboveBaseM + 200) continue;
      // Treeline thinning + moisture patchiness (dry spurs stay bare).
      const treelineY = this.baseElevationM + veg.treelineAboveBaseM;
      if (info.height > treelineY && rng() > clamp01(1 - (info.height - treelineY) / 210)) continue;
      if (fbm2D(p.wx * 0.009 - 4.2, p.wz * 0.009 + 9.1, 2) < -0.42 && rng() < 0.75) continue;
      const slope = slopeAt(p.wx, p.wz, info.height);
      if (slope > 0.58) continue; // M7: no pines stuck on cliff faces
      const scale = (0.68 + Math.pow(rng(), 1.3) * 1.3) * veg.treeScale;
      const yaw = rng() * Math.PI * 2;
      const lean = (rng() - 0.5) * 0.07;
      treeMatrices.push(
        Matrix.Compose(
          new Vector3(scale, scale * (0.88 + rng() * 0.38), scale),
          Quaternion.FromEulerAngles(lean, yaw, (rng() - 0.5) * 0.07),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y - 0.12 - slope * 0.35,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      treeSpots.push(p);
      if (rng() < veg.deadTreeChance) {
        treeColors.push(1.55, 1.42, 1.25, 1); // dead standing tree, bleached
      } else {
        const tone = 0.5 + rng() * 0.42; // deeper blue-green, less flat lime
        const yellow = rng();
        treeColors.push(
          tone * (0.8 + yellow * 0.38) * veg.foliageTint[0],
          tone * (0.95 + yellow * 0.15) * veg.foliageTint[1],
          tone * (0.96 - yellow * 0.32) * veg.foliageTint[2],
          1,
        );
      }
    }

    // --- Alpine shrubs: dense in cut pockets and along the ditch line -----
    const shrubMatrices: Matrix[] = [];
    const shrubColors: number[] = [];
    for (let i = 0; i < maxShrubs * 4 && shrubMatrices.length < maxShrubs; i++) {
      const p = rng() < 0.72 ? proposeNearRoad(2.0, 24, 0.66) : proposeUniform();
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 1.9 || info.height > this.baseElevationM + 740) continue;
      const slope = slopeAt(p.wx, p.wz, info.height);
      if (slope > 0.52) continue;
      const sx = (0.34 + rng() * 0.62) * veg.shrubScale;
      shrubMatrices.push(
        Matrix.Compose(
          new Vector3(sx, sx * (0.72 + rng() * 0.5), sx * (0.82 + rng() * 0.36)),
          Quaternion.FromEulerAngles((rng() - 0.5) * 0.2, rng() * Math.PI * 2, 0),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y - 0.08 - slope * 0.22,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      const tone = 0.42 + rng() * 0.42;
      const dry = rng();
      shrubColors.push(
        tone * (0.78 + dry * 0.34) * veg.shrubTint[0],
        tone * (0.96 + dry * 0.1) * veg.shrubTint[1],
        tone * (0.84 - dry * 0.28) * veg.shrubTint[2],
        1,
      );
    }

    // --- Dry grass tufts hugging the road edge (LOD0 only) ----------------
    const tuftMatrices: Matrix[] = [];
    const tuftColors: number[] = [];
    for (let i = 0; i < maxTufts * 3 && tuftMatrices.length < maxTufts; i++) {
      const p = rng() < 0.88 ? proposeNearRoad(1.15, 10, 0.64) : proposeUniform();
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 1.15 || info.height > this.baseElevationM + 760) continue;
      const slope = slopeAt(p.wx, p.wz, info.height);
      if (slope > 0.48) continue;
      const s = 0.55 + rng() * 0.85;
      tuftMatrices.push(
        Matrix.Compose(
          new Vector3(s, s * (0.8 + rng() * 0.75), s),
          Quaternion.FromEulerAngles((rng() - 0.5) * 0.18, rng() * Math.PI * 2, (rng() - 0.5) * 0.18),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y - 0.03 - slope * 0.12,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      // Straw-dry on exposed spurs, greener in damp hollows.
      const damp = clamp01(fbm2D(p.wx * 0.009 - 4.2, p.wz * 0.009 + 9.1, 2) * 1.6 + 0.45);
      const tone = 0.42 + rng() * 0.34;
      tuftColors.push(
        tone * lerp(2.0, 0.95, damp) * veg.tuftTint[0],
        tone * lerp(1.62, 1.25, damp) * veg.tuftTint[1],
        tone * lerp(0.72, 0.8, damp) * veg.tuftTint[2],
        1,
      );
    }

    // --- Boulders: talus at the cut base, debris near edge, big erratics --
    const boulderMatrices: Matrix[] = [];
    const boulderColors: number[] = [];
    const talusCenters: Array<{ wx: number; wz: number }> = [];
    for (let i = 0; i < maxBoulders * 4 && boulderMatrices.length < maxBoulders; i++) {
      const roll = rng();
      let p: { wx: number; wz: number } | null;
      let scale: number;
      if (roll < 0.46) {
        p = proposeNearRoad(2.4, 17, 0.58); // talus apron / fallen debris
        scale = 0.28 + Math.pow(rng(), 1.6) * 1.35;
      } else if (roll < 0.72 && talusCenters.length > 0) {
        const c = talusCenters[Math.floor(rng() * talusCenters.length)];
        p = { wx: c.wx + (rng() - 0.5) * 17, wz: c.wz + (rng() - 0.5) * 17 };
        scale = 0.4 + rng() * 1.5;
      } else {
        p = proposeUniform();
        scale = 0.7 + Math.pow(rng(), 1.4) * 2.5;
        if (p && rng() < 0.5) talusCenters.push(p);
      }
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      // Never encroach on the driving shelf: clearance scales with size.
      if (info.isRoad || info.distToRoadEdgeM < 1.15 + scale * 0.85) continue;
      const bSlope = slopeAt(p.wx, p.wz, info.height);
      if (bSlope > 1.15) continue; // steeper: boulders visibly float downhill
      boulderMatrices.push(
        Matrix.Compose(
          new Vector3(
            scale * (0.78 + rng() * 0.55),
            scale * (0.62 + rng() * 0.5),
            scale * (0.78 + rng() * 0.55),
          ),
          Quaternion.FromEulerAngles(rng() * 0.7, rng() * Math.PI * 2, rng() * 0.7),
          new Vector3(
            p.wx - chunkCenter.x,
            // Embed deeply: downhill ground drops ~slope*scale below the center
            // sample; sink past it so no daylight gap shows under the rock.
            info.height - chunkCenter.y - scale * 0.22 - bSlope * scale * 1.15,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      const tone = 0.52 + rng() * 0.42;
      const warm = rng();
      boulderColors.push(
        tone * (0.92 + warm * 0.2) * this.level.palette.rockTint[0],
        tone * (0.95 + warm * 0.05) * this.level.palette.rockTint[1],
        tone * (1.04 - warm * 0.18) * this.level.palette.rockTint[2],
        1,
      );
    }

    // Strata slabs: elongated flattened rocks embedded in moderate-to-steep
    // valley walls / cut faces, same boulder mesh (zero extra draw calls).
    // Tightly slope-capped and deeply buried so no slab juts into empty air.
    const maxSlabs = Math.round((near ? 24 : 28) * density);
    for (let i = 0; i < maxSlabs * 4 && boulderMatrices.length < maxBoulders + maxSlabs; i++) {
      const p = rng() < 0.55 ? proposeNearRoad(7, 85, 0.5) : proposeUniform();
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 5.5) continue;
      const sSlope = slopeAt(p.wx, p.wz, info.height);
      if (sSlope < 0.55 || sSlope > 1.45) continue;
      const len = 1.6 + Math.pow(rng(), 1.3) * 1.9;
      const tone = 0.5 + rng() * 0.36;
      const warm = rng();
      boulderMatrices.push(
        Matrix.Compose(
          new Vector3(len, 0.32 + rng() * 0.45, len * (0.42 + rng() * 0.28)),
          Quaternion.FromEulerAngles(
            (rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.4,
          ),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y - 0.55 - sSlope * 0.95,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      boulderColors.push(
        tone * (0.94 + warm * 0.18), tone * 0.96, tone * (1.04 - warm * 0.16), 1,
      );
    }

    const prefix = `chunk_x${gridX}_z${gridZ}_lod${lodLevel}`;

    // Thin-instance meshes need bounding info rebuilt from instance matrices,
    // otherwise frustum culling uses the tiny source geometry at chunk origin.
    const finishPropMesh = (mesh: Mesh, colors: number[], castShadow: boolean): void => {
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.metadata = { castShadow, heroRouteDetail: mesh.name };
      if (colors.length > 0) {
        mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4);
      }
      mesh.thinInstanceRefreshBoundingInfo();
      created.push(mesh);
    };

    if (treeMatrices.length > 0) {
      // Vegetation kind (M8): cacti stand alone (no trunk mesh), broadleaf
      // crowns sit lower on the shared trunk, conifers keep the layered
      // pine shelves (and the authored opening canopy on pine levels).
      const kind = veg.kind;
      const isBroadleaf = kind === 'lush-broadleaf' || kind === 'autumn-broadleaf';
      const isCactus = kind === 'cactus-scrub';
      let canopy: Mesh;
      if (isCactus) {
        canopy = cactusMesh(this.scene, `${prefix}_cacti`, seed * 0.001 + 7);
      } else if (isBroadleaf) {
        canopy = broadleafCanopyMesh(this.scene, `${prefix}_broadleaf_canopies`, seed * 0.001 + 7);
      } else if (useOpeningPineCanopy(lodLevel, chunkCenter, this.heightField.getRouteStart())) {
        canopy = new Mesh(`${prefix}_pine_canopies`, this.scene);
        buildOpeningPineCanopy(seed).applyToMesh(canopy, false);
      } else {
        canopy = pineCanopyMesh(this.scene, `${prefix}_pine_canopies`, seed * 0.001 + 7);
      }
      canopy.material = this.materials.pineFoliageMaterial;
      const canopyOffset = Matrix.Translation(0, isCactus ? 0 : isBroadleaf ? 4.35 : 5.15, 0);
      for (const m of treeMatrices) {
        canopy.thinInstanceAdd(canopyOffset.multiply(m));
      }
      finishPropMesh(canopy, treeColors, true);
      if (!isCactus) {
        const trunk = pineTrunkMesh(this.scene, `${prefix}_pine_trunks`, seed * 0.001 + 3);
        trunk.material = this.materials.pineTrunkMaterial;
        const trunkOffset = Matrix.Translation(0, 1.45, 0);
        for (const m of treeMatrices) {
          trunk.thinInstanceAdd(trunkOffset.multiply(m));
        }
        const trunkColors = treeColors.map((c, i) => (i % 4 === 3 ? 1 : 0.82 + c * 0.22));
        finishPropMesh(trunk, trunkColors, false);
      }
    }

    if (shrubMatrices.length > 0) {
      const shrub = shrubMesh(this.scene, `${prefix}_shrubs`, seed * 0.001 + 11);
      shrub.material = this.materials.shrubMaterial;
      for (const m of shrubMatrices) shrub.thinInstanceAdd(m);
      finishPropMesh(shrub, shrubColors, true);
    }

    if (tuftMatrices.length > 0) {
      const tuft = grassTuftMesh(this.scene, `${prefix}_grass_tufts`, seed * 0.001 + 19);
      tuft.material = this.materials.shrubMaterial;
      for (const m of tuftMatrices) tuft.thinInstanceAdd(m);
      finishPropMesh(tuft, tuftColors, false);
    }

    if (boulderMatrices.length > 0) {
      const boulder = displacedRockMesh(this.scene, `${prefix}_boulders`, 1, 1, seed * 0.001 - 7);
      boulder.material = this.materials.boulderMaterial;
      for (const m of boulderMatrices) boulder.thinInstanceAdd(m);
      finishPropMesh(boulder, boulderColors, true);
    }

    return created;
  }
}
