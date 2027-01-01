// Alle Geräusche werden synthetisch erzeugt
let ac, master, noiseBuf, windGain;
export let muted = false;
export function initAudio() {
  if (ac) { ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(), f = ac.createBiquadFilter();
  src.buffer = noiseBuf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 320;
  windGain = ac.createGain(); windGain.gain.value = 0.05;
  src.connect(f).connect(windGain).connect(master); src.start();
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }
function burst(freq, dur, vol, type = 'lowpass') {
  if (!ac) return;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur);
}
function tone(from, to, dur, vol, type = 'sine', delay = 0) {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
export const sfx = {
  step: water => burst(water ? 1400 : 500 + Math.random() * 300, water ? 0.2 : 0.09, water ? 0.15 : 0.12),
  dig: () => burst(900 + Math.random() * 500, 0.08, 0.25),
  break: () => burst(700, 0.25, 0.4),
  place: () => burst(400, 0.1, 0.35),
  hit: () => { burst(300, 0.15, 0.5); tone(160, 60, 0.15, 0.25, 'square'); },
  swing: () => burst(2500, 0.1, 0.06, 'highpass'),
  eat: () => { burst(1200, 0.08, 0.2); setTimeout(() => burst(900, 0.1, 0.2), 130); },
  craft: () => { tone(520, 540, 0.1, 0.12, 'triangle'); tone(780, 790, 0.15, 0.12, 'triangle', 0.09); },
  hurt: () => tone(220, 90, 0.3, 0.3, 'sawtooth'),
  wolf: () => tone(330, 520, 1.6, 0.07, 'triangle'),
  growl: () => { tone(95, 60, 0.8, 0.25, 'sawtooth'); burst(220, 0.8, 0.3); },
  bird: () => { const f = 2200 + Math.random() * 1400; for (let i = 0; i < 3; i++) tone(f, f * 1.3, 0.08, 0.03, 'sine', i * 0.11); },
  cricket: () => { for (let i = 0; i < 4; i++) tone(4300, 4300, 0.03, 0.015, 'square', i * 0.06); },
};
export function ambience(night, underwater) { if (windGain) windGain.gain.value = underwater ? 0.25 : 0.04 + night * 0.02; }
