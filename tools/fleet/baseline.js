/**
 * Dev-only 150 s baseline drive: a key-pressing autopilot follows the road
 * while every scene render is timed. In the game console:
 *   const b = await import('/tools/fleet/baseline.js'); b.run('chase'); // then b.result
 */
import { controller, drive } from './perfProbe.js';

export let result = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const held = new Set();
function key(code, down) {
  if (held.has(code) === down) return;
  down ? held.add(code) : held.delete(code);
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
}

export async function run(camera, seconds = 150, vehicle = 'fleet-truck-20-flatbed') {
  result = null;
  let gc = controller();
  for (let i = 0; !gc && i < 30; i++) { await sleep(1000); gc = controller(); }
  await drive();
  gc.selectVehicle(vehicle);
  for (let i = 0; i < 30 && gc.vehicleBundle?.vehicleId !== vehicle; i++) await sleep(800);
  gc.saveGame.credits = Math.max(gc.saveGame.credits, 100000);
  gc.repairAll(vehicle);
  window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-01', 0.03);
  gc.setGraphicsPreset('High');
  await sleep(1500);
  gc.setGraphicsPreset('Cinematic');
  gc.setCameraMode(camera);
  await sleep(500);

  const frames = [];
  const scene = gc.engineManager.scene;
  let last = performance.now();
  const obs = scene.onAfterRenderObservable.add(() => {
    const now = performance.now();
    if (now - last > 4) frames.push(now - last); // skip mirror/extra renders in one frame
    last = now;
  });
  const start = performance.now();
  let metres = 0, offRoadS = 0, prev = null, hidden = 0;
  while (performance.now() - start < seconds * 1000) {
    const pos = gc.vehiclePhysics.getWorldPosition(gc.originManager.getOriginOffset());
    const near = gc.roadGraph.findClosestSample(pos);
    const len = gc.roadGraph.getSegmentActualLengthM(near.segmentId);
    let id = near.segmentId, s = near.sNorm + 9 / len;
    if (s > 1) {
      const n = Number(id.slice(-2)) + 1;
      const next = id.slice(0, -2) + String(n).padStart(2, '0');
      if (gc.roadGraph.getSegment(next)) { id = next; s = 0.05; } else s = 1;
    }
    const aim = gc.roadGraph.sampleSegment(id, s).worldPos;
    const f = gc.vehicleBundle.bodyRoot.forward;
    let err = Math.atan2(aim.x - pos.x, aim.z - pos.z) - Math.atan2(f.x, f.z);
    err = Math.atan2(Math.sin(err), Math.cos(err));
    key('KeyD', err > 0.06);
    key('KeyA', err < -0.06);
    const step = prev ? Math.hypot(pos.x - prev.x, pos.z - prev.z) : 0;
    prev = pos;
    if (step < 20) metres += step;
    const kmh = (step / 0.1) * 3.6;
    key('KeyW', kmh < 14);
    key('KeyS', kmh > 22);
    if (Math.abs(pos.y - near.worldPos.y) > 4) offRoadS += 0.1;
    if (document.visibilityState !== 'visible') hidden++;
    await sleep(100);
  }
  for (const c of [...held]) key(c, false);
  scene.onAfterRenderObservable.remove(obs);
  const sorted = [...frames].sort((a, b) => a - b);
  const at = (q) => +sorted[Math.floor(q * (sorted.length - 1))].toFixed(1);
  const later = frames.slice(Math.floor(frames.length * 0.25));
  const ls = [...later].sort((a, b) => a - b);
  const e = scene.getEngine();
  result = {
    valid: hidden === 0, // a hidden page throttles its frames
    camera, seconds, renderer: e.isWebGPU ? 'webgpu' : 'webgl2',
    fps: +((1000 * frames.length) / frames.reduce((a, b) => a + b, 0)).toFixed(1),
    p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1),
    over50ms: frames.filter((x) => x > 50).length,
    p95AfterSettling: +ls[Math.floor(0.95 * (ls.length - 1))].toFixed(1),
    over50msAfterSettling: later.filter((x) => x > 50).length,
    level: gc.presetManager.getAdaptiveLevel?.() ?? null,
    resolution: `${e.getRenderWidth()}x${e.getRenderHeight()}`,
    frameGen: gc.frameGen.isActive(),
    metres: Math.round(metres), offRoadS: Math.round(offRoadS), hiddenSamples: hidden,
  };
  return result;
}
