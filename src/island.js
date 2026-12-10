// Where people can walk: discs (decks, landings, cave floors) and segments (bridges, stairs, stepping stones), with
// round obstacles (columns, the fountain, exhibits). Height comes from whatever the visitor stands on. A small graph
// over the same shapes finds a way along the paths when someone clicks somewhere far off.
export function makeWalk(L) {
  const discs = L.walk.discs, segs = L.walk.segs, obst = L.walk.obst;
  function heightAt(x, z) {
    let best = -Infinity;
    for (const d of discs) { const dx = x - d[0], dz = z - d[1]; if (dx * dx + dz * dz <= d[2] * d[2] && d[3] > best) best = d[3]; }
    for (const s of segs) {
      const vx = s[3] - s[0], vz = s[4] - s[1], l2 = vx * vx + vz * vz || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - s[0]) * vx + (z - s[1]) * vz) / l2));
      const px = s[0] + vx * t - x, pz = s[1] + vz * t - z;
      if (px * px + pz * pz <= (s[6] / 2) * (s[6] / 2)) { const y = s[2] + (s[5] - s[2]) * t; if (y > best) best = y; }
    }
    return best;
  }
  const blocked = (x, z, pad = 0) => obst.some((o) => (x - o[0]) ** 2 + (z - o[1]) ** 2 < (o[2] + pad) ** 2);
  const ok = (x, z) => heightAt(x, z) > -1e9 && !blocked(x, z);
  function clear(ax, az, bx, bz, step = 0.4) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / step));
    let prev = heightAt(ax, az);
    for (let i = 1; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, h = heightAt(x, z); if (h < -1e9 || blocked(x, z, 0.15) || Math.abs(h - prev) > 0.62) return false; prev = h; }
    return true;
  }

  // ---- the graph: disc centres (and a ring of points round the big ones), segment ends ----
  const nodes = [];
  const add = (x, z) => { if (!ok(x, z)) return; for (const n of nodes) if (Math.hypot(n.x - x, n.z - z) < 0.5) return; nodes.push({ x, z, e: [] }); };
  for (const d of discs) { add(d[0], d[1]); if (d[2] > 3.5) for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; add(d[0] + Math.cos(a) * d[2] * 0.86, d[1] + Math.sin(a) * d[2] * 0.86); } }
  for (const s of segs) { add(s[0], s[1]); add(s[3], s[4]); const n = Math.floor(Math.hypot(s[3] - s[0], s[4] - s[1]) / 4); for (let k = 1; k < n; k++) add(s[0] + ((s[3] - s[0]) * k) / n, s[1] + ((s[4] - s[1]) * k) / n); }
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j], d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < 9 && clear(a.x, a.z, b.x, b.z)) { a.e.push([j, d]); b.e.push([i, d]); }
  }
  function nearest(x, z) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < nodes.length; i++) { const n = nodes[i], d = Math.hypot(n.x - x, n.z - z); if (d < bd && d < 14 && clear(x, z, n.x, n.z)) { bd = d; best = i; } }
    return best;
  }
  function route(ax, az, bx, bz) {
    if (clear(ax, az, bx, bz)) return [[bx, bz]];
    const s = nearest(ax, az), g = nearest(bx, bz); if (s < 0 || g < 0) return null;
    const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
    dist[s] = 0;
    for (;;) {
      let u = -1, bd = Infinity; for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
      if (u < 0 || u === g) break; done[u] = 1;
      for (const [v, w] of nodes[u].e) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
    if (!isFinite(dist[g])) return null;
    const out = [[bx, bz]]; for (let u = g; u >= 0; u = prev[u]) out.unshift([nodes[u].x, nodes[u].z]);
    return out;
  }
  // a point on the walkable surface along a sight line (for clicking where to go)
  function pick(origin, dir, maxD = 70) {
    for (let d = 0.6; d < maxD; d += 0.25) {
      const x = origin.x + dir.x * d, y = origin.y + dir.y * d, z = origin.z + dir.z * d, h = heightAt(x, z);
      if (h > -1e9 && y <= h + 0.12 && y >= h - 0.8) return blocked(x, z) ? null : { x, z, y: h };
      if (y < -1) return null;
    }
    return null;
  }
  return { heightAt, blocked, ok, clear, route, pick, nodes };
}
