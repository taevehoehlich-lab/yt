import * as THREE from 'three';
import { makeTextures } from './textures.js';
import { World, TILE } from './world.js';
import { makeFlora, wind } from './flora.js';
import { height, slope, climate, snowAt } from './terrain.js';
import { Environment, uniforms } from './render.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Animals } from './animals.js';
import { ITEMS, RECIPES, GOALS } from './items.js';
import { setSeed } from './noise.js';
import { initAudio, toggleMute, sfx, ambience } from './audio.js';

const $ = id => document.getElementById(id);
const SAVE = 'wildgrund-v2', DAY = 600;
const touch = matchMedia('(pointer: coarse)').matches;
let saved = null;
try { saved = JSON.parse(localStorage.getItem(SAVE)); } catch {}
const seed = saved?.seed ?? (Math.random() * 1e9) | 0;
setSeed(seed);

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !touch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !touch;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 1500);
camera.rotation.order = 'YXZ';
// Nachbearbeitung: sanftes Überstrahlen von Sonne und Feuer
let composer = null;
if (!touch) {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.5, 1.1));
  composer.addPass(new OutputPass());
}
const resize = () => {
  renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); composer?.setPixelRatio(renderer.getPixelRatio());
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
};
addEventListener('resize', resize); resize();

const T = makeTextures(), flora = makeFlora(T);
const world = new World(scene, flora, saved?.world);
if (touch) { world.radius = 3; world.grassRange = 24; world.grassStep = 0.85; }
const env = new Environment(scene, !touch, T.water, !touch);

// --- Spielstand ---
function findSpawn() {
  // Wiese am Waldrand, möglichst in Wassernähe
  for (let pass = 0; pass < 2; pass++) for (let r = 0; r < 2500; r += 5) {
    const x = Math.cos(r * 0.37) * r, z = Math.sin(r * 0.37) * r, h = height(x, z), c = climate(x, z);
    if (h < 1.5 || h > 8 || slope(x, z) > 0.35 || c.forest > 0.5 || c.forest < 0.4 || snowAt(x, z, h) > 0.1) continue;
    if (pass || [0, 1, 2, 3, 4, 5, 6, 7].some(i => height(x + Math.cos(i * 0.785) * 30, z + Math.sin(i * 0.785) * 30) < -0.3)) return [x, h + 0.1, z];
  }
  return [0, Math.max(1, height(0, 0)) + 1, 0];
}
const spawn = saved?.spawn || findSpawn();
const S = Object.assign({
  pos: [...spawn], yaw: 0, pitch: 0, hp: 100, food: 100, water: 100, warm: 100, stamina: 100,
  inv: {}, slot: 0, hot: [], time: 0.06, day: 1, got: {}, placedFire: false, bear: false, kills: 0,
}, saved?.state);
const pos = new THREE.Vector3(...S.pos), vel = new THREE.Vector3();
let running = false, dead = false, craftOpen = false, onGround = false, mining = null, attackCool = 0, swingT = 0, age = 0;
const keys = {};
let mouseL = false, pluckCool = 0;

