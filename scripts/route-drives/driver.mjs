// The scripted driver of the route drives. Runs inside the game page (see ../route-drives.mjs).
// It sees what a player sees (road, traffic, its own pose) and only uses throttle, brake and steering.
export function installDriver({ v, ids, dir, load, from, to, live }) {
  const dbg = window.__DEADLY_ROADS_DEBUG__, ctl = globalThis.__CTL__, path = [];
  for (const id of ids) {
    const n = 4000; let prev = null, acc = 0;
    for (let i = 0; i <= n; i++) { const s = dbg.getRoadGraphSample(id, i / n); if (prev) acc += Math.hypot(s.worldPos.x - prev.x, s.worldPos.z - prev.z); if (!prev || acc >= 0.5) { path.push({ ...s.worldPos, w: s.widthM, id, n: i / n, c: s.cliffSide, rx: s.right.x, rz: s.right.z, sh: s.shelfOffsetM ?? 0 }); acc = 0; } prev = s.worldPos; }
  }
  if (dir === 'down') path.reverse();
  const at = (x) => path.findIndex((p) => p.id === x.split('@')[0] && Math.abs(p.n - +x.split('@')[1]) < 0.002);
  const k0 = from ? at(from) : 40, kEnd = to ? at(to) : path.length - 40;
  const st = window.__RUN__ = { tr: [], k: k0, t: 0, worst: -9, worstAt: '', maxTilt: 0, tiltAt: '', off: 0, stuck: 0, slow: 0, done: false, mass: 0, hits: [], log: [], aiMin: 99, aiWait: 0, gears: '', maxRpm: 0 };
  dbg.setVehicleInputOverride({ throttle: 0.5, brake: 0, steer: 0 });
  dbg.placeVehicleForTest(path[k0].id, path[k0].n, 0, dir === 'down');
  const setLoad = () => { if (load === 'full') st.mass = dbg.setLoadForTest(v.cargoKg, v.passengers); }; setLoad();
  const near = (x, z, c) => { let b = 1e9, j = c; for (let i = Math.max(0, c - 60); i < Math.min(path.length, c + 80); i++) { const d = Math.hypot(path[i].x - x, path[i].z - z); if (d < b) { b = d; j = i; } } return [j, b]; };
  { const o = dbg.setVehicleInputOverride; dbg.setVehicleInputOverride = (c) => { window.__CMD__ = { t: +(c.throttle ?? 0).toFixed(1), b: +(c.brake ?? 0).toFixed(1) }; return o.call(dbg, c); }; }
  const E = (q, lat, h) => q.w / 2 + Math.sign(lat) * Math.sign(Math.cos(h) * q.rx - Math.sin(h) * q.rz) * q.sh;
  globalThis.__TR__ = ctl.livingWorld.trafficAI;
  // One decision of the driver, every 0.05 s of simulated time.
  const drive = () => {
    if (st.done) return;
      const s = dbg.getSnapshot(), p = s.playerPose.worldPos, q = s.playerPose.rotationQuat;
      const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
      const [k, d] = near(p.x, p.z, st.k);
      const kmh = Math.abs(s.vehicle.speedKmh);
      if (k >= kEnd) { st.done = true; return; }
      if (st.hp !== undefined && s.vehicle.damage.overallPct < st.hp - 5) st.log.push(`DROP t${st.t.toFixed(1)} ${path[k].id}@${path[k].n.toFixed(3)} ${st.hp}>${s.vehicle.damage.overallPct} pos ${JSON.stringify(p)} prev ${JSON.stringify(st.lp)} d${d.toFixed(1)} rec ${JSON.stringify(s.recovery ?? s.vehicle.recovery ?? null)?.slice(0,200)} rocks ${(s.rockfalls ?? []).map((q) => q.id + q.status).join(',')} notices ${(s.recentAlerts ?? []).slice(-2).map((q) => q.message ?? q.text ?? JSON.stringify(q)).join('|').slice(0, 200)}`);
      st.hp = s.vehicle.damage.overallPct; st.lp = { ...p };
      if (d > path[k].w) { st.off = `${path[k].id}@${path[k].n.toFixed(3)}`; st.done = true; return; }
      let aiGap = 99; for (const ai of s.livingWorld?.aiVehicles ?? s.aiVehicles ?? []) { const dx = ai.worldPos.x - p.x, dz = ai.worldPos.z - p.z; const d2 = Math.hypot(dx, dz); st.aiMin = Math.min(st.aiMin, d2); if ((dx * Math.sin(yaw) + dz * Math.cos(yaw)) > 0) aiGap = Math.min(aiGap, d2); }
      st.slow = st.back > 0 || k > st.k ? (st.back > 0 ? st.slow : 0) : st.slow + 0.05;
      if (aiGap < 25 && kmh < 3) st.aiWait += 0.05;
      if (!st.gears.endsWith(String(s.vehicle.gear))) st.gears += s.vehicle.gear; st.maxRpm = Math.max(st.maxRpm, s.vehicle.rpm ?? 0);
      if (st.slow > (aiGap < 60 ? 240 : 25)) { st.stuck = `${path[k].id}@${path[k].n.toFixed(3)} kmh=${kmh.toFixed(1)} ${st.why}`; { const tr = globalThis.__TR__; st.dump = tr.agents.filter((q) => Math.hypot(q.worldPos.x - p.x, q.worldPos.z - p.z) < 90).map((q) => `${q.id} ${q.segmentId.slice(4)}@${q.sNorm.toFixed(3)} d${q.direction} ${q.state} v${q.speedMs.toFixed(1)} lat${q.lateralOffsetM.toFixed(1)} bay=${q.targetBayId} mr${q.makeRoomS} bl${q.blockedS} L${q.lengthM} @${q.worldPos.x.toFixed(1)},${q.worldPos.y.toFixed(1)},${q.worldPos.z.toFixed(1)} f${q.forward.x.toFixed(2)},${q.forward.z.toFixed(2)}`);
        st.crt = [...(s.pedestrians ?? []), ...(s.wildlife ?? [])].filter((q) => Math.hypot(q.position.x - p.x, q.position.z - p.z) < 60).map((q) => `${q.id} ${q.state} @${q.position.x.toFixed(1)},${q.position.y.toFixed(1)},${q.position.z.toFixed(1)}`); st.me = `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`; } st.done = true; return; }
      st.k = Math.max(st.k, k);
      const curv = (c) => { const a = path[Math.max(0, c - 10)], b = path[c], e = path[Math.min(path.length - 1, c + 10)]; const h1 = Math.atan2(b.x - a.x, b.z - a.z), h2 = Math.atan2(e.x - b.x, e.z - b.z); return Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) / 5; };
      let maxCurv = 0; for (let c = k; c < Math.min(path.length - 1, k + 50); c += 5) maxCurv = Math.max(maxCurv, curv(c));
      const rz = v.axles[1], rx0 = p.x + Math.sin(yaw) * rz, rz0 = p.z + Math.cos(yaw) * rz;
      const [kr] = near(rx0, rz0, Math.max(0, k + Math.round(rz * 2)));
      const scurv = (c0) => { const c = Math.max(12, Math.min(path.length - 13, c0)); const A = path[c - 12], B = path[c], C = path[c + 12]; const d = Math.atan2(C.x - B.x, C.z - B.z) - Math.atan2(B.x - A.x, B.z - A.z); return Math.atan2(Math.sin(d), Math.cos(d)) / 6; };
      const kt = Math.min(path.length - 2, kr + Math.round(2 * (v.wheelbase * 1.25 + kmh * 0.12)));
      const reach = v.nose - v.axles[1], inward = (c) => Math.max(-1.1, Math.min(1.1, (reach * reach / 4) * scurv(c)));
      const tth = Math.atan2(path[kt + 1].x - path[kt - 1].x, path[kt + 1].z - path[kt - 1].z), off = (window.__SHIFT__ ?? 0) || inward(kt);
      const t = { x: path[kt].x + Math.cos(tth) * off, z: path[kt].z - Math.sin(tth) * off };
      const a0 = Math.atan2(t.x - rx0, t.z - rz0) - yaw, a = Math.atan2(Math.sin(a0), Math.cos(a0));
      const q1 = path[Math.min(path.length - 1, k + 2)], q0 = path[Math.max(0, k - 2)], th = Math.atan2(q1.x - q0.x, q1.z - q0.z);
      const latE = (p.x - path[k].x) * Math.cos(th) - (p.z - path[k].z) * Math.sin(th);
      let steer = Math.max(-1, Math.min(1, (1 + 0.6 * (kmh / 25) ** 2) * Math.atan((2 * v.wheelbase * Math.sin(a)) / Math.hypot(t.x - rx0, t.z - rz0)) / v.lock - 0.12 * (latE - ((window.__SHIFT__ ?? 0) || inward(k)) + (v.axles[1] ** 2 / 2) * scurv(k))));
      // Near the edge, straighten up at once, as a driver creeping along a drop would.
      if (Math.abs(latE) > E(path[k], latE, th) - 1.6) { const he = Math.atan2(Math.sin(yaw - th), Math.cos(yaw - th)), out = he * Math.sign(latE); if (out > 0.01) steer = Math.max(-1, Math.min(1, steer - 6 * he)); }
      // slow for what is coming: heading change over the next 20 m
      const f = path[Math.min(path.length - 1, k + 40)], g = path[Math.min(path.length - 1, k + 44)], h = path[Math.min(path.length - 1, k + 4)];
      const bend = Math.abs(Math.atan2(Math.sin(Math.atan2(g.x - f.x, g.z - f.z) - Math.atan2(h.x - path[k].x, h.z - path[k].z)), Math.cos(Math.atan2(g.x - f.x, g.z - f.z) - Math.atan2(h.x - path[k].x, h.z - path[k].z))));
      // brake for a vehicle in our lane ahead, as a player would
      let block = 99, who = '', shift = 0, creep = false;
      for (const ai of s.livingWorld?.aiVehicles ?? s.aiVehicles ?? []) {
        const [j, e] = near(ai.worldPos.x, ai.worldPos.z, k + 30);
        if (e > 6 || j < k - 16 || Math.abs(ai.worldPos.y - p.y) > 8) continue;
        const c0 = path[Math.max(0, j - 2)], c1 = path[Math.min(path.length - 1, j + 2)], ah = Math.atan2(c1.x - c0.x, c1.z - c0.z);
        const aiLat = (ai.worldPos.x - path[j].x) * Math.cos(ah) - (ai.worldPos.z - path[j].z) * Math.sin(ah);
        const edge = (q, lat) => q.w / 2 + Math.sign(lat) * Math.sign(Math.cos(ah) * path[j].rx - Math.sin(ah) * path[j].rz) * q.sh;
        const need = 2.42 / 2 + 1.27 + 0.2 + ((64 + (2 * v.nose) ** 2) * Math.abs(curv(j))) / 8, want = aiLat - Math.sign(aiLat || 1) * need, dist = (j - k) / 2;
        const fits = Math.abs(want) <= edge(path[j], want) - 1.27 - 30 * Math.abs(curv(j)) && Math.abs(want) <= edge(path[k], want) - 1.27 - 30 * Math.abs(curv(k));
        const away = -Math.sign(aiLat || 1), lim = Math.min(edge(path[j], away), edge(path[k], away)) - 1.45 - 30 * Math.max(Math.abs(curv(j)), Math.abs(curv(k)));
        if (Math.abs(aiLat) < need + 0.3 && fits && dist < 45 && dist > -(v.nose + 4)) { const o = Math.min(lim, want * away + 0.3); if (o > Math.abs(shift)) shift = away * o; }
        if (fits && dist > 13 && dist < 36) creep = true;
        if (Math.abs(aiLat - latE) < need - 0.12 && dist > 2 && dist < block) { block = dist; who = `${ai.id} ${ai.state} ${ai.speedKmh} aiLat${aiLat.toFixed(1)} my${latE.toFixed(1)} want${want.toFixed(1)} fits${fits}`; const A = globalThis.__TR__?.agents?.find((q) => q.id === ai.id); if (A && ai.speedKmh < 0.5) { const near2 = [...(s.pedestrians ?? []), ...(s.wildlife ?? [])].map((q) => ({ q, d: Math.hypot(q.position.x - ai.worldPos.x, q.position.z - ai.worldPos.z) })).filter((q) => q.d < 28).map((q) => `${q.q.id}:${q.d.toFixed(0)}m:${q.q.state}`); who += ` so${A.standoffS.toFixed(0)} conf${A.conflictAgeS.toFixed(0)} mr${A.makeRoomS} bl${A.blockedS} seg${A.segmentId.slice(-2)}@${A.sNorm.toFixed(3)} d${A.direction} near[${near2}]`; } }
      }
      const wasStopped = kmh < 1;
      (st.ring ??= []).push(`t${st.t.toFixed(2)} ${path[k].id.slice(4)}@${path[k].n.toFixed(3)} v${kmh.toFixed(1)} lat${latE.toFixed(2)} he${Math.atan2(Math.sin(yaw - th), Math.cos(yaw - th)).toFixed(2)} sh${(window.__SHIFT__ ?? 0).toFixed(2)} back${(st.back ?? 0).toFixed(1)} w${path[k].w.toFixed(1)} ${path[k].c} blk${block.toFixed(0)} h${s.vehicle.damage.overallPct} | ${(() => { const V = ctl.vehiclePhysics, lv = V.physicsBody.getLinearVelocity(); return `vf${(lv.x * Math.sin(yaw) + lv.z * Math.cos(yaw)).toFixed(2)} g${V.gear} rpm${V.rpm.toFixed(0)} 4L${+V.lowRange} hb${+V.handbrake} imm${+V.immobilized} door${+V.doorsOpen} fuel${V.fuelPct.toFixed(0)} air${V.airPressurePsi.toFixed(0)} slip${V.slipRatio.toFixed(2)} grd${V.wheelGrounded.map((q) => +q).join('')} N${(V.wheelNormalLoadsN.reduce((a, b) => a + b, 0) / 1000).toFixed(0)} cmd${JSON.stringify(window.__CMD__ ?? {})} road ${V.lastRoadSample?.segmentId?.slice(4)}@${V.lastRoadSample?.sNorm?.toFixed(3)} edge${s.vehicle.cliffEdgeDistM} rec${JSON.stringify(Object.fromEntries(Object.entries(ctl.recoverySystem.getStatus()).filter(([, x]) => x)))}`; })()}`); if (st.ring.length > 500) st.ring.shift();
      if (block < 40 && Math.round(st.t * 20) % 60 === 0 && st.log.length < 600) st.log.push(`t${st.t.toFixed(0)} ${path[k].id}@${path[k].n.toFixed(3)} v${kmh.toFixed(0)} gap${block.toFixed(0)} ${who}`);
      let target = Math.max(8, Math.min(22, 3.6 * Math.sqrt(0.5 / Math.max(maxCurv, 0.001))));
      if (from && Math.round(st.t * 20) % 8 === 0) { const herr = Math.atan2(Math.sin(yaw - th), Math.cos(yaw - th)); st.tr.push([path[k].n.toFixed(3), 'v' + kmh.toFixed(0), 'lat' + latE.toFixed(2), 'st' + steer.toFixed(2), 'he' + herr.toFixed(2), 'c' + curv(k).toFixed(3), 'w' + path[k].w.toFixed(1)].join(' ')); }
      window.__SHIFT__ = shift; if (shift) target = Math.min(target, 6);
      if (block < 36) target = Math.max(creep && block > 13 ? 3 : 0, (block - 20) * 1.2);
      // The bodies themselves: do not drive a corner into one, and lean away when nearly touching.
      const ov = (along) => { let m = [-9, 0]; for (const h of globalThis.__TR__?.getActiveHulls() ?? []) {
        const ai = (s.livingWorld?.aiVehicles ?? s.aiVehicles).find((q) => q.id === h.id); if (!ai || Math.abs(ai.worldPos.y - p.y) > 4) continue;
        const l = Math.hypot(h.forward.x, h.forward.z), A = [Math.sin(yaw), Math.cos(yaw)], B = [h.forward.x / l, h.forward.z / l];
        const dx = ai.worldPos.x - p.x - A[0] * along, dz = ai.worldPos.z - p.z - A[1] * along; let g = 9;
        for (const [nx, nz] of [A, [-A[1], A[0]], B, [-B[1], B[0]]]) {
          const rr = (f, hl, hw) => hl * Math.abs(f[0] * nx + f[1] * nz) + hw * Math.abs(-f[1] * nx + f[0] * nz);
          g = Math.min(g, rr(A, v.nose, 1.27) + rr(B, h.halfExtents.z, h.halfExtents.x) - Math.abs(dx * nx + dz * nz));
        }
        if (g > m[0]) m = [g, dx * Math.cos(yaw) - dz * Math.sin(yaw)];
      } return m; };
      const [o0, side0] = ov(0), [o1] = ov(0.6 + (kmh / 3.6) ** 2 / 5 + kmh / 3.6 * 0.3);
      if (o0 > -0.2) window.__SHIFT__ = -Math.sign(side0) * Math.max(0, E(path[k], -side0, th) - 1.5);
      if (o1 > 0 && o1 > o0) target = 0;
      // Careful near the edge: crawl while nudging aside or within inches of it.
      if (window.__SHIFT__) target = Math.min(target, 6);
      if (Math.abs(latE) > E(path[k], latE, th) - 1.35) target = Math.min(target, 4);
      // Too close to steer round: back up a little, as anyone would, if nothing is behind.
      st.held = kmh < 1.5 && shift && block < 18 ? (st.held ?? 0) + 0.05 : 0;
      if (st.held > 8 && ov(-3)[0] < 0) { st.back = 5; st.backs = (st.backs ?? 0) + 1; }
      st.back = Math.max(0, (st.back ?? 0) - 0.05); if (ov(-1.5)[0] > 0 || Math.abs(latE) > E(path[k], latE, th) - 1.2) st.back = 0;
      st.why = `target${target.toFixed(1)} block${block.toFixed(0)} shift${shift.toFixed(1)} ov${o0.toFixed(2)},${o1.toFixed(2)} lat${latE.toFixed(2)} steer${steer.toFixed(2)} rpm${Math.round(s.vehicle.rpm ?? 0)} gear${s.vehicle.gear} air${s.vehicle.airPressurePsi} pb${s.vehicle.parkingBrake} imm${s.vehicle.immobilized}`;
      const signed = ((p.x - (st.lx ?? p.x)) * Math.sin(yaw) + (p.z - (st.lz ?? p.z)) * Math.cos(yaw)) * 72; st.lx = p.x; st.lz = p.z; const rolling = signed < -0.2;
      if (st.back > 0) dbg.setVehicleInputOverride({ steer: Math.max(-1, Math.min(1, 2.5 * Math.atan2(Math.sin(yaw - th), Math.cos(yaw - th)) - 0.25 * ((window.__SHIFT__ ?? 0) - latE))), throttle: 0, brake: signed > -7 ? 0.7 : 0 }); else dbg.setVehicleInputOverride({ steer, throttle: rolling ? 1 : target > 0.5 && kmh < target ? 1 : 0, brake: rolling ? 0 : target < 0.5 ? (kmh > 0.8 ? 0.9 : 0) : kmh > target + 2 ? Math.min(1, 0.3 + (kmh - target) * 0.08) : 0 });
      const roadPitch = Math.atan2(path[Math.min(path.length - 1, k + 6)].y - path[Math.max(0, k - 6)].y, 6);
      const pitch = -Math.asin(2 * (q.w * q.x - q.y * q.z)), roll = Math.asin(2 * (q.x * q.y + q.w * q.z));
      const tilt = Math.max(Math.abs(pitch - roadPitch), Math.abs(roll)) * 57.3;
      if (st.t > 3 && tilt > st.maxTilt) { st.maxTilt = tilt; st.tiltAt = `${path[k].id}@${path[k].n.toFixed(3)}`; }
      for (const z of v.axles) for (const side of [-v.half, v.half]) {
        const [j, e] = near(p.x + Math.sin(yaw) * z + Math.cos(yaw) * side, p.z + Math.cos(yaw) * z - Math.sin(yaw) * side, k);
        const wex = p.x + Math.sin(yaw) * z + Math.cos(yaw) * side, wez = p.z + Math.cos(yaw) * z - Math.sin(yaw) * side, eh = path[j].w / 2 + Math.sign((wex - path[j].x) * path[j].rx + (wez - path[j].z) * path[j].rz) * path[j].sh;
        if (e - eh > st.worst) { { const wx = p.x + Math.sin(yaw) * z + Math.cos(yaw) * side, wz = p.z + Math.cos(yaw) * z - Math.sin(yaw) * side, P = path[j]; const rl = (wx - P.x) * P.rx + (wz - P.z) * P.rz;
          const ais = (s.livingWorld?.aiVehicles ?? s.aiVehicles ?? []).map((a) => ({ a, d: Math.hypot(a.worldPos.x - p.x, a.worldPos.z - p.z) })).sort((x, y) => x.d - y.d)[0]; const A = ais && path[near(ais.a.worldPos.x, ais.a.worldPos.z, k)[0]];
          st.worstWhy = `${P.c === 'none' ? 'open' : P.c === 'both' || (P.c === 'right') === (rl > 0) ? 'CLIFF' : 'wall'} side, axle${z.toFixed(0)} w${P.w.toFixed(1)} curv${curv(k).toFixed(3)} shift${(window.__SHIFT__ ?? 0).toFixed(2)} bodylat${latE.toFixed(2)} v${kmh.toFixed(0)} | ${ais ? `${ais.a.id} d${ais.d.toFixed(1)} ${ais.a.state} v${ais.a.speedKmh} rightLat${((ais.a.worldPos.x - A.x) * A.rx + (ais.a.worldPos.z - A.z) * A.rz).toFixed(2)}` : ''}`; }
          st.worst = e - eh; st.worstAt = `${path[j].id}@${path[j].n.toFixed(3)}`; }
      }
      st.t += 0.05;
  };
  let n = 0, geared = false;
  const step = ctl.stepSimulation.bind(ctl);
  if (!live) {
    // What the game had already counted while its menu was open must not change the run:
    // traffic runs on every second step, and the wind gusts have a clock of their own.
    ctl.simTick = 0;
    ctl.tacticalHazards.animTimeS = 0;
    // The game builds terrain between frames, by the clock. Here each piece is built at a fixed step.
    const streamer = ctl.chunkStreamer;
    clearTimeout(streamer.pendingTask); streamer.pendingTask = undefined;
    streamer.requestAround = (pos, vel) => {
      if (streamer.settledAt && Math.hypot(pos.x - streamer.settledAt.x, pos.z - streamer.settledAt.z) < 12) return;
      streamer.update(pos, 1, vel);
    };
  }
  ctl.stepSimulation = (dt) => {
    // The driver acts from inside the game's own fixed step in both modes, so nothing can run between two decisions.
    if (!ctl.paused && !ctl.inMenu) {
      if (n % 6 === 0) { if (n % 240 === 0) setLoad(); drive(); }
      n++;
      // Low range and diff lock go in from inside the step that reads them: a press left waiting is
      // thrown away when a dialog pauses the game first.
      if (!geared) { geared = true; ctl.triggerDiscreteAction('toggle_low_range'); ctl.triggerDiscreteAction('toggle_diff_lock'); }
    }
    if (!st.done) step(dt);
  };
  ctl.eventBus.on('vehicle:collision', (e) => {
    if (st.hits.length < 40) st.hits.push({ t: +st.t.toFixed(2), at: `${path[st.k].id}@${path[st.k].n.toFixed(3)}`, by: e.otherTag, impulse: Math.round(e.impulse), deltaVMs: +e.deltaVMs.toFixed(2), crashMs: +e.crashMs.toFixed(2), kmh: +dbg.getSnapshot().vehicle.speedKmh.toFixed(1), health: dbg.getSnapshot().vehicle.damage.overallPct });
  });
  window.__REPORT__ = () => ({ ...st, lowRange: ctl.vehiclePhysics.lowRange, diffLock: ctl.vehiclePhysics.diffLock, pct: Math.round((100 * st.k) / path.length), health: dbg.getSnapshot().vehicle.damage.overallPct, digest: JSON.stringify([dbg.getSnapshot().playerPose, (ctl.livingWorld.trafficAI.agents ?? []).map((q) => [q.id, q.segmentId, q.sNorm, q.lateralOffsetM])]) });
  window.__STEP__ = (seconds) => { if (!live) dbg.advanceSimulationForTest(seconds); return window.__REPORT__(); };
  if (live) { ctl.paused = false; ctl.inMenu = false; globalThis.__HOLD__ = false; }
}
