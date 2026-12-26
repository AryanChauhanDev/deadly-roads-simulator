import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

/** Long enough to stay cheap, short enough for a dent to have a shape. */
const EDGE_M = 0.2;
const MAX_REFINE_PASSES = 7;
/** Panels fold up; they do not move further than this from where they were made. */
const MAX_SHIFT_M = 0.34;

/**
 * New shading for bent metal: the authored normal, turned as much as the surface under it turned.
 * Keeps the authored smoothing where nothing moved.
 */
export function bendNormals(
  before: ArrayLike<number>,
  after: ArrayLike<number>,
  indices: ArrayLike<number>,
  normals: ArrayLike<number>,
): Float32Array {
  const from = new Float32Array(before.length), to = new Float32Array(before.length);
  VertexData.ComputeNormals(before as number[], indices as number[], from);
  VertexData.ComputeNormals(after as number[], indices as number[], to);
  const out = new Float32Array(normals);
  for (let i = 0; i < out.length; i += 3) {
    const sign = from[i] * out[i] + from[i + 1] * out[i + 1] + from[i + 2] * out[i + 2] < 0 ? -1 : 1;
    const x = out[i] + sign * (to[i] - from[i]);
    const y = out[i + 1] + sign * (to[i + 1] - from[i + 1]);
    const z = out[i + 2] + sign * (to[i + 2] - from[i + 2]);
    const length = Math.hypot(x, y, z);
    if (length < 1e-6) continue;
    out[i] = x / length;
    out[i + 1] = y / length;
    out[i + 2] = z / length;
  }
  return out;
}

interface Snapshot {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array | null;
  colors: Float32Array | null;
  indices: Uint32Array;
}

/**
 * Dents one mesh of a loaded vehicle model. Such bodies have large flat panels with points only at
 * their corners, so the metal around a hit is first divided finely enough to take a shape.
 */
export class PanelDents {
  private readonly toBody: Matrix;
  private readonly toMesh: Matrix;
  private readonly made: Snapshot;
  private readonly min = new Vector3(Infinity, Infinity, Infinity);
  private readonly max = new Vector3(-Infinity, -Infinity, -Infinity);
  /** In the vehicle's body frame (metres): as made, and as bent now. */
  private rest: number[] = [];
  private bent: number[] = [];
  private normals: number[] = [];
  private uvs: number[] | null = null;
  private colors: number[] | null = null;
  private indices: number[] = [];
  private dented = false;

  constructor(private readonly mesh: Mesh, bodyRoot: TransformNode) {
    const fromWorld = bodyRoot.computeWorldMatrix(true).clone().invert();
    this.toBody = mesh.computeWorldMatrix(true).multiply(fromWorld);
    this.toMesh = this.toBody.clone().invert();
    const copy = (kind: string) => {
      const data = mesh.getVerticesData(kind);
      return data ? new Float32Array(data) : null;
    };
    this.made = {
      positions: copy(VertexBuffer.PositionKind) ?? new Float32Array(),
      normals: copy(VertexBuffer.NormalKind) ?? new Float32Array(),
      uvs: copy(VertexBuffer.UVKind),
      colors: copy(VertexBuffer.ColorKind),
      indices: new Uint32Array(mesh.getIndices() ?? []),
    };
    this.load();
    const p = new Vector3();
    for (let i = 0; i < this.rest.length; i += 3) {
      p.set(this.rest[i], this.rest[i + 1], this.rest[i + 2]);
      this.min.minimizeInPlace(p);
      this.max.maximizeInPlace(p);
    }
  }

  private load(): void {
    const { positions, normals, uvs, colors, indices } = this.made;
    this.rest = this.transform(positions, this.toBody);
    this.bent = [...this.rest];
    this.normals = [...normals];
    this.uvs = uvs && [...uvs];
    this.colors = colors && [...colors];
    this.indices = [...indices];
  }

  private transform(points: ArrayLike<number>, matrix: Matrix): number[] {
    const out = new Array<number>(points.length), p = new Vector3();
    for (let i = 0; i < points.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(points[i], points[i + 1], points[i + 2], matrix, p);
      out[i] = p.x; out[i + 1] = p.y; out[i + 2] = p.z;
    }
    return out;
  }

