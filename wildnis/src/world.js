import * as THREE from 'three';
import { BLOCKS, B, AIR, isSolid, isOpaque } from './blocks.js';
import { LAYER } from './textures.js';
import { hash, noise2, noise3, fbm } from './noise.js';

export const CS = 16, H = 80, SEA = 24;
const key = (cx, cz) => cx + ',' + cz;
const idx = (x, y, z) => x + z * CS + y * CS * CS;

export function columnInfo(x, z) {
  const cont = fbm(x / 220, z / 220, 4);
  const mount = Math.max(0, fbm(x / 130 + 40, z / 130 - 70, 4) - 0.54);
  let h = SEA + (cont - 0.44) * 38 + mount * 110 + (fbm(x / 34, z / 34, 3) - 0.5) * 7;
  h = Math.max(6, Math.min(H - 14, Math.floor(h)));
  const temp = fbm(x / 300 - 11, z / 300 + 5, 3);
  const forest = fbm(x / 90 + 200, z / 90, 3);
  const snowy = h > 45 || (temp < 0.36 && h > SEA + 1);
  return { h, snowy, forest, temp };
}

function treeAt(x, z) {
  const r = hash(x, z, 5);
  if (r > 0.045) return null;
  const c = columnInfo(x, z);
  if (c.h <= SEA + 1 || c.h > 50) return null;
  if (r > (c.forest > 0.5 ? 0.028 : 0.003)) return null;
  const conifer = c.snowy || c.temp < 0.45 || hash(x, z, 6) < 0.25;
  return { x, z, y: c.h + 1, conifer, height: (conifer ? 7 : 5) + Math.floor(hash(x, z, 7) * 3) };
}

function generate(cx, cz) {
  const d = new Uint8Array(CS * CS * H);
  const ox = cx * CS, oz = cz * CS;
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) {
    const wx = ox + x, wz = oz + z, c = columnInfo(wx, wz), h = c.h;
    const beach = h <= SEA + 1;
    for (let y = 0; y <= Math.max(h, SEA); y++) {
      let id = AIR;
      if (y === 0) id = B.bedrock;
      else if (y > h) id = B.water;
      else if (y === h) id = beach ? B.sand : c.snowy ? B.snow : h > 42 ? B.stone : B.grass;
      else if (y > h - 4) id = beach ? B.sand : B.dirt;
      else {
        id = B.stone;
        if (noise3(wx / 6, y / 6, wz / 6) > 0.76) id = B.coalore;
        else if (y < 34 && noise3(wx / 5 + 50, y / 5, wz / 5) > 0.79) id = B.ironore;
      }
      // Höhlen
      if (y > 1 && y <= h && h > SEA + 2 && noise3(wx / 14, y / 9, wz / 14) > (y > h - 4 ? 0.76 : 0.68) && noise3(wx / 31 + 9, y / 20, wz / 31) > 0.5) id = AIR;
      d[idx(x, y, z)] = id;
    }
    if (h > SEA + 1 && h < H - 2 && d[idx(x, h, z)] !== AIR) {
      const r = hash(wx, wz, 9), g = d[idx(x, h, z)];
      let p = AIR;
      if (g === B.grass) p = r < 0.012 ? B.bush : r < 0.14 + (1 - c.forest) * 0.08 ? B.tallgrass : r < 0.25 && r > 0.235 ? B.flower : AIR;
      else if (g === B.snow && r < 0.006) p = B.bush;
      d[idx(x, h + 1, z)] = p;
    }
  }
  // Bäume (auch die aus Nachbarchunks, deren Krone hereinragt)
  const put = (wx, y, wz, id) => {
    const x = wx - ox, z = wz - oz;
    if (x < 0 || x >= CS || z < 0 || z >= CS || y < 0 || y >= H) return;
    const cur = d[idx(x, y, z)];
    if (id === B.log || cur === AIR || BLOCKS[cur].cross) d[idx(x, y, z)] = id;
  };
  for (let wx = ox - 3; wx < ox + CS + 3; wx++) for (let wz = oz - 3; wz < oz + CS + 3; wz++) {
    const t = treeAt(wx, wz);
    if (!t) continue;
    const top = t.y + t.height;
    if (t.conifer) {
      for (let y = t.y + 2; y <= top + 1; y++) {
        const r = y > top - 1 ? (y > top ? 0 : 1) : ((top - y) % 2 ? 2 : 1);
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++)
          if (Math.abs(dx) + Math.abs(dz) <= r + (r > 1 ? 1 : 0)) put(wx + dx, y, wz + dz, B.pine);
      }
    } else {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++)
        if (dx * dx + dz * dz + dy * dy * 1.7 < 7.5 + hash(wx + dx, wz + dz, dy) * 3) put(wx + dx, top + dy - 1, wz + dz, B.leaves);
    }
    for (let y = t.y; y < top - (t.conifer ? 0 : 1); y++) put(wx, y, wz, B.log);
  }
  return d;
}

