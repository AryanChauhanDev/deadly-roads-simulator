import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateSphereVertexData } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import type { ArticulatedCreatureBundle } from './AIMeshFactory.ts';

const sphere = CreateSphereVertexData({diameter: 2, segments: 3});
type Section = [Color3, number, number, number, number, number, number];

export function mountainWalker(scene: Scene, id: string, colour: string): ArticulatedCreatureBundle {
  const root = new TransformNode('ai-ped-' + id, scene);
  const mat = new PBRMaterial(id + '-cloth', scene);
  mat.metallic = 0;
  mat.roughness = 0.92;
  const meshes: Mesh[] = [];
  // Bake garment layers into a single draw per articulated segment.
  function build(name: string, parent: TransformNode, sections: Section[]) {
    const positions: number[] = [], normals: number[] = [], indices: number[] = [], colors: number[] = [];
    const p = sphere.positions!;
    for (const [tint,x,y,z,rx,ry,rz] of sections) {
      const base = positions.length / 3;
      for (let i=0; i<p.length; i+=3) {
        positions.push(x+p[i]*rx, y+p[i+1]*ry, z+p[i+2]*rz);
        const nx = p[i]/rx, ny = p[i+1]/ry, nz = p[i+2]/rz;
        const length = Math.hypot(nx,ny,nz);
        normals.push(nx/length,ny/length,nz/length);
        colors.push(tint.r,tint.g,tint.b,1);
      }
      for (const i of sphere.indices!) indices.push(base+i);
    }
    const mesh = new Mesh(id + '-' + name, scene);
    const data = new VertexData();
    Object.assign(data, { positions, normals, indices, colors });
    data.applyToMesh(mesh);
    mesh.material = mat;
    mesh.parent = parent;
    meshes.push(mesh);
    return mesh;
  }
  const jacket = Color3.FromHexString(colour).toLinearSpace();
  const dark = new Color3(0.019,0.018,0.016);
  const denim = new Color3(0.043,0.054,0.068);
  const skin = new Color3(0.45,0.239,0.136);
  const canvas = new Color3(0.126,0.102,0.069);
  const knit = jacket.scale(0.43);
  build('coat',root,[
    [denim,0,0.89,0,0.186,0.144,0.135],
    [jacket,0,1.14,0,0.225,0.347,0.153],
    [jacket,0,0.99,0,0.212,0.165,0.148],
    [jacket,0,1.31,0,0.251,0.161,0.143],
    [dark,0,1.17,0.143,0.008,0.245,0.011],
    [knit,0,1.42,-0.041,0.183,0.118,0.15],
    [canvas,0,1.22,-0.178,0.187,0.251,0.123],
    [dark,0,1.17,-0.26,0.128,0.144,0.074],
    [canvas,0,1.37,-0.22,0.181,0.096,0.098],
    ...[-1,1].map((s): Section => [canvas,s*0.145,1.287,0.094,0.026,0.18,0.038]),
  ]);
  const headPivot = new TransformNode(id+'-head-pivot',scene);
  headPivot.parent = root;
  headPivot.position.y = 1.44;
  build('face',headPivot,[
    [skin,0,0.042,0,0.076,0.106,0.075],
    [skin,0,0.144,0.023,0.098,0.133,0.108],
    [skin,0,0.13,0.125,0.021,0.028,0.023],
    [dark,0,0.083,0.09,0.047,0.006,0.032],
    [knit,0,0.239,0.006,0.116,0.099,0.124],
    [jacket,0,0.213,0.008,0.121,0.041,0.129],
    ...[-1,1].flatMap((s): Section[] => [
      [skin,s*0.095,0.137,0.012,0.016,0.032,0.022],
      [dark,s*0.04,0.157,0.121,0.018,0.007,0.007],
    ]),
  ]);
  const limbs: TransformNode[] = [], knees: TransformNode[] = [];
  for (const s of [-1,1]) {
    const thigh = build('thigh'+s,root,[[denim,0,-0.19,0,0.095,0.257,0.106]]);
    thigh.position.set(s*0.094,0.907,0);
    const shin = build('shin'+s,thigh,[
      [denim,0,-0.18,-0.009,0.076,0.237,0.082],
      [canvas,0,-0.348,0,0.079,0.103,0.09],
      [dark,0,-0.405,0.044,0.086,0.072,0.154],
    ]);
    shin.position.y = -0.43;
    knees.push(shin);
    limbs.push(thigh);
  }
  for (const s of [-1,1]) {
    const arm = build('sleeve'+s,root,[
      [jacket,0,-0.105,0,0.084,0.203,0.094],
      [jacket,s*0.012,-0.341,0.026,0.071,0.174,0.081],
      [knit,s*0.012,-0.468,0.045,0.063,0.058,0.066],
      [dark,s*0.012,-0.535,0.062,0.047,0.084,0.057],
    ]);
    arm.position.set(s*0.222,1.336,0);
    limbs.push(arm);
  }
  return {root, limbs, knees, headPivot, meshes, materials:[mat],
    dispose() { root.dispose(); mat.dispose(); }};
}

export function walkCycle(bundle: ArticulatedCreatureBundle, phase: number, amplitude: number) {
  const swing = Math.sin(phase) * amplitude;
  bundle.limbs[0].rotation.x = swing;
  bundle.limbs[1].rotation.x = -swing;
  bundle.limbs[2].rotation.x = -swing * 0.86;
  bundle.limbs[3].rotation.x = swing * 0.86;
  const lift = Math.cos(phase) * amplitude * 1.36;
  if (bundle.knees) {
    bundle.knees[0].rotation.x = Math.max(0,lift);
    bundle.knees[1].rotation.x = Math.max(0,-lift);
  }
  bundle.headPivot.rotation.y = swing * 0.19;
}
