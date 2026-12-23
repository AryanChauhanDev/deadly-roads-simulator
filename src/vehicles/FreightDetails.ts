import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateBoxVertexData } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';

// Build one indexed mesh per independently visible assembly. Colours are linear.
export function freightAssembly(scene: Scene, name: string, material: Material, gate = false): Mesh {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const cube = CreateBoxVertexData({size: 1});
  const steel = [0.075, 0.087, 0.094], zinc = [0.32, 0.34, 0.32], strap = [0.72, 0.135, 0.012];
  function box(x: number, y: number, z: number, w: number, h: number, d: number,
               rgb: number[], roll = 0) {
    const start = positions.length / 3;
    const p = cube.positions!, n = cube.normals!;
    const c = Math.cos(roll), s = Math.sin(roll);
    for (let i = 0; i < p.length; i += 3) {
      positions.push(x + c*w*p[i] - s*h*p[i+1], y + s*w*p[i] + c*h*p[i+1], z + d*p[i+2]);
      normals.push(c*n[i] - s*n[i+1], s*n[i] + c*n[i+1], n[i+2]);
      colors.push(...rgb, 1);
    }
    for (const i of cube.indices!) indices.push(start + i);
  }

  if (gate) {
    for (const y of [-0.34, 0.34]) box(0,y,-0.064,2.29,0.055,0.045,steel);
    for (const x of [-1.06,-0.54,0,0.54,1.06]) {
      box(x,0,-0.064,0.055,0.68,0.036,steel);
      for (const y of [-0.26,0.26]) box(x,y,-0.089,0.022,0.022,0.012,zinc);
    }
    for (const side of [-1,1]) {
      box(side*0.79,-0.34,-0.104,0.22,0.073,0.055,zinc);
      box(side*0.98,0.25,-0.097,0.115,0.15,0.05,steel);
      box(side*0.98,0.24,-0.13,0.026,0.12,0.024,zinc);
      for (let i = 0; i < 6; i++) {
        box(side*(0.565+i*0.081),-0.21,-0.051,0.08,0.069,0.009,
          i%2 ? [0.7,0.73,0.66] : [0.65,0.014,0.008]);
      }
    }
  } else {
    box(0,0,0,0.93,0.88,1.14,[0.12,0.062,0.026]);
    for (let i=0;i<8;i++) {
      const tone = 0.23 + ((i*7)%5)*0.029;
      const wood = [tone,tone*0.59,tone*0.27];
      box((i-3.5)*0.116,0.45,0,0.112,0.025,1.14,wood);
      for (const side of [-1,1]) box(0,(i-3.5)*0.109,side*0.573,0.93,0.105,0.02,wood);
    }
    for (const side of [-1,1]) {
      box(0,0,side*0.592,1.16,0.07,0.024,[0.37,0.225,0.111],side*0.71);
      for (const x of [-0.42,0.42]) box(x,0,side*0.6,0.078,0.91,0.044,steel);
      box(side*0.305,0.475,0,0.049,0.018,1.24,steel);
      box(0,0.494,side*0.31,0.995,0.018,0.064,strap);
      for (const x of [-1,1]) {
        box(x*0.487,0,side*0.31,0.018,0.988,0.064,strap);
        box(x*0.305,0,side*0.614,0.049,0.95,0.018,steel);
        box(x*0.305,0.355,side*0.633,0.068,0.078,0.022,zinc);
      }
    }
  }
  const data = new VertexData();
  Object.assign(data, {positions, normals, colors, indices});
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  mesh.material = material;
  return mesh;
}
