/**
 * Dev-only render profiler. In the running game's console:
 *   const p = await import('/tools/fleet/perfProbe.js'); await p.levels();
 * Holds the game loop and times real scene renders with the GPU timer, so the
 * numbers do not depend on vsync, frame generation or the quality governor.
 */
const raf = window.requestAnimationFrame.bind(window);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function controller() {
  const pick = (v) => (v && typeof v === 'object' ? (v.presetManager ? v : v.current?.presetManager ? v.current : null) : null);
  const host = [...document.querySelectorAll('*')].find((n) => Object.keys(n).some((k) => k.startsWith('__reactContainer')));
  const stack = [host[Object.keys(host).find((k) => k.startsWith('__reactContainer'))]];
  while (stack.length) {
    const f = stack.pop();
    if (!f) continue;
    for (let h = f.memoizedState, i = 0; h && typeof h === 'object' && i < 80; h = h.next, i++) {
      const c = pick(h.memoizedState);
      if (c) return c;
    }
    for (const v of Object.values(f.memoizedProps ?? {})) { const c = pick(v); if (c) return c; }
    stack.push(f.sibling, f.child);
  }
  return null;
}

export async function drive() {
  const gc = controller();
  if (gc.inMenu) {
    [...document.querySelectorAll('button')].find((b) => /Resume Drive|Start/i.test(b.textContent))?.click();
    await sleep(5000);
  }
  return gc;
}

export async function measure(scene, frames = 50) {
  const gl = scene.getEngine()._gl;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const gap = [], cpu = [], gpu = [], queries = [];
  let last = performance.now();
  for (let i = 0; i < frames; i++) {
    await new Promise((r) => raf(r));
    const t = performance.now();
    gap.push(t - last);
    last = t;
    const q = ext && gl.createQuery();
    if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    scene.render();
    cpu.push(performance.now() - t);
    if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(q); }
  }
  await sleep(150);
  for (const q of queries) {
    if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(q);
  }
  const mid = (x) => Number(x.slice(-30).sort((a, b) => a - b)[Math.min(15, x.length >> 1)]?.toFixed(1));
  return `fps ${Math.round(30000 / gap.slice(-30).reduce((a, b) => a + b, 0))} cpu ${mid(cpu)} gpu ${mid(gpu)} stall ${Math.round(Math.max(...gap.slice(1)))}`;
}

/** Holds the game loop while `fn` runs, then hands its frame request back. */
export async function held(fn) {
  const original = window.requestAnimationFrame;
  const waiting = [];
  window.requestAnimationFrame = (cb) => { waiting.push(cb); return 0; };
  await sleep(150);
  try { return await fn(); } finally {
    window.requestAnimationFrame = original;
    for (const cb of waiting) raf(cb);
  }
}

/** Render cost with one group of the scene hidden at a time. */
export async function ablate() {
  const gc = await drive();
  const scene = gc.engineManager.scene, out = [];
  await held(async () => {
    out.push(`all: ${await measure(scene, 60)}`);
    const groups = new Map();
    for (const m of scene.meshes) {
      if (!m.isEnabled() || !m.isVisible || !m.getTotalVertices()) continue;
      const key = m.name.split(/[_\-0-9]/).slice(0, 2).join('-') || m.name;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    const weight = (l) => l.reduce((t, m) => t + (m.getTotalIndices() / 3) * Math.max(1, m.thinInstanceCount || m.instances?.length || 1), 0);
    const top = [...groups].sort((a, b) => weight(b[1]) - weight(a[1])).slice(0, 14);
    for (const [key, list] of top) {
      list.forEach((m) => { m.isVisible = false; });
      out.push(`-${key} (${list.length} meshes, ${Math.round(weight(list) / 1000)}k tris): ${await measure(scene, 45)}`);
      list.forEach((m) => { m.isVisible = true; });
    }
    const sun = scene.lights[0];
    sun.shadowEnabled = false;
    out.push(`-shadow lookup: ${await measure(scene, 60)}`);
    sun.shadowEnabled = true;
    const all = scene.meshes.filter((m) => m.isVisible);
    all.forEach((m) => { m.isVisible = false; });
    out.push(`empty scene: ${await measure(scene, 45)}`);
    all.forEach((m) => { m.isVisible = true; });
  });
  return out;
}

export async function levels(preset = 'Cinematic', scalings = [2 / 3, 0.9]) {
  const gc = await drive();
  const scene = gc.engineManager.scene, engine = scene.getEngine(), out = [];
  await held(async () => {
    gc.setGraphicsPreset(preset);
    for (const lv of [0, 1, 2, 3, 4]) for (const s of lv === 0 ? scalings : scalings.slice(-1)) {
      gc.presetManager.setAdaptiveLevel(lv);
      engine.setHardwareScalingLevel(s);
      out.push(`${preset} L${lv} ${engine.getRenderWidth()}x${engine.getRenderHeight()}: ${await measure(scene)}`);
    }
  });
  return out;
}

/** Live pacing with the game loop running: what the player actually sees. */
export async function live(preset, seconds = 20) {
  const gc = await drive();
  if (preset) gc.setGraphicsPreset(preset);
  const scene = gc.engineManager.scene, engine = scene.getEngine(), rows = [];
  let real = 0, n = 0, worst = 0, last = performance.now(), sec = last;
  const obs = scene.onAfterRenderObservable.add(() => real++);
  const end = last + seconds * 1000;
  while (performance.now() < end) {
    const t = await new Promise((r) => raf(() => r(performance.now())));
    n++; worst = Math.max(worst, t - last); last = t;
    if (t - sec >= 1000) {
      rows.push(`shown ${Math.round((n * 1000) / (t - sec))} real ${Math.round((real * 1000) / (t - sec))} worst ${Math.round(worst)}ms ${engine.getRenderWidth()}x${engine.getRenderHeight()} L${gc.presetManager.getAdaptiveLevel()} fg ${gc.frameGen.isActive()}`);
      n = real = worst = 0; sec = t;
    }
  }
  scene.onAfterRenderObservable.remove(obs);
  return rows;
}
