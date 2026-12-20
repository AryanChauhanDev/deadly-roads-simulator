import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import {
  GRAPHICS_PRESETS,
  type GraphicsPreset,
  type LevelId,
} from '../../src/schemas/index.ts';
import {
  BridgesAndTunnelsSystem,
  MAX_WHEEL_CURB_HEIGHT_M,
  MIN_STRUCTURE_CLEARANCE_M,
  createRockCutTunnel,
  createTimberBridge,
} from '../../src/world/BridgesAndTunnels.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import {
  broadleafCanopyMesh,
  pineCanopyMesh,
  shrubMesh,
} from '../../src/world/HeroRouteDetail.ts';
import { getLevelById } from '../../src/world/LevelCatalog.ts';
import { buildLevelProps } from '../../src/world/LevelProps.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { buildOpeningPineCanopy } from '../../src/world/OpeningPineCanopy.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import {
  SNOWFALL_PRESET_BUDGETS,
  SnowfallSystem,
  shouldEnableSnowfall,
} from '../../src/world/SnowfallSystem.ts';
import { WaterfallsAndMudSystem } from '../../src/world/WaterfallsAndMud.ts';

function withNullScene<T>(fn: (scene: Scene) => T): T {
  const engine = new NullEngine();
  engine.getCaps().instancedArrays = true;
  const scene = new Scene(engine);
  try {
    return fn(scene);
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

function buildSamplerForLevel(levelId: LevelId): {
  sampler: RoadGraphSampler;
  origin: FloatingOriginManager;
  heightField: MountainHeightField;
} {
  const level = getLevelById(levelId);
  const graph = generateLevelRoadGraph(level);
  const sampler = new RoadGraphSampler(graph);
  const heightField = new MountainHeightField(sampler, { terrain: level.terrain });
  const origin = new FloatingOriginManager({
    initialOriginOffset: { x: 0, y: level.route.baseElevationM, z: 0 },
  });
  return { sampler, origin, heightField };
}

describe('M11 SnowfallSystem', () => {
  it('scales flake budgets monotonically across graphics presets Low..Cinematic', () => {
    withNullScene((scene) => {
      const snow = new SnowfallSystem(scene, { initialPreset: 'Low', enabled: true });
      try {
        const budgets: number[] = [];
        for (const preset of GRAPHICS_PRESETS) {
          snow.update(0.016, { x: 10, y: 5, z: 20 }, 0.85, { x: 2.5, y: 0, z: -1.0 }, preset);
          const budget = snow.getActiveFlakeBudget();
          expect(budget).toBeGreaterThan(0);
          expect(budget).toBeLessThanOrEqual(SNOWFALL_PRESET_BUDGETS[preset]);
          budgets.push(budget);
        }
        for (let i = 1; i < budgets.length; i++) {
          expect(budgets[i]).toBeGreaterThan(budgets[i - 1]);
        }
      } finally {
        snow.dispose();
      }
    });
  });

  it.each<[GraphicsPreset, number, number]>([
    ['Low', 0, 0],
    ['Medium', 0.25, 0.9],
    ['High', 0.5, 1.0],
    ['Cinematic', 0.2, 0.8],
  ])('responds to intensity changes on %s (%f -> %f)', (preset, lowI, highI) => {
    withNullScene((scene) => {
      const snow = new SnowfallSystem(scene, { initialPreset: preset, enabled: true });
      try {
        snow.update(0.016, { x: 0, y: 0, z: 0 }, lowI, { x: 1, y: 0, z: 0 }, preset);
        const lowBudget = snow.getActiveFlakeBudget();
        snow.update(0.016, { x: 0, y: 0, z: 0 }, highI, { x: 1, y: 0, z: 0 }, preset);
        const highBudget = snow.getActiveFlakeBudget();
        if (lowI === 0 && highI === 0) {
          expect(lowBudget).toBe(0);
          expect(highBudget).toBe(0);
        } else {
          expect(highBudget).toBeGreaterThan(lowBudget);
        }
      } finally {
        snow.dispose();
      }
    });
  });

  it('responds to wind vector, camera anchoring, enabled gating, rebase, and safe NullEngine dispose', () => {
    withNullScene((scene) => {
      const snow = new SnowfallSystem(scene, { initialPreset: 'High', enabled: true });
      snow.update(0.016, { x: 100, y: 20, z: -40 }, 0.8, { x: 6.0, y: 0, z: -3.0 }, 'High');
      const driftRight = snow.getDriftVelocity();
      expect(driftRight.x).toBeGreaterThan(3.5);
      expect(driftRight.z).toBeLessThan(-1.5);
      expect(driftRight.y).toBeLessThan(-1.0);

      // Emitter anchors upwind of the camera so snow blows into view
      const emitterBefore = snow.getEmitterPosition();
      expect(emitterBefore.x).toBeLessThan(100);
      expect(emitterBefore.z).toBeGreaterThan(-40);
      expect(emitterBefore.y).toBeGreaterThan(20);

      // Rebase shifts local emitter by -delta
      snow.rebase({ x: 50, y: 10, z: -20 });
      const emitterAfter = snow.getEmitterPosition();
      expect(emitterAfter.x).toBeCloseTo(emitterBefore.x - 50, 4);
      expect(emitterAfter.y).toBeCloseTo(emitterBefore.y - 10, 4);
      expect(emitterAfter.z).toBeCloseTo(emitterBefore.z + 20, 4);

      // Disabling zeroes active flake budget; re-enabling restores it
      snow.setEnabled(false);
      expect(snow.getActiveFlakeBudget()).toBe(0);
      expect(snow.isEnabled()).toBe(false);
      snow.setEnabled(true);
      expect(snow.getActiveFlakeBudget()).toBeGreaterThan(0);

      // Idempotent dispose under NullEngine
      snow.dispose();
      snow.dispose();
      expect(snow.getActiveFlakeBudget()).toBe(0);
      expect(snow.isEnabled()).toBe(false);
    });
  });

  it('detects snow-enabled levels accurately', () => {
    expect(shouldEnableSnowfall(getLevelById('snow-summit'))).toBe(true);
    expect(shouldEnableSnowfall(getLevelById('himalayan-pass'))).toBe(false);
    expect(shouldEnableSnowfall(getLevelById('desert-canyon'))).toBe(false);
    expect(shouldEnableSnowfall({ id: 'himalayan-pass', season: 'winter', precipitation: 'none' })).toBe(true);
  });
});

describe('M11 BridgesAndTunnelsSystem', () => {
  it.each<LevelId>([
    'himalayan-pass',
    'border-checkpoint',
    'snow-summit',
    'monsoon-valley',
    'desert-canyon',
    'autumn-forest',
    'night-ridge',
  ])('builds valid bridges and rock-cut tunnels with >= 5.2 m clearance and zero cliff guardrails on %s', (levelId) => {
    withNullScene((scene) => {
      const { sampler, origin, heightField } = buildSamplerForLevel(levelId);
      const sys = new BridgesAndTunnelsSystem();
      try {
        const structures = sys.buildForLevel(scene, sampler, levelId, origin, heightField);
        expect(structures.length).toBeGreaterThanOrEqual(2);
        expect(structures.some((s) => s.type === 'timber_bridge')).toBe(true);
        expect(structures.some((s) => s.type === 'rock_cut_tunnel')).toBe(true);

        for (const s of structures) {
          expect(Number.isFinite(s.worldPos.x)).toBe(true);
          expect(Number.isFinite(s.worldPos.y)).toBe(true);
          expect(Number.isFinite(s.worldPos.z)).toBe(true);
          expect(s.clearanceHeightM).toBeGreaterThanOrEqual(MIN_STRUCTURE_CLEARANCE_M);
          expect(s.hasCliffGuardrail).toBe(false);
          expect(s.openGorgeSide).toBe(true);
          expect(s.maxEdgeCurbHeightM).toBeLessThanOrEqual(MAX_WHEEL_CURB_HEIGHT_M);
          expect(s.lengthM).toBeGreaterThan(10);
          expect(s.widthM).toBeGreaterThanOrEqual(4.2);
        }

        // Verify all generated meshes are visual-only (non-pickable) and low draw-call
        const root = sys.getRootNode();
        expect(root).not.toBeNull();
        const childMeshes = root!.getChildMeshes();
        expect(childMeshes.length).toBeGreaterThan(0);
        expect(childMeshes.length).toBeLessThanOrEqual(14);
        for (const mesh of childMeshes) {
          expect(mesh.isPickable).toBe(false);
        }
      } finally {
        sys.dispose();
        origin.dispose();
      }
    });
  });

  it('handles floating-origin rebase delta without corrupting world coordinates and disposes cleanly', () => {
    withNullScene((scene) => {
      const { sampler, origin } = buildSamplerForLevel('himalayan-pass');
      const sys = new BridgesAndTunnelsSystem();
      sys.buildForLevel(scene, sampler, 'himalayan-pass', origin);

      const beforeWorld = sys.getStructures();
      const root = sys.getRootNode()!;
      const beforePos = root.position.clone();

      sys.rebase({ x: 320, y: 15, z: -480 });
      expect(root.position.x).toBeCloseTo(beforePos.x - 320, 4);
      expect(root.position.y).toBeCloseTo(beforePos.y - 15, 4);
      expect(root.position.z).toBeCloseTo(beforePos.z + 480, 4);

      // World positions remain invariant after local origin rebase
      const afterWorld = sys.getStructures();
      expect(afterWorld).toEqual(beforeWorld);

      sys.dispose();
      expect(sys.getStructures()).toEqual([]);
      expect(sys.getRootNode()).toBeNull();
      // Idempotent second dispose
      sys.dispose();
      origin.dispose();
    });
  });

  it('supports standalone createTimberBridge and createRockCutTunnel builders', () => {
    withNullScene((scene) => {
      const { sampler, origin } = buildSamplerForLevel('border-checkpoint');
      const bridge = createTimberBridge(scene, sampler, {
        id: 'test-bridge',
        name: 'Test Bailey Bridge',
        segmentId: 'seg-main-01',
        sStart: 0.4,
        sEnd: 0.44,
        originOffset: origin.getOriginOffset(),
      });
      const tunnel = createRockCutTunnel(scene, sampler, {
        id: 'test-tunnel',
        name: 'Test Cut Gallery',
        segmentId: 'seg-main-01',
        sStart: 0.52,
        sEnd: 0.58,
        originOffset: origin.getOriginOffset(),
        clearanceHeightM: 4.0, // Should clamp up to >= 5.6 m for coach/crane safety!
      });
      try {
        expect(bridge.info.type).toBe('timber_bridge');
        expect(bridge.info.hasCliffGuardrail).toBe(false);
        expect(bridge.info.maxEdgeCurbHeightM).toBeLessThanOrEqual(MAX_WHEEL_CURB_HEIGHT_M);
        expect(bridge.meshes.length).toBeLessThanOrEqual(3);

        expect(tunnel.info.type).toBe('rock_cut_tunnel');
        expect(tunnel.info.clearanceHeightM).toBeGreaterThanOrEqual(MIN_STRUCTURE_CLEARANCE_M);
        expect(tunnel.info.openGorgeSide).toBe(true);
        expect(tunnel.info.hasCliffGuardrail).toBe(false);
        expect(tunnel.meshes.length).toBeLessThanOrEqual(2);
      } finally {
        bridge.dispose();
        tunnel.dispose();
        origin.dispose();
      }
    });
  });
});

describe('M11 WaterfallsAndMudSystem', () => {
  it.each<[LevelId, number, number]>([
    ['monsoon-valley', 5, 4],
    ['himalayan-pass', 3, 3],
    ['snow-summit', 0, 3],
    ['desert-canyon', 0, 1],
  ])('builds expected waterfalls and mud/snow rut zones on %s', (levelId, minWaterfalls, minMudZones) => {
    withNullScene((scene) => {
      const { sampler, origin, heightField } = buildSamplerForLevel(levelId);
      const sys = new WaterfallsAndMudSystem();
      try {
        const features = sys.buildForLevel(scene, sampler, levelId, origin, heightField);
        const waterfalls = sys.getWaterfalls();
        const mudZones = sys.getMudZones();

        expect(waterfalls.length).toBeGreaterThanOrEqual(minWaterfalls);
        expect(mudZones.length).toBeGreaterThanOrEqual(minMudZones);
        expect(features.length).toBe(waterfalls.length + mudZones.length);

        // Animate under NullEngine without crashing
        const phase0 = sys.getAnimationPhase();
        sys.update(0.05);
        sys.update(0.05);
        const phase1 = sys.getAnimationPhase();
        expect(phase1.animTimeS).toBeGreaterThan(phase0.animTimeS);
        expect(phase1.uvScrollV).not.toBe(phase0.uvScrollV);

        // Inside each mud/rut zone returns inMud=true, depthM>0, dragMultiplier>1
        for (const zone of mudZones) {
          const hit = sys.getMudDragAt(zone.worldPos);
          expect(hit.inMud).toBe(true);
          expect(hit.depthM).toBeGreaterThan(0.05);
          expect(hit.dragMultiplier).toBeGreaterThan(1.1);

          // Outside laterally (25 m off-road) returns clean dry baseline
          const offRoad = {
            x: zone.worldPos.x + zone.right.x * 25,
            y: zone.worldPos.y,
            z: zone.worldPos.z + zone.right.z * 25,
          };
          expect(sys.getMudDragAt(offRoad)).toMatchObject({
            inMud: false,
            depthM: 0,
            dragMultiplier: 1.0,
          });

          // Stacked switchback elevation guard (+15 m above zone) does not false-trigger
          const above = {
            x: zone.worldPos.x,
            y: zone.worldPos.y + 15,
            z: zone.worldPos.z,
          };
          expect(sys.getMudDragAt(above).inMud).toBe(false);
        }
      } finally {
        sys.dispose();
        origin.dispose();
      }
    });
  });

  it('rebases local root cleanly while keeping getMudDragAt world-coordinate invariant, then disposes', () => {
    withNullScene((scene) => {
      const { sampler, origin } = buildSamplerForLevel('monsoon-valley');
      const sys = new WaterfallsAndMudSystem();
      sys.buildForLevel(scene, sampler, 'monsoon-valley', origin);

      const zone = sys.getMudZones()[0];
      expect(zone).toBeDefined();
      const root = sys.getRootNode()!;
      const beforePos = root.position.clone();

      sys.rebase({ x: -180, y: 40, z: 510 });
      expect(root.position.x).toBeCloseTo(beforePos.x + 180, 4);
      expect(root.position.y).toBeCloseTo(beforePos.y - 40, 4);
      expect(root.position.z).toBeCloseTo(beforePos.z - 510, 4);

      // World-coordinate drag query still detects the mud patch accurately
      const hitAfterRebase = sys.getMudDragAt(zone.worldPos);
      expect(hitAfterRebase.inMud).toBe(true);
      expect(hitAfterRebase.dragMultiplier).toBeGreaterThan(1.2);

      sys.dispose();
      expect(sys.getFeatures()).toEqual([]);
      expect(sys.getMudDragAt(zone.worldPos).inMud).toBe(false);
      sys.dispose();
      origin.dispose();
    });
  });
});

describe('M11 upgraded foliage & props realism', () => {
  it('builds multi-tier drooping deodar pine canopies, layered alpine scrub, and multi-lobe broadleaf crowns', () => {
    withNullScene((scene) => {
      const pine = pineCanopyMesh(scene, 'm11-test-pine', 42);
      const scrub = shrubMesh(scene, 'm11-test-scrub', 17);
      const broadleaf = broadleafCanopyMesh(scene, 'm11-test-broadleaf', 29);

      // Upgraded 6-tier deodar pine has rich bough shelves & drooping skirts within a single mesh
      expect(pine.getTotalIndices() / 3).toBeGreaterThan(300);
      const pinePos = pine.getVerticesData(VertexBuffer.PositionKind)!;
      const pineNorm = pine.getVerticesData(VertexBuffer.NormalKind)!;
      const pineCol = pine.getVerticesData(VertexBuffer.ColorKind)!;
      expect(Array.from(pineNorm).every(Number.isFinite)).toBe(true);
      expect(pineCol.length).toBe((pinePos.length / 3) * 4);

      let pineMinY = Infinity;
      let pineMaxY = -Infinity;
      let pineMaxR = 0;
      for (let i = 0; i < pinePos.length; i += 3) {
        pineMinY = Math.min(pineMinY, pinePos[i + 1]);
        pineMaxY = Math.max(pineMaxY, pinePos[i + 1]);
        pineMaxR = Math.max(pineMaxR, Math.hypot(pinePos[i], pinePos[i + 2]));
      }
      expect(pineMinY).toBeLessThan(-2.5);
      expect(pineMaxY).toBeGreaterThan(3.0);
      expect(pineMaxR).toBeGreaterThan(2.3);

      // Upgraded layered alpine scrub has buried root anchor & asymmetric tiered crown
      const scrubPos = scrub.getVerticesData(VertexBuffer.PositionKind)!;
      const scrubNorm = scrub.getVerticesData(VertexBuffer.NormalKind)!;
      expect(Array.from(scrubNorm).every(Number.isFinite)).toBe(true);
      expect(scrub.getTotalIndices() / 3).toBeGreaterThanOrEqual(48);
      let scrubMinY = Infinity;
      let scrubMaxY = -Infinity;
      for (let i = 0; i < scrubPos.length; i += 3) {
        scrubMinY = Math.min(scrubMinY, scrubPos[i + 1]);
        scrubMaxY = Math.max(scrubMaxY, scrubPos[i + 1]);
      }
      expect(scrubMinY).toBeLessThanOrEqual(-0.15);
      expect(scrubMaxY).toBeGreaterThan(0.85);

      // Upgraded multi-cluster broadleaf canopy
      const broadNorm = broadleaf.getVerticesData(VertexBuffer.NormalKind)!;
      expect(Array.from(broadNorm).every(Number.isFinite)).toBe(true);
      expect(broadleaf.getTotalIndices() / 3).toBeGreaterThanOrEqual(100);

      // Opening pine canopy keeps exact 74-vertex / 144-triangle closed manifold
      const opening = buildOpeningPineCanopy(77);
      expect(opening.positions!.length / 3).toBe(74);
      expect(opening.indices!.length / 3).toBe(144);

      pine.dispose();
      scrub.dispose();
      broadleaf.dispose();
    });
  });

  it('builds upgraded level props cleanly for himalayan, snow, border, and desert levels', () => {
    withNullScene((scene) => {
      const mat = new PBRMaterial('test-prop-mat', scene);
      const fakeMaterials = { boulderMaterial: mat } as ProceduralPBRMaterials;

      for (const levelId of ['himalayan-pass', 'snow-summit', 'border-checkpoint', 'desert-canyon'] as const) {
        const level = getLevelById(levelId);
        const { sampler, origin, heightField } = buildSamplerForLevel(levelId);
        const built = buildLevelProps(scene, level, sampler, heightField, fakeMaterials, origin);
        expect(built.instanceCount).toBeGreaterThan(0);
        expect(built.meshes.length).toBeGreaterThan(0);
        expect(built.meshes.length).toBeLessThanOrEqual(4);
        built.dispose();
        origin.dispose();
      }
    });
  });
});
