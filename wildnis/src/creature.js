// Glatte Tierkörper: weich verschmolzene Grundformen werden zu einem Netz vermascht
import * as THREE from 'three';
import { noise3 } from './noise.js';

// Ellipsoid {c, r:[x,y,z]} oder Kegelstumpf {a, b, r1, r2}
function dist(s, x, y, z) {
  if (s.c) {
    const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2];
    const k0 = Math.hypot(dx / s.r[0], dy / s.r[1], dz / s.r[2]);
    const k1 = Math.hypot(dx / s.r[0] ** 2, dy / s.r[1] ** 2, dz / s.r[2] ** 2);
    return k1 ? k0 * (k0 - 1) / k1 : -Math.min(...s.r);
  }
  const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.r1 + (s.r2 - s.r1) * t);
}

export function skin(shapes, cell, blend) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const s of shapes) for (let i = 0; i < 3; i++) {
    const a = s.c ? s.c[i] - s.r[i] : Math.min(s.a[i] - s.r1, s.b[i] - s.r2), b = s.c ? s.c[i] + s.r[i] : Math.max(s.a[i] + s.r1, s.b[i] + s.r2);
    lo[i] = Math.min(lo[i], a); hi[i] = Math.max(hi[i], b);
  }
  const o = lo.map(v => v - cell * 2), n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 5);
  const field = (x, y, z) => {
    let d = 1e9;
    for (const s of shapes) { const e = dist(s, x, y, z), h = Math.max(0, blend - Math.abs(d - e)) / blend; d = Math.min(d, e) - h * h * blend * 0.25; }
    return d;
  };
  const [nx, ny, nz] = n, at = (i, j, k) => i + nx * (j + ny * k);
  const val = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    val[at(i, j, k)] = field(o[0] + i * cell, o[1] + j * cell, o[2] + k * cell);
  // ein Punkt je Zelle, durch die die Oberfläche läuft
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], col = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let a = 0; a < 3; a++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) {
      const p = [i, j, k], q = [i, j, k];
      p[(a + 1) % 3] += u; q[(a + 1) % 3] += u; p[(a + 2) % 3] += v; q[(a + 2) % 3] += v; q[a] += 1;
      const d0 = val[at(...p)], d1 = val[at(...q)];
      if (d0 < 0 === d1 < 0) continue;
      const t = d0 / (d0 - d1);
      sx += p[0] + (q[0] - p[0]) * t; sy += p[1] + (q[1] - p[1]) * t; sz += p[2] + (q[2] - p[2]) * t; c++;
    }
    if (!c) continue;
    const x = o[0] + sx / c * cell, y = o[1] + sy / c * cell, z = o[2] + sz / c * cell;
    vid[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    const e = cell * 0.5;
    const g = new THREE.Vector3(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)).normalize();
    nor.push(g.x, g.y, g.z);
    // Farbe von den nächstgelegenen Grundformen, plus Fellzeichnung
    let r = 0, gr = 0, b = 0, sum = 0;
    for (const s of shapes) {
      const w = 1 / (Math.max(0, dist(s, x, y, z)) + 0.012) ** 3;
      r += s.color.r * w; gr += s.color.g * w; b += s.color.b * w; sum += w;
    }
    const f = 0.8 + noise3(x * 17, y * 17, z * 17) * 0.24 + noise3(x * 55, y * 22, z * 55) * 0.22;
    col.push(r / sum * f, gr / sum * f, b / sum * f);
  }
  // Vierecke über jede Gitterkante mit Vorzeichenwechsel
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const d0 = val[at(i, j, k)];
    for (let a = 0; a < 3; a++) {
      const q = [i, j, k]; q[a]++;
      if (q[a] >= n[a] || d0 < 0 === val[at(...q)] < 0) continue;
      const quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const p = [i, j, k]; p[(a + 1) % 3] -= u; p[(a + 2) % 3] -= v; return vid[at(...p)]; });
      if (quad.includes(-1)) continue;
      const [A, B, C, D] = d0 < 0 ? quad : quad.slice().reverse();
      idx.push(A, B, C, A, C, D);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}
