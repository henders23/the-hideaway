// Guidance for the screen-space guide. Nothing is drawn into the Three.js scene.
const EXHIBIT_NEAR = 7.7, POST_NEAR = 7;
const dot3 = (forward, x, y, z) => (forward.x * x + forward.y * y + forward.z * z) / (Math.hypot(x, y, z) || 1);
const screenCenter = { frame: 1.62, tablet: 1.86, cabinet: 1.55, lantern: 1.75 };
const faceDepth = { frame: .075, tablet: .17, cabinet: .5, lantern: .75 };
const compact = (text, limit = 204) => text.length <= limit ? text : text.slice(0, limit).replace(/\s+\S*$/, '') + '…';

export function makeCueIndex(layout, items, areas, posts, areaAt) {
  const exhibits = Object.create(null), junctions = Object.create(null);
  for (const e of layout.exhibits) {
    const item = items[e.slot]; if (!item || !areas[item.area]) continue;
    const nx = Math.sin(e.yaw), nz = Math.cos(e.yaw), front = faceDepth[e.kind] ?? .1;
    const at = { x: e.x + nx * front, z: e.z + nz * front,
      y: (e.kind === 'tablet' || e.kind === 'lantern' ? 0 : e.y) + (screenCenter[e.kind] ?? 1.35) };
    (exhibits[item.area] ??= []).push({
      id: 'exhibit:' + e.slot, kind: 'exhibit', slot: e.slot, item, nx, nz, at,
      kicker: areas[item.area].name, title: item.title, text: compact(item.desc),
    });
  }
  for (const post of layout.guides) {
    const arms = posts[post.id], area = areaAt(post.x, post.z) || (post.id === 'post-multiplayer' ? 'open' : null);
    if (post.kind !== 'post' || !arms?.length || !area) continue;
    const at = { x: post.x, y: post.y + 1.8, z: post.z };
    (junctions[area] ??= []).push({ at, arms: arms.map((a, i) => ({
      id: 'path:' + post.id + ':' + i, kind: 'path', title: a.name, text: a.kind ? a.kind[0].toUpperCase() + a.kind.slice(1) + '.' : '',
      kicker: 'Follow the sign', to: a.to,
    })), choice: { id: 'path:' + post.id + ':sign', kind: 'path', kicker: 'At the fingerpost',
      title: 'Which way?', text: arms.map(a => a.name).join(' · ') } });
  }
  return { exhibits, junctions };
}

export function pickGuideCue(index, { area, eye, forward, visible = () => true, holding = null }) {
  const ranked = [];
  for (const e of index.exhibits[area] || []) {
    const x = e.at.x - eye.x, y = e.at.y - eye.y, z = e.at.z - eye.z;
    const keep = holding === e.id;
    const d = Math.hypot(x, z);
    if (d > EXHIBIT_NEAR + (keep ? .65 : 0) || d < .35 || Math.abs(y) > 4) continue;
    // To be worth calling out, the display must be in front of the visitor and facing the visitor.
    const f = dot3(forward, x, y, z), face = -(e.nx * x + e.nz * z) / d;
    if (f < (keep ? .84 : .92) || face < (keep ? .03 : .12)) continue;
    ranked.push([f * 1.7 - d * .026 + (keep ? .035 : 0), e]);
  }
  ranked.sort((a, b) => b[0] - a[0]);
  for (const [, e] of ranked.slice(0, 3)) if (visible(e.at)) return e;

  const choices = [];
  for (const p of [...(index.junctions[area] || []), ...(index.junctions.open || [])]) {
    const sx = p.at.x - eye.x, sz = p.at.z - eye.z, distance = Math.hypot(sx, sz);
    if (distance > POST_NEAR + (holding?.startsWith('path:') ? .5 : 0)) continue;
    const ahead = dot3(forward, sx, p.at.y - eye.y, sz);
    const planar = Math.hypot(forward.x, forward.z);
    let arm = null, align = -1;
    if (planar > .45) for (const a of p.arms) {
      const dx = a.to[0] - eye.x, dz = a.to[1] - eye.z, len = Math.hypot(dx, dz);
      if (len < 2.2) continue;
      const cos = (dx * forward.x + dz * forward.z) / (len * planar);
      if (cos < (holding === a.id ? .82 : .9)) continue;
      if (cos > align) { align = cos; arm = a; }
    }
    // Direction names come straight from the actual sign, never guessed left/right.
    if (arm) choices.push([2 + align - distance * .045, p, arm]);
    else if (ahead > .83) choices.push([1 + ahead - distance * .045, p, p.choice]);
  }
  choices.sort((a, b) => b[0] - a[0]);
  for (const [, p, c] of choices.slice(0, 2)) if (visible(p.at)) return c;
  return null;
}

