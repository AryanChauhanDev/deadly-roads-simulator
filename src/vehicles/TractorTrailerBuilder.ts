import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { VehicleSpec } from '../schemas/index.ts';
import {
  MeshBatch,
  createPbrMaterial,
  type SharedVehicleMaterials,
} from './VehicleBuilderShared.ts';

export type TractorCargoKind = 'logs' | 'sacks' | 'gravel';

export interface TractorTrailerRig {
  root: TransformNode;
  wheelSpinPivots: TransformNode[];
  wheelRadiusM: number;
  cargoKind: TractorCargoKind;
  /** How far behind bodyRoot origin (positive metres) the trailer rear bumper extends. */
  rearExtentM: number;
  tailLampMeshes: Mesh[];
  meshes: Mesh[];
  /** Swings the trailer to trail its axle behind the hitch. Call after the tractor moves. */
  follow(): void;
  setLightState(headlights: boolean, braking: boolean, reversing: boolean): void;
  dispose(): void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function seededRng(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function createBarkTexture(scene: Scene, name: string): DynamicTexture | null {
  if (typeof document === 'undefined') return null;
  const eng = scene.getEngine();
  if (!eng || /null/i.test(eng.name ?? '') || /null/i.test(eng.constructor?.name ?? '')) return null;
  try {
    const tex = new DynamicTexture(name, 128, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (!ctx) { tex.dispose(); return null; }
    const rng = seededRng(4109);
    ctx.fillStyle = '#4c3523';
    ctx.fillRect(0, 0, 128, 128);
    // Longitudinal fibrous deodar bark ridges & dark fissures
    for (let x = 0; x < 128; x += 2) {
      const bright = rng();
      ctx.fillStyle = bright > 0.55
        ? `rgba(112,82,54,${0.25 + rng() * 0.35})`
        : `rgba(28,19,12,${0.28 + rng() * 0.42})`;
      ctx.fillRect(x, 0, 1 + Math.floor(rng() * 3), 128);
    }
    for (let i = 0; i < 42; i++) {
      ctx.strokeStyle = 'rgba(20,13,8,0.55)';
      ctx.lineWidth = 1 + rng() * 1.6;
      const x = rng() * 128;
      const y = rng() * 128;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 6, y + 18 + rng() * 36);
      ctx.stroke();
    }
    // Subtle mountain lichen & road dust flecks
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rng() > 0.65 ? 'rgba(98,108,76,0.22)' : 'rgba(138,116,88,0.18)';
      ctx.fillRect(rng() * 128, rng() * 128, 2 + rng() * 4, 2 + rng() * 3);
    }
    tex.update(true);
    return tex;
  } catch {
    return null;
  }
}

function createLogEndTexture(scene: Scene, name: string): DynamicTexture | null {
  if (typeof document === 'undefined') return null;
  const eng = scene.getEngine();
  if (!eng || /null/i.test(eng.name ?? '') || /null/i.test(eng.constructor?.name ?? '')) return null;
  try {
    const tex = new DynamicTexture(name, 128, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (!ctx) { tex.dispose(); return null; }
    const rng = seededRng(8813);
    ctx.fillStyle = '#c49860';
    ctx.fillRect(0, 0, 128, 128);
    // Concentric annual growth rings + darker heartwood center
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, '#855c31');
    grad.addColorStop(0.28, '#aa7e48');
    grad.addColorStop(0.86, '#cca268');
    grad.addColorStop(1, '#4f3520');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 64, 0, Math.PI * 2);
    ctx.fill();
    for (let r = 8; r < 58; r += 4 + rng() * 3) {
      ctx.strokeStyle = `rgba(88,56,28,${0.28 + rng() * 0.25})`;
      ctx.lineWidth = 1 + rng() * 0.9;
      ctx.beginPath();
      ctx.arc(64 + (rng() - 0.5) * 2, 64 + (rng() - 0.5) * 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Radial drying checks
    for (let c = 0; c < 4; c++) {
      const a = rng() * Math.PI * 2;
      ctx.strokeStyle = 'rgba(54,34,16,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * (26 + rng() * 24), 64 + Math.sin(a) * (26 + rng() * 24));
      ctx.stroke();
    }
    tex.update(true);
    return tex;
  } catch {
    return null;
  }
}

function createGravelTexture(scene: Scene, name: string): DynamicTexture | null {
  if (typeof document === 'undefined') return null;
  const eng = scene.getEngine();
  if (!eng || /null/i.test(eng.name ?? '') || /null/i.test(eng.constructor?.name ?? '')) return null;
  try {
    const tex = new DynamicTexture(name, 128, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (!ctx) { tex.dispose(); return null; }
    const rng = seededRng(7727);
    ctx.fillStyle = '#5c554d';
    ctx.fillRect(0, 0, 128, 128);
    // Dense crushed granite/slate chips with crevices
    for (let i = 0; i < 420; i++) {
      const x = rng() * 128;
      const y = rng() * 128;
      const r = 1.6 + rng() * 4.4;
      const v = 56 + Math.floor(rng() * 82);
      const warm = Math.floor(rng() * 14);
      ctx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm * 0.5)},${Math.max(24, v - 6)})`;
      ctx.beginPath();
      ctx.moveTo(x - r, y - r * 0.4);
      ctx.lineTo(x + r * 0.3, y - r * 0.9);
      ctx.lineTo(x + r, y + r * 0.2);
      ctx.lineTo(x - r * 0.2, y + r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(26,23,20,0.45)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    tex.update(true);
    return tex;
  } catch {
    return null;
  }
}

export function pickTractorCargoKind(archetype: string): TractorCargoKind {
  const arch = archetype.toLowerCase();
  if (/utility|cabbed|equal-wheel/.test(arch)) return 'logs';
  if (/front-loader|construction/.test(arch)) return 'gravel';
  return 'sacks';
}

/**
 * Builds a grounded single-axle Himalayan tractor cargo trolley (loaded trailer)
 * hitched directly to the tractor's rear drawbar. Supports timber logs, harvest
 * sacks & crates, and crushed quarry gravel loads with spinning wheels, ratchet
 * straps, steel rails, mudguards, and working tail/brake lamps.
 */
export function buildTractorTrailerRig(
  scene: Scene,
  parent: TransformNode,
  prefix: string,
  spec: VehicleSpec,
  archetype: string,
  mats: SharedVehicleMaterials,
  exactRearMinZ?: number,
): TractorTrailerRig {
  const arch = archetype.toLowerCase();
  const isConstruction = arch.includes('construction');
  const cargoKind = pickTractorCargoKind(arch);

  const rearAxle = spec.axles[spec.axles.length - 1];
  const rearRadius = rearAxle?.wheelRadiusM ?? 0.62;
  const trailerWheelR = clamp(rearRadius * 0.72, 0.44, 0.60);
  const trailerWheelW = clamp((rearAxle?.wheelWidthM ?? 0.36) * 0.85, 0.28, 0.38);

  // All 50 catalog tractor GLBs overhang ~0.18 m behind -lengthM/2 (and
  // construction backhoes reach ~-L/2 - 1.75 m). Hitch behind the true rear tip
  // so drawbar and headboard NEVER clip inside the tractor body.
  const fallbackHitchZ = isConstruction ? -spec.lengthM * 0.5 - 1.98 : -spec.lengthM * 0.5 - 0.24;
  const hitchZ =
    typeof exactRearMinZ === 'number' && Number.isFinite(exactRearMinZ)
      ? Math.min(fallbackHitchZ, exactRearMinZ - 0.08)
      : fallbackHitchZ;
  const hitchY = clamp(rearRadius - 0.14, 0.36, 0.58);

  const tongueLen = isConstruction ? 1.1 : 1.3;
  const bedL = isConstruction
    ? clamp(spec.lengthM * 0.75, 3.6, 4.4)
    : clamp(spec.lengthM * 1.15, 4.2, 5.6);
  const bedW = clamp(spec.widthM * 1.04, 1.85, 2.35);
  const bedCenterZ = hitchZ - tongueLen - bedL * 0.5;
  const bedFloorY = Math.max(trailerWheelR * 2 + 0.14, 0.84);
  const sideH = cargoKind === 'logs' ? 0.34 : cargoKind === 'gravel' ? 0.9 : 0.82;
  const bedFrontZ = bedCenterZ + bedL * 0.5;
  const bedRearZ = bedCenterZ - bedL * 0.5;
  const rearExtentM = Math.max(spec.lengthM * 0.5, -bedRearZ + 0.12);

  // `root` pivots on the hitch ball; `frame` puts the parts back in tractor space.
  const root = new TransformNode(`${prefix}-trailer-root`, scene);
  root.parent = parent;
  root.position.set(0, hitchY, hitchZ);
  const frame = new TransformNode(`${prefix}-trailer-frame`, scene);
  frame.parent = root;
  frame.position.set(0, -hitchY, -hitchZ);
  const meshes: Mesh[] = [];
  const wheelSpinPivots: TransformNode[] = [];
  const tailLampMeshes: Mesh[] = [];

  // Dedicated trailer PBR materials (subtle grime/wear distinct from tractor cab).
  const frameMat = mats.chassisSteelMat;
  const trailerPaintMat = mats.accentMat;
  const bedWoodMat = createPbrMaterial(scene, `${prefix}-tr-bedwood`, '#6d4b2f', 0.0, 0.88);
  const barkMat = createPbrMaterial(scene, `${prefix}-tr-bark`, '#6a4b32', 0.0, 0.95);
  const barkDarkMat = createPbrMaterial(scene, `${prefix}-tr-bark-dark`, '#4a3322', 0.0, 0.96);
  const logEndMat = createPbrMaterial(scene, `${prefix}-tr-logend`, '#cfa972', 0.0, 0.86);
  const sackMat = createPbrMaterial(scene, `${prefix}-tr-sack`, '#b69c72', 0.0, 0.95);
  const gravelMat = createPbrMaterial(scene, `${prefix}-tr-gravel`, '#786f64', 0.0, 0.97);
  const gravelDarkMat = createPbrMaterial(scene, `${prefix}-tr-gravel-dark`, '#534c44', 0.0, 0.98);
  const createdTextures: DynamicTexture[] = [];
  if (cargoKind === 'logs') {
    const barkTex = createBarkTexture(scene, `${prefix}-tr-bark-tex`);
    if (barkTex) {
      createdTextures.push(barkTex);
      barkMat.albedoTexture = barkTex;
      barkDarkMat.albedoTexture = barkTex;
    }
    const endTex = createLogEndTexture(scene, `${prefix}-tr-logend-tex`);
    if (endTex) {
      createdTextures.push(endTex);
      logEndMat.albedoTexture = endTex;
    }
  } else if (cargoKind === 'gravel') {
    const gravTex = createGravelTexture(scene, `${prefix}-tr-gravel-tex`);
    if (gravTex) {
      createdTextures.push(gravTex);
      gravelMat.albedoTexture = gravTex;
      gravelDarkMat.albedoTexture = gravTex;
    }
  }
  const tailMat = mats.brakeMat.clone(`${prefix}-tr-tail-mat`);
  tailMat.emissiveColor = new Color3(0.08, 0.01, 0.01);

  const b = new MeshBatch(scene, `${prefix}-trailer-body`);

  /* ---- A-frame drawbar tongue connected straight to tractor hitch ---- */
  b.cyl(mats.darkSteelMat, 0.06, 0.22, { pos: [0, hitchY, hitchZ] }, 10);
  b.torus(mats.darkSteelMat, 0.15, 0.032, { pos: [0, hitchY, hitchZ] });
  for (const side of [-1, 1]) {
    b.strut(
      frameMat,
      new Vector3(0, hitchY, hitchZ - 0.06),
      new Vector3(side * (bedW * 0.34), bedFloorY - 0.08, bedFrontZ + 0.04),
      0.065,
      8,
    );
  }
  b.strut(
    frameMat,
    new Vector3(-bedW * 0.22, (hitchY + bedFloorY - 0.08) * 0.5, hitchZ - tongueLen * 0.55),
    new Vector3(bedW * 0.22, (hitchY + bedFloorY - 0.08) * 0.5, hitchZ - tongueLen * 0.55),
    0.05,
    8,
  );
  // Hydraulic tipper jack stand tucked under drawbar
  b.cyl(mats.darkSteelMat, 0.28, 0.045, { pos: [0.09, hitchY - 0.08, hitchZ - 0.42] }, 8);

  /* ---- Steel chassis frame + wheel axle + mudguards ---- */
  for (const side of [-1, 1]) {
    b.box(frameMat, 0.09, 0.13, bedL - 0.08, {
      pos: [side * (bedW * 0.34), bedFloorY - 0.10, bedCenterZ],
    }, 0.015);
  }
  for (let i = 0; i < 5; i++) {
    const cz = bedRearZ + 0.16 + (i / 4) * (bedL - 0.32);
    b.box(frameMat, bedW * 0.94, 0.08, 0.08, { pos: [0, bedFloorY - 0.08, cz] }, 0.01);
  }
  const axleZ = bedCenterZ - bedL * 0.06;
  const trackHalf = Math.max(bedW * 0.46, 0.62);
  b.cyl(frameMat, trackHalf * 2 + 0.06, 0.095, {
    pos: [0, trailerWheelR, axleZ],
    rot: [0, 0, Math.PI / 2],
  }, 12);

  /* ---- Trailer bed floor, side walls & tailgate ---- */
  b.box(cargoKind === 'sacks' ? bedWoodMat : frameMat, bedW, 0.08, bedL, {
    pos: [0, bedFloorY, bedCenterZ],
  }, 0.018);

  // Front bulkhead
  b.box(trailerPaintMat, bedW, sideH + 0.12, 0.06, {
    pos: [0, bedFloorY + (sideH + 0.12) * 0.5, bedFrontZ - 0.03],
  }, 0.018);

  // Side walls (open low rails for logs, tall slatted/tipper walls for sacks/gravel)
  for (const side of [-1, 1]) {
    const sx = side * (bedW * 0.5 - 0.03);
    if (cargoKind === 'logs') {
      // Heavy steel log bolsters & tall vertical stake posts
      for (let s = 0; s < 4; s++) {
        const sz = bedRearZ + 0.25 + (s / 3) * (bedL - 0.5);
        b.box(frameMat, 0.075, 1.06, 0.075, {
          pos: [sx, bedFloorY + 0.53, sz],
        }, 0.014);
      }
      b.box(trailerPaintMat, 0.06, 0.16, bedL, {
        pos: [sx, bedFloorY + 0.10, bedCenterZ],
      }, 0.015);
    } else {
      b.box(trailerPaintMat, 0.06, sideH, bedL, {
        pos: [sx, bedFloorY + sideH * 0.5, bedCenterZ],
      }, 0.018);
      // Horizontal reinforcement ribs + corner posts
      for (const ry of [0.22, 0.48]) {
        b.box(frameMat, 0.075, 0.055, bedL + 0.01, {
          pos: [side * (bedW * 0.5 - 0.015), bedFloorY + ry, bedCenterZ],
        }, 0.01);
      }
      for (let s = 0; s < 4; s++) {
        const sz = bedRearZ + 0.10 + (s / 3) * (bedL - 0.20);
        b.box(frameMat, 0.07, sideH + 0.08, 0.07, {
          pos: [side * (bedW * 0.5 + 0.005), bedFloorY + sideH * 0.5, sz],
        }, 0.012);
      }
    }
    // Steel wheel mudguard over each trolley tire
    b.box(mats.darkSteelMat, trailerWheelW + 0.12, 0.045, trailerWheelR * 2.15, {
      pos: [side * trackHalf, trailerWheelR * 2 + 0.045, axleZ],
    }, 0.01);
  }

  // Rear tailgate + hazard reflective chevrons
  if (cargoKind !== 'logs') {
    b.box(trailerPaintMat, bedW, sideH * 0.96, 0.06, {
      pos: [0, bedFloorY + sideH * 0.48, bedRearZ + 0.03],
    }, 0.018);
    for (const ry of [0.22, 0.48]) {
      b.box(frameMat, bedW + 0.01, 0.05, 0.075, {
        pos: [0, bedFloorY + ry, bedRearZ + 0.015],
      }, 0.01);
    }
  }
  b.box(mats.darkSteelMat, bedW * 0.96, 0.12, 0.08, {
    pos: [0, bedFloorY - 0.14, bedRearZ + 0.02],
  }, 0.02);
  // Amber reflective markers on rear corners
  for (const side of [-1, 1]) {
    b.box(mats.markerMat, 0.14, 0.06, 0.03, {
      pos: [side * (bedW * 0.42), bedFloorY - 0.14, bedRearZ - 0.025],
    }, 0.008);
  }

  /* ---- Archetype-specific authentic Himalayan tractor cargo ---- */
  if (cargoKind === 'logs') {
    // Stacked deodar/pine timber logs (pyramid: 4 bottom, 3 mid, 2 top) with cut ends & ratchet straps
    const logLen = bedL - 0.18;
    const rows = [
      { count: 4, r: clamp(bedW * 0.11, 0.14, 0.21), yOff: 0 },
      { count: 3, r: clamp(bedW * 0.105, 0.13, 0.20), yOff: 1 },
      { count: 2, r: clamp(bedW * 0.10, 0.125, 0.19), yOff: 2 },
    ];
    let curY = bedFloorY + 0.04;
    for (const row of rows) {
      const diam = row.r * 2;
      const span = (row.count - 1) * diam * 0.96;
      curY += row.yOff === 0 ? row.r : row.r * 1.62;
      for (let k = 0; k < row.count; k++) {
        const lx = -span * 0.5 + k * diam * 0.96;
        const jitterZ = ((k * 7 + row.yOff * 3) % 5 - 2) * 0.04;
        const logMat = (k + row.yOff) % 2 === 0 ? barkMat : barkDarkMat;
        b.cyl(logMat, logLen, diam * 0.96, {
          pos: [lx, curY, bedCenterZ + jitterZ],
          rot: [Math.PI / 2, 0, 0],
        }, 12);
        // Textured sawn timber end caps with concentric growth rings
        for (const endSign of [-1, 1]) {
          b.disc(logEndMat, row.r * 0.92, {
            pos: [lx, curY, bedCenterZ + jitterZ + endSign * (logLen * 0.5 + 0.006)],
            rot: [0, endSign > 0 ? Math.PI : 0, 0],
          }, 12);
        }
      }
    }
    // Snug angled ratchet webbing straps hugging the timber pyramid down to the side bolsters
    for (const sz of [bedCenterZ - bedL * 0.26, bedCenterZ + bedL * 0.26]) {
      const topW = (rows[2].count - 1) * (rows[2].r * 2) * 0.96 + rows[2].r * 1.4;
      b.box(mats.strapMat, topW, 0.036, 0.068, {
        pos: [0, curY + 0.14, sz],
      }, 0.008);
      for (const side of [-1, 1]) {
        b.strut(
          mats.strapMat,
          new Vector3(side * (topW * 0.48), curY + 0.13, sz),
          new Vector3(side * (bedW * 0.48), bedFloorY + 0.12, sz),
          0.032,
          6,
        );
      }
    }
  } else if (cargoKind === 'sacks') {
    // Stacked burlap grain/potato/apple sacks + wooden orchard crates + folded tarp edge
    const innerW = bedW - 0.18;
    const cols = 2;
    const layers = 3;
    const sackW = innerW / cols - 0.06;
    const sackL = (bedL - 0.34) / 3;
    const sackH = 0.24;
    for (let layer = 0; layer < layers; layer++) {
      const sy = bedFloorY + 0.14 + layer * (sackH * 0.92);
      const countZ = layer === 2 ? 2 : 3;
      for (let iz = 0; iz < countZ; iz++) {
        const sz =
          bedRearZ +
          0.22 +
          sackL * 0.5 +
          (layer === 2 ? iz * (sackL * 1.15) + sackL * 0.25 : iz * (sackL + 0.04));
        for (let ix = 0; ix < cols; ix++) {
          const sx = (ix === 0 ? -1 : 1) * (sackW * 0.5 + 0.02);
          if (layer === 0 && iz === 0 && ix === 1) {
            // Wooden harvest crate nested at rear-right corner
            b.box(mats.crateWoodMat, sackW * 0.94, sackH * 1.1, sackL * 0.9, {
              pos: [sx, sy + 0.02, sz],
            }, 0.02);
          } else {
            b.capsule(sackMat, sackH * 0.54, sackL * 0.52, {
              pos: [sx, sy, sz],
              rot: [Math.PI / 2, (iz % 2 === 0 ? 0.04 : -0.05), 0],
              scale: [sackW / (sackH * 1.1), 0.72, 1.0],
            }, 10);
          }
        }
      }
    }
    // Olive canvas corner tarp draped over top layer + tie-down straps
    b.box(mats.tarpMat, innerW * 0.96, 0.07, bedL * 0.58, {
      pos: [0, bedFloorY + 0.14 + layers * sackH * 0.92 - 0.04, bedCenterZ + 0.16],
    }, 0.03);
    for (const sz of [bedCenterZ - bedL * 0.22, bedCenterZ + bedL * 0.24]) {
      b.box(mats.strapMat, bedW * 1.01, 0.035, 0.06, {
        pos: [0, bedFloorY + 0.14 + layers * sackH * 0.92 + 0.01, sz],
      }, 0.008);
    }
  } else {
    // Low, faceted heaped Himalayan quarry gravel mound seated cleanly inside the steel tipper
    // (replaces oversized smooth egg-capsule & shiny metallic cobbles).
    b.box(gravelMat, bedW - 0.14, sideH * 0.72, bedL - 0.14, {
      pos: [0, bedFloorY + sideH * 0.38, bedCenterZ],
    }, 0.04);
    b.box(gravelMat, (bedW - 0.24) * 0.86, 0.20, (bedL - 0.24) * 0.88, {
      pos: [0, bedFloorY + sideH * 0.80, bedCenterZ],
    }, 0.07);
    b.box(gravelDarkMat, (bedW - 0.32) * 0.62, 0.16, (bedL - 0.32) * 0.66, {
      pos: [0.04, bedFloorY + sideH * 0.94, bedCenterZ - 0.06],
      rot: [0.04, 0.08, -0.03],
    }, 0.06);
    // Matte angular quarry rocks crowning the heaped aggregate pile
    const cobbles = [
      [-0.30, 0.12, 0.42, 0.15, 0.2, 0.4],
      [0.24, 0.15, -0.35, 0.18, -0.3, 0.15],
      [-0.10, 0.21, -0.08, 0.14, 0.5, -0.2],
      [0.32, 0.11, 0.18, 0.13, -0.4, 0.3],
      [-0.26, 0.13, -0.54, 0.16, 0.25, -0.35],
      [0.06, 0.17, 0.56, 0.14, -0.2, 0.5],
      [-0.36, 0.10, -0.18, 0.13, 0.4, 0.2],
    ] as const;
    for (let ci = 0; ci < cobbles.length; ci++) {
      const [cx, cy, cz, cr, rx, ry] = cobbles[ci];
      b.box(ci % 2 === 0 ? gravelDarkMat : gravelMat, cr * 1.45, cr * 0.86, cr * 1.22, {
        pos: [cx * (bedW / 1.8), bedFloorY + sideH * 0.82 + cy, bedCenterZ + cz * (bedL / 2.8)],
        rot: [rx, ry, rx * 0.5],
      }, cr * 0.28);
    }
  }

  b.build(frame, meshes);

  /* ---- Rear brake / tail lamps (separate material so brake state lights them) ---- */
  const lampBatch = new MeshBatch(scene, `${prefix}-trailer-lamps`);
  for (const side of [-1, 1]) {
    lampBatch.box(tailMat, 0.18, 0.08, 0.035, {
      pos: [side * (bedW * 0.30), bedFloorY - 0.14, bedRearZ - 0.025],
    }, 0.01);
  }
  tailLampMeshes.push(...lampBatch.build(frame, meshes));

  /* ---- Two rotating single-axle trolley wheels grounded flush at y = 0 ---- */
  for (const side of [-1, 1]) {
    const spinPivot = new TransformNode(`${prefix}-trailer-wheel-${side < 0 ? 'L' : 'R'}`, scene);
    spinPivot.parent = frame;
    spinPivot.position.set(side * trackHalf, trailerWheelR, axleZ);

    const wBatch = new MeshBatch(scene, `${prefix}-tr-w-${side < 0 ? 'L' : 'R'}`);
    wBatch.cyl(mats.tyreMat, trailerWheelW, trailerWheelR * 2, {
      rot: [0, 0, Math.PI / 2],
    }, 18);
    wBatch.cyl(mats.alloyRimMat, trailerWheelW + 0.025, trailerWheelR * 1.08, {
      rot: [0, 0, Math.PI / 2],
    }, 14);
    wBatch.cyl(mats.darkSteelMat, trailerWheelW + 0.055, trailerWheelR * 0.42, {
      rot: [0, 0, Math.PI / 2],
    }, 10);
    // Visible matte rubber tread lugs so wheel rotation reads unmistakably while rolling
    for (let lug = 0; lug < 8; lug++) {
      const a = (lug / 8) * Math.PI * 2;
      wBatch.box(mats.tyreMat, trailerWheelW * 0.92, 0.055, 0.075, {
        pos: [0, Math.cos(a) * (trailerWheelR - 0.015), Math.sin(a) * (trailerWheelR - 0.015)],
        rot: [-a, 0, 0],
      }, 0.01);
    }
    wBatch.build(spinPivot, meshes);
    wheelSpinPivots.push(spinPivot);
  }

  /* ---- Towed-axle kinematics: the axle cannot slide sideways, so it trails
     the hitch along a tractrix. Visual only: the trailer adds no mass or forces. ---- */
  const drawbarM = hitchZ - axleZ;
  const axle = new Vector3();
  const hitch = new Vector3();
  const pull = new Vector3();
  const toLocal = new Matrix();
  let towing = false;
  const follow = () => {
    parent.computeWorldMatrix(true);
    root.computeWorldMatrix(true);
    hitch.copyFrom(root.getAbsolutePosition());
    hitch.subtractToRef(axle, pull);
    const gap = pull.length();
    // First frame, respawn, recovery or floating-origin shift: hang straight.
    if (!towing || gap > drawbarM * 2 || gap < 0.05) {
      Vector3.TransformNormalToRef(Vector3.Forward(), parent.getWorldMatrix(), pull);
      towing = true;
    }
    pull.normalize();
    parent.getWorldMatrix().invertToRef(toLocal);
    const d = Vector3.TransformNormal(pull, toLocal).normalize();
    const yaw = clamp(Math.atan2(d.x, d.z), -1.2, 1.2);
    const pitch = clamp(-Math.asin(clamp(d.y, -1, 1)), -0.35, 0.35);
    root.rotation.set(pitch, yaw, 0);
    // Re-derive the axle from the clamped angles so reversing cannot wind it up.
    d.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    Vector3.TransformNormalToRef(d, parent.getWorldMatrix(), pull);
    pull.normalize().scaleToRef(-drawbarM, axle).addInPlace(hitch);
  };

  let disposed = false;
  return {
    follow,
    root,
    wheelSpinPivots,
    wheelRadiusM: trailerWheelR,
    cargoKind,
    rearExtentM,
    tailLampMeshes,
    meshes,
    setLightState: (headlights: boolean, braking: boolean, _reversing: boolean) => {
      tailMat.emissiveColor = braking
        ? new Color3(1.0, 0.08, 0.04)
        : headlights
          ? new Color3(0.42, 0.03, 0.02)
          : new Color3(0.08, 0.01, 0.01);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      root.dispose(false, true);
      for (const tex of createdTextures) tex.dispose();
      bedWoodMat.dispose();
      barkMat.dispose();
      barkDarkMat.dispose();
      logEndMat.dispose();
      sackMat.dispose();
      gravelMat.dispose();
      gravelDarkMat.dispose();
      tailMat.dispose();
    },
  };
}
