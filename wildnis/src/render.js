// Materialien, Himmel, Wasser, Licht und Tageszeit
import * as THREE from 'three';
import { B } from './blocks.js';

export const uniforms = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSkyTop: { value: new THREE.Color() }, uSkyHor: { value: new THREE.Color() }, uNight: { value: 0 } };

const SWAY = `
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  transformed.x += sin(uTime * 1.6 + wp.x * 0.7 + wp.z * 0.4) * sway * 0.09;
  transformed.z += cos(uTime * 1.3 + wp.z * 0.8) * sway * 0.07;`;

function patch(material, tex, depth = false) {
  material.onBeforeCompile = sh => {
    sh.uniforms.uTex = { value: tex }; sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = 'attribute float layer; attribute float shade; attribute float sway; uniform float uTime;\nvarying vec3 vTex; varying float vShade;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vTex = vec3(uv, layer); vShade = shade; ${SWAY}`);
    sh.fragmentShader = 'uniform mediump sampler2DArray uTex; varying vec3 vTex; varying float vShade;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', depth
        ? 'if (texture(uTex, vTex).a < 0.4) discard;'
        : `vec4 tc = texture(uTex, vTex); ${material.userData.cut ? 'if (tc.a < 0.4) discard;' : ''} diffuseColor.rgb *= tc.rgb * vShade;`);
    // Blätter nicht von hinten umdrehen, sonst werden Rückseiten schwarz
    if (material.userData.cut) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  material.customProgramCacheKey = () => 'vox' + depth + !!material.userData.cut;
  return material;
}

