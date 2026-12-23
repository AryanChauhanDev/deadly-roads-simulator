import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

// Project a six-by-six grid per face onto the rounded shell of a smaller box.
// Shared edge normals are analytic so paint highlights cross the joins.
export function coachPanel(name: string, size: {width: number; height: number; depth: number},
  scene: Scene, radius = 0.055): Mesh {
  const half = [size.width/2, size.height/2, size.depth/2];
  const r = Math.min(radius, ...half.map(h => h * 0.87));
  const core = half.map(h => h - r);
  const axes = half.map((h,i) => [-h, -h+r/2, -core[i], core[i], h-r/2, h]);
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], uvs: number[] = [];
  for (let axis=0; axis<3; axis++) {
    const u = (axis+1)%3, v = (axis+2)%3;
    for (const sign of [-1,1]) {
      const base = positions.length / 3;
      for (let j=0;j<6;j++) for (let i=0;i<6;i++) {
        const p = [0,0,0];
        p[axis] = sign * half[axis];
        p[u] = axes[u][i];
        p[v] = axes[v][j];
        const c = p.map((x,k) => Math.min(core[k], Math.max(-core[k], x)));
        const n = p.map((x,k) => x-c[k]);
        const length = Math.hypot(...n);
        for (let k=0;k<3;k++) {
          positions.push(c[k] + r*n[k]/length);
          normals.push(n[k]/length);
        }
        uvs.push(i/5,j/5);
        if (i<5 && j<5) {
          const a = base+j*6+i;
          if (sign > 0) indices.push(a,a+6,a+1,a+1,a+6,a+7);
          else indices.push(a,a+1,a+6,a+1,a+7,a+6);
        }
      }
    }
  }
  const data = new VertexData();
  Object.assign(data,{positions,normals,indices,uvs});
  const panel = new Mesh(name,scene);
  data.applyToMesh(panel,true);
  return panel;
}
