/** Dev-only fleet contact sheet: every model through the game's own GLB loader. */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { fleetModelUrl, loadGlbInstance } from '../../src/fleet/GlbVehicleLoader.ts';

const q = new URLSearchParams(location.search);
const ids = (q.get('ids') ?? 'truck-20').split(',');
const yaw = Number(q.get('yaw') ?? 0.6);
const pitch = Number(q.get('pitch') ?? 1.35);
const zoom = Number(q.get('zoom') ?? 1);
const list = FLEET_CATALOG.filter((v) => ids.some((id) => v.id.includes(id)));

const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const scene = new Scene(engine);
// ?bg=14171c renders on a flat colour with no ground (used for garage thumbnails).
const bg = q.get('bg');
scene.clearColor = bg ? Color4.FromHexString(`#${bg}ff`) : new Color4(0.62, 0.68, 0.74, 1);
const sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
sky.intensity = 0.9;
sky.groundColor = new Color3(0.35, 0.32, 0.3);
new DirectionalLight('sun', new Vector3(-0.5, -0.9, -0.6), scene).intensity = 2.2;
const ground = CreateGround('g', { width: 4000, height: 60 }, scene);
const gm = new StandardMaterial('gm', scene);
gm.diffuseColor = new Color3(0.16, 0.15, 0.14);
gm.specularColor = Color3.Black();
ground.material = gm;
ground.setEnabled(!bg);

const cols = list.length === 1 ? 1 : Math.ceil(Math.sqrt(list.length * (innerWidth / innerHeight) * 0.62));
const rows = Math.ceil(list.length / cols);
scene.activeCameras = [];
await Promise.all(list.map(async (v, i) => {
  const glb = await loadGlbInstance(scene, fleetModelUrl(v.modelPath), v.id);
  const x = (i - list.length / 2) * 40;
  glb.root.position.x = x;
  const cam = new ArcRotateCamera(`cam${i}`, Math.PI / 2 - yaw, pitch, (v.lengthM * 1.5 + 2.5) / zoom,
    new Vector3(x, v.heightM * 0.45, zoom > 1.5 ? v.lengthM * 0.32 : 0), scene);
  cam.fov = 0.6;
  cam.viewport = new Viewport((i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / rows, 1 / cols, 1 / rows);
  scene.activeCameras!.push(cam);
}));
await scene.whenReadyAsync();
scene.render();
scene.render();
document.title = `ready ${list.length}`;
