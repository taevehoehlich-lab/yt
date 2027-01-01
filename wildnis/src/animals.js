// Wilde Tiere: Modelle, Verhalten, Vogelschwärme
import * as THREE from 'three';
import { B, isSolid } from './blocks.js';
import { SEA } from './world.js';

export const SPECIES = {
  rabbit: { name: 'Hase', hp: 4, speed: 5.2, walk: 1.2, temper: 'shy', see: 9, meat: 1, hide: 0, size: 0.35 },
  deer: { name: 'Hirsch', hp: 14, speed: 6.4, walk: 1.3, temper: 'shy', see: 14, meat: 3, hide: 2, size: 0.75 },
  boar: { name: 'Wildschwein', hp: 18, speed: 4.6, walk: 1.0, temper: 'defensive', see: 5, dmg: 12, meat: 3, hide: 1, size: 0.65 },
  wolf: { name: 'Wolf', hp: 14, speed: 5.0, walk: 1.4, temper: 'hunter', see: 15, dmg: 9, meat: 1, hide: 1, size: 0.6 },
  bear: { name: 'Braunbär', hp: 45, speed: 4.5, walk: 0.9, temper: 'territorial', see: 8, dmg: 22, meat: 6, hide: 3, size: 1.0 },
};

function furTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ddd'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 128, y = Math.random() * 128, v = 140 + Math.random() * 115 | 0;
    g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 3 - 1.5, y + 3 + Math.random() * 5); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let fur;
