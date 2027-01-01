import * as THREE from 'three';
import { BLOCKS, B, AIR, isSolid } from './blocks.js';
import { makeTextures } from './textures.js';
import { World, SEA, H, columnInfo } from './world.js';
import { makeMaterials, Environment, uniforms } from './render.js';
import { Animals } from './animals.js';
import { ITEMS, RECIPES, GOALS } from './items.js';
import { setSeed } from './noise.js';
import { initAudio, toggleMute, sfx, ambience } from './audio.js';

const $ = id => document.getElementById(id);
const SAVE = 'wildgrund-v1', DAY = 600;
const touch = matchMedia('(pointer: coarse)').matches;
let saved = null;
try { saved = JSON.parse(localStorage.getItem(SAVE)); } catch {}
const seed = saved?.seed ?? (Math.random() * 1e9) | 0;
setSeed(seed);

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !touch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.25 : 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !touch;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.08, 600);
camera.rotation.order = 'YXZ';
const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const { tex, canvases } = makeTextures();
const world = new World(scene, makeMaterials(tex), saved?.edits || {});
if (touch) world.radius = 4;
const env = new Environment(scene, !touch);

// --- Spielstand ---
function findSpawn() {
  for (let r = 0; r < 3000; r += 7) {
    const x = Math.round(Math.cos(r * 0.37) * r), z = Math.round(Math.sin(r * 0.37) * r), c = columnInfo(x, z);
    if (c.h <= SEA + 1 || c.h >= 36 || c.snowy || c.forest >= 0.52) continue;
    // nicht über einer Höhle oder in einem Baum starten
    let flat = true;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++)
      if (Math.abs(world.ground(x + dx, z + dz) - c.h) > 1) flat = false;
    if (flat) return [x + 0.5, c.h + 2, z + 0.5];
  }
  return [0.5, 60, 0.5];
}
const spawn = saved?.spawn || findSpawn();
const S = Object.assign({
  pos: [...spawn], yaw: 0, pitch: 0, hp: 100, food: 100, water: 100, warm: 100, stamina: 100,
  inv: {}, slot: 0, hot: [], time: 0.08, day: 1, got: {}, placedFire: false, bear: false, kills: 0,
}, saved?.state);
const pos = new THREE.Vector3(...S.pos), vel = new THREE.Vector3();
let running = false, dead = false, craftOpen = false, onGround = false, mining = null, attackCool = 0, swingT = 0, age = 0;
const keys = {};
let mouseL = false;

function save() {
  if (dead) return;
  S.pos = pos.toArray();
  try { localStorage.setItem(SAVE, JSON.stringify({ seed, spawn, edits: world.edits, state: S })); } catch {}
}
addEventListener('pagehide', save); setInterval(() => running && save(), 8000);

// --- Inventar ---
const count = k => S.inv[k] || 0;
function give(k, n = 1) {
  S.inv[k] = ITEMS[k].unique ? 1 : count(k) + n;
  S.got[k] = (S.got[k] || 0) + n;
  if (!S.hot.includes(k)) {
    const free = [...Array(9).keys()].find(i => !S.hot[i] || !count(S.hot[i]));
    if (free !== undefined) S.hot[free] = k;
  }
  drawHud(true);
}
function take(k, n = 1) { S.inv[k] = Math.max(0, count(k) - n); if (!S.inv[k]) delete S.inv[k]; drawHud(true); }
const held = () => { const k = S.hot[S.slot]; return k && count(k) ? k : null; };

const urls = {};
const icon = k => ITEMS[k].tex ? `<img src="${(urls[k] ||= canvases[ITEMS[k].tex].toDataURL())}">` : `<span>${ITEMS[k].icon}</span>`;

let toastTimer;
function toast(text) {
  $('toast').textContent = text; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600);
}

function drawHud(inventory) {
  if (inventory) {
    $('hotbar').innerHTML = [...Array(9).keys()].map(i => {
      const k = S.hot[i], has = k && count(k);
      return `<div class="slot${i === S.slot ? ' sel' : ''}" data-i="${i}"><i>${i + 1}</i>${has ? icon(k) + `<b>${count(k) > 1 ? count(k) : ''}</b>` : ''}</div>`;
    }).join('');
    const k = held();
    $('itemname').textContent = k ? ITEMS[k].name : '';
    if (craftOpen) drawCraft();
  }
  for (const s of ['hp', 'food', 'water', 'warm', 'stamina']) $(s).style.width = S[s] + '%';
  const i = GOALS.findIndex(g => !g[1](S));
  $('goal').textContent = i < 0 ? '🏆 Alle Ziele geschafft!' : `Ziel ${i + 1}/${GOALS.length}: ${GOALS[i][0]}`;
  const t = (S.time * 24 + 6) % 24;
  $('clock').textContent = `Tag ${S.day} · ${String(t | 0).padStart(2, '0')}:${String((t % 1) * 60 | 0).padStart(2, '0')} ${S.time < 0.5 ? '☀️' : '🌙'}`;
}

