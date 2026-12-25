/**
 * Indoor heavy-vehicle workshop for the garage showroom. Original procedural geometry and canvas textures.
 *
 * It lives on its own render layer around wherever the vehicle is parked: the camera switches to that layer,
 * so mountain, sky and props cannot poke through the walls and are not drawn. While it is open the outdoor
 * lights are off and the hall has its own: a shadow-casting key light, a soft fill and reflections captured
 * from the hall itself. Shadows and reflections are rendered once per vehicle, not every frame.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Light } from '@babylonjs/core/Lights/light';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

export const DEFAULT_LAYER = 0x0fffffff;
export const WORKSHOP_LAYER = 0x10000000;
const HALF = 30; // hall half size, metres
const WALL_H = 10;
const FLOOR_PX = 2048;
const ONCE = 0; // RenderTargetTexture.REFRESHRATE_RENDER_ONCE

type Ctx = CanvasRenderingContext2D;
type Surface = { color: string; metallic: number; roughness: number; glow?: number };

const SURFACES = {
  steel: { color: '#5d646d', metallic: 0.85, roughness: 0.45 },
  darkSteel: { color: '#2b2f35', metallic: 0.8, roughness: 0.5 },
  chrome: { color: '#c9ced4', metallic: 1, roughness: 0.22 },
  red: { color: '#a3271d', metallic: 0.25, roughness: 0.35 },
  yellow: { color: '#d19a17', metallic: 0.2, roughness: 0.4 },
  blue: { color: '#1f4f7a', metallic: 0.3, roughness: 0.42 },
  green: { color: '#2c6045', metallic: 0.3, roughness: 0.42 },
  rubber: { color: '#111214', metallic: 0, roughness: 0.92 },
  wood: { color: '#7a5533', metallic: 0, roughness: 0.7 },
  card: { color: '#8d6f4a', metallic: 0, roughness: 0.85 },
  duct: { color: '#9aa1a8', metallic: 0.9, roughness: 0.38 },
  lamp: { color: '#fff4dc', metallic: 0, roughness: 1, glow: 1.4 },
  sky: { color: '#bcd0e2', metallic: 0, roughness: 1, glow: 0.55 },
} satisfies Record<string, Surface>;
type SurfaceName = keyof typeof SURFACES;

export class GarageWorkshop {
  private root: TransformNode | null = null;
  private ceiling: Mesh[] = [];
  private fixed: Mesh[] = [];
  private floorTexture: DynamicTexture | null = null;
  private key: DirectionalLight | null = null;
  private fill: HemisphericLight | null = null;
  private shadows: ShadowGenerator | null = null;
  private probe: ReflectionProbe | null = null;
  private saved: { sky: Color4; lights: Light[]; environment: BaseTexture | null; intensity: number } | null = null;
  private rigKey = '';
  /** Paint washed for the showroom, with what to put back. */
  private washed = new Map<PBRMaterial, { dust: BaseTexture; coat: number; coatRoughness: number }>();

  private splashes = new Map<PBRMaterial, number>();

  constructor(private readonly scene: Scene) {}

  /**
   * Call every frame while the showroom is open. `roots` are the previewed vehicle and its trailer;
   * `cameraHeightM` above the floor hides the roof for overhead views.
   */
  show(roots: TransformNode[], cameraHeightM = 3): void {
    const vehicle = roots[0];
    if (!vehicle) return;
    const root = this.root ?? this.build();
    if (!this.saved) this.open(root);
    for (const mesh of this.ceiling) mesh.setEnabled(cameraHeightM < 7.5);

    // Floor and footprint from the vehicle's own bounds, in its local frame, so a slope does not tilt it.
    vehicle.computeWorldMatrix(true);
    const rotation = new Quaternion();
    const position = new Vector3();
    vehicle.getWorldMatrix().decompose(undefined, rotation, position);
    const toLocal = Matrix.Compose(Vector3.One(), rotation, position).invert();
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = min.scale(-1);
    const casters: AbstractMesh[] = [];
    for (const node of roots) {
      for (const mesh of node.getChildMeshes(false)) {
        mesh.layerMask = DEFAULT_LAYER | WORKSHOP_LAYER;
        if (!mesh.isEnabled() || !mesh.isVisible || mesh.getTotalVertices() === 0) continue;
        casters.push(mesh);
        this.wash(mesh.material);
        if (node !== vehicle) continue;
        mesh.computeWorldMatrix(true);
        for (const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
          const p = Vector3.TransformCoordinates(corner, toLocal);
          min.minimizeInPlace(p);
          max.maximizeInPlace(p);
        }
      }
    }
    if (!Number.isFinite(min.y)) return;
    root.position.copyFrom(position).addInPlace(new Vector3(0, min.y, 0).applyRotationQuaternion(rotation));
    root.rotationQuaternion = rotation;

    const width = max.x - min.x;
    const length = max.z - min.z;
    const key = `${vehicle.uniqueId}:${casters.length}:${width.toFixed(1)}x${length.toFixed(1)}`;
    if (key === this.rigKey) return;
    this.rigKey = key;
    this.paintFloor(width, length);
    this.relight(root, rotation, casters);
  }

  hide(): void {
    const saved = this.saved;
    if (!saved) return;
    this.saved = null;
    this.rigKey = '';
    for (const [paint, before] of this.washed) {
      paint.albedoTexture = before.dust;
      paint.clearCoat.intensity = before.coat;
      paint.clearCoat.roughness = before.coatRoughness;
    }
    this.washed.clear();
    for (const [mud, alpha] of this.splashes) mud.alpha = alpha;
    this.splashes.clear();
    this.scene.clearColor.copyFrom(saved.sky);
    for (const light of saved.lights) light.setEnabled(true);
    this.key?.setEnabled(false);
    this.fill?.setEnabled(false);
    this.scene.environmentTexture = saved.environment;
    this.scene.environmentIntensity = saved.intensity;
    this.root?.setEnabled(false);
  }

  /** A vehicle on show is clean: no road-dust texture, full clearcoat. Driving keeps its weathering. */
  private wash(material: unknown): void {
    if (!(material instanceof PBRMaterial) || this.washed.has(material)) return;
    if (material.name.endsWith('-mud') && material.alpha > 0) {
      this.splashes.set(material, material.alpha);
      material.alpha = 0;
      return;
    }
    const dust = material.albedoTexture;
    if (!dust?.name.endsWith('-paint-dust')) return;
    const coat = material.clearCoat;
    this.washed.set(material, { dust, coat: coat.intensity, coatRoughness: coat.roughness });
    material.albedoTexture = null;
    coat.intensity = 1;
    coat.roughness = 0.08;
  }

  private open(root: TransformNode): void {
    const scene = this.scene;
    const own: (Light | null)[] = [this.key, this.fill];
    this.saved = {
      sky: scene.clearColor.clone(),
      lights: scene.lights.filter((light) => !own.includes(light) && light.isEnabled()),
      environment: scene.environmentTexture,
      intensity: scene.environmentIntensity,
    };
    for (const light of this.saved.lights) light.setEnabled(false);
    this.key?.setEnabled(true);
    this.fill?.setEnabled(true);
    scene.clearColor.set(0.02, 0.022, 0.026, 1);
    root.setEnabled(true);
  }

  /** Aim the key light, then re-render shadows and reflections once for this vehicle. */
  private relight(root: TransformNode, rotation: Quaternion, casters: AbstractMesh[]): void {
    const direction = new Vector3(-0.38, -0.82, -0.42).normalize().applyRotationQuaternion(rotation);
    this.key!.direction.copyFrom(direction);
    this.key!.position.copyFrom(root.position).subtractInPlace(direction.scale(30));
    this.fill!.direction.copyFrom(new Vector3(0, 1, 0).applyRotationQuaternion(rotation));
    const map = this.shadows?.getShadowMap();
    if (map) {
      map.renderList = [...casters, ...this.fixed];
      map.refreshRate = ONCE;
      map.resetRefreshCounter();
    }
    if (this.probe) {
      this.probe.position.copyFrom(root.position).addInPlace(new Vector3(0, 3, 0).applyRotationQuaternion(rotation));
      this.probe.cubeTexture.refreshRate = ONCE;
      this.probe.cubeTexture.resetRefreshCounter();
      this.scene.environmentTexture = this.probe.cubeTexture;
      this.scene.environmentIntensity = 0.9;
    }
  }

  private texture(name: string, width: number, height: number, paint: (ctx: Ctx) => void): DynamicTexture {
    const texture = new DynamicTexture(name, { width, height }, this.scene, true);
    const ctx = texture.getContext() as Ctx | null;
    if (ctx) {
      paint(ctx);
      texture.update();
    }
    texture.anisotropicFilteringLevel = 8;
    return texture;
  }

  private material(name: string, surface: Surface): PBRMaterial {
    const m = new PBRMaterial(name, this.scene);
    m.albedoColor = Color3.FromHexString(surface.color).toLinearSpace();
    m.metallic = surface.metallic;
    m.roughness = surface.roughness;
    m.fogEnabled = false;
    if (surface.glow) m.emissiveColor = Color3.FromHexString(surface.color).scale(surface.glow);
    return m;
  }

  /** Sealed concrete with stains and tyre marks, bay lines, and the grating over the inspection pit. */
  private paintFloor(widthM: number, lengthM: number): void {
    const texture = this.floorTexture;
    const ctx = texture?.getContext() as Ctx | null | undefined;
    if (!texture || !ctx) return;
    const size = FLOOR_PX;
    const px = size / (HALF * 2);
    const mid = size / 2;
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const blot = (x: number, y: number, r: number, color: string) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    ctx.fillStyle = '#7b7b78';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 260; i++) { // mottled pour
      const tone = rand() > 0.5 ? '255,255,250' : '20,20,18';
      blot(rand() * size, rand() * size, (1 + rand() * 4) * px, `rgba(${tone},0.11)`);
    }
    for (let i = 0; i < 42000; i++) { // aggregate
      const v = 60 + rand() * 130;
      ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
      const r = 1 + rand() * rand() * 4;
      ctx.fillRect(rand() * size, rand() * size, r, r);
    }
    for (let i = 0; i < 34; i++) { // oil stains near the working bays
      blot(mid + (rand() - 0.5) * 26 * px, mid + (rand() - 0.5) * 30 * px, (0.3 + rand() * 1.1) * px, 'rgba(24,18,12,0.24)');
    }
    ctx.strokeStyle = 'rgba(20,20,20,0.16)'; // tyre marks into the bay
    ctx.lineWidth = 0.5 * px;
    for (const x of [-1.15, 1.15]) {
      ctx.beginPath();
      ctx.moveTo(mid + x * px, 0);
      ctx.bezierCurveTo(mid + (x + 0.5) * px, mid * 0.5, mid + (x - 0.3) * px, mid, mid + x * px, mid + 3 * px);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(25,25,25,0.7)'; // saw-cut joints
    for (let m = 0; m <= HALF * 2; m += 6) {
      ctx.fillRect(m * px, 0, 3, size);
      ctx.fillRect(0, m * px, size, 3);
    }
    const bayW = (widthM + 3.2) * px;
    const bayL = (lengthM + 4) * px;
    ctx.strokeStyle = '#d6a524';
    ctx.lineWidth = 0.14 * px;
    ctx.strokeRect(mid - bayW / 2, mid - bayL / 2, bayW, bayL);
    ctx.strokeRect(mid + 11 * px, mid - 14 * px, 9 * px, 11 * px); // lift bay
    const pitW = 1.15 * px;
    const pitL = Math.max(3, lengthM * 0.8) * px;
    ctx.fillStyle = '#0b0c0d';
    ctx.fillRect(mid - pitW / 2, mid - pitL / 2, pitW, pitL);
    ctx.fillStyle = '#4c5158'; // grating bars
    for (let y = mid - pitL / 2; y < mid + pitL / 2; y += 0.22 * px) ctx.fillRect(mid - pitW / 2, y, pitW, 0.06 * px);
    ctx.fillStyle = '#d6a524';
    ctx.fillRect(mid - pitW / 2 - 6, mid - pitL / 2, 6, pitL);
    ctx.fillRect(mid + pitW / 2, mid - pitL / 2, 6, pitL);
    // ambient occlusion under the vehicle, on top of the cast shadow
    ctx.save();
    ctx.translate(mid, mid);
    ctx.scale(widthM * 0.72 * px, lengthM * 0.6 * px);
    const ao = ctx.createRadialGradient(0, 0, 0.35, 0, 0, 1);
    ao.addColorStop(0, 'rgba(0,0,0,0.5)');
    ao.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ao;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    const edge = ctx.createRadialGradient(mid, mid, 11 * px, mid, mid, HALF * 1.25 * px);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, size, size);
    texture.update();
  }

  private paintWall(ctx: Ctx, w: number, h: number): void {
    ctx.fillStyle = '#5a626a';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 24) { // profiled cladding
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x, 0, 6, h * 0.7);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x + 6, 0, 6, h * 0.7);
    }
    ctx.fillStyle = '#8d877d'; // blockwork
    ctx.fillRect(0, h * 0.7, w, h * 0.3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let row = 0, y = h * 0.7; y < h; y += 26, row++) {
      ctx.fillRect(0, y, w, 3);
      for (let x = (row % 2) * 30; x < w; x += 60) ctx.fillRect(x, y, 3, 26);
    }
    for (const x of [0.17, 0.5, 0.83]) { // roller doors
      const dw = w * 0.17;
      const dh = h * 0.56;
      const dx = x * w - dw / 2;
      ctx.fillStyle = '#20242a';
      ctx.fillRect(dx - 12, h - dh - 26, dw + 24, dh + 26);
      ctx.fillStyle = '#9aa0a5';
      ctx.fillRect(dx, h - dh, dw, dh);
      for (let y = h - dh; y < h; y += 22) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(dx, y, dw, 4);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(dx, y + 4, dw, 3);
      }
      for (let s = 0; s < dw; s += 40) {
        ctx.fillStyle = (s / 40) % 2 ? '#17181a' : '#d6a524';
        ctx.fillRect(dx + s, h - 16, Math.min(40, dw - s), 16);
      }
    }
    const grime = ctx.createLinearGradient(0, h * 0.86, 0, h);
    grime.addColorStop(0, 'rgba(0,0,0,0)');
    grime.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
  }

  private build(): TransformNode {
    const scene = this.scene;
    const root = new TransformNode('workshop-root', scene);
    root.setEnabled(false);
    this.root = root;

    const finish = (mesh: Mesh, name: string, material: PBRMaterial) => {
      mesh.name = name;
      mesh.material = material;
      mesh.parent = root;
      mesh.layerMask = WORKSHOP_LAYER;
      mesh.isPickable = false;
      return mesh;
    };

    this.floorTexture = this.texture('workshop-floor-tex', FLOOR_PX, FLOOR_PX, () => {});
    const floorMaterial = this.material('workshop-floor-mat', { color: '#ffffff', metallic: 0, roughness: 0.42 });
    floorMaterial.albedoTexture = this.floorTexture;
    const floor = CreatePlane('workshop-floor', { size: HALF * 2 }, scene);
    floor.rotation.x = Math.PI / 2;
    finish(floor, 'workshop-floor', floorMaterial).receiveShadows = true;

    // Walls face inwards only, so a camera that backs out of the hall looks straight through them.
    const wallMaterial = this.material('workshop-wall-mat', { color: '#ffffff', metallic: 0.25, roughness: 0.55 });
    wallMaterial.albedoTexture = this.texture('workshop-wall-tex', 2048, 512, (ctx) => this.paintWall(ctx, 2048, 512));
    for (let i = 0; i < 4; i++) {
      const wall = CreatePlane(`workshop-wall-${i}`, { width: HALF * 2, height: WALL_H }, scene);
      const a = (i * Math.PI) / 2;
      wall.position.set(Math.sin(a) * HALF, WALL_H / 2, Math.cos(a) * HALF);
      wall.rotation.y = a;
      finish(wall, `workshop-wall-${i}`, wallMaterial).receiveShadows = true;
    }

    // Props are merged per surface so the whole hall stays at a handful of draw calls.
    const low = new Map<SurfaceName, Mesh[]>();
    const high = new Map<SurfaceName, Mesh[]>();
    const add = (surface: SurfaceName, mesh: Mesh, x: number, y: number, z: number) => {
      mesh.position.set(x, y, z);
      const map = y > 6.8 ? high : low;
      const group = map.get(surface);
      if (group) group.push(mesh);
      else map.set(surface, [mesh]);
      return mesh;
    };
    const box = (s: SurfaceName, w: number, h: number, d: number, x: number, y: number, z: number) =>
      add(s, CreateBox('p', { width: w, height: h, depth: d }, scene), x, y, z);
    const cyl = (s: SurfaceName, d: number, h: number, x: number, y: number, z: number, sides = 20) =>
      add(s, CreateCylinder('p', { diameter: d, height: h, tessellation: sides }, scene), x, y, z);
    const ring = (s: SurfaceName, d: number, t: number, x: number, y: number, z: number) =>
      add(s, CreateTorus('p', { diameter: d, thickness: t, tessellation: 28 }, scene), x, y, z);
    const cable = (s: SurfaceName, radius: number, points: [number, number, number][]) =>
      add(s, CreateTube('p', { path: points.map(([x, y, z]) => new Vector3(x, y, z)), radius, tessellation: 8 }, scene), 0, 0, 0);

    // I-section columns around the hall
    const edge = HALF - 0.45;
    for (let t = -HALF + 6; t < HALF; t += 12) {
      for (const [x, z, alongX] of [[t, edge, 1], [t, -edge, 1], [edge, t, 0], [-edge, t, 0]]) {
        const w = alongX ? 0.45 : 0.08;
        const d = alongX ? 0.08 : 0.45;
        for (const k of [-0.2, 0.2]) box('steel', w, 6.8, d, x + (alongX ? 0 : k), 3.4, z + (alongX ? k : 0));
        box('steel', alongX ? 0.08 : 0.4, 6.8, alongX ? 0.4 : 0.08, x, 3.4, z);
        box('darkSteel', 0.7, 0.08, 0.7, x, 0.04, z);
      }
    }
    // roof trusses, ducts, lamps
    for (let z = -24; z <= 24; z += 8) {
      box('darkSteel', HALF * 2, 0.16, 0.16, 0, 8.6, z);
      box('darkSteel', HALF * 2, 0.16, 0.16, 0, 9.8, z);
      for (let x = -HALF; x < HALF; x += 3) {
        const brace = box('darkSteel', 0.09, 1.75, 0.09, x + 1.5, 9.2, z);
        brace.rotation.z = (x / 3) % 2 === 0 ? 0.86 : -0.86;
      }
      for (const x of [-10, 0, 10]) {
        cyl('darkSteel', 1.1, 0.32, x, 8.3, z + 4);
        cyl('lamp', 0.86, 0.06, x, 8.12, z + 4);
        cyl('darkSteel', 0.04, 1.3, x, 9.1, z + 4, 6);
      }
    }
    for (const s of [-1, 1]) {
      const duct = cyl('duct', 0.9, HALF * 1.9, s * 17, 8.0, 0);
      duct.rotation.x = Math.PI / 2;
      for (let z = -24; z <= 24; z += 6) {
        const flange = ring('duct', 0.94, 0.08, s * 17, 8.0, z);
        flange.rotation.x = Math.PI / 2;
      }
      box('yellow', 0.35, 0.6, HALF * 2, s * 23, 7.4, 0); // crane runway
      for (const z of [-20, 0, 20]) box('sky', 0.1, 1.1, 5, s * (HALF - 0.05), 8.1, z); // high windows
      for (const z of [-20, 0, 20]) box('sky', 5, 1.1, 0.1, z, 8.1, s * (HALF - 0.05));
    }
    // overhead crane bridge and hook
    box('yellow', 46, 0.55, 0.4, 0, 7.7, -21);
    box('darkSteel', 1.1, 0.45, 0.8, 6, 7.25, -21);
    cable('darkSteel', 0.025, [[6, 7.1, -21], [6, 4.4, -21]]);
    ring('yellow', 0.34, 0.09, 6, 4.2, -21).rotation.x = Math.PI / 2;

    // two-post hydraulic lift
    for (const x of [13, 18.6]) {
      const inward = x < 15 ? 1 : -1;
      box('red', 0.42, 4.4, 0.55, x, 2.2, -9);
      box('darkSteel', 0.9, 0.06, 1.1, x, 0.03, -9);
      cyl('chrome', 0.14, 2.6, x + inward * 0.3, 1.3, -9);
      box('red', 0.5, 0.35, 0.65, x, 4.55, -9);
      for (const dz of [-1.1, 1.1]) {
        const arm = box('darkSteel', 1.7, 0.14, 0.18, x + inward * 0.9, 1.15, -9 + dz * 0.55);
        arm.rotation.y = -dz * inward * 0.45;
        cyl('rubber', 0.3, 0.1, x + inward * 1.65, 1.27, -9 + dz);
      }
    }
    cable('rubber', 0.035, [[13, 4.6, -9], [15.8, 4.9, -9], [18.6, 4.6, -9]]);

    // tool cabinets with drawers, rail handles and casters
    for (let i = 0; i < 4; i++) {
      const z = -13 + i * 2.2;
      box('red', 0.85, 1.15, 1.8, -18, 0.75, z);
      box('darkSteel', 0.95, 0.07, 1.9, -18, 1.36, z);
      for (let d = 0; d < 5; d++) box('chrome', 0.05, 0.035, 1.5, -17.55, 0.34 + d * 0.21, z);
      for (const dz of [-0.75, 0.75]) cyl('rubber', 0.2, 0.12, -17.75, 0.1, z + dz).rotation.z = Math.PI / 2;
      box('card', 0.35, 0.22, 0.4, -18.05, 1.5, z - 0.4);
      cyl('blue', 0.18, 0.34, -18, 1.57, z + 0.45);
    }
    // workbench, vice and tool board
    box('wood', 1.2, 0.14, 4.8, -18, 0.98, 0.6);
    for (const z of [-1.6, 0.6, 2.8]) box('darkSteel', 1.0, 0.9, 0.12, -18, 0.46, z);
    box('blue', 0.3, 0.22, 0.34, -17.7, 1.16, 2.2);
    cyl('chrome', 0.05, 0.5, -17.45, 1.16, 2.2).rotation.z = Math.PI / 2;
    box('darkSteel', 0.08, 1.8, 4.8, -18.75, 2.3, 0.6);
    for (let i = 0; i < 11; i++) {
      box('chrome', 0.05, 0.35 + (i % 4) * 0.16, 0.07, -18.68, 2.3, -1.4 + i * 0.4);
      if (i % 3 === 0) ring('chrome', 0.22, 0.05, -18.68, 2.95, -1.4 + i * 0.4).rotation.z = Math.PI / 2;
    }
    // parts shelving
    for (const z of [-24, -18, 17, 23]) {
      for (const dz of [-1.7, 1.7]) for (const dx of [-0.45, 0.45]) box('blue', 0.08, 3.2, 0.08, -24 + dx, 1.6, z + dz);
      for (const y of [0.4, 1.4, 2.4, 3.2]) {
        box('yellow', 1.05, 0.07, 3.5, -24, y, z);
        if (y < 3) for (let i = 0; i < 3; i++) box('card', 0.8, 0.45 + ((i + z) & 1) * 0.2, 0.8, -24, y + 0.3, z - 1.1 + i * 1.1);
      }
    }
    // tyre rack and stacks with steel hubs
    for (const [x, z, n] of [[-16, 9, 4], [-16, 10.7, 3], [-14.6, 9.8, 2], [16, 12, 3]]) {
      for (let i = 0; i < n; i++) ring('rubber', 1.05, 0.42, x, 0.22 + i * 0.4, z);
      cyl('chrome', 0.5, 0.12, x, 0.22 + (n - 1) * 0.4, z);
    }
    // drums, compressor, welding cart, engine hoist, trolley jack, jack stands, extinguishers, hose reel
    for (const [x, z, s] of [[17, 1, 'green'], [17.9, 2.1, 'blue'], [16.8, 2.8, 'green']] as const) {
      cyl(s, 0.62, 0.95, x, 0.48, z);
      for (const y of [0.3, 0.68]) ring('darkSteel', 0.63, 0.04, x, y, z);
    }
    cyl('blue', 0.8, 1.9, 17.5, 0.75, -2.8).rotation.x = Math.PI / 2;
    box('darkSteel', 0.6, 0.5, 0.8, 17.5, 1.4, -2.8);
    ring('chrome', 0.4, 0.06, 17.15, 1.4, -2.8).rotation.z = Math.PI / 2;
    cable('rubber', 0.03, [[17.3, 1.3, -2.8], [16.2, 0.05, -3.2], [14, 0.05, -5], [13.4, 0.9, -8.6]]);
    for (const dx of [0, 0.36]) {
      cyl(dx ? 'red' : 'green', 0.28, 1.4, 15 + dx, 0.75, 6);
      cyl('chrome', 0.1, 0.16, 15 + dx, 1.52, 6);
    }
    box('darkSteel', 0.8, 0.1, 0.55, 15.18, 0.12, 6);
    cable('rubber', 0.02, [[15, 1.55, 6], [15.6, 1.1, 6.6], [15.4, 0.04, 7.4]]);
    box('yellow', 0.16, 2.3, 0.16, -13, 1.2, -16);
    const jib = box('yellow', 0.14, 0.14, 2.3, -13, 2.45, -15.1);
    jib.rotation.x = -0.25;
    for (const dx of [-0.6, 0.6]) box('yellow', 0.12, 0.12, 2, -13 + dx, 0.12, -15.3);
    cable('chrome', 0.02, [[-13, 2.7, -14], [-13, 1.5, -14]]);
    box('red', 0.55, 0.24, 1.5, -9.5, 0.2, 13).rotation.y = 0.5;
    cable('chrome', 0.03, [[-9.2, 0.25, 13.6], [-8.6, 0.9, 14.8]]);
    for (const z of [11, 12.3, 13.6]) add('yellow', CreateCylinder('p', { diameterTop: 0.14, diameterBottom: 0.62, height: 0.7, tessellation: 4 }, scene), -12.5, 0.35, z);
    for (const [x, z] of [[-HALF + 0.7, -6], [-HALF + 0.7, 8], [HALF - 0.7, 2]]) {
      cyl('red', 0.3, 0.75, x, 1.2, z);
      cyl('chrome', 0.1, 0.14, x, 1.65, z);
    }
    ring('darkSteel', 1.1, 0.12, HALF - 0.6, 2.6, -8).rotation.z = Math.PI / 2;
    ring('rubber', 0.85, 0.2, HALF - 0.6, 2.6, -8).rotation.z = Math.PI / 2;
    cable('rubber', 0.035, [[HALF - 0.6, 2.1, -8], [HALF - 2, 0.05, -7], [22, 0.05, -4]]);
    for (const s of [-1, 1]) cable('darkSteel', 0.05, [[s * (HALF - 0.6), 5.6, -HALF + 2], [s * (HALF - 0.6), 5.4, 0], [s * (HALF - 0.6), 5.6, HALF - 2]]);

    const materials = new Map<SurfaceName, PBRMaterial>();
    for (const [map, tag] of [[low, 'props'], [high, 'roof']] as const) {
      for (const [name, meshes] of map) {
        const material = materials.get(name) ?? this.material(`workshop-mat-${name}`, SURFACES[name]);
        materials.set(name, material);
        // tubes and builders share one vertex layout, so each surface merges into a single mesh
        const merged = finish(Mesh.MergeMeshes(meshes, true, true)!, `workshop-${tag}-${name}`, material);
        if (tag === 'roof') this.ceiling.push(merged);
        else {
          merged.receiveShadows = true;
          this.fixed.push(merged);
        }
      }
    }

    this.key = new DirectionalLight('workshop-key', new Vector3(0, -1, 0), scene);
    this.key.intensity = 2.6;
    this.key.diffuse = new Color3(1, 0.95, 0.86);
    this.fill = new HemisphericLight('workshop-fill', new Vector3(0, 1, 0), scene);
    this.fill.intensity = 0.55;
    this.fill.diffuse = new Color3(0.78, 0.85, 1);
    this.fill.groundColor = new Color3(0.28, 0.24, 0.2);
    const mapSize = scene.getEngine().getRenderWidth() < 900 ? 1024 : 2048;
    this.shadows = new ShadowGenerator(mapSize, this.key);
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.filteringQuality = ShadowGenerator.QUALITY_HIGH;
    this.shadows.bias = 0.0015;
    this.shadows.normalBias = 0.02;
    this.probe = new ReflectionProbe('workshop-probe', 128, scene);
    this.probe.renderList!.push(...root.getChildMeshes(false) as Mesh[]);
    return root;
  }
}
