// The page. One build (build.js) and one 3D product (engine.js) drive every section.
import { createEngine, Dash, rest, still, DOCK } from './engine.js';
import { CAP_ON_HOUSING } from './concepts.js';
import { pose as storyPose, project, frameRect, smooth, ANCHORS, VFOV, ASPECT } from './choreo.js';
import { onResizeDebounced, smoothstep } from '../util.js';
import { build, setBuild, onBuild, summary, total, glowName, isDefault, NAMES, CAPS, GLOWS, SCREENS } from './build.js';
import { gsap } from 'https://cdn.jsdelivr.net/npm/gsap@3.15.0/index.js';
import { ScrollTrigger } from 'https://cdn.jsdelivr.net/npm/gsap@3.15.0/ScrollTrigger.js';
import Lenis from 'https://cdn.jsdelivr.net/npm/lenis@1.3.26/dist/lenis.mjs';

document.documentElement.classList.add('js');
gsap.registerPlugin(ScrollTrigger);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = () => window.innerWidth < 720;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------- smooth scroll + anchors ----------
let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.08 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
const story = $('[data-story]');
function targetY(hash) {
  if (hash === '#top') return 0;
  if (hash === '#system') return story.offsetTop + (story.offsetHeight - innerHeight) * 0.29;
  const el = $(hash);
  if (!el) return null;
  return el.getBoundingClientRect().top + window.scrollY - (hash === '#build' ? 24 : 0);
}
function scrollToHash(hash, duration = 1.8) {
  const y = targetY(hash);
  if (y == null) return;
  if (lenis) lenis.scrollTo(y, { duration }); else window.scrollTo({ top: y });
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const h = a.getAttribute('href');
  if (h.length < 2) return;
  e.preventDefault();
  scrollToHash(h);
});

// Opening the specs changes the page height, so the scroll scenes below need new positions.
$('.specs').addEventListener('toggle', () => { ScrollTrigger.refresh(); if (lenis) lenis.resize(); });

// ---------- nav ----------
const nav = $('[data-nav]');
ScrollTrigger.create({ start: 40, end: 'max', onToggle: s => nav.classList.toggle('is-scrolled', s.isActive) });
const navLinks = Object.fromEntries($$('.nav__links a').map(a => [a.getAttribute('href'), a]));
function markHere(hash, on) { navLinks[hash]?.classList.toggle('is-here', on); }
ScrollTrigger.create({ trigger: story, start: () => `top+=${innerHeight * 0.4} top`, end: 'bottom bottom', onToggle: s => markHere('#system', s.isActive) });
for (const id of ['#build', '#shift', '#caps']) {
  ScrollTrigger.create({ trigger: id, start: 'top 55%', end: 'bottom 55%', onToggle: s => markHere(id, s.isActive) });
}

// ---------- toast ----------
const toast = document.createElement('div');
toast.className = 'toast';
toast.setAttribute('role', 'status');
document.body.appendChild(toast);
let toastT = 0;
function say(html) {
  toast.innerHTML = `<span class="dot" aria-hidden="true"></span>${html}`;
  toast.classList.add('is-on');
  clearTimeout(toastT);
  toastT = setTimeout(() => toast.classList.remove('is-on'), 2600);
}

// ---------- the build drives the page ----------
function inkFor(hex) {
  const c = parseInt(hex.slice(1), 16);
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return `rgb(${Math.round(r * 0.08)},${Math.round(g * 0.06)},${Math.round(b * 0.06)})`;
}
function paintGlow() {
  document.documentElement.style.setProperty('--glow', build.glow);
  document.documentElement.style.setProperty('--glow-ink', inkFor(build.glow));
}
paintGlow();


// ---------- the product, shared by every section ----------
const A = p => new URL(`../../assets/v2/${p}`, import.meta.url).href;
const engine = createEngine({ model: A('sector.glb'), studio: A('studio.hdr'), front: A('front.webp'), outline: A('wheelbase-outline.json'), accent: build.glow, driver: build.driver, caps: build.caps, onlite: goLite, onknob });
const dash = new Dash(build.screen), shiftDash = new Dash('race'); // the RPM section always shows race data
const mods = () => ({ left: build.left, right: build.right });
// Tapping the screen moves on to the next layout, everywhere on the page.
const nextScreen = () => setBuild({ screen: SCREENS[(SCREENS.indexOf(build.screen) + 1) % SCREENS.length] });
// The three dials: a click every 0.35 rad of turn. The big one is brake bias, the others volume and ABS.
const DIALS = { big: ['Brake bias', 56, 0.5, 45, 70, v => `${v.toFixed(1)}%`], Left: ['Volume', 50, 2, 0, 100, v => `${Math.round(v)}%`], Right: ['ABS', 6, 1, 0, 12, v => (v ? `level ${v}` : 'off')] }, dialAt = {};
function onknob(name, to) {
  const d = DIALS[name]; if (!d) return; const [label, start, step, lo, hi, show] = d, n = Math.round(to / 0.35); if (dialAt[name] === n) return; dialAt[name] = n;
  say(`<b>${label}</b>&nbsp;${show(Math.max(lo, Math.min(hi, start + n * step)))}`);
}
// The Headlights key also switches night mode on and off, everywhere on the page.
const onkey = name => { if (name !== 'Headlights') return say(`<b>${name}</b>&nbsp;pressed`); engine.night(!engine.isNight); say(`<b>Headlights</b>&nbsp;${engine.isNight ? 'on · night mode' : 'off'}`); };