const nearFire = (r = 5) => [...world.lights.values()].some(l => l.id === B.campfire && Math.hypot(l.x + 0.5 - pos.x, l.y - pos.y, l.z + 0.5 - pos.z) < r);
const canCraft = r => Object.entries(r.need).every(([k, n]) => count(k) >= n) && (!r.fire || nearFire()) && !(ITEMS[r.out].unique && count(r.out));
function drawCraft() {
  $('recipes').innerHTML = RECIPES.map((r, i) => `<button data-r="${i}" ${canCraft(r) ? '' : 'disabled'}>${icon(r.out)}<div><b>${ITEMS[r.out].name}${r.n > 1 ? ' ×' + r.n : ''}</b><small>${
    Object.entries(r.need).map(([k, n]) => `<em class="${count(k) >= n ? 'ok' : ''}">${ITEMS[k].name} ${count(k)}/${n}</em>`).join(' · ')}${r.fire ? ` · <em class="${nearFire() ? 'ok' : ''}">🔥 am Lagerfeuer</em>` : ''}</small></div></button>`).join('');
  $('bag').innerHTML = Object.keys(S.inv).map(k => `<button data-k="${k}" title="${ITEMS[k].name}">${icon(k)}<b>${count(k)}</b></button>`).join('') || '<small>Noch leer – schlag auf Bäume und Gräser.</small>';
}
$('recipes').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const r = RECIPES[+b.dataset.r];
  if (!canCraft(r)) return;
  for (const [k, n] of Object.entries(r.need)) take(k, n);
  give(r.out, r.n); sfx.craft(); toast(ITEMS[r.out].name + ' hergestellt'); drawCraft();
});
$('bag').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  S.hot = S.hot.map(k => (k === b.dataset.k ? undefined : k));
  S.hot[S.slot] = b.dataset.k; drawHud(true);
});
function setCraft(open) {
  craftOpen = open; $('craft').hidden = !open; mouseL = false;
  if (open) { document.exitPointerLock?.(); drawCraft(); } else lock();
}

// --- Tiere ---
const animals = new Animals(scene, world, {
  kill(a) {
    const s = a.s;
    give('meat', s.meat); if (s.hide) give('hide', s.hide);
    S.kills++; if (a.type === 'bear') S.bear = true;
    toast(`${s.name} erlegt: +${s.meat} Fleisch${s.hide ? `, +${s.hide} Fell` : ''}`);
  },
  warn(a) {
    if (a.type === 'wolf') { sfx.wolf(); toast('🐺 Ein Wolf hat deine Witterung aufgenommen!'); }
    else { sfx.growl(); toast(`⚠️ ${a.s.name} greift an!`); }
  },
  attack(a, dmg) {
    damage(dmg, `Ein ${a.s.name} hat dich erwischt.`);
    const d = pos.clone().sub(a.pos).setY(0).normalize();
    vel.x += d.x * 7; vel.z += d.z * 7; if (onGround) vel.y = 4;
  },
});

function damage(n, cause) {
  if (dead) return;
  S.hp = Math.max(0, S.hp - n);
  if (n >= 2) { sfx.hurt(); $('flash').style.opacity = 0.8; setTimeout(() => ($('flash').style.opacity = 0), 150); }
  if (S.hp <= 0) {
    dead = true; mouseL = false; setCraft(false); document.exitPointerLock?.();
    $('cause').textContent = `${cause} Du hast bis Tag ${S.day} überlebt.`;
    $('death').hidden = false;
  }
}
$('respawn').onclick = () => {
  pos.set(...spawn); vel.set(0, 0, 0);
  Object.assign(S, { hp: 100, food: 80, water: 80, warm: 100, stamina: 100, time: 0.08, day: S.day + 1 });
  for (const a of [...animals.list]) animals.remove(a);
  dead = false; age = 0; $('death').hidden = true; lock(); drawHud(true);
};

