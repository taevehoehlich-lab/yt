// Alle Texturen werden hier selbst erzeugt (64x64, prozedural)
import * as THREE from 'three';
export const S = 64;
const names = ['grassTop','grassSide','dirt','stone','sand','logTop','bark','leaves','pine','water','snow','snowSide','coalore','ironore','planks','bush','tallgrass','flower','torch','fire','cobble','bedrock'];
export const LAYER = Object.fromEntries(names.map((n, i) => [n, i]));

let rs = 7;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
// kachelbares Rauschen
function tile(freq, seed) {
  const g = []; let s = seed * 97 + 13;
  for (let i = 0; i < freq * freq; i++) { s = (s * 16807) % 2147483647; g.push(s / 2147483647); }
  const at = (x, y) => g[((y % freq) + freq) % freq * freq + ((x % freq) + freq) % freq];
  return (px, py) => {
    const x = px / S * freq, y = py / S * freq, xi = Math.floor(x), yi = Math.floor(y);
    let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
}
const n4 = tile(4, 1), n8 = tile(8, 2), n16 = tile(16, 3), n32 = tile(32, 4);
const grain = (x, y) => n4(x, y) * 0.25 + n8(x, y) * 0.25 + n16(x, y) * 0.25 + n32(x, y) * 0.25;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
const shade = (c, k) => c.map(v => v * k);

function paint(fn) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d'), img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = fn(x, y), i = (y * S + x) * 4;
    img.data[i] = p[0]; img.data[i + 1] = p[1]; img.data[i + 2] = p[2]; img.data[i + 3] = p.length > 3 ? p[3] : 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
function strokes(draw) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  draw(c.getContext('2d'));
  return c;
}
const speck = (base, alt, amt = 1.1) => (x, y) => shade(mix(base, alt, (grain(x, y) - 0.4) * 2.5), 1 + (rnd() - 0.5) * 0.18 * amt);
const dirt = speck([112, 80, 52], [74, 52, 35]);
const stone = (x, y) => {
  const crack = Math.abs(n8(x + n16(x, y) * 12, y) - 0.5) < 0.025 ? 0.72 : 1;
  return shade(speck([128, 128, 124], [96, 98, 96], 0.8)(x, y), crack);
};
const grassTop = speck([96, 134, 52], [58, 98, 36], 1.8);
const ore = col => (x, y) => (n8(x + 5, y + 9) > 0.66 ? shade(col, 0.8 + rnd() * 0.4) : stone(x, y));
const cobble = (x, y) => {
  let d1 = 99, d2 = 99, id = 0;
  for (let i = 0; i < 12; i++) {
    const cx = (i % 4) * 16 + 8 + ((i * 37) % 11) - 5, cy = Math.floor(i / 4) * 21 + 10 + ((i * 53) % 9) - 4;
    const dx = Math.min(Math.abs(x - cx), S - Math.abs(x - cx)), dy = Math.min(Math.abs(y - cy), S - Math.abs(y - cy));
    const d = Math.hypot(dx, dy);
    if (d < d1) { d2 = d1; d1 = d; id = i; } else if (d < d2) d2 = d;
  }
  return shade(speck([132, 128, 120], [100, 96, 90])(x, y), d2 - d1 < 2.5 ? 0.5 : 0.85 + ((id * 7) % 5) * 0.07 - d1 * 0.008);
};
function foliage(colors, needle) {
  return strokes(g => {
    for (let i = 0; i < (needle ? 520 : 300); i++) {
      const x = rnd() * S, y = rnd() * S;
      g.fillStyle = g.strokeStyle = colors[(rnd() * colors.length) | 0];
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        g.save(); g.translate(x + ox, y + oy); g.rotate(i * 2.4);
        g.beginPath();
        if (needle) { g.lineWidth = 1.5; g.moveTo(0, 0); g.lineTo(9, 0); g.stroke(); }
        else { g.ellipse(0, 0, 5.5, 2.8, 0, 0, 7); g.fill(); }
        g.restore();
      }
    }
  });
}
function plant(count, colors, h, extra) {
  return strokes(g => {
    for (let i = 0; i < count; i++) {
      const x = 8 + rnd() * 48, top = S - h * (0.5 + rnd() * 0.5);
      g.strokeStyle = colors[(rnd() * colors.length) | 0]; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(32 + (x - 32) * 0.5, S); g.quadraticCurveTo(x, (S + top) / 2, x + (rnd() - 0.5) * 18, top); g.stroke();
    }
    extra?.(g);
  });
}
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

