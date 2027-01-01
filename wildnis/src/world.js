// Landschaft in Kacheln, Bewuchs, Fernsicht, Gras und gebaute Objekte
import * as THREE from 'three';
import { height, climate, slope, snowAt, ground } from './terrain.js';
import { hash, noise2 } from './noise.js';
import { buildObject } from './flora.js';

export const TILE = 32;
const key = (a, b) => a + ',' + b;
const UP = new THREE.Vector3(0, 1, 0);

function terrainMaterial(T) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tGrass: { value: T.grass }, tDirt: { value: T.dirt }, tRock: { value: T.rock }, tSand: { value: T.sand }, tSnow: { value: T.snow } });
    sh.vertexShader = 'attribute vec4 splat; varying vec4 vSplat; varying vec3 vW; varying vec3 vN;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSplat = splat; vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal;');
    sh.fragmentShader = `uniform sampler2D tGrass, tDirt, tRock, tSand, tSnow; varying vec4 vSplat; varying vec3 vW; varying vec3 vN;
      // zwei Maßstäbe gemischt, damit man die Kachelung nicht sieht
      vec3 two(sampler2D t, vec2 p) { return mix(texture2D(t, p * 0.28).rgb, texture2D(t, p * 0.047 + 0.37).rgb, 0.42); }
      float lum(vec3 c) { return dot(c, vec3(0.33)); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 p = vW.xz;
      vec3 col = two(tGrass, p);
      col *= 0.8 + 0.4 * texture2D(tDirt, p * 0.006).r * 2.0;
      vec3 d = two(tDirt, p);
      col = mix(col, d, smoothstep(0.35, 0.65, vSplat.w + (lum(d) - 0.1) * 1.5 - 0.1));
      col = mix(col, two(tSand, p), vSplat.x);
      vec3 w = abs(normalize(vN)); w /= (w.x + w.y + w.z);
      vec3 rk = two(tRock, vW.zy) * w.x + two(tRock, vW.xz) * w.y + two(tRock, vW.xy) * w.z;
      col = mix(col, rk, smoothstep(0.3, 0.7, vSplat.y + (lum(rk) - 0.18) * 1.2));
      col = mix(col, two(tSnow, p), smoothstep(0.25, 0.75, vSplat.z));
      col *= mix(0.55, 1.0, smoothstep(-0.2, 0.5, vW.y)); // nasser Saum
      diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', `
      // Relief aus der Helligkeit der Textur
      float bh = lum(diffuseColor.rgb) * 0.09 * (1.0 - smoothstep(6.0, 30.0, length(vViewPosition)));
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float det = dot(sx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2));`);
  };
  return m;
}

function terrainMesh(x0, z0, size, seg, mat, sink) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = g.attributes.normal, splat = new Float32Array(p.count * 4), e = size / seg;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + x0 + size / 2, z = p.getZ(i) + z0 + size / 2, h = height(x, z);
    const dx = (height(x + e, z) - height(x - e, z)) / (2 * e), dz = (height(x, z + e) - height(x, z - e)) / (2 * e);
    const l = Math.hypot(dx, 1, dz);
    p.setY(i, h - sink); n.setXYZ(i, -dx / l, 1 / l, -dz / l);
    splat.set(ground(x, z, h, Math.hypot(dx, dz)), i * 4);
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.set(x0 + size / 2, 0, z0 + size / 2);
  return mesh;
}

// Was wächst/liegt in einer Kachel? Immer gleich für denselben Ort
function populate(tx, tz) {
  const list = [], C = 4;
  for (let i = 0; i < TILE / C; i++) for (let j = 0; j < TILE / C; j++) {
    const gx = tx * (TILE / C) + i, gz = tz * (TILE / C) + j;
    const x = (gx + 0.1 + hash(gx, gz, 1) * 0.8) * C, z = (gz + 0.1 + hash(gx, gz, 2) * 0.8) * C;
    const h = height(x, z);
    if (h < 0.7) continue;
    const sl = slope(x, z), cl = climate(x, z), r = hash(gx, gz, 3), s = 0.75 + hash(gx, gz, 4) * 0.55;
    const o = { id: `${gx},${gz}`, x, z, y: h, rot: hash(gx, gz, 5) * 6.283, s };
    const dense = cl.forest > 0.54 ? 0.5 : cl.forest > 0.47 ? 0.14 : 0.025;
    if (r < dense && sl < 0.8 && h < 30 && h > 1.3) {
      const v = hash(gx, gz, 6);
      const kind = cl.temp < 0.45 || h > 17 ? (v < 0.5 ? 0 : 1) : v < 0.2 ? 0 : v < 0.52 ? 2 : v < 0.82 ? 3 : 4;
      list.push({ ...o, type: 'tree', kind, r: (kind === 4 ? 0.22 : 0.38) * s, h: 8 * s, hp: 7 * s });
    } else if (r > 0.965 || (sl > 0.7 && r > 0.88)) {
      const v = hash(gx, gz, 7), kind = v < 0.35 ? 0 : v < 0.6 ? 1 : v < 0.82 ? 2 : 3, size = 0.5 + hash(gx, gz, 8) ** 2 * 1.5;
      list.push({ ...o, type: 'rock', kind, s: size, y: h + size * 0.15, r: size * 0.85, h: size * 0.75, hp: 5 + size * 3 });
    } else if (r > 0.935 && sl < 0.7 && h < 24) list.push({ ...o, type: 'bush', r: 0.7 * s, h: 0.9 * s, hp: 0.3 });
    else if (r > 0.9 && sl < 0.8) list.push({ ...o, type: 'stone', s: 0.16 + hash(gx, gz, 8) * 0.1, y: h + 0.05, r: 0.3, h: 0.25, hp: 0.2 });
    else if (r > 0.875 && sl < 0.5 && cl.forest > 0.48) list.push({ ...o, type: 'branch', r: 0.5, h: 0.2, hp: 0.2 });
  }
  return list;
}

export class World {
  constructor(scene, flora, save = {}) {
    this.scene = scene; this.flora = flora; this.mat = terrainMaterial(flora.T);
    this.tiles = new Map(); this.radius = 5; this.grassRange = 42; this.grassStep = 0.62;
    this.gone = new Set(save.gone || []);
    this.objects = []; this.falling = [];
    for (const o of save.objects || []) this.place(o.type, o.x, o.z, o.rot);
    const stick = new THREE.CylinderGeometry(0.045, 0.06, 1.1, 6); stick.rotateZ(Math.PI / 2);
    this.stickGeo = stick;
    // Gras rund um den Spieler
    const G = flora.grass, max = 24000;
    this.grass = new THREE.InstancedMesh(G.geo, G.mat, max);
    this.flowers = new THREE.InstancedMesh(G.flower, G.fm, 1500);
    for (const m of [this.grass, this.flowers]) { m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m); }
    this.grassAt = null; this.farAt = null;
  }
  height(x, z) { return height(x, z); }

  build(tx, tz) {
    const t = { tx, tz, items: populate(tx, tz).filter(o => !this.gone.has(o.id)), group: new THREE.Group() };
    const land = terrainMesh(tx * TILE, tz * TILE, TILE, 32, this.mat, 0);
    land.receiveShadow = true; land.castShadow = true;
    t.group.add(land); t.land = land;
    this.scene.add(t.group);
    this.dress(t);
    this.tiles.set(key(tx, tz), t);
  }
  // Pflanzen und Felsen einer Kachel als Instanzen
  dress(t) {
    for (const m of t.inst || []) { t.group.remove(m); m.dispose(); }
    t.inst = [];
    const F = this.flora, sets = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const add = (geo, mat, o, cast = true, color) => {
      const k = geo.uuid;
      if (!sets.has(k)) sets.set(k, { geo, mat, cast, list: [] });
      sets.get(k).list.push([o, color]);
    };
    for (const o of t.items) {
      if (o.type === 'tree') { const k = F.trees[o.kind]; add(k.wood, k.wm, o); add(k.leaves, k.lm, o); }
      else if (o.type === 'rock') add(F.rocks[o.kind], F.rockMat, o);
      else if (o.type === 'stone') add(F.pebble, F.rockMat, o);
      else if (o.type === 'bush') { add(F.bush.leaves, F.bush.lm, o); add(F.bush.berries, F.bush.bm, o, false); }
      else if (o.type === 'branch') add(this.stickGeo, F.barkMat, o, false);
    }
    for (const { geo, mat, cast, list } of sets.values()) {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([o], i) => {
        q.setFromAxisAngle(UP, o.rot);
        M.compose(v.set(o.x, o.y + (o.type === 'branch' ? 0.07 : 0), o.z), q, s.setScalar(o.type === 'branch' ? 1 : o.s));
        m.setMatrixAt(i, M);
      });
      m.castShadow = cast; m.receiveShadow = true;
      m.computeBoundingSphere();
      t.group.add(m); t.inst.push(m);
    }
  }
  drop(t) {
    for (const m of t.inst) m.dispose();
    t.land.geometry.dispose(); this.scene.remove(t.group);
  }
  ready(x, z) { return this.tiles.has(key(Math.floor(x / TILE), Math.floor(z / TILE))); }
  update(px, pz, dt, budget = 1) {
    const cx = Math.floor(px / TILE), cz = Math.floor(pz / TILE), R = this.radius, want = [];
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++)
      if (dx * dx + dz * dz <= R * R + 1 && !this.tiles.has(key(cx + dx, cz + dz))) want.push([dx * dx + dz * dz, cx + dx, cz + dz]);
    want.sort((a, b) => a[0] - b[0]);
    for (const [, x, z] of want.slice(0, budget)) this.build(x, z);
    for (const [k, t] of this.tiles) if (Math.max(Math.abs(t.tx - cx), Math.abs(t.tz - cz)) > R + 1) { this.drop(t); this.tiles.delete(k); }
    // grobe Fernlandschaft (Berge am Horizont)
    if (!this.farAt || Math.hypot(px - this.farAt.x, pz - this.farAt.z) > 48) {
      if (this.far) { this.scene.remove(this.far); this.far.geometry.dispose(); }
      const s = 1200;
      this.farAt = { x: px, z: pz };
      this.far = terrainMesh(Math.round(px / 8) * 8 - s / 2, Math.round(pz / 8) * 8 - s / 2, s, 150, this.farMat ||= this.farMaterial(), 0.4);
      this.scene.add(this.far);
    }
    // Loch nur so groß, wie die nahen Kacheln schon geladen sind
    const loaded = want.length > budget ? Math.max(0, Math.sqrt(want[budget][0]) - 1.5) : R - 1.1;
    this.farHole.value.set(px, pz, loaded * TILE);
    if (!this.grassAt || Math.hypot(px - this.grassAt.x, pz - this.grassAt.z) > 6) this.sow(px, pz);
    // umfallende Bäume
    for (const f of [...this.falling]) {
      f.t += dt;
      f.g.rotation.z = Math.min(1.5, f.t * f.t * 0.7);
      if (f.t > 2.6) { this.scene.remove(f.g); this.falling.splice(this.falling.indexOf(f), 1); }
    }
    return want.length;
  }
  farMaterial() {
    const m = terrainMaterial(this.flora.T), base = m.onBeforeCompile;
    this.farHole ||= { value: new THREE.Vector3() };
    m.onBeforeCompile = sh => {
      base(sh);
      sh.uniforms.uHole = this.farHole;
      sh.fragmentShader = 'uniform vec3 uHole;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (distance(vW.xz, uHole.xy) < uHole.z) discard;');
    };
    m.customProgramCacheKey = () => 'far';
    return m;
  }
  sow(px, pz) {
    this.grassAt = { x: px, z: pz };
    const R = this.grassRange, S = this.grassStep, M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let n = 0, f = 0;
    const FC = [0xf4f1e4, 0xe9c22a, 0x8f63c8, 0xd9506a];
    for (let gx = Math.floor((px - R) / S); gx < (px + R) / S; gx++) for (let gz = Math.floor((pz - R) / S); gz < (pz + R) / S; gz++) {
      const x = (gx + hash(gx, gz, 11)) * S, z = (gz + hash(gx, gz, 12)) * S, d = Math.hypot(x - px, z - pz);
      if (d > R || (d > R * 0.6 && hash(gx, gz, 13) < (d / R - 0.6) * 2.4)) continue;
      const patch = noise2(x / 9 + 3, z / 9);
      if (hash(gx, gz, 14) > 0.35 + patch) continue;
      const h = height(x, z);
      if (h < 1.1 || h > 27 || slope(x, z) > 0.8 || snowAt(x, z, h) > 0.4) continue;
      const size = (0.55 + patch * 0.9 + hash(gx, gz, 15) * 0.3) * (climate(x, z).forest > 0.54 ? 0.7 : 1);
      q.setFromAxisAngle(UP, hash(gx, gz, 16) * 6.283);
      M.compose(v.set(x, h - 0.04, z), q, s.setScalar(size));
      if (n < 24000) {
        const dry = noise2(x / 23, z / 23);
        this.grass.setMatrixAt(n, M);
        this.grass.setColorAt(n++, c.setRGB(0.09 + dry * 0.16, 0.2 + dry * 0.05 + hash(gx, gz, 17) * 0.05, 0.035));
      }
      if (f < 1500 && hash(gx, gz, 18) < 0.03 && noise2(x / 14 + 40, z / 14) > 0.55) {
        this.flowers.setMatrixAt(f, M);
        this.flowers.setColorAt(f++, c.set(FC[Math.floor(noise2(x / 20, z / 20 + 9) * 7) % 4]));
      }
    }
    this.grass.count = n; this.flowers.count = f;
    for (const m of [this.grass, this.flowers]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  // --- Gebautes ---
  place(type, x, z, rot) {
    const mesh = buildObject(type, this.flora), y = height(x, z);
    mesh.position.set(x, y, z); mesh.rotation.y = rot; this.scene.add(mesh);
    const o = { type, x, y, z, rot, mesh, hp: type === 'wall' ? 8 : type === 'tent' ? 5 : 1 };
    this.objects.push(o);
    return o;
  }
  removeObject(o) { this.scene.remove(o.mesh); this.objects.splice(this.objects.indexOf(o), 1); }
  lights() { return this.objects.filter(o => o.type === 'campfire' || o.type === 'torch'); }
  save() { return { gone: [...this.gone], objects: this.objects.map(({ type, x, z, rot }) => ({ type, x, z, rot })) }; }

  harvest(o) {
    this.gone.add(o.id);
    for (const t of this.tiles.values()) {
      const i = t.items.indexOf(o);
      if (i < 0) continue;
      t.items.splice(i, 1); this.dress(t);
    }
    if (o.type === 'tree') {
      const k = this.flora.trees[o.kind], g = new THREE.Group(), inner = new THREE.Group();
      for (const [geo, mat] of [[k.wood, k.wm], [k.leaves, k.lm]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; inner.add(m); }
      inner.rotation.y = o.rot; inner.scale.setScalar(o.s); g.add(inner); g.position.set(o.x, o.y, o.z);
      this.scene.add(g); this.falling.push({ g, t: 0 });
    }
  }
  // Hindernisse im Umkreis: {x, z, r, top}
  *near(x, z) {
    const cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const t = this.tiles.get(key(cx + dx, cz + dz));
      if (t) for (const o of t.items) if (Math.abs(o.x - x) < 5 && Math.abs(o.z - z) < 5) yield o;
    }
  }
  blocked(x, z, radius, y) {
    for (const o of this.near(x, z)) if ((o.type === 'tree' || o.type === 'rock') && y < o.y + o.h - 0.3 && Math.hypot(o.x - x, o.z - z) < o.r + radius) return true;
    for (const o of this.objects) {
      if (Math.abs(o.x - x) > 3 || Math.abs(o.z - z) > 3) continue;
      if (o.type === 'wall') {
        const c = Math.cos(o.rot), s = Math.sin(o.rot), lx = (x - o.x) * c - (z - o.z) * s, lz = (x - o.x) * s + (z - o.z) * c;
        if (Math.abs(lx) < 1.02 + radius && Math.abs(lz) < 0.17 + radius && y < o.y + 2) return true;
      } else if (o.type === 'campfire' && Math.hypot(o.x - x, o.z - z) < 0.5 + radius) return true;
    }
    return false;
  }
  // Erstes Ding auf dem Blickstrahl (Pflanze, Fels, Gebautes, Boden, Wasser)
  raycast(o, d, max = 5) {
    const p = new THREE.Vector3();
    let water = null;
    for (let t = 0.3; t <= max; t += 0.08) {
      p.copy(o).addScaledVector(d, t);
      if (p.y < 0 && height(p.x, p.z) < -0.05) water ||= { t };
      for (const b of this.objects) {
        const r = b.type === 'torch' ? 0.25 : b.type === 'campfire' ? 0.65 : 1.05;
        if (Math.hypot(b.x - p.x, b.z - p.z) < r && p.y > b.y - 0.2 && p.y < b.y + (b.type === 'campfire' ? 0.7 : 2)) return { t, built: b, water };
      }
      for (const it of this.near(p.x, p.z)) {
        const r = it.type === 'tree' ? it.r + 0.12 : it.r;
        if (Math.hypot(it.x - p.x, it.z - p.z) < r && p.y > it.y - 0.4 && p.y < it.y + it.h) return { t, item: it, water };
      }
      if (p.y < height(p.x, p.z)) return { t, ground: p.clone(), water };
    }
    return water ? { t: max, water } : null;
  }
}
