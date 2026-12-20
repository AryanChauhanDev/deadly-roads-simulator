import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import {
  COMBO_BANK_DELAY_S,
  DrivingFunDirector,
  MAX_WINCH_PULL_S,
  WINCH_COOLDOWN_S,
} from '../../src/game/DrivingFunDirector.ts';
import { LEVELS, getLevelById } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import {
  LEVEL_TACTICAL_HAZARDS,
  TacticalHazardsSystem,
  type TacticalHazardQueryResult,
} from '../../src/world/TacticalHazards.ts';
import { innerSideSign } from '../../src/world/HeroRouteDetail.ts';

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

describe('v0.9.9 Hardcore Reference-Game Map Set-Pieces', () => {
  it('hardens all 12 levels to difficulty >= 4 with >= 8 extreme passes and >= 50 tactical hazards', () => {
    expect(LEVELS).toHaveLength(12);
    const extremeCount = LEVELS.filter((l) => l.difficulty === 5).length;
    expect(extremeCount).toBeGreaterThanOrEqual(8);

    let totalHazards = 0;
    for (const level of LEVELS) {
      expect(level.difficulty).toBeGreaterThanOrEqual(4);
      const list = LEVEL_TACTICAL_HAZARDS[level.id];
      expect(list.length, level.id).toBeGreaterThanOrEqual(4);
      totalHazards += list.length;
    }
    expect(totalHazards).toBeGreaterThanOrEqual(50);
  });

  it('builds thin-instanced hazards & winch anchors across all 12 maps with zero guardrails and clean rebase/dispose', () => {
    withNullScene((scene) => {
      for (const level of LEVELS) {
        const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));
        const heightField = new MountainHeightField(sampler, { terrain: level.terrain });
        const origin = new FloatingOriginManager({
          initialOriginOffset: { x: 0, y: level.route.baseElevationM, z: 0 },
        });
        const sys = new TacticalHazardsSystem();
        try {
          const built = sys.buildForLevel(scene, sampler, level.id, origin, heightField);
          expect(built.length).toBeGreaterThanOrEqual(4);
          expect(sys.getWinchAnchors().length).toBeGreaterThanOrEqual(built.length * 2);
          for (const h of built) {
            expect(h.hasCliffGuardrail).toBe(false);
            expect(Number.isFinite(h.worldPos.x)).toBe(true);
            expect(Number.isFinite(h.worldPos.y)).toBe(true);
          }
          // Rebase & idempotent dispose
          sys.rebase({ x: 100, y: 12, z: -80 });
          sys.dispose();
          sys.dispose();
          expect(sys.getHazards()).toEqual([]);
        } finally {
          origin.dispose();
        }
      }
    });
  });

  it('produces physically distinct clean-line vs hazard responses for all 5 archetypes', () => {
    withNullScene((scene) => {
      // 1. black_ice_sheet on snow-summit: low friction improved by AWD + Diff-Lock
      const snowLevel = getLevelById('snow-summit');
      const snowSampler = new RoadGraphSampler(generateLevelRoadGraph(snowLevel));
      const snowOrigin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: snowLevel.route.baseElevationM, z: 0 } });
      const snowSys = new TacticalHazardsSystem();
      snowSys.buildForLevel(scene, snowSampler, 'snow-summit', snowOrigin);
      const iceHz = snowSys.getHazards().find((h) => h.kind === 'black_ice_sheet')!;
      const ice2wd = snowSys.queryAt(iceHz.worldPos, 0, { awd: false, diffLock: false, lowRange: false });
      const iceAwdLock = snowSys.queryAt(iceHz.worldPos, 0, { awd: true, diffLock: true, lowRange: true });
      expect(ice2wd.active).toBe(true);
      expect(ice2wd.frictionMultiplier).toBeLessThan(0.5);
      expect(iceAwdLock.frictionMultiplier).toBeGreaterThan(ice2wd.frictionMultiplier);
      snowSys.dispose();
      snowOrigin.dispose();

      // 2. corduroy_mud_trap on siberia-mud-bog: inner timber logs beat outer mire
      const sibLevel = getLevelById('siberia-mud-bog');
      const sibSampler = new RoadGraphSampler(generateLevelRoadGraph(sibLevel));
      const sibOrigin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: sibLevel.route.baseElevationM, z: 0 } });
      const sibSys = new TacticalHazardsSystem();
      sibSys.buildForLevel(scene, sibSampler, 'siberia-mud-bog', sibOrigin);
      const mudHz = sibSys.getHazards().find((h) => h.kind === 'corduroy_mud_trap')!;
      const innerSign = innerSideSign(mudHz.cliffSide) || -1;
      const onLogs = sibSys.queryAt(mudHz.worldPos, innerSign * (mudHz.widthM * 0.25));
      const inMire = sibSys.queryAt(mudHz.worldPos, -innerSign * (mudHz.widthM * 0.2));
      expect(onLogs.inCleanLine).toBe(true);
      expect(inMire.inCleanLine).toBe(false);
      expect(onLogs.equivalentFluidDepthM).toBeLessThan(inMire.equivalentFluidDepthM);
      expect(onLogs.frictionMultiplier).toBeGreaterThan(inMire.frictionMultiplier);

      // 3. cliff_washout_pinch: outer lip drops grip & pulls toward abyss
      const washHz = sibSys.getHazards().find((h) => h.kind === 'cliff_washout_pinch')!;
      const wInner = innerSideSign(washHz.cliffSide) || -1;
      const outerHit = sibSys.queryAt(washHz.worldPos, -wInner * (washHz.widthM * 0.3));
      const safeHit = sibSys.queryAt(washHz.worldPos, wInner * (washHz.widthM * 0.25));
      expect(outerHit.inCleanLine).toBe(false);
      expect(Math.abs(outerHit.lateralGustMps)).toBeGreaterThan(5);
      expect(safeHit.inCleanLine).toBe(true);
      expect(safeHit.lateralGustMps).toBe(0);

      // 4. boulder_chicane: clean channel vs rock encroachment
      const bcHz = sibSys.getHazards().find((h) => h.kind === 'boulder_chicane')!;
      const bcInner = innerSideSign(bcHz.cliffSide) || -1;
      const bcMidPos = {
        x: bcHz.worldPos.x - bcHz.tangent.x * (bcHz.lengthM * 0.25),
        y: bcHz.worldPos.y,
        z: bcHz.worldPos.z - bcHz.tangent.z * (bcHz.lengthM * 0.25),
      };
      const hitRock = sibSys.queryAt(bcMidPos, bcInner * (bcHz.widthM * 0.3));
      const hitClean = sibSys.queryAt(bcMidPos, -bcInner * 0.3);
      expect(hitRock.inCleanLine).toBe(false);
      expect(hitRock.surfaceOverride).toBe('rock');
      expect(hitClean.inCleanLine).toBe(true);
      sibSys.dispose();
      sibOrigin.dispose();

      // 5. ridge_gale_saddle on sach-pass: dynamic crosswind gust
      const sachLevel = getLevelById('sach-pass');
      const sachSampler = new RoadGraphSampler(generateLevelRoadGraph(sachLevel));
      const sachOrigin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: sachLevel.route.baseElevationM, z: 0 } });
      const sachSys = new TacticalHazardsSystem();
      sachSys.buildForLevel(scene, sachSampler, 'sach-pass', sachOrigin);
      const galeHz = sachSys.getHazards().find((h) => h.kind === 'ridge_gale_saddle')!;
      const gale = sachSys.queryAt(galeHz.worldPos, 0);
      expect(gale.active).toBe(true);
      expect(Math.abs(gale.lateralGustMps)).toBeGreaterThan(14);
      sachSys.dispose();
      sachOrigin.dispose();
    });
  });
});

