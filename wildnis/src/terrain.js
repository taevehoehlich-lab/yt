// Stufenlose Landschaft: Höhe, Klima, Bodenbeschaffenheit. Meeresspiegel = 0
import { fbm, noise2 } from './noise.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function height(x, z) {
  const cont = fbm(x / 420, z / 420, 4);
  const mask = smooth(0.48, 0.72, fbm(x / 360 + 40, z / 360 - 70, 3));
  const r = 1 - Math.abs(fbm(x / 150 + 7, z / 150 + 3, 5) * 2 - 1); // Grate
  let h = (cont - 0.43) * 46 + (fbm(x / 70, z / 70, 4) - 0.5) * 11 + mask * r * r * r * 85;
  if (h > -1 && h < 2.5) h = h * 0.55 + 0.3; // flache Ufer
  return h + (noise2(x / 6, z / 6) - 0.5) * 0.45;
}
export const climate = (x, z) => ({ temp: fbm(x / 500 - 11, z / 500 + 5, 3), forest: fbm(x / 130 + 200, z / 130, 3) });
export const slope = (x, z) => Math.hypot(height(x + 0.7, z) - height(x - 0.7, z), height(x, z + 0.7) - height(x, z - 0.7)) / 1.4;
export function snowAt(x, z, h = height(x, z)) { return smooth(0.4, 0.33, climate(x, z).temp) * smooth(1, 4, h) + smooth(30, 38, h + noise2(x / 9, z / 9) * 5); }
// Gewichte für die Bodentexturen: [Sand, Fels, Schnee, Waldboden]
export function ground(x, z, h, sl) {
  const sand = smooth(1.5, 0.5, h + (noise2(x / 5, z / 5) - 0.5) * 0.9);
  const rock = Math.max(smooth(0.75, 1.15, sl), smooth(22, 34, h) * 0.6);
  const snow = Math.min(1, snowAt(x, z, h)) * smooth(1.7, 1.0, sl);
  const dirt = smooth(0.46, 0.62, climate(x, z).forest) * 0.75 + smooth(0.68, 0.82, noise2(x / 11 + 3, z / 11)) * 0.6;
  return [sand, rock, snow, Math.min(1, dirt)];
}