export const WELCOME = { id: 'welcome', kind: 'welcome', kicker: 'Paul · Island guide',
  title: 'Welcome to the lagoon!', text: 'Click or tap the path, or use WASD or the arrow keys to move. Drag to look. Turn Sound or Music off at the top right.' };

export function createGuideTimeline(onChange) {
  let current = null, pending = null, since = 0, lostAt = null, changedAt = -100, opened = null;
  const spoken = new Map();
  const emit = (cue, t) => {
    if (current?.id === cue?.id) return;
    current = cue; lostAt = null; changedAt = t;
    if (cue) spoken.set(cue.id, t);
    onChange(cue);
  };
  function begin(t) { opened = t; emit(WELCOME, t); }
  function reset(t) { pending = null; lostAt = null; emit(null,t); }
  function tick(t, area, cue) {
    if (current?.id === WELCOME.id) {
      if (t - opened < 3.4) return;
      if (area === 'landing' && t - opened < 9 && !cue) return;
      emit(null,t - 3);
    }
    if (!cue) {
      pending = null;
      if (current && (lostAt ??= t) + 1.22 <= t) emit(null,t);
      return;
    }
    if (current?.id === cue.id) { pending = null; lostAt = null; return; }
    if (pending !== cue.id) { pending = cue.id; since = t; }
    if (current && (lostAt ??= t) + 1.22 <= t) emit(null,t - 1.55);
    const dwell = cue.kind === 'exhibit' ? .65 : .92;
    if (t - since < dwell || t - changedAt < 2.5 || t - (spoken.get(cue.id) ?? -1e4) < 27) return;
    emit(cue,t);
  }
  return { begin, reset, tick, get holding() { return current?.id ?? null; } };
}

export function mountIslandGuide({ get, focusCanvas, visitCove, openExhibit, reducedMotion }) {
  const root = get('islandGuide'), bubble = get('guideBubble'), title = get('guideTitle'), text = get('guideText');
  const kicker = get('guideKicker'), action = get('guideAction'), toggle = get('guideToggle'), live = get('guideAnnouncement');
  let entered = false, covering = false, collapsed = false, current = null, lastLive = '', now = 0;
  let waveUntil = 0;
  const render = () => {
    root.hidden = !entered || covering;
    root.dataset.state = collapsed ? 'collapsed' : current ? 'open' : 'idle';
    root.dataset.kind = current?.kind ?? '';
    root.classList.toggle('is-waving', !reducedMotion && !collapsed && current?.kind === 'welcome' && now < waveUntil);
    bubble.hidden = collapsed || !current;
    toggle.textContent = collapsed ? 'Show guide' : 'Hide guide';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    if (!current || collapsed || covering) return;
    kicker.textContent = current.kicker; title.textContent = current.title; text.textContent = current.text;
    action.hidden = current.kind === 'path';
    action.textContent = current.kind === 'welcome' ? 'Go to the Cove' : 'View exhibit';
    if (lastLive !== current.id) {
      lastLive = current.id;
      if (!reducedMotion && current.kind !== 'welcome') bubble.animate?.([
        { opacity: .45, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 235, easing: 'ease-out' });
      live.textContent = [current.title, current.text].join(' ');
    }
  };
  const timeline = createGuideTimeline(cue => { current = cue; render(); });
  // Keep the guide here when requested, but never trap focus or cover the game.
  function collapse(focus = false) {
    if (!entered || covering || collapsed) return false;
    collapsed = true; timeline.reset(now); render();
    if (focus) focusCanvas();
    return true;
  }
  toggle.addEventListener('click', () => {
    if (collapsed) { collapsed = false; render(); }
    else collapse();
  });
  action.addEventListener('click', () => {
    if (!current || collapsed || covering) return;
    const cue = current; timeline.reset(now); focusCanvas();
    if (cue.kind === 'welcome') visitCove();
    if (cue.kind === 'exhibit') openExhibit(cue);
  });
  return {
    begin(t) { entered = true; now = t; waveUntil = t + 1.7; timeline.begin(t); render(); },
    collapse,
    setModal(cover) {
      if (cover === covering) return;
      covering = cover;
      if (covering) timeline.reset(now);
      render();
    },
    update(t, area, cue) {
      now = t;
      if (!entered || covering || collapsed) return;
      if (document.activeElement !== action) timeline.tick(t, area, cue);
      if (now >= waveUntil && root.classList.contains('is-waving')) render();
    },
    get active() { return entered && !covering && !collapsed; },
    get holding() { return timeline.holding; },
  };
}