// Pictures of the 3D, taken from the same cameras. They cover slow loading, and replace the 3D on devices that can't run it.
let lite = false;
const size = () => innerWidth / innerHeight < 0.95 ? 'phone' : 'wide';
function poster(el, name) {
  const img = $('[data-poster]', el), src = A(`posters/${name}-${size()}.webp`);
  if (img.src !== src) { img.src = src; } img.hidden = false;
}
const shortName = k => k === 'display' ? 'd' : 'c', pair = () => shortName(build.left) + shortName(build.right);
function litePosters() {
  if (!lite) return;
  poster(storyEl, storyP < 0.11 ? `story0-${pair()}` : storyP < 0.44 ? 'story1' : storyP < 0.74 ? 'story2' : 'story3');
  poster(buildEl, `build-${pair()}`); poster(capsEl, `caps${capPhase}`);
  poster(shiftEl, `shift-${shiftP >= WARN ? ALERTS.findLast(a => shiftP >= a.from).mode : shiftP >= DARK ? 'dark' : shiftP >= DARK * 0.85 ? 'rpm4' : shiftP >= DARK * 0.6 ? 'rpm3' : shiftP >= DARK * 0.25 ? 'rpm2' : 'rpm1'}`);
}
function goLite() { lite = true; document.documentElement.classList.add('is-lite'); litePosters(); applyStory(storyP); }

// ---------- 1 + 2. hero into the story ----------
const stage = $('[data-stage]');
const storyEl = $('[data-story-canvas]');
const heroContent = $('[data-hero]');
const veil = $('[data-veil]');
const steps = $$('.step');
const ticks = $$('.stage__progress li');
const callouts = $$('[data-callout]');
const lines = $('[data-callout-lines]');
setTimeout(() => $$('.stage [data-reveal]').forEach(el => el.classList.add('is-in')), reduced ? 0 : 350);