// --- Aktionen ---
const dirV = new THREE.Vector3();
function target() {
  camera.getWorldDirection(dirV);
  const reach = ITEMS[held()]?.reach || 3.4;
  const blk = world.raycast(camera.position, dirV, 5);
  const ani = animals.pick(camera.position, dirV, Math.min(reach, blk && blk.id ? blk.t : reach));
  return { blk, ani };
}
function primary(dt) {
  const { blk, ani } = target();
  const it = ITEMS[held()] || {};
  if (ani) {
    mining = null;
    if (attackCool <= 0) {
      attackCool = it.dmg >= 9 ? 0.6 : 0.45; swingT = 0.25; sfx.hit();
      animals.hit(ani.animal, it.dmg || 2, pos);
    }
    return;
  }
  if (swingT <= 0) { swingT = 0.25; sfx.swing(); }
  if (!blk?.id) { mining = null; return; }
  const def = BLOCKS[blk.id];
  if (mining?.x !== blk.x || mining?.y !== blk.y || mining?.z !== blk.z) mining = { x: blk.x, y: blk.y, z: blk.z, p: 0, s: 0 };
  const right = def.tool && it.tool === def.tool;
  const need = def.hard * (right ? 1 / it.speed : def.tool === 'pickaxe' ? 2.2 : 1);
  mining.p += dt / Math.max(0.05, need);
  if ((mining.s -= dt) < 0) { mining.s = 0.22; sfx.dig(); }
  if (mining.p >= 1) breakBlock(blk);
}
function breakBlock({ x, y, z, id }) {
  const def = BLOCKS[id];
  mining = null; sfx.break();
  if ((id === B.ironore || id === B.coalore || id === B.stone) && ITEMS[held()]?.tool !== 'pickaxe') toast('Ohne Spitzhacke zerbröselt der Stein nutzlos.');
  else {
    if (id === B.bush) give('berry', 2 + (Math.random() * 3 | 0));
    else if (id === B.tallgrass || id === B.flower) give('fiber', 1);
    else if (id === B.leaves || id === B.pine) { if (Math.random() < 0.18) give('stick', 1); if (Math.random() < 0.08) give('fiber', 2); }
    else give(def.drop || def.key, 1);
  }
  world.set(x, y, z, AIR);
  const above = world.get(x, y + 1, z);
  if (BLOCKS[above].cross) world.set(x, y + 1, z, AIR);
}
function secondary() {
  const k = held(), it = ITEMS[k] || {};
  const { blk } = target();
  if (it.food) {
    const [f, w, h] = it.food;
    if (h > 0 && !f && S.hp >= 100) return;
    take(k); sfx.eat(); swingT = 0.25;
    S.food = Math.min(100, S.food + f); S.water = Math.min(100, S.water + w); S.hp = Math.min(100, S.hp + Math.max(0, h));
    if (h < 0) { damage(-h, 'Rohes Fleisch ist dir nicht bekommen.'); toast('Rohes Fleisch macht krank – brate es!'); }
    return;
  }
  if (blk?.water && (!blk.id || blk.water.t < blk.t)) {
    S.water = Math.min(100, S.water + 22); sfx.step(true); toast('Du trinkst frisches Wasser.'); return;
  }
  if (!blk?.id || !it.block) return;
  const into = BLOCKS[blk.id].replace;
  const x = blk.x + (into ? 0 : blk.n[0]), y = blk.y + (into ? 0 : blk.n[1]), z = blk.z + (into ? 0 : blk.n[2]);
  const cur = world.get(x, y, z);
  if (y >= H || !(cur === AIR || cur === B.water || BLOCKS[cur].replace)) return;
  const def = BLOCKS[it.block];
  if (def.cross) {
    if (!isSolid(world.get(x, y - 1, z)) || cur === B.water) return;
  } else if (x + 1 > pos.x - 0.3 && x < pos.x + 0.3 && z + 1 > pos.z - 0.3 && z < pos.z + 0.3 && y + 1 > pos.y && y < pos.y + 1.75) return;
  world.set(x, y, z, it.block); take(k); sfx.place(); swingT = 0.25;
  if (it.block === B.campfire) { S.placedFire = true; spawn.splice(0, 3, pos.x, pos.y + 0.5, pos.z); toast('🔥 Lager aufgeschlagen – hier wachst du wieder auf.'); }
}