// Flächen: Normale, 4 Ecken (Reihenfolge: unten-links, unten-rechts, oben-links, oben-rechts)
const FACES = [
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1]] },
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
];
const UV = [[0, 0], [1, 0], [0, 1], [1, 1]];

class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.l = []; this.s = []; this.sw = []; this.i = []; }
  quad(verts, n, layer, shades, sway, flip) {
    const b = this.p.length / 3;
    for (let k = 0; k < 4; k++) {
      this.p.push(...verts[k]); this.n.push(...n); this.uv.push(...UV[k]);
      this.l.push(layer); this.s.push(shades[k]); this.sw.push(sway[k]);
    }
    if (flip) this.i.push(b, b + 1, b + 3, b, b + 3, b + 2);
    else this.i.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  geometry() {
    if (!this.i.length) return null;
    const g = new THREE.BufferGeometry();
    const f = (a, s) => new THREE.Float32BufferAttribute(a, s);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('layer', f(this.l, 1)); g.setAttribute('shade', f(this.s, 1)); g.setAttribute('sway', f(this.sw, 1));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}

export class World {
  constructor(scene, materials, edits = {}) {
    this.scene = scene; this.mat = materials; this.edits = edits;
    this.chunks = new Map(); this.lights = new Map(); this.radius = 6;
  }
  chunk(cx, cz) {
    const k = key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      c = { cx, cz, data: generate(cx, cz), meshes: [], dirty: true };
      for (const [i, id] of Object.entries(this.edits[k] || {})) {
        c.data[+i] = id;
        if (BLOCKS[id].light) this.addLight(cx * CS + (+i % CS), Math.floor(+i / (CS * CS)), cz * CS + (Math.floor(+i / CS) % CS), id);
      }
      this.chunks.set(k, c);
    }
    return c;
  }
  addLight(x, y, z, id) { this.lights.set(`${x},${y},${z}`, { x, y, z, id }); }
  get(x, y, z) {
    if (y < 0) return B.bedrock;
    if (y >= H) return AIR;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    return this.chunk(cx, cz).data[idx(x - cx * CS, y, z - cz * CS)];
  }
  set(x, y, z, id) {
    if (y < 1 || y >= H) return;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), c = this.chunk(cx, cz);
    const lx = x - cx * CS, lz = z - cz * CS, i = idx(lx, y, lz);
    c.data[i] = id;
    (this.edits[key(cx, cz)] ||= {})[i] = id;
    this.lights.delete(`${x},${y},${z}`);
    if (BLOCKS[id].light) this.addLight(x, y, z, id);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if ((dx === -1 && lx > 0) || (dx === 1 && lx < CS - 1) || (dz === -1 && lz > 0) || (dz === 1 && lz < CS - 1)) continue;
      const n = this.chunks.get(key(cx + dx, cz + dz));
      if (n?.meshes.length || n === c) this.mesh(n);
    }
  }
  // oberster fester Block
  ground(x, z, from = H - 1) {
    for (let y = from; y > 0; y--) if (isSolid(this.get(x, y, z))) return y;
    return 0;
  }
  mesh(c) {
    const ox = c.cx * CS, oz = c.cz * CS;
    const solid = new Builder(), cut = new Builder(), water = new Builder();
    // Himmelslicht: höchster deckender Block je Spalte
    const top = new Int16Array(18 * 18);
    for (let x = -1; x <= CS; x++) for (let z = -1; z <= CS; z++) {
      let y = H - 1;
      while (y > 0 && !isOpaque(this.get(ox + x, y, oz + z))) y--;
      top[(x + 1) + (z + 1) * 18] = y;
    }
    const sky = (x, y, z) => (y > top[(x + 1) + (z + 1) * 18] ? 1 : 0.3);
    for (let y = 0; y < H; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const id = c.data[idx(x, y, z)];
      if (id === AIR) continue;
      const blk = BLOCKS[id], wx = ox + x, wz = oz + z;
      if (blk.cross) {
        const light = blk.light ? 1.15 : sky(x, y, z);
        const wind = blk.light ? 0 : 1;
        const j = blk.light ? 0 : (hash(wx, wz, 3) - 0.5) * 0.3;
        for (const [ax, az, bx, bz] of [[0.1, 0.1, 0.9, 0.9], [0.1, 0.9, 0.9, 0.1]]) {
          const v = [[x + ax + j, y, z + az - j], [x + bx + j, y, z + bz - j], [x + ax + j, y + 1, z + az - j], [x + bx + j, y + 1, z + bz - j]];
          cut.quad(v, [0, 1, 0], LAYER[blk.t[0]], [light * 0.75, light * 0.75, light, light], [0, 0, wind, wind]);
        }
        continue;
      }
      for (let f = 0; f < 6; f++) {
        const { n, c: corners } = FACES[f];
        const nx = x + n[0], ny = y + n[1], nz = z + n[2];
        const nb = this.get(ox + nx, ny, oz + nz);
        if (blk.liquid) {
          if (f !== 3 || nb === id || isOpaque(nb)) continue;
          water.quad(corners.map(p => [x + p[0], y + 0.86, z + p[2]]), n, LAYER.water, [1, 1, 1, 1], [0, 0, 0, 0]);
          continue;
        }
        if (isOpaque(nb) || (blk.cutout && nb === id && f % 2 === 0)) continue;
        const light = sky(nx, ny, nz);
        // Umgebungsverdeckung pro Ecke
        const ao = corners.map(p => {
          const d = [0, 1, 2].map(a => (n[a] ? 0 : p[a] ? 1 : -1));
          const axes = [0, 1, 2].filter(a => !n[a]);
          const at = (...use) => {
            const q = [nx, ny, nz];
            for (const a of use) q[a] += d[a];
            return isSolid(this.get(ox + q[0], q[1], oz + q[2])) ? 1 : 0;
          };
          const s1 = at(axes[0]), s2 = at(axes[1]);
          const occ = s1 && s2 ? 3 : s1 + s2 + at(...axes);
          return (1 - occ * 0.19) * light;
        });
        const t = blk.t.length === 1 ? blk.t[0] : blk.t[f === 3 ? 0 : f === 2 ? 2 : 1];
        const sw = blk.cutout ? 0.35 : 0;
        (blk.cutout ? cut : solid).quad(corners.map(p => [x + p[0], y + p[1], z + p[2]]), n, LAYER[t], ao,
          [sw, sw, sw, sw], ao[0] + ao[3] > ao[1] + ao[2]);
      }
    }
    this.disposeMeshes(c);
    for (const [b, m, cast] of [[solid, this.mat.solid, true], [cut, this.mat.cut, true], [water, this.mat.water, false]]) {
      const g = b.geometry();
      if (!g) continue;
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(ox, 0, oz);
      mesh.castShadow = cast; mesh.receiveShadow = true;
      if (m === this.mat.cut) mesh.customDepthMaterial = this.mat.depth;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      this.scene.add(mesh); c.meshes.push(mesh);
    }
    c.dirty = false;
  }
  disposeMeshes(c) {
    for (const m of c.meshes) { this.scene.remove(m); m.geometry.dispose(); }
    c.meshes = [];
  }
  // Chunks rund um den Spieler nachladen (nur wenige pro Bild)
  update(px, pz, budget = 2) {
    const pcx = Math.floor(px / CS), pcz = Math.floor(pz / CS), R = this.radius;
    const want = [];
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      const d = dx * dx + dz * dz;
      if (d > R * R + 1) continue;
      const c = this.chunks.get(key(pcx + dx, pcz + dz));
      if (!c || c.dirty) want.push([d, pcx + dx, pcz + dz]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, x, z] of want.slice(0, budget)) this.mesh(this.chunk(x, z));
    for (const [k, c] of this.chunks) {
      if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > R + 2) { this.disposeMeshes(c); this.chunks.delete(k); }
    }
    return want.length;
  }
  // Strahl durch das Voxelgitter
  raycast(o, d, max = 5) {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
    let tx = (sx > 0 ? x + 1 - o.x : o.x - x) * tdx, ty = (sy > 0 ? y + 1 - o.y : o.y - y) * tdy, tz = (sz > 0 ? z + 1 - o.z : o.z - z) * tdz;
    let n = [0, 0, 0], t = 0;
    let water = null;
    while (t <= max) {
      const id = this.get(x, y, z);
      if (id === B.water) water ||= { t };
      else if (id !== AIR) return { x, y, z, id, n, t, water };
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = [-sx, 0, 0]; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; n = [0, -sy, 0]; }
      else { z += sz; t = tz; tz += tdz; n = [0, 0, -sz]; }
    }
    return water ? { water, id: AIR, t: max } : null;
  }
}
