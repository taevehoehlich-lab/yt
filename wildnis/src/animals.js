// Wilde Tiere: Modelle, Verhalten, Vogelschwärme
import * as THREE from 'three';
import { skin } from './creature.js';
import { snowAt, slope } from './terrain.js';

export const SPECIES = {
  rabbit: { name: 'Hase', hp: 4, speed: 5.2, walk: 1.2, temper: 'shy', see: 9, meat: 1, hide: 0, size: 0.35 },
  deer: { name: 'Hirsch', hp: 14, speed: 6.4, walk: 1.3, temper: 'shy', see: 14, meat: 3, hide: 2, size: 0.75 },
  boar: { name: 'Wildschwein', hp: 18, speed: 4.6, walk: 1.0, temper: 'defensive', see: 5, dmg: 12, meat: 3, hide: 1, size: 0.65 },
  wolf: { name: 'Wolf', hp: 14, speed: 5.0, walk: 1.4, temper: 'hunter', see: 15, dmg: 9, meat: 1, hide: 1, size: 0.6 },
  bear: { name: 'Braunbär', hp: 45, speed: 4.5, walk: 0.9, temper: 'territorial', see: 8, dmg: 22, meat: 6, hide: 3, size: 1.0 },
};

const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
// feine Fellstruktur aus Körperkoordinaten
skinMat.onBeforeCompile = sh => {
  sh.vertexShader = 'varying vec3 vFur;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFur = position;');
  sh.fragmentShader = `varying vec3 vFur;
    float fh(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
    float fn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(mix(fh(i), fh(i+vec3(1,0,0)), f.x), mix(fh(i+vec3(0,1,0)), fh(i+vec3(1,1,0)), f.x), f.y),
                 mix(mix(fh(i+vec3(0,0,1)), fh(i+vec3(1,0,1)), f.x), mix(fh(i+vec3(0,1,1)), fh(i+vec3(1,1,1)), f.x), f.y), f.z); }
    ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float hair = fn(vFur * vec3(90.0, 90.0, 24.0)) * 0.6 + fn(vFur * vec3(180.0, 60.0, 50.0)) * 0.4;
      float clump = fn(vFur * vec3(22.0, 30.0, 12.0));
      diffuseColor.rgb *= 0.45 + hair * 0.75 + clump * 0.4;`);
};
const plainMats = new Map();
const plain = (color, rough = 0.55) => {
  if (!plainMats.has(color)) plainMats.set(color, new THREE.MeshStandardMaterial({ color, roughness: rough }));
  return plainMats.get(color);
};
const SPHERE = new THREE.SphereGeometry(1, 12, 10);
function add(parent, geo, mat, pos, scale, rot) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  if (scale) m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Körperbau je Art. Alle Tiere schauen nach +z
const CFG = {
  rabbit: { col: 0x8a6f52, light: 0xd6c9b4, dark: 0x5c4834, y: 0.25, body: [0.14, 0.16, 0.24], leg: [0.17, 0.035, 0.1, 0.13], head: [0, 0.43, 0.22], hs: [0.085, 0.09, 0.105], snout: [0.04, 0.035, 0.07], neck: 0.07, cell: 0.022 },
  deer: { col: 0x8f5a32, light: 0xcdb592, dark: 0x4a2f1d, y: 1.05, body: [0.23, 0.29, 0.58], leg: [0.98, 0.042, 0.15, 0.4], head: [0, 1.68, 0.82], hs: [0.105, 0.125, 0.17], snout: [0.052, 0.055, 0.17], neck: 0.11, cell: 0.05 },
  boar: { col: 0x57463a, light: 0x75624f, dark: 0x241a13, y: 0.62, body: [0.29, 0.37, 0.57], leg: [0.48, 0.06, 0.18, 0.34], head: [0, 0.66, 0.66], hs: [0.19, 0.22, 0.25], snout: [0.085, 0.085, 0.23], neck: 0.22, cell: 0.042 },
  wolf: { col: 0x77746f, light: 0xc9c3b5, dark: 0x3b3936, y: 0.72, body: [0.18, 0.23, 0.52], leg: [0.66, 0.045, 0.13, 0.34], head: [0, 1.02, 0.68], hs: [0.135, 0.13, 0.15], snout: [0.055, 0.052, 0.17], neck: 0.13, cell: 0.036 },
  bear: { col: 0x775030, light: 0xad855e, dark: 0x2c1b10, y: 0.96, body: [0.46, 0.52, 0.82], leg: [0.78, 0.13, 0.3, 0.46], head: [0, 1.22, 1.02], hs: [0.25, 0.24, 0.26], snout: [0.115, 0.1, 0.2], neck: 0.29, cell: 0.06 },
};
const geoCache = {};
function geometry(type) {
  if (geoCache[type]) return geoCache[type];
  const { col, light, dark, y, body, leg, head, hs, snout, neck, cell } = CFG[type];
  const C = h => new THREE.Color(h), base = C(col), pale = C(light), deep = C(dark);
  const E = (c, r, color = base) => ({ c, r, color });
  const K = (a, b, r1, r2, color = base) => ({ a, b, r1, r2, color });
  const [bx, by, bz] = body, [len, r, hx, hz] = leg;
  const torso = [
    E([0, y, 0], [bx, by * 0.92, bz * 0.85]),
    E([0, y + by * 0.1, bz * 0.45], [bx * 1.05, by * 1.02, bz * 0.52]),
    E([0, y + by * 0.04, -bz * 0.5], [bx * 0.98, by * 0.95, bz * 0.5]),
    E([0, y - by * 0.42, 0], [bx * 0.72, by * 0.6, bz * 0.75], pale),
    E([0, y + by * 0.5, -bz * 0.05], [bx * 0.6, by * 0.5, bz * 0.7], type === 'boar' || type === 'wolf' ? deep : base),
    K([0, y + by * 0.25, bz * 0.6], [head[0], head[1] - hs[1] * 0.25, head[2] - hs[2] * 0.5], neck * 1.45, neck),
  ];
  if (type === 'bear') torso.push(E([0, y + by * 0.62, bz * 0.38], [bx * 0.75, by * 0.55, bz * 0.38]));
  if (type === 'deer' || type === 'rabbit') torso.push(E([0, y + by * 0.3, -bz * 0.93], [bx * 0.45, by * 0.45, bz * 0.18], C(0xece6da)));
  if (type === 'wolf') torso.push(K([0, y + 0.08, -bz * 0.8], [0, y - 0.1, -bz - 0.22], 0.07, 0.11), K([0, y - 0.1, -bz - 0.22], [0, y - 0.28, -bz - 0.45], 0.11, 0.035, deep));
  const face = [
    E([0, 0, 0], hs),
    K([0, -hs[1] * 0.25, hs[2] * 0.4], [0, -hs[1] * 0.38, hs[2] * 0.6 + snout[2] * 1.5], snout[0] * 1.35, snout[0] * 0.8, type === 'wolf' || type === 'bear' ? pale : base),
    E([0, -hs[1] * 0.55, hs[2] * 0.55], [hs[0] * 0.62, hs[1] * 0.4, hs[2] * 0.75], type === 'boar' ? base : pale),
  ];
  for (const s of [-1, 1]) {
    const ex = s * hs[0] * 0.68, ey = hs[1] * 0.75;
    if (type === 'rabbit') face.push(K([ex * 0.6, ey, -0.02], [ex * 1.3, ey + 0.2, -0.07], 0.028, 0.02));
    else if (type === 'bear') face.push(E([ex * 1.15, ey * 1.2, -0.04], [0.085, 0.09, 0.045]));
    else face.push(K([ex, ey, -0.03], [ex * (type === 'deer' ? 2 : 1.35), ey + (type === 'wolf' ? 0.13 : 0.15), -0.06], hs[0] * 0.34, 0.008, type === 'wolf' ? deep : base));
  }
  const limbShapes = front => {
    const knee = [0, -len * 0.5, front ? 0.015 : -len * 0.13], foot = [0, -len + r, front ? 0.02 : -0.01];
    const low = type === 'deer' || type === 'wolf' ? base : deep;
    return [
      K([0, len * 0.06, 0], knee, r * (front ? 2.1 : 2.6), r * 1.15),
      K(knee, foot, r * 1.12, r * 0.85, low),
      E([0, -len + r * 0.6, r * 0.6], [r * 1.15, r * 0.62, r * 1.5], type === 'rabbit' ? pale : deep),
    ];
  };
  const blend = r * 1.6;
  return (geoCache[type] = {
    torso: skin(torso, cell, type === 'rabbit' ? 0.07 : neck * 0.9),
    head: skin(face, cell * 0.6, hs[0] * 0.35),
    front: skin(limbShapes(true), cell * 0.62, blend), back: skin(limbShapes(false), cell * 0.62, blend),
  });
}