// --- Bewegung & Überleben ---
function collides(p) {
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3); x++)
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.7); y++)
      for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3); z++)
        if (isSolid(world.get(x, y, z))) return true;
  return false;
}
function moveAxis(axis, d) {
  pos[axis] += d;
  if (!collides(pos)) return false;
  pos[axis] -= d;
  // in kleinen Schritten heranrücken
  const s = d / 8;
  for (let i = 0; i < 8; i++) { pos[axis] += s; if (collides(pos)) { pos[axis] -= s; break; } }
  return true;
}
let stepT = 0, sneaking = false, joy = { x: 0, y: 0 }, jumpBtn = false;
function physics(dt) {
  const inWater = world.get(Math.floor(pos.x), Math.floor(pos.y + 0.5), Math.floor(pos.z)) === B.water;
  let f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - joy.y, r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
  const len = Math.hypot(f, r); if (len > 1) { f /= len; r /= len; }
  sneaking = !!(keys.KeyC || keys.ControlLeft);
  const sprint = (keys.ShiftLeft || keys.ShiftRight || (touch && -joy.y > 0.95)) && f > 0 && S.stamina > 5 && S.food > 10 && !sneaking;
  const speed = (sprint ? 6.4 : sneaking ? 2 : 4.3) * (inWater ? 0.55 : 1);
  S.stamina = Math.max(0, Math.min(100, S.stamina + (sprint && len ? -14 : 12) * dt));
  const sin = Math.sin(S.yaw), cos = Math.cos(S.yaw);
  const tx = (-sin * f + cos * r) * speed, tz = (-cos * f - sin * r) * speed;
  const k = Math.min(1, dt * (onGround ? 12 : 3));
  vel.x += (tx - vel.x) * k; vel.z += (tz - vel.z) * k;
  const jump = keys.Space || jumpBtn;
  if (inWater) {
    vel.y += (jump ? 14 : -6) * dt; vel.y *= 1 - Math.min(1, dt * 3);
  } else {
    vel.y -= 26 * dt;
    if (jump && onGround) vel.y = 8.4;
  }
  vel.y = Math.max(vel.y, -40);
  const hitX = moveAxis('x', vel.x * dt), hitZ = moveAxis('z', vel.z * dt);
  if ((hitX || hitZ) && inWater && jump) vel.y = 5;
  const fall = vel.y;
  onGround = false;
  if (moveAxis('y', vel.y * dt)) {
    if (vel.y < 0) { onGround = true; if (fall < -14 && !inWater) damage(Math.round((-fall - 13) * 5), 'Du bist zu tief gestürzt.'); }
    vel.y = 0;
  }
  if ((onGround || inWater) && len > 0.1 && (stepT -= dt * speed) < 0) { stepT = 2.3; if (!sneaking) sfx.step(inWater); }
}

function survival(dt, night) {
  const c = columnInfo(Math.floor(pos.x), Math.floor(pos.z));
  const active = Math.hypot(vel.x, vel.z) > 5 ? 2.2 : 1;
  S.food = Math.max(0, S.food - dt * 0.16 * active);
  S.water = Math.max(0, S.water - dt * 0.22 * active);
  const wet = world.get(Math.floor(pos.x), Math.floor(pos.y + 0.5), Math.floor(pos.z)) === B.water;
  const roof = world.ground(Math.floor(pos.x), Math.floor(pos.z)) > pos.y + 1.8;
  let dWarm = 1.5;
  if (night > 0.5) dWarm = -0.6;
  if (c.snowy) dWarm -= 0.7;
  if (wet) dWarm -= 1.2;
  if (dWarm < 0) { if (count('coat')) dWarm *= 0.3; if (roof) dWarm *= 0.4; }
  if (nearFire()) dWarm = 8;
  S.warm = Math.max(0, Math.min(100, S.warm + dWarm * dt));
  if (!S.food) damage(dt * 1.2, 'Du bist verhungert.');
  if (!S.water) damage(dt * 1.8, 'Du bist verdurstet.');
  if (!S.warm) damage(dt * 1.5, 'Du bist erfroren.');
  if (S.food > 50 && S.water > 50 && S.warm > 40) S.hp = Math.min(100, S.hp + dt * 0.7);
  return S.warm < 30 ? 'Dir ist kalt – mach ein Feuer!' : S.water < 20 ? 'Durst! Rechtsklick auf Wasser.' : S.food < 20 ? 'Hunger! Suche Beeren oder jage.' : '';
}