describe('v0.9.9 DrivingFunDirector — Quick-Winch & Skill Chain', () => {
  const dryHazard: TacticalHazardQueryResult = {
    active: false,
    hazardId: null,
    kind: null,
    name: null,
    advisory: null,
    inCleanLine: true,
    frictionMultiplier: 1,
    equivalentFluidDepthM: 0,
    lateralGustMps: 0,
    rumbleAmp: 0,
    surfaceOverride: null,
  };

  it('engages Quick-Winch toward an anchor ahead, computes pull vector, expires and cools down', () => {
    const dir = new DrivingFunDirector(null);
    const anchor = {
      id: 'a1',
      hazardId: 'hz1',
      label: 'Anchor 1',
      worldPos: { x: 0, y: 100, z: 18 },
      side: 'left' as const,
    };
    const baseInput = {
      dt: 0.1,
      playerWorldPos: { x: 0, y: 100, z: 0 },
      playerForwardDir: { x: 0, y: 0, z: 1 },
      originOffset: { x: 0, y: 0, z: 0 },
      speedKmh: 2,
      pitchDeg: 0,
      cliffEdgeDistM: 1.5,
      brake: 0,
      brakeHeatPct: 10,
      lowRange: true,
      diffLock: true,
      awdEngaged: true,
      retarderActive: false,
      inMudBog: true,
      hazard: dryHazard,
      nearestAnchor: anchor,
      closestOncomingAiDistM: 99,
      collisionImpulse: 0,
    };

    const pre = dir.update(baseInput);
    expect(pre.status.winchAvailable).toBe(true);
    expect(dir.activateWinch()).toBe(true);

    const pulling = dir.update(baseInput);
    expect(pulling.winchPull.active).toBe(true);
    expect(pulling.winchPull.dirZ).toBeGreaterThan(0.99);
    expect(pulling.status.winchActive).toBe(true);

    // Exhaust max pull burst
    for (let i = 0; i < Math.ceil(MAX_WINCH_PULL_S / 0.1) + 2; i++) {
      dir.update(baseInput);
    }
    const cooling = dir.update(baseInput);
    expect(cooling.status.winchActive).toBe(false);
    expect(cooling.status.winchCooldownS).toBeGreaterThan(0);
    expect(dir.activateWinch()).toBe(false);

    // Wait out cooldown
    for (let i = 0; i < Math.ceil(WINCH_COOLDOWN_S / 0.1) + 2; i++) {
      dir.update(baseInput);
    }
    expect(dir.update(baseInput).status.winchAvailable).toBe(true);
    dir.dispose();
  });

  it('scores RAZOR EDGE + NARROW PASS combo, banks bonus credits, and breaks combo on collision', () => {
    let bankedTotal = 0;
    const dir = new DrivingFunDirector(null, (cr) => {
      bankedTotal += cr;
    });
    const base = {
      dt: 0.1,
      playerWorldPos: { x: 0, y: 100, z: 0 },
      playerForwardDir: { x: 0, y: 0, z: 1 },
      originOffset: { x: 0, y: 0, z: 0 },
      speedKmh: 24,
      pitchDeg: 0,
      cliffEdgeDistM: 0.65,
      brake: 0,
      brakeHeatPct: 20,
      lowRange: false,
      diffLock: false,
      awdEngaged: false,
      retarderActive: false,
      inMudBog: false,
      hazard: dryHazard,
      nearestAnchor: null,
      closestOncomingAiDistM: 7.5,
      collisionImpulse: 0,
    };

    const r1 = dir.update(base);
    expect(r1.status.skillCombo.comboPoints).toBeGreaterThan(150);
    expect(r1.status.skillCombo.comboMultiplier).toBeGreaterThan(1.0);

    // Coast calmly past bank timer -> banks credits
    const calm = { ...base, cliffEdgeDistM: 2.0, closestOncomingAiDistM: 99 };
    let banked = 0;
    for (let i = 0; i < Math.ceil(COMBO_BANK_DELAY_S / 0.1) + 3; i++) {
      banked += dir.update(calm).bankedCredits;
    }
    expect(banked).toBeGreaterThan(0);
    expect(bankedTotal).toBe(banked);

    // Build a new combo, then crash -> resets without banking
    dir.update({ ...base, closestOncomingAiDistM: 99 });
    const crashed = dir.update({ ...calm, collisionImpulse: 950 });
    expect(crashed.status.skillCombo.comboPoints).toBe(0);
    expect(crashed.bankedCredits).toBe(0);
    dir.dispose();
  });
});
