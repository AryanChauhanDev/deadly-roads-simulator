import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { Scene } from '@babylonjs/core/scene';
import {
  BridgesAndTunnelsSystem,
  FloatingOriginManager,
  LEVELS,
  ProceduralPBRMaterials,
  RoadGraphSampler,
  WaterfallsAndMudSystem,
  generateLevelRoadGraph,
} from '../../src/world/index.ts';

function withNullScene(fn: (scene: Scene) => void): void {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    fn(scene);
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

describe('v0.9.7 photorealism CC0 PBR & 12-level world coverage', () => {
  it('ships all 21 CC0 512px photogrammetry textures in public/textures/cc0', () => {
    const dir = path.resolve(process.cwd(), 'public/textures/cc0');
    const families = ['cliff', 'forest', 'leather', 'mud', 'snow', 'steel', 'timber'];
    const channels = ['diff', 'nor', 'rough'];
    for (const family of families) {
      for (const ch of channels) {
        const filePath = path.join(dir, `${family}_${ch}_512.jpg`);
        expect(fs.existsSync(filePath), `missing ${filePath}`).toBe(true);
        const stat = fs.statSync(filePath);
        expect(stat.size, `empty ${filePath}`).toBeGreaterThan(4096);
      }
    }
  });

  it('enables maxSimultaneousLights >= 6 on world PBR materials so headlights illuminate terrain', () => {
    withNullScene((scene) => {
      const pbr = new ProceduralPBRMaterials(scene);
      const mats = [
        pbr.terrainMaterial,
        pbr.schistRockMaterial,
        pbr.gravelMaterial,
        pbr.wetMudMaterial,
        pbr.alpineGrassMaterial,
        pbr.wetRockMaterial,
        pbr.screeMaterial,
        pbr.snowMaterial,
        pbr.waterCrossingMaterial,
        pbr.pineTrunkMaterial,
        pbr.pineFoliageMaterial,
        pbr.shrubMaterial,
        pbr.boulderMaterial,
        pbr.timberMaterial,
        pbr.steelMaterial,
      ];
      for (const mat of mats) {
        expect(mat.maxSimultaneousLights, `${mat.name} maxSimultaneousLights`).toBeGreaterThanOrEqual(6);
      }
      pbr.dispose();
    });
  });

  it('populates bridges/tunnels and mud/waterfalls cleanly for all 12 levels', () => {
    expect(LEVELS.length).toBe(12);
    withNullScene((scene) => {
      for (const level of LEVELS) {
        const graph = new RoadGraphSampler(generateLevelRoadGraph(level));
        const origin = new FloatingOriginManager({
          initialOriginOffset: { x: 0, y: 0, z: 0 },
          rebaseThresholdM: 500,
        });
        const bridges = new BridgesAndTunnelsSystem();
        const builtStructures = bridges.buildForLevel(scene, graph, level.id, origin, null);
        expect(builtStructures.length, `${level.id} bridges/tunnels`).toBeGreaterThanOrEqual(2);
        for (const s of builtStructures) {
          expect(s.hasCliffGuardrail).toBe(false);
          expect(s.clearanceHeightM).toBeGreaterThanOrEqual(5.2);
        }

        const waterMud = new WaterfallsAndMudSystem();
        const features = waterMud.buildForLevel(scene, graph, level.id, origin, null);
        expect(features.length, `${level.id} mud/waterfalls`).toBeGreaterThanOrEqual(1);
        if (level.id === 'yungas-death-road' || level.id === 'sach-pass' || level.id === 'karakoram-glacier') {
          expect(
            features.some((f) => f.kind === 'waterfall'),
            `${level.id} should include cliff waterfalls`,
          ).toBe(true);
        }
        if (level.id === 'siberia-mud-bog') {
          expect(
            features.filter((f) => f.kind === 'mud_patch').length,
            'siberia-mud-bog should include deep mud trenches',
          ).toBeGreaterThanOrEqual(3);
        }

        waterMud.dispose();
        bridges.dispose();
        origin.dispose();
      }
    });
  });
});