// --- Hand, Auswahlrahmen ---
scene.add(camera);
const hand = new THREE.Group(); camera.add(hand);
const handMat = c => new THREE.MeshLambertMaterial({ color: c });
let handKey;
function buildHand(k) {
  handKey = k; hand.clear();
  const box = (w, h, d, c, x, y, z, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), handMat(c)); m.position.set(x, y, z); m.rotation.z = rz; hand.add(m); return m; };
  const it = ITEMS[k];
  box(0.065, 0.065, 0.34, 0xc68e6a, 0.05, -0.1, 0.14);
  if (k === 'spear' || k === 'ironspear') {
    box(0.035, 0.035, 1.1, 0x7a5632, 0, 0, -0.25);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), handMat(k === 'spear' ? 0x8a8a86 : 0xd5dbe2));
    tip.position.z = -0.88; tip.rotation.x = -Math.PI / 2; hand.add(tip);
  } else if (it?.tool) {
    box(0.04, 0.46, 0.04, 0x7a5632, 0, 0.14, -0.08);
    if (k === 'axe') box(0.05, 0.14, 0.17, 0x8a8a86, 0, 0.32, -0.14);
    else box(0.05, 0.06, 0.38, 0x8a8a86, 0, 0.37, -0.08);
  } else if (it?.block !== undefined) {
    const tx = BLOCKS[it.block].t, cv = canvases[tx[tx.length > 1 ? 1 : 0]];
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
    const m = box(0.17, 0.17, 0.17, 0xffffff, -0.02, 0.02, -0.12);
    m.material = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4 });
  } else if (it) box(0.075, 0.06, 0.075, k === 'berry' ? 0x8a1630 : k === 'meat' ? 0xb8414a : k === 'cooked' ? 0x7a4520 : 0x8f7a55, -0.01, 0, -0.12);
}
const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
scene.add(outline);

// --- Eingabe ---
const cv = renderer.domElement;
function lock() { if (!touch && running && !dead && !craftOpen) { try { cv.requestPointerLock()?.catch?.(() => {}); } catch {} } }
function look(dx, dy, s = 0.0023) { S.yaw -= dx * s; S.pitch = Math.max(-1.55, Math.min(1.55, S.pitch - dy * s)); }
addEventListener('keydown', e => {
  if (!running) return;
  keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
  if (dead) return;
  if (e.code === 'KeyE' || e.code === 'Tab') { e.preventDefault(); setCraft(!craftOpen); }
  if (e.code === 'Escape' && craftOpen) setCraft(false);
  if (e.code === 'KeyM') toast(toggleMute() ? 'Ton aus' : 'Ton an');
  if (e.code === 'KeyH') $('help').hidden = !$('help').hidden;
  const n = e.code.match(/^Digit([1-9])$/);
  if (n) { S.slot = n[1] - 1; drawHud(true); }
});
addEventListener('keyup', e => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseL = false; });
let dragging = false;
cv.addEventListener('mousedown', e => {
  if (!running || touch) return;
  initAudio();
  if (document.pointerLockElement !== cv) { lock(); dragging = true; }
  if (e.button === 0) mouseL = true;
  if (e.button === 2) secondary();
});
addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; dragging = false; mining = null; });
addEventListener('mousemove', e => { if (document.pointerLockElement === cv || dragging) look(e.movementX, e.movementY); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (running && !craftOpen) { S.slot = (S.slot + Math.sign(e.deltaY) + 9) % 9; drawHud(true); } });
$('hotbar').addEventListener('pointerdown', e => { const s = e.target.closest('.slot'); if (s) { S.slot = +s.dataset.i; drawHud(true); } });
$('closecraft').onclick = () => setCraft(false);

// Touch
if (touch) {
  document.body.classList.add('touch');
  let moveId = null, lookId = null, start, last;
  cv.addEventListener('pointerdown', e => {
    if (e.clientX < innerWidth * 0.4 && moveId === null) { moveId = e.pointerId; start = [e.clientX, e.clientY]; }
    else if (lookId === null) { lookId = e.pointerId; last = [e.clientX, e.clientY]; }
  });
  addEventListener('pointermove', e => {
    if (e.pointerId === moveId) { joy.x = Math.max(-1, Math.min(1, (e.clientX - start[0]) / 60)); joy.y = Math.max(-1, Math.min(1, (e.clientY - start[1]) / 60)); }
    if (e.pointerId === lookId) { look(e.clientX - last[0], e.clientY - last[1], 0.006); last = [e.clientX, e.clientY]; }
  });
  const up = e => { if (e.pointerId === moveId) { moveId = null; joy.x = joy.y = 0; } if (e.pointerId === lookId) lookId = null; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  const btn = (id, down, rel) => { const el = $(id); el.addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); down(); }); for (const t of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(t, () => rel?.()); };
  btn('tHit', () => (mouseL = true), () => { mouseL = false; mining = null; });
  btn('tUse', () => secondary());
  btn('tJump', () => (jumpBtn = true), () => (jumpBtn = false));
  btn('tCraft', () => setCraft(!craftOpen));
}