export function makeTextures() {
  const canvases = {
    grassTop: paint(grassTop),
    grassSide: paint((x, y) => (y < 10 + n16(x, 3) * 12 ? grassTop(x, y) : dirt(x, y))),
    dirt: paint(dirt),
    stone: paint(stone),
    sand: paint(speck([212, 192, 142], [188, 164, 118])),
    logTop: paint((x, y) => {
      const r = Math.hypot(x - 32, y - 32) + n8(x, y) * 4;
      return r > 30 ? [88, 62, 40] : shade([176, 138, 88], 0.8 + 0.25 * Math.abs(Math.sin(r * 0.8)) + (rnd() - 0.5) * 0.1);
    }),
    bark: paint((x, y) => shade(speck([98, 74, 50], [62, 46, 32])(x, y), 0.65 + Math.min(1, Math.abs(n16(x, y * 0.25) - 0.5) * 4) * 0.5)),
    leaves: foliage(['#3f6d24', '#55872e', '#6b9a38', '#2f551c'], false),
    pine: foliage(['#1f4a2c', '#2d5e38', '#3a7044', '#173a23'], true),
    water: paint(speck([44, 104, 140], [34, 84, 122], 0.3)),
    snow: paint(speck([240, 244, 250], [214, 224, 238], 0.3)),
    snowSide: paint((x, y) => (y < 12 + n16(x, 7) * 12 ? [232, 238, 246] : dirt(x, y))),
    coalore: paint(ore([34, 34, 36])),
    ironore: paint(ore([196, 140, 98])),
    planks: paint((x, y) => {
      const row = (y / 16) | 0, seam = y % 16 < 2 || (x + row * 23) % 64 < 2;
      return shade(speck([172, 128, 78], [146, 104, 62])(x, y * 3 % 64), seam ? 0.6 : 0.9 + (row % 2) * 0.12);
    }),
    bush: strokes(g => {
      g.drawImage(foliage(['#35621f', '#47792a', '#5a8c33'], false), 0, 0);
      g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.ellipse(32, 44, 28, 21, 0, 0, 7); g.fill();
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 14; i++) { const x = 12 + rnd() * 40, y = 30 + rnd() * 28; dot(g, x, y, 3.6, '#a3122b'); dot(g, x - 1, y - 1, 1.2, '#ff8a96'); }
    }),
    tallgrass: plant(34, ['#5c8a30', '#78a83e', '#48742a', '#93b552'], 46),
    flower: plant(12, ['#527f2c', '#6c9a38'], 40, g => {
      for (const [x, y, c] of [[20, 24, '#f2f2ea'], [40, 18, '#e8c32c'], [46, 34, '#9a6ad0']]) {
        for (let a = 0; a < 6; a++) dot(g, x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3, c);
        dot(g, x, y, 2.6, '#d08a1c');
      }
    }),
    torch: strokes(g => {
      g.fillStyle = '#6a4a2a'; g.fillRect(29, 28, 6, 36);
      for (const [r, c, y] of [[8, '#e8641c', 24], [6, '#ffab2e', 22], [3, '#fff2a8', 22]]) dot(g, 32, y, r, c);
    }),
    fire: strokes(g => {
      const flame = (x, w, h, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x - w, 54); g.quadraticCurveTo(x - w, 54 - h / 2, x, 54 - h); g.quadraticCurveTo(x + w, 54 - h / 2, x + w, 54); g.fill(); };
      flame(22, 10, 32, '#d94a10'); flame(42, 11, 36, '#d94a10'); flame(32, 13, 50, '#f07818'); flame(32, 8, 34, '#ffb830'); flame(32, 4, 18, '#fff0a0');
      g.lineWidth = 7; g.strokeStyle = '#4a321e'; g.beginPath(); g.moveTo(8, 52); g.lineTo(56, 62); g.moveTo(56, 52); g.lineTo(8, 62); g.stroke();
      for (let i = 0; i < 6; i++) dot(g, 7 + i * 10, 60, 4, '#77736c');
    }),
    cobble: paint(cobble),
    bedrock: paint(speck([70, 70, 72], [24, 24, 26], 2)),
  };
  const data = new Uint8Array(S * S * 4 * names.length);
  names.forEach((n, i) => {
    const d = canvases[n].getContext('2d').getImageData(0, 0, S, S).data;
    // Zeilen spiegeln, damit v=0 unten liegt
    for (let y = 0; y < S; y++) data.set(d.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), i * S * S * 4 + y * S * 4);
  });
  // Farbe transparenter Pixel auffüllen, sonst dunkle Ränder in den Mipmaps
  for (let l = 0; l < names.length; l++) {
    const o = l * S * S * 4; let r = 0, g = 0, b = 0, n = 0;
    for (let i = o; i < o + S * S * 4; i += 4) if (data[i + 3] > 128) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    for (let i = o; i < o + S * S * 4; i += 4) if (data[i + 3] < 8) { data[i] = r / n; data[i + 1] = g / n; data[i + 2] = b / n; }
  }
  const tex = new THREE.DataArrayTexture(data, S, S, names.length);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return { tex, canvases };
}
