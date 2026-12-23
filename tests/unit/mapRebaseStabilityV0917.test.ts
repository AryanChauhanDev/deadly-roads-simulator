import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/engine/EventBus.ts';
import { BridgesAndTunnelsSystem } from '../../src/world/BridgesAndTunnels.ts';
import { ChunkStreamer } from '../../src/world/ChunkStreamer.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { getLevelById, LEVELS } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { SkyAndDayNightSystem } from '../../src/world/SkyAndDayNightSystem.ts';
import { TacticalHazardsSystem } from '../../src/world/TacticalHazards.ts';
import { TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import { WaterfallsAndMudSystem } from '../../src/world/WaterfallsAndMud.ts';

function mockCanvasForNullEngine(engine: NullEngine): void {
  const ctx = {
    clearRect: () => {},
    fillRect: () => {},
    beginPath: () => {},
    arc: () => {},
    ellipse: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    stroke: () => {},
    fill: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  const proto = Object.getPrototypeOf(engine) as Record<string, unknown>;
  if (typeof proto.createCanvas !== 'function') {
    proto.createCanvas = () => ({ width: 512, height: 512, getContext: () => ctx });
  }
}

function withNullScene(fn: (scene: Scene, engine: NullEngine) => void): void {
  const engine = new NullEngine();
  mockCanvasForNullEngine(engine);
  const scene = new Scene(engine);
  try {
    fn(scene, engine);
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

describe('Map stability across floating-origin rebases', () => {
  it('shifts frozen chunk root AND frozen child meshes + bounding boxes on rebase', () => {
    withNullScene((scene) => {
      const eventBus = new EventBus();
      const origin = new FloatingOriginManager({
        initialOriginOffset: { x: 0, y: 2840, z: 0 },
        rebaseThresholdM: 500,
        eventBus,
      });

      const root = MeshBuilder.CreateBox('chunk_x0_z0_lod0', { size: 10 }, scene);
      root.position.set(120, 15, 240);
      const child = MeshBuilder.CreateBox('chunk_x0_z0_lod0_masonry', { size: 2 }, scene);
      child.parent = root;
      child.position.set(4, 2, -3);

      const rm = root.computeWorldMatrix(true);
      root.getBoundingInfo().update(rm);
      const cm = child.computeWorldMatrix(true);
      child.getBoundingInfo().update(cm);

      root.freezeWorldMatrix();
      child.freezeWorldMatrix();
      origin.registerStaticChunk(root);

      // Simulate 5 consecutive 520 m rebases (2.6 km route travel).
      for (let i = 0; i < 5; i++) {
        origin.forceRebase({ x: 80, y: 35, z: 520 });

        const expectedRoot = new Vector3(120 - 80 * (i + 1), 15 - 35 * (i + 1), 240 - 520 * (i + 1));
        const actualRoot = root.getWorldMatrix().getTranslation();
        expect(Vector3.Distance(actualRoot, expectedRoot)).toBeLessThan(1e-3);
        expect(Vector3.Distance(root.getBoundingInfo().boundingBox.centerWorld, expectedRoot)).toBeLessThan(1e-3);

        const expectedChild = expectedRoot.add(new Vector3(4, 2, -3));
        const actualChild = child.getWorldMatrix().getTranslation();
        expect(Vector3.Distance(actualChild, expectedChild)).toBeLessThan(1e-3);
        expect(Vector3.Distance(child.getBoundingInfo().boundingBox.centerWorld, expectedChild)).toBeLessThan(1e-3);

        // Must stay frozen for runtime performance after rebase.
        expect(root.isWorldMatrixFrozen).toBe(true);
        expect(child.isWorldMatrixFrozen).toBe(true);
      }

      origin.dispose();
    });
  });

  it('keeps streamed ChunkStreamer chunks & children synchronized through rebase', () => {
    withNullScene((scene) => {
      const level = getLevelById('himalayan-pass');
      const graph = new RoadGraphSampler(generateLevelRoadGraph(level));
      const heightField = new MountainHeightField(graph, { terrain: level.terrain });
      const materials = new ProceduralPBRMaterials(scene);
      const eventBus = new EventBus();
      const start = graph.sampleSegment('seg-main-01', 0.02).worldPos;
      const origin = new FloatingOriginManager({
        initialOriginOffset: { ...start },
        rebaseThresholdM: 500,
        eventBus,
      });
      const builder = new TerrainChunkBuilder(scene, heightField, materials, origin, level);
      const streamer = new ChunkStreamer(builder, {
        activePhysicsRadiusM: 200,
        midLodRadiusM: 300,
        vistaRadiusM: 420,
      });

      streamer.preloadAround(start);
      expect(streamer.activeChunkCount).toBeGreaterThan(0);

      // Rebase 540 m forward along the route.
      const shift = { x: 42, y: 55, z: 540 };
      origin.forceRebase(shift);
      streamer.refreshFrozenWorldMatrices();

      for (const chunk of streamer.getLoadedChunks()) {
        const wm = chunk.mesh.getWorldMatrix().getTranslation();
        expect(Vector3.Distance(wm, chunk.mesh.position)).toBeLessThan(1e-3);
        expect(
          Vector3.Distance(chunk.mesh.getBoundingInfo().boundingBox.centerWorld, wm.add(chunk.mesh.getBoundingInfo().boundingBox.center)),
        ).toBeLessThan(0.05);
        for (const child of chunk.childMeshes) {
          if (child.isDisposed()) continue;
          const cwm = child.getWorldMatrix().getTranslation();
          expect(Vector3.Distance(cwm, chunk.mesh.position)).toBeLessThan(1e-3);
        }
      }

      streamer.dispose();
      materials.dispose();
      origin.dispose();
    });
  });

  it('re-syncs bridges/tunnels, waterfalls/mud, and tactical hazards on rebase', () => {
    withNullScene((scene) => {
      const level = getLevelById('himalayan-pass');
      const graph = new RoadGraphSampler(generateLevelRoadGraph(level));
      const heightField = new MountainHeightField(graph, { terrain: level.terrain });
      const start = graph.sampleSegment('seg-main-01', 0.02).worldPos;
      const origin = new FloatingOriginManager({ initialOriginOffset: { ...start } });

      const bridges = new BridgesAndTunnelsSystem();
      bridges.buildForLevel(scene, graph, level.id, origin, heightField);
      const waterMud = new WaterfallsAndMudSystem();
      waterMud.buildForLevel(scene, graph, level.id, origin, heightField);
      const hazards = new TacticalHazardsSystem();
      hazards.buildForLevel(scene, graph, level.id, origin, heightField);

      const delta = { x: 100, y: 40, z: 600 };
      bridges.rebase(delta);
      waterMud.rebase(delta);
      hazards.rebase(delta);

      for (const root of [bridges.getRootNode(), waterMud.getRootNode()]) {
        expect(root).toBeTruthy();
        expect(Vector3.Distance(root!.getWorldMatrix().getTranslation(), new Vector3(-100, -40, -600))).toBeLessThan(1e-3);
      }

      bridges.dispose();
      waterMud.dispose();
      hazards.dispose();
      origin.dispose();
    });
  });

  it('gives distant ridge rings sloped massif geometry instead of vertical cylinder walls', () => {
    withNullScene((scene, engine) => {
      vi.spyOn(engine, 'createRawCubeTexture').mockImplementation(
        () => ({
          isReady: true,
          isCube: true,
          references: 1,
          incrementReferences: () => {},
          decrementReferences: () => {},
          dispose: () => {},
        }) as unknown as ReturnType<NullEngine['createRawCubeTexture']>,
      );
      const sky = new SkyAndDayNightSystem(scene, 'Medium');
      for (const name of ['distant-ridge-0', 'distant-ridge-1']) {
        const mesh = scene.getMeshByName(name)!;
        const pos = mesh.getVerticesData('position')!;
        // First column: vertex 0 is base tier (-460), vertex 3 is summit tier.
        const baseR = Math.hypot(pos[0], pos[2]);
        const peakR = Math.hypot(pos[9], pos[11]);
        expect(baseR, `${name} base foothills must slope inward`).toBeLessThan(peakR * 0.9);
      }
      sky.dispose();
    });
  });

  it('preserves active level palette colors when wetness changes', () => {
    withNullScene((scene) => {
      const pbr = new ProceduralPBRMaterials(scene);
      const autumn = getLevelById('autumn-forest');
      pbr.applyLevelPalette(autumn.palette);
      const dryR = pbr.pineFoliageMaterial.albedoColor.r;
      const dryG = pbr.pineFoliageMaterial.albedoColor.g;
      const dryB = pbr.pineFoliageMaterial.albedoColor.b;

      pbr.setWetness(0.5);
      // Darkening must preserve the exact RGB hue ratio from the autumn palette.
      const ratioR = pbr.pineFoliageMaterial.albedoColor.r / dryR;
      const ratioG = pbr.pineFoliageMaterial.albedoColor.g / dryG;
      const ratioB = pbr.pineFoliageMaterial.albedoColor.b / dryB;
      expect(ratioR).toBeCloseTo(ratioG, 4);
      expect(ratioG).toBeCloseTo(ratioB, 4);
      expect(ratioR).toBeLessThan(1.0);
      pbr.dispose();
    });
  });

  it('smoothly blends cliffSide, corridor switchbacks, and segment bisectors across all 12 levels (X and Z)', () => {
    for (const level of LEVELS) {
      const raw = generateLevelRoadGraph(level);
      const graph = new RoadGraphSampler(raw);
      const hf = new MountainHeightField(graph, { terrain: level.terrain });

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const n of raw.nodes) {
        minX = Math.min(minX, n.position.x);
        maxX = Math.max(maxX, n.position.x);
        minZ = Math.min(minZ, n.position.z);
        maxZ = Math.max(maxZ, n.position.z);
      }
      for (const s of raw.segments) {
        for (const p of s.controlPoints) {
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minZ = Math.min(minZ, p.z);
          maxZ = Math.max(maxZ, p.z);
        }
      }
      const xStart = Math.floor(minX - 260);
      const xEnd = Math.ceil(maxX + 260);
      const zStart = Math.floor(minZ);
      const zEnd = Math.ceil(maxZ);

      let worstStep = 0;
      let worstAt = { axis: 'X', x: 0, z: 0 };
      for (let z = zStart; z <= zEnd; z += 40) {
        let prev = hf.sampleGroundHeight(xStart, z);
        for (let x = xStart + 4; x <= xEnd; x += 4) {
          const h = hf.sampleGroundHeight(x, z);
          const step = Math.abs(h - prev);
          if (step > worstStep) {
            worstStep = step;
            worstAt = { axis: 'X', x, z };
          }
          prev = h;
        }
      }
      for (let x = xStart; x <= xEnd; x += 40) {
        let prev = hf.sampleGroundHeight(x, zStart);
        for (let z = zStart + 4; z <= zEnd; z += 4) {
          const h = hf.sampleGroundHeight(x, z);
          const step = Math.abs(h - prev);
          if (step > worstStep) {
            worstStep = step;
            worstAt = { axis: 'Z', x, z };
          }
          prev = h;
        }
      }
      // Eliminates the old 408 m altBand, 179 m cliffSide, 141 m asymmetric
      // bisector, and 89 m switchback corridor saw-tooth discontinuities.
      const limit = level.id === 'himalayan-pass' ? 75 : 118;
      expect(
        worstStep,
        `${level.id} worst 4m ${worstAt.axis}-step at (${worstAt.x}, ${worstAt.z})`,
      ).toBeLessThan(limit);
    }
  }, 30000);

  it('re-applies active wetness when switching level palettes', () => {
    withNullScene((scene) => {
      const pbr = new ProceduralPBRMaterials(scene);
      pbr.setWetness(0.6);
      const autumn = getLevelById('autumn-forest');
      pbr.applyLevelPalette(autumn.palette);
      const wetR = pbr.pineFoliageMaterial.albedoColor.r;

      pbr.setWetness(0);
      const dryR = pbr.pineFoliageMaterial.albedoColor.r;
      expect(wetR).toBeCloseTo(dryR * (1 - 0.6 * 0.2), 4);
      pbr.dispose();
    });
  });

  it('cancels stale queued requestAround timer when preloadAround runs', () => {
    vi.useFakeTimers();
    try {
      const buildChunk = vi.fn((gx: number, gz: number, lod: 0 | 1 | 2) => ({
        spec: { chunkId: `c_${gx}_${gz}`, gridX: gx, gridZ: gz, sizeM: 256, lodLevel: lod, boundsMin: { x: 0, y: 0, z: 0 }, boundsMax: { x: 0, y: 0, z: 0 } },
        worldCenter: { x: (gx + 0.5) * 256, y: 0, z: (gz + 0.5) * 256 },
        vertexCount: 1,
        mesh: { isDisposed: () => false, computeWorldMatrix: () => null, freezeWorldMatrix: () => {}, isPickable: true },
        childMeshes: [],
        dispose: () => {},
      }));
      const streamer = new ChunkStreamer({ buildChunk } as unknown as TerrainChunkBuilder, {
        activePhysicsRadiusM: 120,
        midLodRadiusM: 160,
        vistaRadiusM: 200,
      });
      streamer.requestAround({ x: 0, y: 0, z: 0 });
      streamer.preloadAround({ x: 2000, y: 0, z: 2000 });
      const countAfterPreload = buildChunk.mock.calls.length;
      vi.runAllTimers();
      expect(buildChunk.mock.calls.length).toBe(countAfterPreload);
      streamer.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds visual-only outward-facing perimeter skirts to terrain chunks to close LOD cracks', () => {
    withNullScene((scene) => {
      const level = getLevelById('himalayan-pass');
      const graph = new RoadGraphSampler(generateLevelRoadGraph(level));
      const hf = new MountainHeightField(graph, { terrain: level.terrain });
      const materials = new ProceduralPBRMaterials(scene);
      const start = graph.sampleSegment('seg-main-02', 0.48).worldPos;
      const origin = new FloatingOriginManager({ initialOriginOffset: { ...start } });
      const builder = new TerrainChunkBuilder(scene, hf, materials, origin, level);

      for (const lod of [0, 1, 2] as const) {
        const chunk = builder.buildChunk(0, 6, lod, 0.5);
        const skirt = chunk.childMeshes.find((m) => m.name.endsWith('_skirt'));
        expect(skirt, `LOD ${lod} must have perimeter skirt`).toBeTruthy();
        expect(skirt!.isPickable).toBe(false);

        const pos = skirt!.getVerticesData('position')!;
        const idx = skirt!.getIndices()!;
        const nrm = skirt!.getVerticesData('normal')!;
        expect(idx.length).toBeGreaterThan(0);

        // Verify top-face winding matches skirt outward normal direction via (p2-p0)x(p1-p0).
        for (let t = 0; t < idx.length; t += 3) {
          const i0 = idx[t] * 3;
          const i1 = idx[t + 1] * 3;
          const i2 = idx[t + 2] * 3;
          const e1 = new Vector3(pos[i1] - pos[i0], pos[i1 + 1] - pos[i0 + 1], pos[i1 + 2] - pos[i0 + 2]);
          const e2 = new Vector3(pos[i2] - pos[i0], pos[i2 + 1] - pos[i0 + 1], pos[i2 + 2] - pos[i0 + 2]);
          const triNorm = Vector3.Cross(e2, e1);
          const expected = new Vector3(nrm[i0], nrm[i0 + 1], nrm[i0 + 2]);
          // Check horizontal outward alignment matches terrain top-face convention.
          expect(triNorm.x * expected.x + triNorm.z * expected.z).toBeGreaterThanOrEqual(0);
        }
        chunk.dispose();
      }

      materials.dispose();
      origin.dispose();
    });
  });

  it('attenuates distant ridge circumferential slope toward valley base', () => {
    withNullScene((scene, engine) => {
      vi.spyOn(engine, 'createRawCubeTexture').mockImplementation(
        () => ({
          isReady: true,
          isCube: true,
          references: 1,
          incrementReferences: () => {},
          decrementReferences: () => {},
          dispose: () => {},
        }) as unknown as ReturnType<NullEngine['createRawCubeTexture']>,
      );
      const sky = new SkyAndDayNightSystem(scene, 'Medium');
      const mesh = scene.getMeshByName('distant-ridge-0')!;
      const nrm = mesh.getVerticesData('normal')!;
      let diffCount = 0;
      for (let i = 0; i < 360; i++) {
        const baseIdx = i * 4 * 3;
        const topIdx = (i * 4 + 3) * 3;
        const dot = nrm[baseIdx] * nrm[topIdx] + nrm[baseIdx + 1] * nrm[topIdx + 1] + nrm[baseIdx + 2] * nrm[topIdx + 2];
        if (dot < 0.999) diffCount++;
      }
      expect(diffCount).toBeGreaterThan(200);
      sky.dispose();
    });
  });
});