function start() {
  running = true; initAudio(); $('menu').hidden = true; $('hud').hidden = false; lock(); drawHud(true);
}
$('play').onclick = start;
$('reset').onclick = () => { if (confirm('Welt wirklich löschen und neu beginnen?')) { removeEventListener('pagehide', save); localStorage.removeItem(SAVE); location.reload(); } };
$('reset').hidden = !saved;
if (saved) $('play').textContent = 'Weiterspielen';

// --- Hauptschleife ---
const clock = new THREE.Clock();
let hudT = 0, soundT = 4, slow = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const pending = world.update(pos.x, pos.z, running ? 2 : 4);
  uniforms.uTime.value += dt;
  const ready = !!world.chunks.get(Math.floor(pos.x / 16) + ',' + Math.floor(pos.z / 16))?.meshes.length;
  let night = uniforms.uNight.value;
  if (running && !dead && ready) {
    age += dt;
    const before = S.time;
    S.time = (S.time + dt / DAY * (S.time > 0.5 ? 1.5 : 1)) % 1;
    if (S.time < before) { S.day++; toast(`Tag ${S.day} bricht an.`); }
    if (!craftOpen) physics(dt);
    attackCool -= dt; swingT = Math.max(0, swingT - dt);
    if (mouseL && !craftOpen) primary(dt);
    const warn = survival(dt, night);
    $('warn').textContent = warn;
    animals.update(dt, { player: pos, night, sneaking, time: uniforms.uTime.value, dead, grace: S.day === 1 && age < 90 });
    if ((soundT -= dt) < 0) { soundT = 3 + Math.random() * 7; if (night > 0.6) Math.random() < 0.15 ? sfx.wolf() : sfx.cricket(); else sfx.bird(); }
  }
  camera.position.set(pos.x, pos.y + (sneaking ? 1.32 : 1.62), pos.z);
  camera.rotation.set(S.pitch, S.yaw, 0);
  if (!running) camera.rotation.set(-0.12, uniforms.uTime.value * 0.05, 0);
  const underwater = world.get(Math.floor(pos.x), Math.floor(camera.position.y), Math.floor(pos.z)) === B.water;
  night = env.update(S.time, camera.position, underwater, world.radius).night;
  env.torches(world.lights.values(), pos, uniforms.uTime.value);
  ambience(night, underwater);

  const k = held();
  if (k !== handKey) buildHand(k);
  const sw = Math.sin(swingT / 0.25 * Math.PI);
  const bob = onGround ? Math.sin(uniforms.uTime.value * 9) * Math.min(1, Math.hypot(vel.x, vel.z) / 4) * 0.012 : 0;
  hand.position.set(0.3 - sw * 0.1, -0.24 + bob + sw * 0.05, -0.5 - sw * 0.2);
  hand.rotation.set(-sw * 0.8, 0, 0);
  hand.visible = running && !dead;

  outline.visible = false; $('mine').style.width = '0';
  if (running && !dead && ready) {
    const { blk, ani } = target();
    $('aim').textContent = ani ? `${ani.animal.s.name}  ${'❤'.repeat(Math.ceil(ani.animal.hp / ani.animal.s.hp * 5))}` : '';
    if (!ani && blk?.id) { outline.visible = true; outline.position.set(blk.x + 0.5, blk.y + 0.5, blk.z + 0.5); }
    if (mining) $('mine').style.width = Math.min(100, mining.p * 100) + '%';
  }
  if ((hudT -= dt) < 0) { hudT = 0.2; drawHud(false); }
  // schwache Geräte: Sichtweite und Schatten zurückfahren
  if (running && !pending) {
    slow = dt > 0.04 ? slow + dt : Math.max(0, slow - dt);
    if (slow > 4) {
      slow = 0;
      if (world.radius > 3) world.radius--;
      else if (env.sun.castShadow) env.sun.castShadow = false;
    }
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
window.__game = { S, pos, world, animals, give, start, setCraft, keys, frame };
