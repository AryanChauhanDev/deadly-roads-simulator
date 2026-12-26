import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Vec3, VehicleSpec } from '../schemas/index.ts';
import type { MassAnchor } from './types.ts';

/*
 * Vehicle frame: origin on the ground under the middle of the vehicle, +X right,
 * +Y up, +Z forward, vehicle at ride height. Same frame as AxleSpec.zOffsetM.
 */

export const SOCKET_IDS = [
  'roof', 'front-bumper', 'frame-rear', 'side-left', 'side-right', 'hitch',
] as const;
export type SocketId = (typeof SOCKET_IDS)[number];

export interface AttachmentSocket {
  id: SocketId;
  position: Vec3;
  /** Points away from the vehicle; a part is mounted on this side. */
  normal: Vec3;
  /** True once the position has been found on the drawn body, false while it is an estimate from the spec. */
  onBody: boolean;
}

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function layout(spec: VehicleSpec) {
  const front = spec.axles[0];
  const rear = spec.axles[spec.axles.length - 1];
  return { front, rear, halfL: spec.lengthM / 2, axleSpanM: front.zOffsetM - rear.zOffsetM };
}

/** Where a part's mass sits, from the axle positions and dimensions of this vehicle. */
export function massAnchor(spec: VehicleSpec, anchor: MassAnchor): Vec3 {
  const { front, rear, halfL, axleSpanM } = layout(spec);
  const engineY = front.wheelRadiusM + 0.45;
  const frameY = rear.wheelRadiusM * 1.4;
  // Coaches carry the engine behind the last axle, trucks and tractors at the front.
  const engineZ =
    spec.category === 'bus' ? (rear.zOffsetM - halfL) / 2
    : spec.category === 'tractor' ? front.zOffsetM - axleSpanM * 0.2
    : front.zOffsetM;
  switch (anchor) {
    case 'engine':
      return { x: 0, y: engineY, z: engineZ };
    case 'gearbox':
      return {
        x: 0,
        y: frameY,
        z: spec.category === 'bus' ? engineZ + 1 : engineZ - axleSpanM * 0.25,
      };
    case 'frame':
      return { x: 0, y: frameY, z: (front.zOffsetM + rear.zOffsetM) / 2 };
    case 'fuel-tank':
      return { x: 0, y: frameY, z: front.zOffsetM - axleSpanM * 0.35 };
    case 'front-axle':
      return { x: 0, y: front.wheelRadiusM, z: front.zOffsetM };
    case 'rear-axles': {
      const rears = spec.axles.slice(1);
      return { x: 0, y: mean(rears.map((a) => a.wheelRadiusM)), z: mean(rears.map((a) => a.zOffsetM)) };
    }
    case 'all-axles':
      return {
        x: 0,
        y: mean(spec.axles.map((a) => a.wheelRadiusM)),
        z: mean(spec.axles.map((a) => a.zOffsetM)),
      };
  }
}

/** Middle of the longest stretch of side without a wheel in it. */
function clearSideZ(spec: VehicleSpec): number {
  let best = { gapM: -1, z: 0 };
  for (let i = 1; i < spec.axles.length; i++) {
    const from = spec.axles[i - 1].zOffsetM - spec.axles[i - 1].wheelRadiusM;
    const to = spec.axles[i].zOffsetM + spec.axles[i].wheelRadiusM;
    if (from - to > best.gapM) best = { gapM: from - to, z: (from + to) / 2 };
  }
  return best.z;
}

/** Mounting points estimated from the spec alone. Good for layout; snap them to the body before drawing a part. */
export function computeSockets(spec: VehicleSpec): AttachmentSocket[] {
  const { front, rear, halfL, axleSpanM } = layout(spec);
  const halfW = spec.widthM / 2;
  const roofZ =
    spec.category === 'bus' ? 0
    : spec.category === 'tractor' ? rear.zOffsetM + axleSpanM * 0.2
    : front.zOffsetM - 0.55; // between a cab over the axle and one behind a bonnet
  const sideY = Math.max(rear.wheelRadiusM * 1.5, spec.heightM * 0.3);
  const sideZ = clearSideZ(spec);
  const socket = (id: SocketId, position: Vec3, normal: Vec3): AttachmentSocket =>
    ({ id, position, normal, onBody: false });
  return [
    socket('roof', { x: 0, y: spec.heightM, z: roofZ }, { x: 0, y: 1, z: 0 }),
    socket('front-bumper', { x: 0, y: front.wheelRadiusM * 1.2, z: halfL }, { x: 0, y: 0, z: 1 }),
    socket('frame-rear', { x: 0, y: rear.wheelRadiusM * 1.6, z: -halfL }, { x: 0, y: 0, z: -1 }),
    socket('side-left', { x: -halfW, y: sideY, z: sideZ }, { x: -1, y: 0, z: 0 }),
    socket('side-right', { x: halfW, y: sideY, z: sideZ }, { x: 1, y: 0, z: 0 }),
    socket('hitch', { x: 0, y: Math.min(0.85, Math.max(0.36, rear.wheelRadiusM * 1.1)), z: -halfL }, { x: 0, y: 0, z: -1 }),
  ];
}