const mats = new Map();
const mat = (color, plain) => {
  const k = color + (plain ? 'p' : '');
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: plain ? 0.5 : 0.95, emissive: plain ? 0 : color, emissiveIntensity: 0.06, map: plain ? null : (fur ||= furTexture()) }));
  return mats.get(k);
};
const SPHERE = new THREE.SphereGeometry(1, 14, 10);
function part(parent, geo, color, pos, scale, rot, plain) {
  const m = new THREE.Mesh(geo, mat(color, plain));
  m.position.set(...pos);
  if (scale) m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const ball = (p, color, pos, scale, rot, plain) => part(p, SPHERE, color, pos, scale, rot, plain);
const cone = (p, color, pos, r, h, rot, plain) => part(p, new THREE.ConeGeometry(r, h, 8), color, pos, null, rot, plain);
const limb = (p, color, pos, r1, r2, len, rot, plain) => part(p, new THREE.CylinderGeometry(r1, r2, len, 8), color, pos, null, rot, plain);

// Alle Tiere schauen nach +z
function model(type) {
  const root = new THREE.Group(), legs = [], head = new THREE.Group();
  const cfg = {
    rabbit: { col: 0x8d7358, light: 0xd9cdbb, y: 0.28, body: [0.17, 0.18, 0.26], leg: [0.14, 0.05, 0.09, 0.15], head: [0, 0.44, 0.22], hs: [0.11, 0.11, 0.13], snout: [0.06, 0.05, 0.07] },
    deer: { col: 0x96603a, light: 0xd8c3a0, y: 1.05, body: [0.3, 0.34, 0.65], leg: [0.85, 0.075, 0.16, 0.45], head: [0, 1.66, 0.78], hs: [0.15, 0.16, 0.22], snout: [0.085, 0.08, 0.17] },
    boar: { col: 0x7a6250, light: 0x9a806a, y: 0.68, body: [0.36, 0.4, 0.62], leg: [0.4, 0.09, 0.2, 0.36], head: [0, 0.72, 0.68], hs: [0.24, 0.25, 0.28], snout: [0.12, 0.12, 0.2] },
    wolf: { col: 0x96969a, light: 0xdedad0, y: 0.74, body: [0.24, 0.27, 0.56], leg: [0.58, 0.07, 0.15, 0.37], head: [0, 1.0, 0.66], hs: [0.18, 0.17, 0.2], snout: [0.085, 0.08, 0.18] },
    bear: { col: 0x85592f, light: 0xb58a5c, y: 1.02, body: [0.56, 0.6, 0.92], leg: [0.65, 0.16, 0.34, 0.52], head: [0, 1.28, 1.02], hs: [0.32, 0.3, 0.32], snout: [0.16, 0.14, 0.2] },
  }[type];
  const { col, light, y, body, leg, hs, snout } = cfg;
  const [bx, by, bz] = body;
  ball(root, col, [0, y, 0], body);
  ball(root, col, [0, y + by * 0.12, bz * 0.48], [bx * 1.05, by * 1.02, bz * 0.55]); // Brust
  ball(root, col, [0, y, -bz * 0.52], [bx * 0.98, by * 0.95, bz * 0.52]); // Hüfte
  ball(root, light, [0, y - by * 0.3, 0], [bx * 0.85, by * 0.75, bz * 0.82]); // Bauch
  const [len, r, hx, hz] = leg;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * hx, len, sz * hz);
    ball(pivot, col, [0, 0.02, 0], [r * 1.5, r * 2.2, r * 1.8]);
    limb(pivot, col, [0, -len * 0.5, 0], r, r * 0.65, len * 0.94);
    ball(pivot, type === 'deer' || type === 'boar' ? 0x241a12 : col, [0, -len + r * 0.5, r * 0.4], [r * 0.9, r * 0.55, r * 1.25]);
    root.add(pivot); legs.push(pivot);
  }
  head.position.set(...cfg.head);
  const nb = new THREE.Vector3(0, y + by * 0.35, bz * 0.7), d = new THREE.Vector3(...cfg.head).sub(nb), nl = d.length();
  const neck = limb(root, col, nb.clone().addScaledVector(d, 0.5).toArray(), hs[0] * 0.72, bx * 0.7, nl + 0.06);
  neck.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  ball(head, col, [0, 0, 0], hs);
  ball(head, type === 'wolf' || type === 'bear' ? light : col, [0, -hs[1] * 0.25, hs[2] * 0.9], snout);
  ball(head, type === 'boar' ? 0x9a7468 : 0x17110d, [0, -hs[1] * 0.2, hs[2] * 0.9 + snout[2] * 0.92], [snout[0] * 0.45, snout[1] * 0.4, snout[2] * 0.2], null, true);
  for (const s of [-1, 1]) {
    ball(head, 0x120c06, [s * hs[0] * 0.72, hs[1] * 0.25, hs[2] * 0.68], [hs[0] * 0.13, hs[0] * 0.13, hs[0] * 0.13], null, true);
    const ex = s * hs[0] * 0.65, ey = hs[1] * 0.9;
    if (type === 'rabbit') ball(head, col, [ex * 0.8, ey + 0.11, -0.02], [0.03, 0.14, 0.05], [-0.25, 0, -s * 0.2]);
    else if (type === 'bear') ball(head, col, [ex * 1.15, ey, -0.04], [0.1, 0.11, 0.05]);
    else cone(head, col, [ex, ey + 0.08, -0.04], hs[0] * 0.38, type === 'wolf' ? 0.18 : 0.22, [0, 0, -s * (type === 'deer' ? 0.8 : 0.25)]);
    if (type === 'boar') cone(head, 0xece4cf, [s * 0.14, -0.14, 0.38], 0.035, 0.17, [0.4, 0, -s * 0.5], true);
    if (type === 'deer') {
      const a = (px, py, pz, l, rx, rz) => limb(head, 0xb49a72, [s * px, py, pz], 0.018, 0.028, l, [rx, 0, -s * rz], true);
      a(0.14, 0.34, -0.06, 0.42, -0.2, 0.45); a(0.3, 0.62, -0.12, 0.3, -0.3, 0.7); a(0.2, 0.62, 0.0, 0.26, 0.5, 0.05); a(0.38, 0.8, -0.16, 0.2, -0.1, 0.15);
    }
  }
  root.add(head);
  if (type === 'wolf') ball(root, col, [0, y + 0.02, -bz - 0.22], [0.1, 0.11, 0.34], [-0.55, 0, 0]);
  if (type === 'deer' || type === 'rabbit') ball(root, 0xf0ebe0, [0, y + by * 0.35, -bz], type === 'deer' ? [0.11, 0.14, 0.09] : [0.07, 0.07, 0.07]);
  if (type === 'boar') for (let i = 0; i < 7; i++) cone(root, 0x241b14, [0, y + by * 0.96 - Math.abs(i - 2) * 0.025, 0.42 - i * 0.13], 0.06, 0.18, [-0.4, 0, 0]);
  if (type === 'bear') ball(root, col, [0, y + 0.34, 0.34], [0.46, 0.4, 0.48]);
  return { root, legs, head, baseHead: cfg.head };
}