function save() {
  if (dead) return;
  S.pos = pos.toArray();
  try { localStorage.setItem(SAVE, JSON.stringify({ seed, spawn, world: world.save(), state: S })); } catch {}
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

const icon = k => `<span>${ITEMS[k].icon}</span>`;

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

const nearFire = (r = 5) => world.objects.some(l => l.type === 'campfire' && Math.hypot(l.x - pos.x, l.y - pos.y, l.z - pos.z) < r);
const canCraft = r => Object.entries(r.need).every(([k, n]) => count(k) >= n) && (!r.fire || nearFire()) && !(ITEMS[r.out].unique && count(r.out));
function drawCraft() {
  $('recipes').innerHTML = RECIPES.map((r, i) => `<button data-r="${i}" ${canCraft(r) ? '' : 'disabled'}>${icon(r.out)}<div><b>${ITEMS[r.out].name}${r.n > 1 ? ' ×' + r.n : ''}</b><small>${
    Object.entries(r.need).map(([k, n]) => `<em class="${count(k) >= n ? 'ok' : ''}">${ITEMS[k].name} ${count(k)}/${n}</em>`).join(' · ')}${r.fire ? ` · <em class="${nearFire() ? 'ok' : ''}">🔥 am Lagerfeuer</em>` : ''}</small></div></button>`).join('');
  $('bag').innerHTML = Object.keys(S.inv).map(k => `<button data-k="${k}" title="${ITEMS[k].name}">${icon(k)}<b>${count(k)}</b></button>`).join('') || '<small>Noch leer – hebe Steine und Äste auf.</small>';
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
    hand.visible = false;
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
  const hit = world.raycast(camera.position, dirV, 5);
  const ani = animals.pick(camera.position, dirV, Math.min(reach, hit && (hit.item || hit.built || hit.ground) ? hit.t : reach));
  return { hit, ani };
}
const NAMES = { tree: 'Baum', rock: 'Felsen', bush: 'Beerenstrauch', stone: 'Stein', branch: 'Ast' };
const itemName = o => (o.type === 'rock' && o.kind > 1 ? (o.kind === 2 ? 'Kohlefelsen' : 'Eisenfelsen') : NAMES[o.type]);
function primary(dt) {
  const { hit, ani } = target();
  const it = ITEMS[held()] || {};
  if (ani) {
    mining = null;
    if (attackCool <= 0) { attackCool = it.dmg >= 9 ? 0.6 : 0.45; swingT = 0.25; sfx.hit(); animals.hit(ani.animal, it.dmg || 2, pos); }
    return;
  }
  if (swingT <= 0) { swingT = 0.25; sfx.swing(); }
  const o = hit && (hit.item || hit.built);
  if (o && hit.t < 3.6) {
    if (mining?.o !== o) mining = { o, p: 0, s: 0 };
    const speed = o.type === 'tree' || o.type === 'wall' ? (it.tool === 'axe' ? it.speed : 1) : o.type === 'rock' ? (it.tool === 'pickaxe' ? it.speed : 0.45) : 1;
    mining.p += dt * speed / o.hp;
    if ((mining.s -= dt) < 0) { mining.s = 0.24; if (o.hp > 0.5) sfx.dig(); }
    if (mining.p >= 1) gather(o, !!hit.built);
    return;
  }
  mining = null;
  // Fasern: ins Gras greifen
  if (hit?.ground && hit.t < 3.2 && pluckCool <= 0) {
    const { x, y, z } = hit.ground;
    if (y > 1.1 && y < 27 && slope(x, z) < 0.8 && snowAt(x, z, y) < 0.4) { pluckCool = 0.7; give('fiber', 1); sfx.step(false); }
  }
}
function gather(o, built) {
  mining = null; sfx.break();
  if (built) { world.removeObject(o); give(o.type, 1); return; }
  const tool = ITEMS[held()]?.tool;
  if (o.type === 'tree') { give('log', Math.round(3 + o.s * 2)); give('stick', 1 + (Math.random() * 3 | 0)); }
  else if (o.type === 'rock') {
    if (tool === 'pickaxe') { give('rock', Math.round(2 + o.s * 2)); if (o.kind === 2) give('coal', 3); if (o.kind === 3) give('iron', 3); }
    else if (o.kind > 1) toast('Für das Erz brauchst du eine Spitzhacke.');
    else give('rock', 2);
    if (tool !== 'pickaxe' && o.kind > 1) return;
  } else if (o.type === 'bush') { give('berry', 3 + (Math.random() * 3 | 0)); give('fiber', 1); }
  else if (o.type === 'stone') give('rock', 1);
  else give('stick', 2);
  world.harvest(o);
}
function secondary() {
  const k = held(), it = ITEMS[k] || {};
  const { hit } = target();
  if (it.food) {
    const [f, w, h] = it.food;
    if (h > 0 && !f && S.hp >= 100) return;
    take(k); sfx.eat(); swingT = 0.25;
    S.food = Math.min(100, S.food + f); S.water = Math.min(100, S.water + w); S.hp = Math.min(100, S.hp + Math.max(0, h));
    if (h < 0) { damage(-h, 'Rohes Fleisch ist dir nicht bekommen.'); toast('Rohes Fleisch macht krank – brate es!'); }
    return;
  }
  if (hit?.water && (!hit.ground || hit.water.t < hit.t)) {
    S.water = Math.min(100, S.water + 22); sfx.step(true); toast('Du trinkst frisches Wasser.'); return;
  }
  if (!it.build) return;
  const d = it.build === 'tent' ? 3 : 2.2, x = pos.x - Math.sin(S.yaw) * d, z = pos.z - Math.cos(S.yaw) * d, h = height(x, z);
  if (h < 0.2 || slope(x, z) > 0.7 || Math.abs(h - pos.y) > 1.6 || world.blocked(x, z, it.build === 'torch' ? 0.1 : 0.7, h)) { toast('Hier ist kein Platz dafür.'); return; }
  world.place(it.build, x, z, S.yaw); take(k); sfx.place(); swingT = 0.25;
  if (it.build === 'campfire' || it.build === 'tent') {
    spawn.splice(0, 3, pos.x, pos.y + 0.2, pos.z); toast('🔥 Lager aufgeschlagen – hier wachst du wieder auf.');
    if (it.build === 'campfire') S.placedFire = true;
  }
}

// --- Bewegung & Überleben ---
const deep = () => height(pos.x, pos.z) < -1.2 && pos.y < -0.7;
let stepT = 0, sneaking = false, joy = { x: 0, y: 0 }, jumpBtn = false;
function moveFlat(dx, dz) {
  const nx = pos.x + dx, nz = pos.z + dz, h = height(nx, nz);
  if (onGround && (h - pos.y) / (Math.hypot(dx, dz) || 1) > 1.35) return false; // zu steil
  if (h > pos.y + 0.6 || world.blocked(nx, nz, 0.3, pos.y)) return false;
  pos.x = nx; pos.z = nz;
  return true;
}
function physics(dt) {
  const inWater = deep();
  let f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - joy.y, r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
  const len = Math.hypot(f, r); if (len > 1) { f /= len; r /= len; }
  sneaking = !!(keys.KeyC || keys.ControlLeft);
  const sprint = (keys.ShiftLeft || keys.ShiftRight || (touch && -joy.y > 0.95)) && f > 0 && S.stamina > 5 && S.food > 10 && !sneaking;
  const wade = !inWater && pos.y < -0.3 ? 0.65 : 1;
  const speed = (sprint ? 6.6 : sneaking ? 2 : 4.2) * (inWater ? 0.5 : wade);
  S.stamina = Math.max(0, Math.min(100, S.stamina + (sprint && len ? -14 : 12) * dt));
  const sin = Math.sin(S.yaw), cos = Math.cos(S.yaw);
  const k = Math.min(1, dt * (onGround ? 12 : 3));
  vel.x += ((-sin * f + cos * r) * speed - vel.x) * k;
  vel.z += ((-cos * f - sin * r) * speed - vel.z) * k;
  const jump = keys.Space || jumpBtn;
  if (inWater) { vel.y += (-1.15 - pos.y) * 14 * dt; vel.y *= 1 - Math.min(1, dt * 3); }
  else { vel.y = Math.max(-40, vel.y - 22 * dt); if (jump && onGround) { vel.y = 7.2; onGround = false; } }
  // getrennte Achsen, damit man an Hindernissen entlanggleitet
  if (!moveFlat(vel.x * dt, vel.z * dt) && !moveFlat(vel.x * dt, 0)) moveFlat(0, vel.z * dt);
  pos.y += vel.y * dt;
  const h = height(pos.x, pos.z);
  if (pos.y <= h || (onGround && vel.y <= 0 && pos.y - h < 0.45)) {
    if (vel.y < -13 && !inWater) damage(Math.round((-vel.y - 12) * 5), 'Du bist zu tief gestürzt.');
    pos.y = h; vel.y = 0; onGround = true;
  } else onGround = false;
  if ((onGround || inWater) && len > 0.1 && (stepT -= dt * speed) < 0) { stepT = 2.3; if (!sneaking) sfx.step(pos.y < 0); }
}

function survival(dt, night) {
  const snowy = snowAt(pos.x, pos.z, pos.y) > 0.5;
  const active = Math.hypot(vel.x, vel.z) > 5 ? 2.2 : 1;
  S.food = Math.max(0, S.food - dt * 0.16 * active);
  S.water = Math.max(0, S.water - dt * 0.22 * active);
  const wet = pos.y < -0.5;
  const roof = world.objects.some(o => o.type === 'tent' && Math.hypot(o.x - pos.x, o.z - pos.z) < 1.6);
  let dWarm = 1.5;
  if (night > 0.5) dWarm = -0.6;
  if (snowy) dWarm -= 0.7;
  if (wet) dWarm -= 1.2;
  if (dWarm < 0) { if (count('coat')) dWarm *= 0.3; if (roof) dWarm = 2; }
  if (nearFire()) dWarm = 8;
  S.warm = Math.max(0, Math.min(100, S.warm + dWarm * dt));
  if (!S.food) damage(dt * 1.2, 'Du bist verhungert.');
  if (!S.water) damage(dt * 1.8, 'Du bist verdurstet.');
  if (!S.warm) damage(dt * 1.5, 'Du bist erfroren.');
  if (S.food > 50 && S.water > 50 && S.warm > 40) S.hp = Math.min(100, S.hp + dt * 0.7);
  return S.warm < 30 ? 'Dir ist kalt – mach ein Feuer!' : S.water < 20 ? 'Durst! Am Ufer mit Rechtsklick trinken.' : S.food < 20 ? 'Hunger! Suche Beeren oder jage.' : '';
}

// --- Hand ---
scene.add(camera);
const hand = new THREE.Group(); camera.add(hand); hand.scale.setScalar(0.72);
const handMat = (c, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: metal ? 0.35 : 0.8, metalness: metal });
let handKey;
function buildHand(k) {
  handKey = k; hand.clear();
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); hand.add(m); return m; };
  const it = ITEMS[k], skinC = handMat(0xb98263), wood = new THREE.MeshStandardMaterial({ map: T.bark, roughness: 0.9, color: 0xd8b890 });
  add(new THREE.CapsuleGeometry(0.035, 0.28, 6, 12), skinC, 0.05, -0.1, 0.15, 1.82, 0.25);
  add(new THREE.SphereGeometry(0.046, 14, 10), skinC, 0.012, -0.07, -0.02).scale.set(1, 0.75, 1.15);
  for (let i = 0; i < 4; i++) add(new THREE.CapsuleGeometry(0.012, 0.045, 4, 8), skinC, -0.025, -0.055 - i * 0.004, -0.06 + i * 0.027, 0, 0, 1.2);
  const shaft = (len, y, z, rx) => add(new THREE.CylinderGeometry(0.018, 0.022, len, 8), wood, 0, y, z, rx);
  if (k === 'spear' || k === 'ironspear') {
    shaft(1.3, -0.02, -0.3, -1.5);
    add(new THREE.ConeGeometry(0.04, 0.2, 6), k === 'spear' ? handMat(0x77746c) : handMat(0xd5dbe2, 0.8), 0, 0.025, -1.04, -1.5);
  } else if (it?.tool) {
    shaft(0.52, 0.12, -0.08, -0.25);
    const stone = handMat(0x7d7a72);
    if (k === 'axe') add(new THREE.SphereGeometry(0.07, 8, 6), stone, 0, 0.34, -0.17).scale.set(0.4, 1, 1.35);
    else add(new THREE.TorusGeometry(0.17, 0.025, 6, 12, 1.9), stone, 0, 0.2, -0.14, 0, Math.PI / 2, 0.6);
  } else if (k === 'torch') { shaft(0.45, 0.08, -0.06, -0.3); add(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffa030 }), 0, 0.31, -0.13).scale.set(1, 1.5, 1); }
  else if (k === 'log') add(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 12), wood, -0.02, 0.01, -0.08, 0, 0, 1.4);
  else if (k === 'berry') for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.022, 8, 8), handMat(0x8a1230), -0.02 + Math.cos(i) * 0.03, -0.01 + (i % 2) * 0.012, -0.04 + Math.sin(i) * 0.03);
  else if (it) add(new THREE.IcosahedronGeometry(0.055, 1), handMat(k === 'meat' ? 0xa84048 : k === 'cooked' ? 0x6e3c1c : k === 'rock' || k === 'campfire' ? 0x85817a : 0x8f7a55), -0.005, -0.015, -0.06).scale.set(1.2, 0.8, 1);
}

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
  const pending = world.update(pos.x, pos.z, dt, running ? 1 : 3);
  uniforms.uTime.value += dt; wind.uTime.value += dt;
  const ready = world.ready(pos.x, pos.z);
  let night = uniforms.uNight.value;
  if (running && !dead && ready) {
    age += dt;
    const before = S.time;
    S.time = (S.time + dt / DAY * (S.time > 0.5 ? 1.5 : 1)) % 1;
    if (S.time < before) { S.day++; toast(`Tag ${S.day} bricht an.`); }
    if (!craftOpen) physics(dt);
    attackCool -= dt; pluckCool -= dt; swingT = Math.max(0, swingT - dt);
    if (mouseL && !craftOpen) primary(dt);
    const warn = survival(dt, night);
    $('warn').textContent = warn;
    animals.update(dt, { player: pos, night, sneaking, time: uniforms.uTime.value, dead, grace: S.day === 1 && age < 90 });
    if ((soundT -= dt) < 0) { soundT = 3 + Math.random() * 7; if (night > 0.6) Math.random() < 0.15 ? sfx.wolf() : sfx.cricket(); else sfx.bird(); }
  }
  camera.position.set(pos.x, pos.y + (sneaking ? 1.32 : 1.62), pos.z);
  camera.rotation.set(S.pitch, S.yaw, 0);
  if (!running) camera.rotation.set(-0.06, uniforms.uTime.value * 0.05, 0);
  const underwater = camera.position.y < 0 && height(pos.x, pos.z) < 0;
  night = env.update(S.time, camera.position, underwater, world.radius * TILE, dt).night;
  env.torches(world.lights(), pos, uniforms.uTime.value);
  ambience(night, underwater);

  const k = held();
  if (k !== handKey) buildHand(k);
  const sw = Math.sin(swingT / 0.25 * Math.PI);
  const bob = onGround ? Math.sin(uniforms.uTime.value * 9) * Math.min(1, Math.hypot(vel.x, vel.z) / 4) * 0.012 : 0;
  hand.position.set(0.3 - sw * 0.1, -0.23 + bob + sw * 0.05, -0.5 - sw * 0.2);
  hand.rotation.set(-sw * 0.8, 0, 0);
  hand.visible = running && !dead;

  $('mine').style.width = '0';
  if (running && !dead && ready) {
    const { hit, ani } = target();
    const o = hit?.item, label = ani ? `${ani.animal.s.name}  ${'❤'.repeat(Math.ceil(ani.animal.hp / ani.animal.s.hp * 5))}`
      : o && hit.t < 3.6 ? itemName(o) : hit?.built && hit.t < 3.6 ? 'Abbauen (gedrückt halten)' : hit?.water && (!hit.ground || hit.water.t < hit.t) ? 'Wasser' : '';
    $('aim').textContent = label;
    if (mining) $('mine').style.width = Math.min(100, mining.p * 100) + '%';
  }
  if ((hudT -= dt) < 0) { hudT = 0.2; drawHud(false); }
  // schwache Geräte: Sichtweite und Schatten zurückfahren
  if (running && !pending) {
    slow = dt > 0.04 ? slow + dt : Math.max(0, slow - dt);
    if (slow > 4) {
      slow = 0;
      if (composer) composer = null;
      else if (world.grassStep < 0.9) { world.grassStep += 0.2; world.grassAt = null; }
      else if (world.radius > 3) world.radius--;
      else if (env.sun.castShadow) env.sun.castShadow = false;
    }
  }
  if (composer) composer.render(); else renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
window.__game = { S, pos, world, animals, give, start, setCraft, keys, frame };