let storyP = 0;
let introT = 99; // seconds into the opening: modules come in from the sides, drop and lock, then the lights come on
const outExpo = t => t >= 1 ? 1 : 1 - 2 ** (-10 * t);
function heroPose(W, H) {
  const p = storyP, ps = storyPose(p), away = 1 - smooth(0.03, 0.17, p);
  ps.rect = frameRect(W, H);
  ps.parts.wheelbase = p < 0.3 ? [0, 200 + 130 * away, 0] : ps.parts.wheelbase; // arrives from behind when the mounting step starts
  ps.wb = [smooth(0.05, 0.16, p) * (1 - smooth(0.46, 0.51, p)), smooth(0.415, 0.5, p)]; // a dotted outline that turns real as it mounts
  if (introT < 9) {
    const go = (a, b) => Math.max(0, Math.min(1, (introT - a) / b)), slide = d => 620 * (1 - outExpo(go(d, 1.25))), drop = d => { const t = go(d, 0.3); return DOCK * (1 - t * t * (3 - 2 * t)); };
    const l = [-slide(0.1), 0, drop(1.02)], r = [slide(0.26), 0, drop(1.18)], add = (k, o) => { ps.parts[k] = ps.parts[k].map((v, i) => v + o[i]); };
    add('left', l); add('capL', l); add('right', r); add('capR', r);
    const s = 1 - outExpo(go(0, 2)); ps.cam.yaw -= 0.16 * s; ps.cam.dist += 160 * s; ps.power = go(1.3, 0.55);
  }
  return ps;
}
const offsets = { wheelbase: [-50, -60, -1], bolts: [40, 90, 1], base: [20, -175, 1], rail: [-60, -150, -1], pins: [-50, 130, -1] };
let calloutsOn = -1; // the step whose callouts are showing
function drawCallouts(ps) {
  if (calloutsOn < 0 || mobile() || lite) return;
  let d = '', dots = '';
  for (const el of callouts) {
    if (+el.dataset.for !== calloutsOn) continue;
    const key = el.dataset.callout, [part, pt] = ANCHORS[key];
    const cam = { ...ps.cam, yaw: ps.cam.yaw + hero.drag, pitch: ps.cam.pitch + hero.tilt }, q = project(cam, pt.map((v, i) => v + ps.parts[part][i]));
    const x = ps.rect.x + q.x * ps.rect.w, y = ps.rect.y + q.y * ps.rect.h, [ox, oy, dir] = offsets[key], lx = x + ox, ly = y + oy;
    d += `M${x.toFixed(1)} ${y.toFixed(1)}L${lx.toFixed(1)} ${ly.toFixed(1)}L${(lx + dir * 28).toFixed(1)} ${ly.toFixed(1)}`;
    dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/>`;
    el.style.transform = `translate(${(lx + dir * 36).toFixed(1)}px, ${(ly - 18).toFixed(1)}px)${dir < 0 ? ' translateX(-100%)' : ''}`;
    el.style.textAlign = dir < 0 ? 'right' : 'left';
  }
  lines.innerHTML = `<path d="${d}"/>${dots}`;
}
const hero = engine.view(storyEl, { pose: heroPose, dash, mods: mods(), onscreen: nextScreen, onkey, ondraw: drawCallouts });

const cue = $('.cue');
const cueLights = $$('.cue__lights i');
let cueLit = -1;
let activeStep = -2;
function applyStory(p) {
  storyP = p;
  hero.dirty = true;
  const out = smoothstep(0.012, 0.09, p);
  heroContent.style.opacity = String(1 - out);
  heroContent.style.transform = `translateY(${(-out * 36).toFixed(1)}px)`;
  heroContent.style.visibility = out >= 1 ? 'hidden' : 'visible';
  veil.style.opacity = String(1 - out * 0.85);
  stage.classList.toggle('is-story', p > 0.1);
  const step = p < 0.11 ? -1 : p < 0.44 ? 0 : p < 0.74 ? 1 : 2;
  if (step !== activeStep) {
    activeStep = step;
    steps.forEach((s, i) => s.classList.toggle('is-active', i === step));
    ticks.forEach((t, i) => t.classList.toggle('is-on', i === step));
    litePosters();
  }
  const on = lite ? -1 : p > 0.19 && p < 0.41 ? 0 : p > 0.49 && p < 0.585 ? 1 : -1;
  if (on !== calloutsOn) {
    calloutsOn = on;
    callouts.forEach(c => c.classList.toggle('is-on', +c.dataset.for === on));
    lines.style.opacity = on >= 0 ? '1' : '0';
  }
  // shift lights on the cue fill from both ends, 15 a side like the dash, then flash until the section ends
  const lit = Math.round(Math.min(1, Math.max(0, (p - 0.76) / 0.18)) * cueLights.length / 2);
  if (lit !== cueLit) {
    cueLit = lit;
    cueLights.forEach((l, i) => l.classList.toggle('is-lit', Math.min(i, cueLights.length - 1 - i) < lit));
    cue.classList.toggle('is-shift', lit === cueLights.length / 2);
  }
}
ScrollTrigger.create({ trigger: story, start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: s => applyStory(s.progress) });

// ---------- 3. configurator ----------
const form = $('[data-build]');
const glowRow = $('[data-glow-options]');
glowRow.innerHTML = GLOWS.map(g => `<label class="swatch swatch--glow" title="${g.name}"><input type="radio" name="glow" value="${g.hex}" aria-label="${g.name}"><span style="--c:${g.hex}"></span></label>`).join('');

function syncForm() {
  for (const k of ['left', 'right', 'caps', 'glow', 'screen']) {
    const input = form.querySelector(`[name="${k}"][value="${build[k]}"]`);
    if (input) input.checked = true;
  }
  $('[data-screen-opt]').hidden = build.left !== 'display' && build.right !== 'display';
  $('[data-driver-opt]').hidden = build.screen !== 'driver';
  if (form.driver.value.toUpperCase() !== build.driver) form.driver.value = build.driver;
}
function renderTotals() {
  $('[data-lines]').innerHTML = [
    'Base',
    `${NAMES[build.left]} · left`,
    `${NAMES[build.right]} · right`,
  ].map(k => `<div><dt>${k}</dt><dd>Included</dd></div>`).join('');
  const t = `$${total().toLocaleString('en-US')}`;
  $('[data-total]').textContent = t;
  $('[data-build-name]').textContent = `${NAMES[build.left]} + ${NAMES[build.right]}`;
  $('[data-label="caps"]').textContent = CAPS[build.caps].name;
  $('[data-label="glow"]').textContent = glowName();
  $('[data-bar-name]').textContent = summary();
  $('[data-bar-total]').textContent = t;
  $('[data-reserve-build]').textContent = summary();
  $('[data-reserve-total]').textContent = t;
  $$('[data-add]').forEach(b => {
    const inBuild = build.left === b.dataset.add || build.right === b.dataset.add;
    b.setAttribute('aria-pressed', String(inBuild));
    b.textContent = inBuild ? 'In your build' : 'Add to my build';
  });
}
syncForm();
renderTotals();

form.addEventListener('change', e => {
  const { name, value } = e.target;
  if (['left', 'right', 'caps', 'glow', 'screen'].includes(name)) setBuild({ [name]: value });
});
form.driver.addEventListener('input', () => setBuild({ driver: form.driver.value.toUpperCase().slice(0, 14) }));
form.addEventListener('submit', e => e.preventDefault());

const buildEl = $('[data-build-canvas]');
const buildPose = () => mobile() ? rest({ yaw: -0.3, pitch: 0.2, fit: 0.78, target: [0, 20, -24] }) : rest({ yaw: -0.36, pitch: 0.2, fit: 0.78, target: [0, 20, -16] });
const cfg = engine.view(buildEl, { pose: buildPose(), dash, mods: mods(), free: true, onscreen: nextScreen, onkey });

// ---------- build bar ----------
const bar = $('[data-buildbar]');
// Shown between the configurator and the reserve section, and steps aside whenever
// controls or key copy reach the bottom of the screen where it sits.
let barZone = false;
const barBlockers = new Set();
function updateBar() {
  const on = barZone && barBlockers.size === 0;
  bar.classList.toggle('is-on', on);
  bar.setAttribute('aria-hidden', String(!on));
  bar.querySelector('a').tabIndex = on ? 0 : -1;
}
ScrollTrigger.create({
  trigger: '#build', start: 'bottom 85%', endTrigger: '#reserve', end: 'top 75%',
  onToggle: s => { barZone = s.isActive; updateBar(); },
});
let blockIO = null;
function watchBlockers() {
  blockIO?.disconnect();
  barBlockers.clear();
  const strip = mobile() ? 96 : 110;
  blockIO = new IntersectionObserver(entries => {
    for (const e of entries) e.isIntersecting ? barBlockers.add(e.target) : barBlockers.delete(e.target);
    updateBar();
  }, { rootMargin: `-${Math.max(0, innerHeight - strip)}px 0px 0px 0px` });
  $$('.still__line, .tile__text, .how__steps li > p, .how__sims, .touch__list li, .modules__head p').forEach(el => blockIO.observe(el));
  if (mobile()) $$('.phase, .build__panel .total').forEach(el => blockIO.observe(el));
}
watchBlockers();
let bumpT = 0;
function bump() {
  bar.classList.remove('is-bump');
  void bar.offsetWidth;
  bar.classList.add('is-bump');
  clearTimeout(bumpT);
  bumpT = setTimeout(() => bar.classList.remove('is-bump'), 800);
}

// ---------- 4. lighting: RPM, then the room goes dark ----------
const shiftEl = $('[data-shift-canvas]');
const rpmText = $('[data-rpm]');
const rpmBar = $('[data-rpm-bar]');
const readout = $('.shift__readout');
const phases = $$('[data-shift] .phase');
const washes = { left: $('[data-wash="left"]'), right: $('[data-wash="right"]') };
const rpmUnit = $('.shift__rpm small');
const PHASE_COLORS = ['#27d17c', '#ffc02e', '#ff3b3b', '#3d7bff'];
// The section's scroll, in screen heights: the RPM climb, the room going dark, then alerts in the dark, each with its own stretch.
const TRAVEL = 5.36, vh = n => n / (TRAVEL * 100); // .shift is 636vh tall in v2.css
const DARK = vh(108), WARN = vh(164);
const GOOD = '#27d17c', BAD = '#ff3b3b';
const ALERTS = [
  { mode: 'car', from: WARN, color: '#ff8f1f', text: () => 'Car left', unit: () => '' },
  { mode: 'yellow', from: vh(232), color: '#ffd21f', text: () => 'Yellow flag', unit: () => '' },
  { mode: 'delta', from: vh(300), text: k => `${deltaAt(k) >= 0 ? '+' : '−'}${Math.abs(deltaAt(k)).toFixed(2)}`, unit: k => (deltaAt(k) >= 0 ? 's gained' : 's lost'), phase: 2 },
  { mode: 'fuel', from: vh(380), text: k => fuelLaps(k).toFixed(1), unit: () => 'laps of fuel', phase: 2 },
  { mode: 'night', from: vh(460), color: 'var(--glow)', text: () => 'Night mode', unit: () => '', phase: 3 },
].map((a, i, all) => ({ ...a, span: ((all[i + 1]?.from ?? 1) - a.from) * 0.8 })); // each one plays out over the first four fifths of its stretch, then holds
const fuelLaps = k => 6 - 5 * Math.min(1, k / 0.6); // under two laps for the second half, so the fuel key has time to flash
// Time gained on the best lap: up to +0.46 s, then it slips away to -0.38 s.
const deltaAt = k => k < 0.4 ? 0.46 * smoothstep(0, 0.4, k) : 0.46 - 0.84 * smoothstep(0.4, 1, k);
let phaseOn = -1, lastReadout = '';
function setReadout(text, unit, color, bar) {
  if (text + unit !== lastReadout) { rpmText.textContent = text; rpmUnit.textContent = unit; lastReadout = text + unit; }
  rpmBar.style.setProperty('--p', String(bar));
  readout.style.setProperty('--rpm-c', color);
}
function applyShift(p) {
  let phase = p < DARK ? 0 : 1;
  if (phase === 0) {
    // Each colour matches the LED bands in dash.js (15 LEDs from 6,400 to 8,550 rpm: 5 green, 5 amber, 5 red).
    // Green is short so the first LED lights on entry; amber, red and blue each hold longer.
    const q = p / DARK, seg = (a, b, r0, r1) => r0 + (r1 - r0) * smoothstep(a, b, q);
    const rpm = q < 0.25 ? seg(0, 0.25, 6480, 7110) : q < 0.6 ? seg(0.25, 0.6, 7120, 7830) : q < 0.86 ? seg(0.6, 0.86, 7840, 8500) : 8620;
    shiftDash.setAlert(null).hold(rpm, 3);
    setReadout((Math.round(rpm / 10) * 10).toLocaleString('en-US'), 'rpm', PHASE_COLORS[rpm < 7117 ? 0 : rpm < 7834 ? 1 : rpm < 8540 ? 2 : 3], (rpm - 4000) / 4620);
  } else if (p >= WARN) {
    const a = ALERTS.findLast(x => p >= x.from), k = Math.min(1, (p - a.from) / a.span), d = deltaAt(k);
    if (a.mode === 'night') shiftDash.setAlert(null).hold(null); else shiftDash.hold(6150, 4).setAlert(a.mode, k, fuelLaps(k), d);
    const color = a.mode === 'fuel' ? (fuelLaps(k) < 2 ? BAD : fuelLaps(k) < 4 ? '#ffc02e' : GOOD) : a.mode === 'delta' ? (d >= 0 ? GOOD : BAD) : a.color;
    setReadout(a.text(k), a.unit(k), color, a.mode === 'fuel' ? fuelLaps(k) / 6 : a.mode === 'delta' ? Math.abs(d) / 0.5 : 1);
    phase = a.phase ?? 1;
  } else shiftDash.setAlert(null).hold(null); // the dash drives itself
  if (phase !== phaseOn) { phaseOn = phase; phases.forEach((el, i) => el.classList.toggle('is-on', i === phase)); }
  readout.classList.toggle('is-off', (p >= DARK && p < WARN) || p >= NIGHT); // night mode has no number to show
}
let shiftP = 0;
const mixCam = (a, b, t) => { const m = (x, y) => Array.isArray(x) ? x.map((v, i) => m(v, y[i])) : x + (y - x) * t; return Object.fromEntries(Object.keys(a).map(k => [k, m(a[k], b[k])])); };
const darkAt = p => smooth(DARK - vh(11), DARK + vh(53), p);
const NIGHT = ALERTS.at(-1).from;
// Straight on for the RPM lights. As the room goes dark the camera rises and moves round to the right, so the light under the modules comes into view.
const shiftAt = at => (W, H) => {
  const small = W < 720, k = darkAt(at()), ps = (small ? rest({ yaw: 0, pitch: 0.06, fit: 0.86, target: [0, 20, 0] }) : rest({ yaw: 0, pitch: 0.05, fit: 0.74, shift: [0.02, -0.01] }))(W, H);
  const low = (small ? rest({ yaw: 0.3, pitch: 0.3, fit: 0.82, shift: [0, 0.06] }) : rest({ yaw: 0.42, pitch: 0.27, fit: 0.57, shift: [0.14, -0.01], target: [0, 20, -30] }))(W, H);
  ps.cam = mixCam(ps.cam, low.cam, k); ps.env = 1 - 0.76 * k; ps.night = smooth(NIGHT, NIGHT + vh(22), at()); return ps;
};
// The walls pick up whatever color each side of the dash is showing.
function paintWash() {
  const k = darkAt(shiftP);
  for (const s of ['left', 'right']) {
    const c = shift.amb?.[s], el = washes[s]; if (!c || !k) { el.style.opacity = '0'; continue; }
    const top = Math.max(...c, 0.001); el.style.backgroundColor = `color(srgb-linear ${c.map(v => (v / top).toFixed(3)).join(' ')})`; el.style.opacity = (k * Math.min(1, top) * shift.ambFill[s] * 0.13).toFixed(3);
  }
}
const shift = engine.view(shiftEl, { pose: shiftAt(() => shiftP), dash: shiftDash, mods: mods(), onkey, ondraw: paintWash });
applyShift(0);
ScrollTrigger.create({
  trigger: '[data-shift]', start: 'top top', end: 'bottom bottom', scrub: true,
  onUpdate: s => { shiftP = s.progress; applyShift(s.progress); shift.dirty = true; litePosters(); },
});
// ---------- 5. end caps ----------
// The cap's rail head is the male half, so it enters the wide foot of the module's slot and slides up. (Modules are the female half: they drop down onto the base.)
const capsEl = $('[data-caps-canvas]');
const capsDash = new Dash(build.screen);
const capPhases = $$('[data-caps] .phase');
const capLines = $('[data-caps-lines]');
const capNotes = $$('[data-cap-callout]');
let capsP = 0, capPhase = -1;
const linear = hex => hex === '#ffa23a' ? [1, 0.33, 0.03] : [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
// After the cap is seated the section goes on to the ends still in development: the cap comes off for the fan and the mirror.
// The section's scroll stops at 0.8, on the mirror. Past that the cap returns with a dot matrix, which is not shown for now.
// On the housing the cap arrives along the housing's own line, below its seat, then slides up like it does on a module.
const capDown = p => 1 - smooth(0.34, 0.4, p) + smooth(0.5, 0.53, p) - smooth(0.63, 0.66, p) + smooth(0.8, 0.82, p) - smooth(0.9, 0.93, p);
const capAway = p => smooth(0.53, 0.58, p) - smooth(0.59, 0.63, p) + smooth(0.82, 0.855, p) - smooth(0.865, 0.9, p), onHousing = p => p > 0.585 && p < 0.86;
function capColors(p) { // the cap is only lit while its contacts touch
  const c = linear(build.glow), on = Math.max(0, 1 - capDown(p) * 12); return { left: c.map(v => v * on), right: c };
}
const capsAt = at => (W, H) => {
  const p = at(), small = W < 720, view = 2 * Math.tan(VFOV / 2), near = (w, h) => Math.max(h / view, w / (view * W / H));
  const apart = { yaw: -0.98, pitch: 0.2, dist: near(400, 380), target: [-425, 10, 20], shift: small ? [0, 0.1] : [0.12, 0.02] };
  const seated = { yaw: -0.78, pitch: 0.2, dist: near(440, 400), target: [-345, 10, 5], shift: small ? [0, 0.1] : [0.14, 0.02] };
  const ps = rest({ yaw: 0, pitch: 0, fit: 0.6, inspect: 0.5 })(W, H);
  // The outlines face the driver, so they're seen from the front; the dot matrix is on the cap's outer face, seen from the side.
  const front = { yaw: 0.2, pitch: 0.36, dist: near(540, 350), target: [-450, -30, 10], shift: small ? [0, 0.12] : [0.14, 0.02] };
  const side = { yaw: -1.12, pitch: 0.14, dist: near(380, 330), target: [-392, 15, 10], shift: small ? [0, 0.1] : [0.12, 0.02] };
  ps.cam = mixCam(mixCam(mixCam(apart, seated, smooth(0.2, 0.42, p)), front, smooth(0.5, 0.6, p)), side, smooth(0.83, 0.93, p));
  const far = 900 * capAway(p), on = CAP_ON_HOUSING;
  if (onHousing(p)) { ps.parts.capL = [on.move[0] + on.out[0] * far, on.move[1] + on.out[1] * far, -DOCK * capDown(p)]; ps.turn = { capL: on.turn }; }
  else { ps.parts.capL = [-150 * (1 - smooth(0.21, 0.33, p)) - far, 0, -DOCK * capDown(p)]; ps.turn = { capL: 2.5 * (1 - smooth(0.07, 0.2, p)) }; }
  ps.ghost = { housing: smooth(0.54, 0.59, p) * (1 - smooth(0.82, 0.86, p)), fan: smooth(0.56, 0.61, p) * (1 - smooth(0.67, 0.7, p)), mirror: smooth(0.7, 0.73, p) * (1 - smooth(0.81, 0.84, p)), dots: smooth(0.93, 0.96, p) };
  return ps;
};
const NOTES = { rail: ['left', [-381, 21, 62], [64, -205, 1]], pins: ['capL', [-383, 25, -42], [-64, -112, -1]], ring: ['capL', [-378, 21, 83], [-56, -30, -1]] };
function drawNotes(ps) {
  const on = capsP < 0.09 && innerWidth >= 1100 && !lite; capLines.style.opacity = on ? '1' : '0'; capNotes.forEach(n => n.classList.toggle('is-on', on)); if (!on) return;
  const full = { ...ps.cam, yaw: ps.cam.yaw + caps.drag, pitch: ps.cam.pitch + caps.tilt }; let d = '', dots = '';
  for (const el of capNotes) {
    const [part, pt, [ox, oy, dir]] = NOTES[el.dataset.capCallout], q = projectIn(full, pt.map((v, i) => v + ps.parts[part][i]), ps.rect), lx = q.x + ox, ly = Math.max(100, q.y + oy); // never under the menu
    d += `M${q.x.toFixed(1)} ${q.y.toFixed(1)}L${lx.toFixed(1)} ${ly.toFixed(1)}L${(lx + dir * 28).toFixed(1)} ${ly.toFixed(1)}`; dots += `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="3.5"/>`;
    el.style.transform = `translate(${(lx + dir * 36).toFixed(1)}px, ${(ly - 18).toFixed(1)}px)${dir < 0 ? ' translateX(-100%)' : ''}`; el.style.textAlign = dir < 0 ? 'right' : 'left';
  }
  capLines.innerHTML = `<path d="${d}"/>${dots}`;
}
// project() works in a 16:9 frame; these views fill their own shape.
function projectIn(cam, pt, rect) { const q = project({ ...cam, shift: [0, 0] }, pt); return { x: rect.x + rect.w * (0.5 + cam.shift[0]) + (q.x - 0.5) * ASPECT * rect.h, y: rect.y + rect.h * (q.y - cam.shift[1]) }; }
const caps = engine.view(capsEl, { pose: capsAt(() => capsP), dash: capsDash, mods: mods(), onscreen: nextScreen, onkey, ondraw: drawNotes });
function applyCaps(p) {
  capsP = p; capsDash.capColor = capColors(p); caps.dirty = true;
  const n = p < 0.2 ? 0 : p < 0.5 ? 1 : p < 0.69 ? 2 : 3;
  if (n !== capPhase) { capPhase = n; capPhases.forEach((el, i) => el.classList.toggle('is-on', i === n)); litePosters(); }
}
// The first 250vh of scroll attach the cap (to 0.5), the next 200vh show the two ends in development (to 0.8). .caps is 550vh tall in v2.css.
const capsAtScroll = s => { const t = s * 450; return t < 250 ? t / 500 : 0.5 + (t - 250) / 200 * 0.3; };
applyCaps(0);
ScrollTrigger.create({ trigger: '[data-caps]', start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: s => applyCaps(capsAtScroll(s.progress)) });

// ---------- 6. still ----------
if (!reduced) {
  gsap.fromTo('.still__img img', { yPercent: -12 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.still', start: 'top bottom', end: 'bottom top', scrub: true } });
}

// ---------- 7 + 10. product pictures follow the build ----------
// The page ships with pictures of the standard set. They're only redrawn once a visitor changes something.
const only = (...on) => Object.fromEntries(['housing', 'bolts', 'left', 'right', 'matrix', 'capL', 'capR'].map(k => [k, on.includes(k) ? 1 : 0]));
const apart = { left: [-120, 0, DOCK], capL: [-120, 0, DOCK], right: [120, 0, DOCK], capR: [120, 0, DOCK] };
const CARDS = {
  core: { keys: ['glow'], w: 1000, h: 800, pose: rest({ yaw: -0.6, pitch: 0.26, fit: 0.8, high: 0.78, wide: 370, visible: only('housing', 'bolts'), parts: { wheelbase: [0, 120, 0], bolts: [0, -90, 0] }, target: [0, 50, 10], wb: [1, 0], cables: 1, inspect: 1 }) },
  exploded: { keys: ['left', 'right', 'caps', 'glow', 'screen', 'driver'], w: 1000, h: 800, pose: rest({ yaw: -0.5, pitch: 0.3, fit: 0.82, wide: 1070, parts: apart, target: [0, 20, 20], inspect: 0.8 }) },
  assembled: { keys: ['left', 'right', 'caps', 'glow', 'screen', 'driver'], w: 1000, h: 800, pose: rest({ yaw: -0.36, pitch: 0.2, fit: 0.78, target: [0, 20, -14] }) },
  display: { keys: ['glow', 'screen', 'driver'], mods: { left: 'display', right: 'command' }, w: 1100, h: 1180, pose: rest({ yaw: -0.36, pitch: 0.2, fit: 0.62, wide: 250, high: 0.95, visible: only('left', 'capL'), target: [-237, 20, -14], inspect: 0.25 }) },
  command: { keys: ['glow', 'caps'], mods: { left: 'display', right: 'command' }, w: 1200, h: 900, pose: rest({ yaw: 0.36, pitch: 0.2, fit: 0.7, wide: 250, high: 0.95, visible: only('right', 'capR'), target: [237, 20, -14], inspect: 0.25 }) },
  signal: { keys: ['glow'], mods: { left: 'display', right: 'command' }, w: 1200, h: 900, pose: rest({ yaw: -0.3, pitch: 0.2, fit: 0.7, wide: 250, high: 0.95, visible: only('matrix', 'capR'), target: [237, 20, -14], inspect: 0.25 }) },
};
const cardImgs = $$('[data-shot]');
const cardLook = name => isDefault(build, CARDS[name].keys) ? '' : CARDS[name].keys.map(k => build[k]).join('|');
async function drawCard(img) {
  const name = img.dataset.shot, card = CARDS[name], look = cardLook(name);
  if ((img.dataset.look || '') === look || !engine.loaded || img.dataset.busy) return;
  img.dataset.busy = 1;
  let src = A(`posters/card-${name}.webp`);
  if (look) { const blob = await engine.snapshot({ ...card, base: cfg.base, mods: card.mods || mods(), dash: new Dash(build.screen) }); src = URL.createObjectURL(blob); }
  if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  img.src = src; img.dataset.look = look; delete img.dataset.busy;
  if (cardLook(name) !== look) drawCard(img);
}
const nearCards = new Set();
const cardIO = new IntersectionObserver(es => es.forEach(e => { e.isIntersecting ? (nearCards.add(e.target), drawCard(e.target)) : nearCards.delete(e.target); }), { rootMargin: '900px' });

// put a module from the lineup into the build
$$('[data-add]').forEach(btn => btn.addEventListener('click', () => {
  const m = btn.dataset.add;
  if (build.left === m || build.right === m) { say(`${NAMES[m]} is already in your build`); return; }
  const side = 'right';
  setBuild({ [side]: m });
  say(`${NAMES[m]} added on the ${side}`);
  bump();
}));

// ---------- one listener keeps everything in step ----------
let cardT = 0;
onBuild((b, changed) => {
  const has = (...k) => k.some(x => changed.includes(x));
  if (has('glow')) { paintGlow(); engine.glow(b.glow); }
  if (has('caps')) engine.caps(b.caps);
  if (has('driver')) engine.driver(b.driver);
  if (has('screen')) for (const d of [dash, capsDash]) { d.layout = b.screen; d.age = 1; }
  if (has('glow')) applyCaps(capsP);
  if (has('left', 'right')) for (const v of [hero, cfg, shift, caps]) v.setMods(b);
  engine.dirty();
  syncForm();
  renderTotals();
  litePosters();
  bump();
  // redraw the pictures only once the visitor has stopped changing things
  clearTimeout(cardT);
  cardT = setTimeout(() => nearCards.forEach(drawCard), 700);
});

// ---------- 11. sign-up batches ----------
// Every lit dot is a real sign-up. Set LIST_COUNT from the mailing-list provider, never a guess.
// Each batch fills the same box exactly: 5 x k*k dots, so the spacing tightens as k grows.
// BEFORE LAUNCH: 200 is a placeholder for the partner demo. Put the real sign-up count here before the page goes live.
const LIST_COUNT = 200;
const BATCHES = [
  { size: 20, k: 2, color: '#ffe45c' },
  { size: 80, k: 4, color: '#ffc933' },
  { size: 180, k: 6, color: '#ffab1f' },
  { size: 320, k: 8, color: '#ff8c1a' },
  { size: 500, k: 10, color: '#ff6b2b' },
];
const run = $('[data-run]');
const runLabel = $('[data-run-label]');
// On a local preview only, ?count=34 shows the meter at that count.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
let listCount = (local && Math.max(0, parseInt(new URLSearchParams(location.search).get('count'), 10))) || LIST_COUNT;
function showList(n, { animate = false, you = false } = {}) {
  const batch = BATCHES.find(b => n < b.size) || BATCHES.at(-1);
  run.style.setProperty('--k', batch.k);
  run.innerHTML = Array.from({ length: batch.size }, (_, i) => `<i style="--c:${BATCHES.find(b => i < b.size).color}"></i>`).join('');
  runLabel.textContent = n === 0 ? `Be one of the first ${batch.size}.`
    : n >= batch.size ? `${n.toLocaleString('en-US')} on the list`
    : `${n} of the first ${batch.size} ${n === 1 ? 'has' : 'have'} joined`;
  const dots = [...run.children];
  const lit = Math.min(n, batch.size);
  let i = animate ? 0 : lit;
  for (let d = 0; d < i; d++) dots[d].classList.add('on');
  if (you && n <= batch.size) dots[n - 1].classList.add('you');
  const step = () => {
    const end = Math.min(lit, i + Math.ceil(batch.size / 60));
    for (; i < end; i++) dots[i].classList.add('on');
    if (i < lit && dots[0].isConnected) requestAnimationFrame(step);
  };
  if (animate) step();
}
showList(listCount);
if (!reduced && listCount) ScrollTrigger.create({ trigger: run, start: 'top 85%', once: true, onEnter: () => showList(listCount, { animate: true }) });

const rForm = $('[data-reserve]');
const msg = $('[data-msg]');
rForm.addEventListener('submit', e => {
  e.preventDefault();
  const input = rForm.email;
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
  input.setAttribute('aria-invalid', String(!ok));
  if (!ok) { msg.textContent = 'That email doesn’t look right. Check it and try again.'; input.focus(); return; }
  const btn = rForm.querySelector('button[type=submit]');
  btn.disabled = true; btn.textContent = 'Joining…';
  // Simulated until a mailing-list provider is connected.
  setTimeout(() => {
    btn.textContent = 'On the list';
    showList(++listCount, { you: true });
    msg.textContent = 'You’re on the list. Check your inbox for a confirmation, and we’ll email you when preorders open.';
  }, 900);
});
rForm.email.addEventListener('input', () => { rForm.email.removeAttribute('aria-invalid'); msg.textContent = ''; });

onResizeDebounced(() => { ScrollTrigger.refresh(); cfg.set(buildPose()); applyStory(storyP); watchBlockers(); litePosters(); });

// ---------- start ----------
// Runs after the scroll position has been updated, so the product never trails the page.
let lastFrame = 0;
gsap.ticker.add(() => {
  const t = performance.now(), dt = lastFrame ? Math.min(0.05, (t - lastFrame) / 1000) : 0; lastFrame = t;
  if (engine.loaded && introT < 9) { introT += dt * (storyP > 0.015 ? 4 : 1); if (introT > 2.2) introT = 99; hero.dirty = true; }
  engine.tick(t);
});
applyStory(0);
// Use the pictures when a visitor has asked for less data, or the connection or device is too slow for live 3D. ?lite shows that version.
const net = navigator.connection || {};
if (new URLSearchParams(location.search).has('lite') || net.saveData || (!local && /2g|3g/.test(net.effectiveType || '')) || (navigator.deviceMemory && navigator.deviceMemory < 2)) engine.lite();
else {
  // A picture steps in if the model takes more than a moment. It shows the standard set, so it's skipped for a returning visitor's own build.
  const plain = isDefault();
  const wait = setTimeout(() => { if (plain && scrollY < innerHeight / 2) { storyEl.classList.add('is-waiting'); poster(storyEl, 'story0-dc'); } if (plain) { poster(buildEl, 'build-dc'); } poster(shiftEl, 'shift-rpm1'); poster(capsEl, 'caps0'); }, reduced ? 0 : 1200);
  engine.load().then(() => {
    clearTimeout(wait); if (lite) return;
    if (!still && !storyEl.classList.contains('is-waiting') && storyP < 0.01) introT = 0;
    cardImgs.forEach(i => cardIO.observe(i)); document.documentElement.dataset.ready = Math.round(performance.now());
  }).catch(e => { console.warn('Live 3D unavailable, showing pictures instead.', e); engine.lite(); });
}
if (local) window.__v2 = { engine, hero, cfg, shift, caps, shiftAt, capsAt, capColors, dash, shiftDash, CARDS, Dash, rest, build, setBuild, storyAt: p => (W, H) => { const s = storyP; storyP = p; const r = heroPose(W, H); storyP = s; return r; }, poses: { build: buildPose }, go: p => { const y = story.offsetTop + (story.offsetHeight - innerHeight) * p; lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y); } };
