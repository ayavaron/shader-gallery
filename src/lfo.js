// Low-frequency oscillators for modulating shader parameters.
// Output is bipolar, -1..1. Each LFO keeps its own cycle counter (acc) so changing speed never jumps;
// phase is an offset in cycles added on top.

// How an LFO sits relative to the parameter's setting:
// center   swings both ways around it (depth 1 = +-half the range)
// positive only adds: the setting is the bottom (depth 1 = up to the full range)
// negative only subtracts: the setting is the top
export const MODES = ['negative', 'center', 'positive'];

export const SHAPES = ['sine', 'triangle', 'saw up', 'saw down', 'square', 'sample & hold', 'smooth random'];

const fract = (x) => x - Math.floor(x);
const hash = (n, seed) => fract(Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453);

export function shapeValue(shape, x, seed = 0) {
  switch (shape) {
    case 'sine': return Math.sin(2 * Math.PI * x);
    case 'triangle': return 1 - 4 * Math.abs(fract(x + 0.25) - 0.5);
    case 'saw up': return 2 * fract(x) - 1;
    case 'saw down': return 1 - 2 * fract(x);
    case 'square': return fract(x) < 0.5 ? 1 : -1;
    case 'sample & hold': return hash(Math.floor(x), seed) * 2 - 1;
    case 'smooth random': {
      const i = Math.floor(x), f = fract(x), u = f * f * (3 - 2 * f);
      return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1;
    }
  }
  return 0;
}

export const LFO_COLORS = ['#ffb84d', '#5ad1ff', '#ff6fae', '#8be36b', '#b48cff', '#ff8a5c', '#4de0c2', '#e6e65a'];

let nextId = 1;
export function createLfo(usedNames = []) {
  let n = 0;
  while (usedNames.includes(String.fromCharCode(65 + n)) && n < 25) n++;
  return {
    id: nextId++,
    name: String.fromCharCode(65 + n),
    color: LFO_COLORS[n % LFO_COLORS.length],
    shape: 'sine',
    speed: 0.25, // Hz
    depth: 0.5,  // 0..1 of the parameter's half-range
    phase: 0,    // cycles, 0..1
    mode: 'center',
    acc: 0,
    value: 0,
    seed: Math.random() * 100,
  };
}

// rebuild a saved LFO, keeping its id so saved assignments still point at it
export function restoreLfo(saved) {
  const lfo = { ...createLfo(), ...saved, acc: 0, value: 0 };
  nextId = Math.max(nextId, lfo.id + 1);
  return lfo;
}

export function stepLfo(lfo, dt) {
  lfo.acc += dt * lfo.speed;
  lfo.value = shapeValue(lfo.shape, lfo.acc + lfo.phase, lfo.seed);
}

// this LFO's offset right now, as a fraction of a parameter's range (before per-link strength)
export function lfoOffset(lfo) {
  if (lfo.mode === 'positive') return (lfo.value + 1) * 0.5 * lfo.depth;
  if (lfo.mode === 'negative') return -(lfo.value + 1) * 0.5 * lfo.depth;
  return lfo.value * 0.5 * lfo.depth;
}

// speed slider is logarithmic: 0..1 -> 0.01..10 Hz
export const speedFromSlider = (x) => 0.01 * Math.pow(1000, x);
export const sliderFromSpeed = (hz) => Math.log(hz / 0.01) / Math.log(1000);
export const formatSpeed = (hz) => (hz < 1 ? `${(1 / hz).toFixed(hz < 0.1 ? 0 : 1)} s` : `${hz.toFixed(2)} Hz`);
