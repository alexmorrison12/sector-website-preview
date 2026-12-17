// One build, shared by every 3D view and every price on the page.
// The configurator writes it; the hero story, shift lights, ambient room, build bar and reserve form read it.

// Launch pricing: one set price for the base plus any two modules. Individual module prices come later.
export const SET_PRICE = 1299;
export const NAMES = { display: 'Display', command: 'Control deck' };

// Every key is the same color; the labels are part of the product.
export const CAPS = {
  stealth: { name: 'Stealth' },
  arctic: { name: 'Arctic' },
  smoke: { name: 'Smoke' },
};

export const GLOWS = [
  { name: 'Sodium', hex: '#ffa23a' },
  { name: 'Ember', hex: '#ff5a36' },
  { name: 'Ice', hex: '#8fd3ff' },
  { name: 'Paddock', hex: '#3ddc84' },
  { name: 'Violet hour', hex: '#a58bff' },
  { name: 'Daylight', hex: '#f3efe6' },
];

export const SCREENS = ['race', 'gauges', 'radio', 'driver', 'clip'];

const KEY = 'sector-build-v4';
const DEFAULTS = { left: 'display', right: 'command', caps: 'stealth', glow: '#ffa23a', screen: 'race', driver: 'DRIVER 27' };

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...DEFAULTS, ...saved };
    // drop anything that no longer exists in the option sets
    if (!NAMES[s.left]) s.left = DEFAULTS.left;
    if (!NAMES[s.right]) s.right = DEFAULTS.right;
    if (!CAPS[s.caps]) s.caps = DEFAULTS.caps;
    if (!GLOWS.some(g => g.hex === s.glow)) s.glow = DEFAULTS.glow;
    if (!SCREENS.includes(s.screen)) s.screen = DEFAULTS.screen;
    if (typeof s.driver !== 'string') s.driver = DEFAULTS.driver;
    return s;
  } catch { return { ...DEFAULTS }; }
}

const listeners = new Set();
export const build = load();

export function setBuild(patch) {
  const changed = Object.keys(patch).filter(k => build[k] !== patch[k]);
  if (!changed.length) return;
  Object.assign(build, patch);
  try { localStorage.setItem(KEY, JSON.stringify(build)); } catch { /* storage unavailable: still works for this visit */ }
  for (const fn of listeners) fn(build, changed);
}
export function onBuild(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export const total = () => SET_PRICE;
export const glowName = (hex = build.glow) => GLOWS.find(g => g.hex === hex)?.name || '';
export const summary = (b = build) => `Base + ${NAMES[b.left]} + ${NAMES[b.right]}`;
export const isDefault = (b = build, keys = Object.keys(DEFAULTS)) => keys.every(k => b[k] === DEFAULTS[k]);