function model(type) {
  const { y, body, leg, hs, snout, head: hp } = CFG[type], geo = geometry(type);
  const root = new THREE.Group(), legs = [], head = new THREE.Group();
  add(root, geo.torso, skinMat, [0, 0, 0]);
  const [len, , hx, hz] = leg;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * hx, len, sz * hz);
    add(pivot, sz > 0 ? geo.front : geo.back, skinMat, [0, 0, 0]);
    root.add(pivot); legs.push(pivot);
  }
  head.position.set(...hp);
  add(head, geo.head, skinMat, [0, 0, 0]);
  add(head, SPHERE, plain(type === 'boar' ? 0x7d5a50 : 0x14100d, 0.35), [0, -hs[1] * 0.34, hs[2] * 0.6 + snout[2] * 1.5 + snout[0] * 0.55], [snout[0] * 0.62, snout[0] * 0.5, snout[0] * 0.35]);
  for (const s of [-1, 1]) {
    add(head, SPHERE, plain(0x0d0804, 0.08), [s * hs[0] * 0.86, hs[1] * 0.25, hs[2] * 0.64], [hs[0] * 0.15, hs[0] * 0.14, hs[0] * 0.15]);
    if (type === 'boar') add(head, new THREE.ConeGeometry(0.025, 0.14, 8), plain(0xe8dfc6, 0.3), [s * 0.1, -0.13, 0.36], null, [0.3, 0, -s * 0.6]);
    if (type === 'deer') {
      const tine = (a, b, r1, r2) => {
        const va = new THREE.Vector3(s * a[0], a[1], a[2]), d = new THREE.Vector3(s * b[0], b[1], b[2]).sub(va);
        const m = add(head, new THREE.CylinderGeometry(r2, r1, d.length(), 7), plain(0x9c8058, 0.75), va.clone().addScaledVector(d, 0.5).toArray());
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      };
      tine([0.05, 0.1, -0.02], [0.2, 0.38, -0.1], 0.028, 0.022); tine([0.2, 0.38, -0.1], [0.34, 0.66, -0.06], 0.022, 0.012);
      tine([0.08, 0.16, -0.03], [0.1, 0.26, 0.18], 0.018, 0.005); tine([0.2, 0.38, -0.1], [0.18, 0.62, 0.08], 0.016, 0.004); tine([0.3, 0.57, -0.08], [0.48, 0.72, -0.16], 0.014, 0.004);
    }
  }
  root.add(head);
  return { root, legs, head, baseHead: hp };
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
    const y = this.world.height(x, z);
    if (y < 0.6 || slope(x, z) > 0.8 || this.world.blocked(x, z, 0.8, y)) return null;
    const m = model(type), s = SPECIES[type];
    const a = { type, s, m, hp: s.hp, pos: new THREE.Vector3(x, y, z), yaw: Math.random() * 7, vy: 0, state: 'idle', t: Math.random() * 3, walk: 0, cool: 0, hurt: 0, dead: 0 };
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
  // Bewegung: meidet Wasser, Steilhänge und Hindernisse
  move(a, dx, dz) {
    const nx = a.pos.x + dx, nz = a.pos.z + dz, w = this.world, d = Math.hypot(dx, dz) || 1, reach = a.s.size * 0.7;
    const fx = nx + dx / d * reach, fz = nz + dz / d * reach, h = w.height(fx, fz);
    if (h < 0.15 || (h - a.pos.y) / reach > 1.25 || (a.pos.y - h) / reach > 1.8) return false;
    if (w.blocked(fx, fz, a.s.size * 0.25, a.pos.y)) return false;
    a.pos.x = nx; a.pos.z = nz;
    return true;
  }
  update(dt, ctx) {
    const { player, night, sneaking, time, dead } = ctx;
    if ((this.timer -= dt) < 0) { this.timer = 1.5; this.populate(player, night, ctx.grace); }
    const fires = this.world.lights();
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
      const fire = fires.find(f => Math.hypot(f.x - a.pos.x, f.z - a.pos.z) < (f.type === 'campfire' ? 9 : 5));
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
      else if (a.state === 'avoid') { want = Math.atan2(a.pos.x - a.avoid.x, a.pos.z - a.avoid.z); speed = s.walk * 2; }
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
      const gy = this.world.height(a.pos.x, a.pos.z);
      a.pos.y += (gy - a.pos.y) * Math.min(1, dt * 14);
      // Körper an den Hang anlegen
      const l = a.s.size * 0.7, fh = this.world.height(a.pos.x + Math.sin(a.yaw) * l, a.pos.z + Math.cos(a.yaw) * l), bh = this.world.height(a.pos.x - Math.sin(a.yaw) * l, a.pos.z - Math.cos(a.yaw) * l);
      a.pitch = (a.pitch || 0) + (-Math.atan2(fh - bh, l * 2) - (a.pitch || 0)) * Math.min(1, dt * 5);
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
      m.root.rotation.set(a.pitch, a.yaw, 0, 'YXZ');
      m.root.scale.setScalar(a.hurt > 0 ? 1.08 : 1);
    }
    for (const b of this.birds) {
      const ang = time * 0.09 + b.a;
      b.g.position.set(player.x + Math.cos(ang) * (34 + b.off * 2), player.y + 30 + Math.sin(time * 0.4 + b.off) * 3, player.z + Math.sin(ang) * (34 + b.off * 2));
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
