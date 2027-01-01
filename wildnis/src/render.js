// Himmel, Wasser, Licht und Tageszeit
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';

export const uniforms = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSkyTop: { value: new THREE.Color() }, uSkyHor: { value: new THREE.Color() }, uNight: { value: 0 } };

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
          vec2 q = p + vec2(n(p * 1.7), n(p * 1.7 + 5.2)) * 0.45;
          float f = n(q)*0.45 + n(q*2.1)*0.25 + n(q*4.3)*0.15 + n(q*8.7)*0.09 + n(q*17.9)*0.06;
          float cl = smoothstep(0.52, 0.78, f) * smoothstep(0.02, 0.2, d.y);
          vec3 cc = mix(uSkyHor * 1.15 + 0.25 * (1.0 - uNight), uSkyTop, (f - 0.6) * 1.2);
          col = mix(col, cc, cl * 0.9);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), m);
  sky.frustumCulled = false; sky.renderOrder = -1;
  return sky;
}

const C = h => new THREE.Color(h);
const PAL = { day: [C(0x2f6fc4), C(0xa9cbe6)], dusk: [C(0x2a3a6e), C(0xf0894a)], night: [C(0x03060f), C(0x0c1428)] };

export class Environment {
  constructor(scene, shadows, normals, reflect) {
    this.scene = scene;
    this.sky = makeSky(); scene.add(this.sky);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x8c7c60, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 260 });
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.08;
    scene.add(this.sun, this.sun.target);
    scene.fog = new THREE.Fog(0xa9cbe6, 30, 300);
    this.points = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xff9a3c, 0, 16, 1.6); scene.add(l); return l; });
    // Wasser mit echter Spiegelung (auf schwachen Geräten schlicht)
    const plane = new THREE.PlaneGeometry(1800, 1800);
    if (reflect) {
      this.water = new Water(plane, { textureWidth: 768, textureHeight: 768, waterNormals: normals, sunDirection: new THREE.Vector3(0, 1, 0), sunColor: 0xfff0d0, waterColor: 0x0d3a3c, distortionScale: 1.6, fog: true, alpha: 0.9 });
      this.water.material.transparent = true;
      this.water.material.uniforms.size.value = 3.5;
      // weniger milchig: nur bei flachem Blick stark spiegeln, Wasserfarbe durchscheinen lassen
      const wm = this.water.material;
      wm.fragmentShader = wm.fragmentShader.replace('float rf0 = 0.3;', 'float rf0 = 0.04;')
        .replace('vec3( 0.1 ) + reflectionSample * 0.9', 'waterColor * 0.5 + reflectionSample * vec3( 0.62, 0.75, 0.8 )');
    } else this.water = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ color: 0x1d4a55, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.85, normalMap: normals }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.material.side = THREE.DoubleSide;
    normals.repeat.set(220, 220);
    scene.add(this.water);
  }
  // time: 0..1, 0 = Sonnenaufgang, 0.25 = Mittag, 0.5 = Sonnenuntergang
  update(time, pos, underwater, view, dt) {
    const a = time * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.85, 0.45).normalize();
    const e = Math.sin(a);
    const day = THREE.MathUtils.smoothstep(e, -0.12, 0.3), dusk = Math.max(0, 1 - Math.abs(e - 0.05) * 3.2);
    const night = 1 - THREE.MathUtils.smoothstep(e, -0.2, 0.1);
    uniforms.uSun.value.copy(dir); uniforms.uNight.value = night;
    for (const [i, u] of [uniforms.uSkyTop, uniforms.uSkyHor].entries())
      u.value.copy(PAL.night[i]).lerp(PAL.day[i], day).lerp(PAL.dusk[i], dusk * 0.8);
    const fog = this.scene.fog;
    if (underwater) { fog.color.set(0x0b3a4c).multiplyScalar(0.25 + day * 0.75); fog.near = 1; fog.far = 20; }
    else { fog.color.copy(uniforms.uSkyHor.value); fog.near = view * 0.2; fog.far = view * 2.6; }
    this.sky.visible = !underwater;
    this.scene.background = underwater ? fog.color : null;
    const lightDir = e > -0.05 ? dir : dir.clone().negate();
    this.sun.position.copy(pos).addScaledVector(lightDir, 120);
    this.sun.target.position.copy(pos);
    this.sun.color.set(0xffedd0).lerp(C(0xff9550), dusk * 0.8).lerp(C(0x7d96d8), night);
    this.sun.intensity = 0.6 * night + 3.0 * day;
    this.hemi.intensity = 0.6 + 0.8 * day;
    this.hemi.color.set(0x6a80b8).lerp(C(0xcfe2ff), day);
    this.sky.position.copy(pos);
    this.water.position.set(pos.x, 0, pos.z);
    const wu = this.water.material.uniforms;
    if (wu) {
      wu.time.value += dt * 0.35; wu.sunDirection.value.copy(lightDir);
      wu.sunColor.value.copy(this.sun.color).multiplyScalar(0.25 + day * 0.75);
      wu.waterColor.value.set(0x0d3a3c).multiplyScalar(0.12 + day * 0.88);
    } else { const m = this.water.material.normalMap; m.offset.x += dt * 0.004; }
    return { night };
  }
  torches(list, pos, t) {
    const d = a => (a.x - pos.x) ** 2 + (a.z - pos.z) ** 2;
    const near = [...list].sort((a, b) => d(a) - d(b));
    this.points.forEach((p, i) => {
      const l = near[i];
      if (!l) { p.intensity = 0; return; }
      const fire = l.type === 'campfire';
      p.position.set(l.x, l.y + (fire ? 1 : 1.6), l.z);
      p.intensity = (fire ? 16 : 9) * (1 + Math.sin(t * 11 + i * 3) * 0.07 + Math.sin(t * 23 + i) * 0.05);
    });
    for (const o of near) for (const f of o.mesh.children) {
      if (!f.userData.flame) continue;
      const { y, s, phase } = f.userData, k = 0.8 + 0.25 * Math.sin(t * 9 + phase) + 0.15 * Math.sin(t * 17 + phase * 3);
      f.scale.set(s * 0.7 * (2 - k), s * k, 1); f.position.y = y + (k - 1) * s * 0.4;
    }
  }
}