export class Animals {
  constructor(scene, world, hooks) {
    this.scene = scene; this.world = world; this.hooks = hooks; this.list = []; this.timer = 0;
    // Vögel
    this.birds = [];
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.14, 0.7, 0, -0.06, 0, 0, -0.14], 3));
    const bm = new THREE.MeshBasicMaterial({ color: 0x1c1c20, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Group(), l = new THREE.Mesh(wing, bm), r = new THREE.Mesh(wing, bm);
      r.scale.x = -1; b.add(l, r); scene.add(b);
      this.birds.push({ g: b, l, r, a: Math.random() * 0.8, off: Math.random() * 6 });
    }
  }
  spawn(type, x, z) {
    const y = this.world.ground(Math.floor(x), Math.floor(z));
    if (y <= SEA || this.world.get(Math.floor(x), y + 1, Math.floor(z)) === B.water) return null;
    const leaf = this.world.get(Math.floor(x), y, Math.floor(z));
    if (leaf === B.leaves || leaf === B.pine) return null;
    const m = model(type), s = SPECIES[type];
    const a = { type, s, m, hp: s.hp, pos: new THREE.Vector3(x, y + 1, z), yaw: Math.random() * 7, vy: 0, state: 'idle', t: Math.random() * 3, walk: 0, cool: 0, hurt: 0, dead: 0 };
    m.root.position.copy(a.pos);
    this.scene.add(m.root); this.list.push(a);
    return a;
  }
  remove(a) { this.scene.remove(a.m.root); this.list.splice(this.list.indexOf(a), 1); }
  populate(player, night, grace) {
    const count = t => this.list.filter(a => a.type === t && !a.dead).length;
    const quota = { rabbit: 4, deer: 4, boar: 2, wolf: grace ? 0 : night > 0.5 ? 4 : 2, bear: grace ? 0 : 1 };
    for (const [type, max] of Object.entries(quota)) {
      if (count(type) >= max) continue;
      const a = Math.random() * 7, d = 28 + Math.random() * 35;
      const x = player.x + Math.cos(a) * d, z = player.z + Math.sin(a) * d;
      const first = this.spawn(type, x, z);
      if (first && (type === 'wolf' || type === 'deer') && count(type) < max) this.spawn(type, x + 2, z + 1);
    }
  }
  hit(a, dmg, from) {
    a.hp -= dmg; a.hurt = 0.25;
    const dir = a.pos.clone().sub(from).setY(0).normalize();
    this.move(a, dir.x * 0.45, dir.z * 0.45);
    if (a.hp <= 0) { a.dead = 0.001; this.hooks.kill(a); return; }
    const fights = a.s.temper !== 'shy' && !(a.type === 'wolf' && a.hp < 5);
    a.state = fights ? 'chase' : 'flee'; a.t = 12;
    if (a.type === 'wolf') for (const o of this.list) if (o.type === 'wolf' && o !== a && o.pos.distanceTo(a.pos) < 16 && !o.dead) { o.state = 'chase'; o.t = 12; }
  }
  // Bewegung mit Stufensteigen; verweigert Wasser, Wände und Abgründe
  move(a, dx, dz) {
    const nx = a.pos.x + dx, nz = a.pos.z + dz, w = this.world;
    const d = Math.hypot(dx, dz) || 1, reach = a.s.size * 0.6;
    const fx = Math.floor(nx + dx / d * reach), fz = Math.floor(nz + dz / d * reach), y = Math.floor(a.pos.y + 0.01);
    let floor = null;
    for (let yy = y + 1; yy >= y - 3; yy--) {
      if (isSolid(w.get(fx, yy - 1, fz)) && !isSolid(w.get(fx, yy, fz)) && !isSolid(w.get(fx, yy + 1, fz))) { floor = yy; break; }
    }
    if (floor === null || w.get(fx, floor, fz) === B.water || w.get(fx, floor, fz) === B.campfire) return false;
    a.pos.x = nx; a.pos.z = nz;
    return true;
  }
  update(dt, ctx) {
    const { player, night, sneaking, time, dead } = ctx;
    if ((this.timer -= dt) < 0) { this.timer = 1.5; this.populate(player, night, ctx.grace); }
    const fires = [...this.world.lights.values()];
    for (const a of [...this.list]) {
      const dist = a.pos.distanceTo(player);
      if (dist > 90) { this.remove(a); continue; }
      const { s, m } = a;
      if (a.dead) {
        a.dead += dt;
        m.root.rotation.z = Math.min(Math.PI / 2, a.dead * 5);
        if (a.dead > 2.5) this.remove(a);
        continue;
      }
      a.t -= dt; a.cool -= dt; a.hurt -= dt;
      const fire = fires.find(f => Math.hypot(f.x + 0.5 - a.pos.x, f.z + 0.5 - a.pos.z) < (f.id === B.campfire ? 9 : 5));
      const see = s.see * (sneaking ? 0.45 : 1) * (s.temper === 'hunter' ? 1 + night * 0.5 : 1);
      if (fire && s.temper !== 'shy' && a.type !== 'boar') { a.state = 'avoid'; a.t = 2; a.avoid = fire; }
      else if (!dead && dist < see && a.state !== 'flee' && a.state !== 'chase' && !ctx.grace) {
        if (s.temper === 'shy') { a.state = 'flee'; a.t = 4; }
        else { a.state = 'chase'; a.t = 7; this.hooks.warn(a); }
      }
      if (a.t <= 0) {
        a.state = a.state === 'idle' ? 'wander' : 'idle';
        a.t = 2 + Math.random() * 4;
        if (a.state === 'wander') a.yaw += (Math.random() - 0.5) * 3;
      }
      let speed = 0, want = a.yaw;
      const toP = Math.atan2(player.x - a.pos.x, player.z - a.pos.z);
      if (a.state === 'wander') speed = s.walk;
      else if (a.state === 'flee') { want = toP + Math.PI + Math.sin(time * 2 + a.walk) * 0.3; speed = s.speed; }
      else if (a.state === 'avoid') { want = Math.atan2(a.pos.x - a.avoid.x - 0.5, a.pos.z - a.avoid.z - 0.5); speed = s.walk * 2; }
      else if (a.state === 'chase') {
        want = toP;
        const reach = s.size + 0.9;
        if (dead) a.t = 0;
        else if (dist < reach) {
          if (a.cool <= 0) { a.cool = 1.4; a.lunge = 0.3; this.hooks.attack(a, s.dmg || 4); }
        } else speed = s.speed;
      }
      let diff = Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw));
      a.yaw += diff * Math.min(1, dt * 7);
      let moved = false;
      if (speed) {
        moved = this.move(a, Math.sin(a.yaw) * speed * dt, Math.cos(a.yaw) * speed * dt);
        if (!moved) a.yaw += (a.yaw % 1 > 0.5 ? 1 : -1) * dt * 6;
      }
      // Schwerkraft
      const bx = Math.floor(a.pos.x), bz = Math.floor(a.pos.z);
      const gy = this.world.ground(bx, bz, Math.min(79, Math.floor(a.pos.y) + 1)) + 1;
      if (a.pos.y > gy + 0.01) { a.vy -= 22 * dt; a.pos.y = Math.max(gy, a.pos.y + a.vy * dt); }
      else { a.vy = 0; a.pos.y += (gy - a.pos.y) * Math.min(1, dt * 14); }
      // Animation
      a.walk += moved ? speed * dt * (a.type === 'rabbit' ? 5 : 2.6 / (0.5 + s.size)) : 0;
      const swing = moved ? (speed > s.walk * 1.5 ? 0.8 : 0.45) : 0;
      m.legs.forEach((l, i) => { l.rotation.x = Math.sin(a.walk + (i === 0 || i === 3 ? 0 : Math.PI)) * swing; });
      a.lunge = Math.max(0, (a.lunge || 0) - dt);
      const graze = a.state === 'idle' && (a.type === 'deer' || a.type === 'boar') && Math.sin(time * 0.5 + a.walk) > 0.2;
      m.head.position.y += (m.baseHead[1] * (graze ? 0.6 : 1) - m.head.position.y) * Math.min(1, dt * 4);
      m.head.rotation.x += ((graze ? 0.8 : a.lunge ? -0.5 : 0) - m.head.rotation.x) * Math.min(1, dt * 6);
      m.root.position.copy(a.pos);
      if (a.type === 'rabbit' && moved) m.root.position.y += Math.abs(Math.sin(a.walk)) * 0.18;
      m.root.rotation.y = a.yaw;
      m.root.scale.setScalar(a.hurt > 0 ? 1.08 : 1);
    }
    for (const b of this.birds) {
      const ang = time * 0.09 + b.a;
      b.g.position.set(player.x + Math.cos(ang) * (34 + b.off * 2), 55 + Math.sin(time * 0.4 + b.off) * 3, player.z + Math.sin(ang) * (34 + b.off * 2));
      b.g.rotation.y = -ang;
      const flap = Math.sin(time * 7 + b.off) * 0.6;
      b.l.rotation.z = flap; b.r.rotation.z = -flap;
      b.g.visible = night < 0.5;
    }
  }
  // Nächstes Tier auf dem Blickstrahl
  pick(origin, dir, max) {
    let best = null, bd = max;
    const c = new THREE.Vector3(), v = new THREE.Vector3();
    for (const a of this.list) {
      if (a.dead) continue;
      for (const f of [0.5, -0.3]) {
        c.set(a.pos.x + Math.sin(a.yaw) * a.s.size * f, a.pos.y + a.s.size, a.pos.z + Math.cos(a.yaw) * a.s.size * f);
        const t = v.copy(c).sub(origin).dot(dir);
        if (t < 0 || t > bd) continue;
        if (v.copy(origin).addScaledVector(dir, t).distanceTo(c) < a.s.size * 0.75 + 0.1) { best = a; bd = t; }
      }
    }
    return best && { animal: best, t: bd };
  }
}