export function makeMaterials(tex) {
  const solid = patch(new THREE.MeshLambertMaterial(), tex);
  const cutM = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  cutM.userData.cut = true;
  const cut = patch(cutM, tex);
  const depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), tex, true);
  const water = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: `
      uniform float uTime; varying vec3 vW;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y += sin(uTime * 1.4 + w.x * 0.9) * 0.035 + cos(uTime * 1.1 + w.z * 1.2) * 0.035;
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uNight; uniform vec3 uSun, uSkyTop, uSkyHor; varying vec3 vW;
      #include <fog_pars_fragment>
      float wave(vec2 p) { return sin(p.x*1.3+uTime*1.5)*0.5 + sin(p.y*1.7-uTime*1.2)*0.5 + sin((p.x+p.y)*2.9+uTime*2.1)*0.3 + sin((p.x*2.3-p.y)*2.1-uTime*1.7)*0.25; }
      void main() {
        vec2 p = vW.xz; float e = 0.1, h = wave(p);
        vec3 n = normalize(vec3((h - wave(p + vec2(e, 0.0))) * 0.6, 1.0, (h - wave(p + vec2(0.0, e))) * 0.6));
        vec3 v = normalize(cameraPosition - vW);
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 r = reflect(-v, n);
        vec3 sky = mix(uSkyHor, uSkyTop, clamp(r.y * 1.6, 0.0, 1.0));
        vec3 deep = vec3(0.012, 0.085, 0.11) * (1.0 - uNight * 0.85);
        vec3 col = mix(deep, sky, fres);
        col += vec3(1.0, 0.85, 0.55) * pow(max(dot(r, uSun), 0.0), 220.0) * 3.0 * (1.0 - uNight);
        gl_FragColor = vec4(col, mix(0.68, 0.96, fres));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  Object.assign(water.uniforms, uniforms);
  return { solid, cut, depth, water };
}

function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime, uNight; uniform vec3 uSun, uSkyTop, uSkyHor; varying vec3 vD;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main() {
        vec3 d = normalize(vD);
        vec3 col = mix(uSkyHor, uSkyTop, pow(clamp(d.y, 0.0, 1.0), 0.55));
        float s = max(dot(d, uSun), 0.0);
        col += vec3(1.0, 0.75, 0.45) * (pow(s, 900.0) * 12.0 + pow(s, 12.0) * 0.22) * (1.0 - uNight);
        float moon = max(dot(d, -uSun), 0.0);
        col += vec3(0.75, 0.82, 1.0) * (smoothstep(0.9993, 0.9996, moon) * 1.6 + pow(moon, 60.0) * 0.08) * uNight;
        if (d.y > 0.0) {
          vec3 c = floor(d * 260.0);
          col += vec3(step(0.9982, h(c.xy + c.z * 17.0))) * uNight * smoothstep(0.02, 0.25, d.y);
          vec2 p = d.xz / (d.y + 0.12) * 1.4 + uTime * 0.006;
          float f = n(p)*0.5 + n(p*2.1)*0.25 + n(p*4.3)*0.15 + n(p*8.7)*0.1;
          float cl = smoothstep(0.52, 0.78, f) * smoothstep(0.02, 0.2, d.y);
          vec3 cc = mix(uSkyHor * 1.15 + 0.25 * (1.0 - uNight), uSkyTop, (f - 0.6) * 1.2);
          col = mix(col, cc, cl * 0.9);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), m);
  sky.frustumCulled = false; sky.renderOrder = -1;
  return sky;
}

const C = h => new THREE.Color(h);
const PAL = { day: [C(0x2f6fc4), C(0xa9cbe6)], dusk: [C(0x2a3a6e), C(0xf0894a)], night: [C(0x03060f), C(0x0c1428)] };

export class Environment {
  constructor(scene, shadows) {
    this.scene = scene;
    this.sky = makeSky(); scene.add(this.sky);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x8c7c60, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    scene.fog = new THREE.Fog(0xa9cbe6, 30, 95);
    this.points = Array.from({ length: 6 }, () => { const l = new THREE.PointLight(0xff9a3c, 0, 14, 1.6); scene.add(l); return l; });
  }
  // time: 0..1, 0 = Sonnenaufgang, 0.25 = Mittag, 0.5 = Sonnenuntergang
  update(time, pos, underwater, radius) {
    const a = time * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.35).normalize();
    const e = Math.sin(a);
    const day = THREE.MathUtils.smoothstep(e, -0.12, 0.3), dusk = Math.max(0, 1 - Math.abs(e - 0.05) * 3.2);
    const night = 1 - THREE.MathUtils.smoothstep(e, -0.2, 0.1);
    uniforms.uSun.value.copy(dir); uniforms.uNight.value = night;
    for (const [i, u] of [uniforms.uSkyTop, uniforms.uSkyHor].entries())
      u.value.copy(PAL.night[i]).lerp(PAL.day[i], day).lerp(PAL.dusk[i], dusk * 0.8);
    const fog = this.scene.fog;
    if (underwater) { fog.color.set(0x0b3a4c).multiplyScalar(0.25 + day * 0.75); fog.near = 1; fog.far = 20; }
    else { fog.color.copy(uniforms.uSkyHor.value); fog.near = radius * 16 * 0.45; fog.far = radius * 16 - 4; }
    this.sky.visible = !underwater;
    this.scene.background = underwater ? fog.color : null;
    const lightDir = e > -0.05 ? dir : dir.clone().negate();
    this.sun.position.copy(pos).addScaledVector(lightDir, 100);
    this.sun.target.position.copy(pos);
    this.sun.color.set(0xfff1d8).lerp(C(0xff9550), dusk * 0.8).lerp(C(0x7d96d8), night);
    this.sun.intensity = 0.55 * night + 2.4 * day;
    this.hemi.intensity = 0.62 + 1.15 * day;
    this.hemi.color.set(0x6a80b8).lerp(C(0xcfe2ff), day);
    this.sky.position.copy(pos);
    return { night };
  }
  torches(list, pos, t) {
    const near = [...list].sort((a, b) => dist(a, pos) - dist(b, pos));
    this.points.forEach((p, i) => {
      const l = near[i];
      if (!l) { p.intensity = 0; return; }
      p.position.set(l.x + 0.5, l.y + 0.8, l.z + 0.5);
      p.intensity = (l.id === B.campfire ? 11 : 7) * (1 + Math.sin(t * 11 + i * 3) * 0.07 + Math.sin(t * 23 + i) * 0.05);
    });
  }
}
const dist = (a, p) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 + (a.z - p.z) ** 2;