  /** Pushes the metal within `radiusM` of `at` along the unit vector `into`, `depthM` at the middle. */
  public dent(at: Vector3, into: Vector3, radiusM: number, depthM: number): void {
    const outside = Vector3.Clamp(at, this.min, this.max).subtractInPlace(at).length();
    if (outside > radiusM) return;
    this.refine(at, radiusM);
    const before = [...this.bent];
    let moved = false;
    for (let i = 0; i < this.bent.length; i += 3) {
      const d = Math.hypot(this.bent[i] - at.x, this.bent[i + 1] - at.y, this.bent[i + 2] - at.z);
      if (d >= radiusM) continue;
      const push = depthM * (1 - d / radiusM) ** 2;
      const x = this.bent[i] + into.x * push, y = this.bent[i + 1] + into.y * push, z = this.bent[i + 2] + into.z * push;
      if (Math.hypot(x - this.rest[i], y - this.rest[i + 1], z - this.rest[i + 2]) > MAX_SHIFT_M) continue;
      this.bent[i] = x; this.bent[i + 1] = y; this.bent[i + 2] = z;
      moved = true;
    }
    if (!moved) return;
    this.normals = Array.from(bendNormals(before, this.bent, this.indices, this.normals));
    this.dented = true;
    this.write(this.transform(this.bent, this.toMesh), this.normals, this.uvs, this.colors, this.indices);
  }

  /** Splits long edges near the hit. Whether an edge is split depends on the edge alone, so neighbours still meet. */
  private refine(at: Vector3, radiusM: number): void {
    const { rest } = this;
    for (let pass = 0; pass < MAX_REFINE_PASSES; pass++) {
      const middles = new Map<number, number>();
      const middle = (a: number, b: number): number => {
        const low = Math.min(a, b), high = Math.max(a, b), key = low * 0x4000000 + high;
        const known = middles.get(key);
        if (known !== undefined) return known;
        const length = Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
        const away = Math.hypot(
          (rest[a * 3] + rest[b * 3]) / 2 - at.x, (rest[a * 3 + 1] + rest[b * 3 + 1]) / 2 - at.y, (rest[a * 3 + 2] + rest[b * 3 + 2]) / 2 - at.z,
        );
        let index = -1;
        if (length > EDGE_M && away < radiusM + length / 2) {
          index = rest.length / 3;
          const split = (data: number[] | null, size: number) => {
            if (data) for (let c = 0; c < size; c++) data.push((data[low * size + c] + data[high * size + c]) / 2);
          };
          split(rest, 3); split(this.bent, 3); split(this.normals, 3); split(this.uvs, 2); split(this.colors, 4);
        }
        middles.set(key, index);
        return index;
      };
      const next: number[] = [];
      let changed = false;
      for (let i = 0; i < this.indices.length; i += 3) {
        // Turn the triangle so that its split edges come first.
        let [a, b, c] = [this.indices[i], this.indices[i + 1], this.indices[i + 2]];
        let ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
        const count = +(ab >= 0) + +(bc >= 0) + +(ca >= 0);
        if (count === 0) { next.push(a, b, c); continue; }
        changed = true;
        while (ab < 0 || (count === 2 && bc < 0)) {
          [a, b, c] = [b, c, a];
          [ab, bc, ca] = [bc, ca, ab];
        }
        if (count === 1) next.push(a, ab, c, ab, b, c);
        else if (count === 2) next.push(ab, b, bc, a, ab, bc, a, bc, c);
        else next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      }
      this.indices = next;
      if (!changed) return;
    }
  }

  public reset(): void {
    if (!this.dented) return;
    this.dented = false;
    this.load();
    const { positions, normals, uvs, colors, indices } = this.made;
    this.write(positions, normals, uvs, colors, indices);
  }

  private write(
    positions: ArrayLike<number>,
    normals: ArrayLike<number>,
    uvs: ArrayLike<number> | null,
    colors: ArrayLike<number> | null,
    indices: ArrayLike<number>,
  ): void {
    const data = new VertexData();
    data.positions = new Float32Array(positions);
    data.normals = new Float32Array(normals);
    if (uvs) data.uvs = new Float32Array(uvs);
    if (colors) data.colors = new Float32Array(colors);
    data.indices = new Uint32Array(indices);
    data.applyToMesh(this.mesh, true);
  }
}