/** Body triangles in the frame of `frame`, nine numbers each. Leave wheels and hidden meshes out of `meshes`. */
export function collectTriangles(meshes: readonly AbstractMesh[], frame: TransformNode): Float32Array {
  frame.computeWorldMatrix(true);
  const toFrame = Matrix.Invert(frame.getWorldMatrix());
  const out: number[] = [];
  const point = new Vector3();
  for (const mesh of meshes) {
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    if (!positions || !indices) continue;
    const matrix = mesh.computeWorldMatrix(true).multiply(toFrame);
    for (const i of indices) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], matrix, point,
      );
      out.push(point.x, point.y, point.z);
    }
  }
  return Float32Array.from(out);
}

type Axis = 0 | 1 | 2;
const AXES: readonly (keyof Vec3)[] = ['x', 'y', 'z'];

/**
 * Outermost point of the body along one axis, on the line where the other two
 * coordinates are fixed. Null when the line misses the body.
 */
function outermost(triangles: ArrayLike<number>, along: Axis, sign: number, at: Vec3): number | null {
  const u = ((along + 1) % 3) as Axis;
  const v = ((along + 2) % 3) as Axis;
  const pu = at[AXES[u]];
  const pv = at[AXES[v]];
  let best: number | null = null;
  for (let t = 0; t < triangles.length; t += 9) {
    const au = triangles[t + u], av = triangles[t + v];
    const bu = triangles[t + 3 + u], bv = triangles[t + 3 + v];
    const cu = triangles[t + 6 + u], cv = triangles[t + 6 + v];
    const area = (bu - au) * (cv - av) - (cu - au) * (bv - av);
    if (Math.abs(area) < 1e-9) continue; // seen edge-on
    const wb = ((pu - au) * (cv - av) - (cu - au) * (pv - av)) / area;
    const wc = ((bu - au) * (pv - av) - (pu - au) * (bv - av)) / area;
    if (wb < 0 || wc < 0 || wb + wc > 1) continue;
    const hit = triangles[t + along] * (1 - wb - wc) + triangles[t + 3 + along] * wb + triangles[t + 6 + along] * wc;
    if (best === null || hit * sign > best * sign) best = hit;
  }
  return best;
}

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor(Math.abs(to - from) / step) + 1 }, (_, i) => from + Math.sign(to - from) * step * i);

/** First level stretch of roof, looking from the front of the search area to the back. */
function findRoof(spec: VehicleSpec, estimate: Vec3, triangles: ArrayLike<number>): Vec3 | null {
  const { halfL } = layout(spec);
  const front = spec.category === 'truck' ? halfL : estimate.z + 0.6;
  const back = spec.category === 'truck' ? 0 : estimate.z - 1;
  const samples = range(front, back, 0.1).map((z) => ({ z, y: outermost(triangles, 1, 1, { ...estimate, z }) }));
  for (let i = 2; i < samples.length - 2; i++) {
    const span = samples.slice(i - 2, i + 3).map((s) => s.y);
    if (span.some((y) => y === null)) continue;
    const heights = span as number[];
    const level = Math.max(...heights) - Math.min(...heights) < 0.08;
    // Lower than this is a bonnet or a load bed.
    if (level && Math.min(...heights) > spec.heightM * 0.68) {
      return { x: 0, y: heights[2], z: samples[i].z };
    }
  }
  return null;
}

/**
 * Moves each socket onto the drawn body. A socket whose line misses the body
 * keeps its estimate and `onBody: false`; mounting a part there would leave it floating.
 */
export function snapSocketsToBody(spec: VehicleSpec, triangles: ArrayLike<number>): AttachmentSocket[] {
  return computeSockets(spec).map((socket) => {
    const { position, normal } = socket;
    if (socket.id === 'roof') {
      const roof = findRoof(spec, position, triangles);
      return roof ? { ...socket, position: roof, onBody: true } : socket;
    }
    const along: Axis = normal.x !== 0 ? 0 : 2;
    const sign = along === 0 ? normal.x : normal.z;
    // Bumpers, beams and drawbars stick out at different heights: take the one that sticks out most.
    let best: Vec3 | null = null;
    for (const dy of range(-0.25, 0.25, 0.05)) {
      const at = { ...position, y: position.y + dy };
      const hit = outermost(triangles, along, sign, at);
      if (hit === null) continue;
      const found = along === 0 ? { ...at, x: hit } : { ...at, z: hit };
      if (!best || hit * sign > best[AXES[along]] * sign) best = found;
    }
    return best ? { ...socket, position: best, onBody: true } : socket;
  });
}
