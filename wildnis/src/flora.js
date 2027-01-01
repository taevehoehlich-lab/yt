// Bäume, Felsen, Büsche, Grashalme und selbstgebaute Objekte
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise3 } from './noise.js';
import { rnd } from './textures.js';

export const wind = { uTime: { value: 0 } };
const R = (a, b) => a + rnd() * (b - a);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// Windbewegung: weight = GLSL-Ausdruck, wie stark ein Punkt schwingt
function sway(m, weight, keepNormal) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = wind.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      wp = modelMatrix * wp;
      float w = ${weight};
      transformed.x += (sin(uTime * 1.5 + wp.x * 0.35 + wp.z * 0.2) + 0.4 * sin(uTime * 3.7 + wp.z)) * w;
      transformed.z += cos(uTime * 1.2 + wp.z * 0.4) * w * 0.7;`);
    // Blattrückseiten nicht schwarz werden lassen
    if (keepNormal) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'sway' + weight + !!keepNormal;
  return m;
}

// verjüngter Ast von a nach b
function branch(a, b, r1, r2, sides = 6) {
  const d = b.clone().sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, sides, 1, true);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r1 * 6)), uv.getY(i) * len * 0.6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
// Blattbüschel als Karte; Normalen zeigen aus der Krone heraus (weiches Licht)
function card(pos, w, h, rot, center, shade) {
  const g = new THREE.PlaneGeometry(w, h);
  g.applyQuaternion(new THREE.Quaternion().setFromEuler(rot)); g.translate(pos.x, pos.y, pos.z);
  const n = pos.clone().sub(center); n.y = n.y * 0.6 + 0.9; n.normalize();
  const nor = g.attributes.normal, col = [];
  for (let i = 0; i < nor.count; i++) { nor.setXYZ(i, n.x, n.y, n.z); col.push(shade, shade, shade); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function broadleaf(birch) {
  const H = birch ? R(8, 10) : R(6.5, 8.5), wood = [], leaves = [];
  const trunkR = birch ? 0.17 : 0.34, top = V(R(-0.4, 0.4), H * 0.75, R(-0.4, 0.4));
  wood.push(branch(V(0, -0.4, 0), V(top.x * 0.4, H * 0.4, top.z * 0.4), trunkR * 1.15, trunkR * 0.75, 9));
  wood.push(branch(V(top.x * 0.4, H * 0.4, top.z * 0.4), top, trunkR * 0.75, trunkR * 0.3, 7));
  const center = V(top.x, H * (birch ? 0.74 : 0.76), top.z);
  const rx = birch ? 1.9 : 3.3, ry = birch ? 2.8 : 2.4;
  const tips = [];
  for (let i = 0; i < (birch ? 8 : 10); i++) {
    const a = i * 2.4 + R(-0.4, 0.4), y = H * R(0.4, 0.72);
    const end = V(center.x + Math.cos(a) * rx * R(0.5, 0.85), y + R(0.6, 1.8), center.z + Math.sin(a) * rx * R(0.5, 0.85));
    wood.push(branch(V(top.x * y / H, y, top.z * y / H), end, trunkR * 0.36, 0.03, 5));
    tips.push(end);
  }
  for (let i = 0; i < (birch ? 130 : 190); i++) {
    let p;
    if (i < tips.length * 4) p = tips[i % tips.length].clone().add(V(R(-0.6, 0.6), R(-0.4, 0.6), R(-0.6, 0.6)));
    else { const a = R(0, 7), u = R(-1, 1), k = Math.sqrt(1 - u * u) * R(0.55, 1); p = center.clone().add(V(Math.cos(a) * rx * k, u * ry, Math.sin(a) * rx * k)); }
    const s = birch ? R(0.75, 1.15) : R(1.05, 1.6);
    leaves.push(card(p, s, s, new THREE.Euler(R(-1.2, 1.2), R(0, 7), R(-0.6, 0.6)), center, 0.62 + 0.42 * Math.min(1, Math.max(0, (p.y - center.y) / ry * 0.6 + 0.5))));
  }
  return { wood: mergeGeometries(wood), leaves: mergeGeometries(leaves) };
}
function spruce() {
  const H = R(9, 13), wood = [branch(V(0, -0.4, 0), V(0, H, 0), 0.3, 0.03, 8)], leaves = [];
  for (let y = 1.6, ring = 0; y < H - 0.2; y += 0.4, ring++) {
    const len = (1 - y / H) * H * 0.3 + 0.45, n = 8;
    for (let i = 0; i < n; i++) {
      const a = ring * 0.9 + i / n * Math.PI * 2 + R(-0.25, 0.25), droop = R(0.22, 0.48), l = len * R(0.8, 1.15);
      const g = card(V(0, 0, 0), l, l * 0.95, new THREE.Euler(-Math.PI / 2, 0, 0), V(0, -1, 0), 0.55 + 0.5 * (y / H));
      g.translate(l / 2, 0, 0); g.rotateZ(-droop); g.rotateY(a); g.translate(0, y, 0);
      const nor = g.attributes.normal, nn = V(Math.cos(a), 0.9, -Math.sin(a)).normalize();
      for (let k = 0; k < nor.count; k++) nor.setXYZ(k, nn.x, nn.y, nn.z);
      leaves.push(g);
    }
  }
  for (let i = 0; i < 3; i++) leaves.push(card(V(0, H - 0.1, 0), 1.5, 0.7, new THREE.Euler(0, i * 1.05, Math.PI / 2), V(0, H - 2, 0), 1));
  return { wood: mergeGeometries(wood), leaves: mergeGeometries(leaves) };
}

function boulder(seed, tint, speck) {
  let g = new THREE.IcosahedronGeometry(1, 4);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const p = g.attributes.position, col = [], v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 0.62 + noise3(v.x * 1.4 + seed, v.y * 1.4, v.z * 1.4) * 0.6 + noise3(v.x * 4 + seed, v.y * 4, v.z * 4) * 0.18;
    const c = speck && noise3(v.x * 3.3 + seed, v.y * 3.3, v.z * 3.3) > 0.6 ? speck : tint;
    const k = 0.75 + noise3(v.x * 7, v.y * 7 + seed, v.z * 7) * 0.5;
    col.push(c.r * k, c.g * k, c.b * k);
    v.multiplyScalar(d); v.y *= 0.72;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Grasbüschel aus gebogenen Halmen
function tuft(blades, h, spread, w) {
  const pos = [], nor = [], col = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const a = R(0, 7), d = R(0, spread), x = Math.cos(a) * d, z = Math.sin(a) * d, bend = R(0.1, 0.5), hh = h * R(0.55, 1.15), f = R(0, 7);
    const sx = Math.cos(f) * w, sz = Math.sin(f) * w, base = pos.length / 3;
    for (let s = 0; s <= 3; s++) {
      const t = s / 3, px = x + Math.cos(a) * bend * hh * t * t, pz = z + Math.sin(a) * bend * hh * t * t, wk = 1 - t * 0.9;
      for (const side of [-1, 1]) {
        pos.push(px + sx * side * wk, t * hh * (1 - bend * t * 0.35), pz + sz * side * wk);
        nor.push(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3);
        const k = 0.35 + t * 0.9; col.push(k, k, k * 0.9);
      }
      if (s < 3) { const q = base + s * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export function makeFlora(T) {
  const leafMat = (map, k = 0.0) => sway(new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, emissive: 0x223010, emissiveIntensity: k }), 'max(0.0, position.y - 1.5) * 0.012', true);
  const barkMat = new THREE.MeshStandardMaterial({ map: T.bark, roughness: 1 });
  const birchMat = new THREE.MeshStandardMaterial({ map: T.birch, roughness: 0.85 });
  const oakL = leafMat(T.oak, 0.35), birL = leafMat(T.birchLeaf, 0.35), sprL = leafMat(T.spruce, 0.2);
  const trees = [
    { ...spruce(), wm: barkMat, lm: sprL }, { ...spruce(), wm: barkMat, lm: sprL },
    { ...broadleaf(false), wm: barkMat, lm: oakL }, { ...broadleaf(false), wm: barkMat, lm: oakL },
    { ...broadleaf(true), wm: birchMat, lm: birL },
  ];
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, map: T.rock, color: 0xffffff });
  rockMat.color.setScalar(2.1);
  // Felsen ohne UVs: Textur aus den Weltkoordinaten projizieren
  rockMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (position.xz + position.y * 0.7) * 0.55;');
  };
  const C = h => new THREE.Color(h);
  const rocks = [boulder(1, C(0xffffff)), boulder(9, C(0xeae8e0)), boulder(17, C(0xd8d4cc), C(0x1b1b1d)), boulder(29, C(0xe4ded2), C(0xff9a4a))];

  const bushParts = [], berries = [];
  for (let i = 0; i < 46; i++) {
    const a = R(0, 7), u = R(0, 1), k = Math.sqrt(1 - u * u) * 0.62;
    const p = V(Math.cos(a) * k, 0.15 + u * 0.62, Math.sin(a) * k);
    bushParts.push(card(p, 0.55, 0.55, new THREE.Euler(R(-1, 1), R(0, 7), R(-1, 1)), V(0, 0.2, 0), 0.6 + u * 0.4));
    if (i < 26) { const s = new THREE.IcosahedronGeometry(0.05, 1); s.translate(p.x * 1.12, p.y + 0.05, p.z * 1.12); berries.push(s); }
  }
  const bush = { leaves: mergeGeometries(bushParts), berries: mergeGeometries(berries), lm: oakL, bm: new THREE.MeshStandardMaterial({ color: 0x9c1030, roughness: 0.3 }) };

  const grassMat = sway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x1c2808, emissiveIntensity: 0.35 }), 'position.y * position.y * 0.16', true);
  const flowerParts = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.IcosahedronGeometry(0.035, 0); s.scale(1, 0.5, 1); s.translate(R(-0.18, 0.18), R(0.28, 0.46), R(-0.18, 0.18)); flowerParts.push(s);
  }
  const grass = { geo: tuft(11, 0.5, 0.28, 0.018), mat: grassMat, flower: mergeGeometries(flowerParts), fm: sway(new THREE.MeshLambertMaterial({ emissive: 0x333333 }), 'position.y * position.y * 0.16') };
  const pebble = boulder(41, C(0xffffff));

  return { trees, rocks, rockMat, bush, grass, pebble, barkMat, T };
}

// --- Selbstgebautes ---
function flameTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 40, 2, 32, 36, 28);
  gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.35, '#ffa21e'); gr.addColorStop(0.75, '#d5380088'); gr.addColorStop(1, '#0000');
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(62, 40, 46, 58); g.quadraticCurveTo(32, 66, 18, 58); g.quadraticCurveTo(2, 40, 32, 2); g.fill();
  return new THREE.CanvasTexture(c);
}
let flameMap;
export function buildObject(type, flora) {
  const g = new THREE.Group();
  const wood = flora.barkMat;
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const flames = (y, n, s) => {
    flameMap ||= flameTexture();
    for (let i = 0; i < n; i++) {
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameMap, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff }));
      f.userData = { flame: true, y, s, phase: i * 2.1 }; f.position.set(Math.sin(i * 2.4) * s * 0.25, y, Math.cos(i * 2.4) * s * 0.25); g.add(f);
    }
  };
  if (type === 'campfire') {
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, s = add(flora.pebble, flora.rockMat, Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55); s.scale.setScalar(0.17); s.rotation.y = i * 2; }
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; add(branch(V(Math.cos(a) * 0.42, 0.05, Math.sin(a) * 0.42), V(-Math.cos(a) * 0.08, 0.38, -Math.sin(a) * 0.08), 0.07, 0.055), wood); }
    flames(0.45, 5, 0.75);
  } else if (type === 'torch') {
    add(branch(V(0, 0, 0), V(0, 1.3, 0), 0.045, 0.05), wood);
    flames(1.45, 2, 0.4);
  } else if (type === 'wall') {
    const tip = new THREE.ConeGeometry(0.16, 0.34, 8), pale = new THREE.MeshStandardMaterial({ color: 0xb89565, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const x = -0.85 + i * 0.34, h = 2 + Math.sin(i * 7) * 0.12;
      add(branch(V(x, -0.5, 0), V(x, h, 0), 0.17, 0.16, 9), wood);
      add(tip, pale, x, h + 0.17, 0);
    }
    add(branch(V(-1.05, 1.35, 0.17), V(1.05, 1.35, 0.17), 0.07, 0.07), wood);
  } else if (type === 'tent') {
    const hide = new THREE.MeshStandardMaterial({ color: 0x9a7b55, roughness: 1, side: THREE.DoubleSide, map: flora.T.dirt });
    for (const s of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(2.4, 2.25);
      geo.rotateY(Math.PI / 2); geo.rotateZ(s * 0.68); geo.translate(s * 0.71, 0.86, 0);
      add(geo, hide);
    }
    for (const z of [-1.25, 1.25]) for (const s of [-1, 1]) add(branch(V(s * 1.45, -0.1, z), V(-s * 0.18, 1.95, z), 0.055, 0.045), wood);
    add(branch(V(0, 1.75, -1.4), V(0, 1.75, 1.4), 0.06, 0.06), wood);
  }
  return g;
}
