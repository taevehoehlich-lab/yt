// Alle Texturen werden selbst erzeugt
import * as THREE from 'three';

let rs = 7;
export const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

// kachelbares Wertrauschen
function tile(size, freq, seed) {
  let s = seed * 977 + 13;
  const g = Array.from({ length: freq * freq }, () => (s = (s * 16807) % 2147483647) / 2147483647);
  const at = (x, y) => g[(y % freq) * freq + (x % freq)];
  return (px, py) => {
    const x = px / size * freq, y = py / size * freq, xi = Math.floor(x), yi = Math.floor(y);
    let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
}
function tex(canvas, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function draw(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  fn(c.getContext('2d'), size);
  return c;
}
function pixels(size, fn) {
  return draw(size, g => {
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) img.data.set([...fn(x, y), 255], (y * size + x) * 4);
    g.putImageData(img, 0, 0);
  });
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

function surface(a, b, c, contrast = 2.4) {
  const S = 512, n = [4, 16, 64, 256].map((f, i) => tile(S, f, i + a[0])), m = tile(S, 8, a[1] + 5);
  return pixels(S, (x, y) => {
    const v = n[0](x, y) * 0.3 + n[1](x, y) * 0.3 + n[2](x, y) * 0.25 + n[3](x, y) * 0.15;
    const col = mix(mix(a, b, (v - 0.5) * contrast + 0.5), c, (m(x, y) - 0.6) * 3);
    const k = 1 + (n[3](x + 37, y + 91) - 0.5) * 0.24;
    return col.map(q => q * k);
  });
}
// feine Halme / Kiesel über die Grundfläche streuen
function scatter(canvas, count, colors, w, len, round) {
  const g = canvas.getContext('2d'), S = canvas.width;
  for (let i = 0; i < count; i++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * 7, l = R(len * 0.4, len);
    g.fillStyle = g.strokeStyle = colors[(rnd() * colors.length) | 0]; g.lineWidth = w;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (x + ox < -30 || x + ox > S + 30 || y + oy < -30 || y + oy > S + 30) continue;
      g.beginPath();
      if (round) { g.ellipse(x + ox, y + oy, l, l * 0.7, a, 0, 7); g.fill(); }
      else { g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }
    }
  }
  return canvas;
}
function leafCard(colors, needles) {
  return draw(256, g => {
    if (needles) {
      g.strokeStyle = '#4a3a26'; g.lineWidth = 5; g.beginPath(); g.moveTo(8, 128); g.lineTo(240, 128); g.stroke();
      for (let i = 0; i < 900; i++) {
        const x = R(10, 246), side = i % 2 ? 1 : -1, len = (1 - x / 300) * R(34, 78);
        g.strokeStyle = colors[(rnd() * colors.length) | 0]; g.lineWidth = R(2, 3.4);
        g.beginPath(); g.moveTo(x, 128); g.lineTo(x + len * 0.55, 128 + side * len * R(0.3, 1)); g.stroke();
      }
      return;
    }
    for (let i = 0; i < 330; i++) {
      const a = rnd() * 7, r = Math.sqrt(rnd()) * 112, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
      g.save(); g.translate(x, y); g.rotate(rnd() * 7);
      g.fillStyle = colors[(rnd() * colors.length) | 0];
      g.beginPath(); g.moveTo(-13, 0); g.quadraticCurveTo(0, -9, 13, 0); g.quadraticCurveTo(0, 9, -13, 0); g.fill();
      g.strokeStyle = '#0003'; g.lineWidth = 1; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.stroke();
      g.restore();
    }
  });
}
function bark(base, dark, birch) {
  const n = tile(256, 32, 3), m = tile(256, 8, 9), f = tile(256, 128, 4);
  return pixels(256, (x, y) => {
    if (birch) {
      const band = tile.band ||= tile(256, 64, 21);
      const mark = band(x * 0.25, y * 2) > 0.74 || m(x, y) > 0.8;
      return mix(mark ? dark : base, [120, 116, 108], (f(x, y) - 0.5) * 0.8);
    }
    const ridge = Math.min(1, Math.abs(n(x + m(x, y) * 30, y * 0.18) - 0.5) * 4.5);
    return mix(dark, base, ridge + (f(x, y) - 0.5) * 0.6);
  });
}
function waterNormals() {
  const S = 256, a = tile(S, 8, 31), b = tile(S, 16, 32), c = tile(S, 32, 33);
  const h = (x, y) => a((x + S) % S, (y + S) % S) * 1.0 + b((x + S) % S, (y + S) % S) * 0.5 + c((x + S) % S, (y + S) % S) * 0.25;
  return pixels(S, (x, y) => {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 9, dy = (h(x, y + 1) - h(x, y - 1)) * 9, l = Math.hypot(dx, dy, 1);
    return [128 - dx / l * 127, 128 - dy / l * 127, 128 + 127 / l];
  });
}

export function makeTextures() {
  const grass = scatter(surface([82, 104, 40], [54, 74, 28], [118, 112, 54]), 9000, ['#4f6e24', '#6d8c34', '#88a046', '#3a541c', '#9a9450'], 1.4, 12);
  const dirt = scatter(scatter(surface([104, 82, 56], [68, 52, 36], [96, 88, 62]), 1500, ['#8a6a3c', '#5a4026', '#a58850', '#6e5a34'], 2.2, 13), 260, ['#8d857a', '#6f675c'], 1, 4, true);
  const rock = surface([126, 122, 114], [78, 76, 72], [112, 110, 86], 3.4);
  scatter(rock, 110, ['#0004', '#fff2'], 1.2, 46);
  const sand = scatter(surface([196, 176, 132], [170, 150, 108], [206, 192, 154], 1.6), 500, ['#8d7e62', '#d8ccae', '#6f6450'], 1, 2.4, true);
  const snow = surface([236, 240, 246], [212, 222, 238], [246, 248, 252], 1.4);
  return {
    grass: tex(grass), dirt: tex(dirt), rock: tex(rock), sand: tex(sand), snow: tex(snow),
    water: tex(waterNormals(), { srgb: false }),
    bark: tex(bark([112, 90, 68], [48, 36, 26])),
    birch: tex(bark([222, 218, 206], [52, 48, 44], true)),
    oak: tex(leafCard(['#4d7a26', '#648f30', '#7ba23c', '#39601d', '#8aa842']), { repeat: false }),
    birchLeaf: tex(leafCard(['#86a534', '#9db84a', '#6d8e2a', '#b0bf52']), { repeat: false }),
    spruce: tex(leafCard(['#25492c', '#31603a', '#3f7046', '#1a3822'], true), { repeat: false }),
  };
}
