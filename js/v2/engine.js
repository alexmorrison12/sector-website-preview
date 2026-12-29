// One copy of the real product, shared by every 3D view on the page.
// The model comes from Blender (6_Full_Set). A single renderer draws whichever sections are on screen and
// copies each picture into that section's own canvas, so six views cost one model and one graphics context.
// Units are millimetres in Blender's axes: x right, y away from the driver, z up.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { VFOV, FLOOR } from './choreo.js';
import { cssColor } from '../util.js';
import { Drive, lights, ambient, keyCue, drawScreen, loadLayout, LEDS, SW, SH } from './dash.js';
import { CONCEPTS, CAP_DOTS, HOUSING } from './concepts.js';
import { strips, floorMaterial, darkGloss } from './light.js';

const SWAP = 468.5; // between the left and right module positions
export const DOCK = 54; // a module goes in from the side this much too high, then drops to lock
const KEYS = { stealth: null, arctic: '#e6e8eb', smoke: '#4a4d54' }; // stealth is the Blender material as it is
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const outExpo = t => t >= 1 ? 1 : 1 - 2 ** (-10 * t), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, z, -y); // Blender axes to three.js axes

// The color behind a view, so the floor fades into it without an edge.
function backdrop(el) {
  let n = el, c; while (n && (!(c = getComputedStyle(n).backgroundColor) || c === 'transparent' || /, 0\)$|\/ 0\)$/.test(c))) n = n.parentElement;
  return cssColor(c || '#000').match(/\w\w/g).map(h => parseInt(h, 16) / 255);
}
// What a dash is showing: engine speed, alert and screen layout. Sections can share one.
export class Dash {
  constructor(layout) { this.drive = new Drive(); this.layout = layout; this.alert = null; this.held = null; this.t = 0; this.age = 1; this.led = { left: new Float32Array(LEDS * 3), right: new Float32Array(LEDS * 3) }; }
  hold(rpm, gear) { this.held = rpm == null ? null : { rpm, gear }; this.age = 1; return this; }
  setAlert(mode, k = 0, laps = 6, delta = 0) { this.alert = mode ? { mode, k, laps, delta } : null; this.age = 1; return this; }
  step(dt) {
    if (this.held) this.drive.hold(this.held.rpm, this.held.gear, still ? 1 : Math.min(1, dt * 14));
    if (still) return; this.t += dt; this.age += dt; if (!this.held && !this.alert) this.drive.step(dt);
  }
}

// Everything bolted together, seen at rest. `fit` is how much of the width the dash fills.
export function rest({ yaw, pitch, fit, high = .62, shift = [0, 0], target = [0, 20, 0], wide = 730, parts = {}, visible = {}, wb = [0, 0], inspect = 0, cables = 0 }) {
  return (W, H) => {
    const v = Math.tan(VFOV / 2), dist = Math.max(wide * Math.cos(yaw) / (2 * v * W / H * fit), 230 / (2 * v * high)) + wide * .35 * Math.abs(Math.sin(yaw)), o = [0, 0, 0];
    return { rect: { x: 0, y: 0, w: W, h: H }, cam: { yaw, pitch, dist, target, shift }, wb, inspect, cables,
      parts: { housing: o, wheelbase: o, bolts: o, left: o, right: o, matrix: o, capL: o, capR: o, ...parts }, visible: { housing: 1, bolts: 1, left: 1, right: 1, matrix: 0, capL: 1, capR: 1, ...visible } };
  };
}

export function createEngine({ model, studio, front, outline, accent = '#ffa23a', driver = '', caps = 'stealth', onlite = () => {}, onknob = () => {} }) {
  let renderer, scene, camera, floor, ins, ins2, line, fill, cables, scr, scrTex, mat, matTex, loaded = false, stopped = false;
  let nightK = 0, nightTo = 0, shownNight = 0, dots; const ghosts = {}; // night mode: 0 day, 1 night. ghosts: outlines of parts still in development
  let ratio = 1, phone = false, lastT = 0, slow = 0, crawl = 0, busy = 0, beat = 0, maxW = 2, maxH = 2;
  const U = strips(), drain = U.uDrain, HOT = 1.7, BRIGHT = .75, gloss = { uGloss: { value: 1.8 }, uPano: { value: null }, uEnv: { value: 1 } }; // uGloss: how strong the shine on the front is. BRIGHT: the dimmer for all studio lights. HOT: the diffusers are bright enough to read as a light, not as paint
  const parts = {}, glowMats = { left: [], right: [] }, amb = { left: [0, 0, 0], right: [0, 0, 0] }, keyMats = new Set(), lit = [], glow = new THREE.Color(), views = new Set(), led = { left: new Float32Array(LEDS * 3), right: new Float32Array(LEDS * 3) };
  const keys = [], knobs = [], screens = [], ray = new THREE.Raycaster(), touch = new WeakMap(), slots = { left: {}, right: {} }, wbReal = [], wbMask = [];

  // The studio: every light in the Blender scene as one 360 picture (blender/top-light/lights.py). It stays fixed in the room,
  // so reflections cross the product as it turns.
  async function loadStudio() {
    const pano = await new HDRLoader().loadAsync(studio), s = new THREE.Scene(); pano.mapping = THREE.EquirectangularReflectionMapping; s.background = pano;
    const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, 0, 0.01, 10, { size: 512 }).texture; pm.dispose(); pano.dispose(); return t;
  }
  function makeFloor() {
    U.uFloor.value = FLOOR / 1000; floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), floorMaterial(U)); floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR / 1000; scene.add(floor);
  }
  // The wheelbase is drawn twice: as a dashed outline with its hidden lines removed, and as the real part.
  function setupWheelbase(paths) {
    const wb = parts.wheelbase, pts = [];
    for (const q of paths) for (let i = 0; i + 5 < q.length; i += 3) {
      const a = V(q[i] / 1e4, q[i + 1] / 1e4, q[i + 2] / 1e4), b = V(q[i + 3] / 1e4, q[i + 4] / 1e4, q[i + 5] / 1e4); pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const geo = new LineSegmentsGeometry().setPositions(pts);
    line = new LineSegments2(geo, new LineMaterial({ color: '#d5d8e2', linewidth: 1.3, dashed: true, dashSize: .0042, gapSize: .0032, transparent: true, depthWrite: false }));
    line.computeLineDistances(); line.renderOrder = 12; line.frustumCulled = false; scene.add(line); line.userData.home = new THREE.Vector3();
    const mask = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 });
    fill = new THREE.MeshBasicMaterial({ color: '#8d93a6', transparent: true, opacity: .05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    wb.traverse(o => { if (!o.isMesh) return; o.material = o.material.clone(); o.renderOrder = 10; wbReal.push(o); });
    for (const o of wbReal) { const m = new THREE.Mesh(o.geometry, mask); m.renderOrder = 8; const f = new THREE.Mesh(o.geometry, fill); f.renderOrder = 11; o.add(m, f); wbMask.push([m, f]); }
  }
  function showWheelbase(lineA, realA) {
    parts.wheelbase.visible = lineA + realA > .003; line.visible = lineA > .003; line.material.opacity = lineA * .9; fill.opacity = lineA * .05;
    for (const o of wbReal) { const m = o.material, solid = realA > .997; if (m.transparent === solid) { m.transparent = !solid; m.needsUpdate = true; } m.opacity = realA; m.colorWrite = realA > .003; m.depthWrite = solid; }
    for (const [m, f] of wbMask) { m.visible = realA < .997; f.visible = lineA > .003; }
  }
  // Two USB-C cables, one per module, leaving the ports under the base and running back beneath the wheelbase.
  // Drawn before the wheelbase outline, so they show through it like an x-ray.
  function setupCables() {
    const pts = []; for (const x of [-24.2, 27.7]) {
      const s = Math.sign(x), c = new THREE.CatmullRomCurve3([[x, 59, -73.5], [x, 78, -80], [x + s * 4, 130, -98], [x + s * 4, 220, -104], [x, 330, -104], [x - s * 6, 430, -110], [x - s * 10, 560, -122]].map(p => V(...p).divideScalar(1000))).getSpacedPoints(90);
      for (let i = 0; i < 90; i++) pts.push(...c[i].toArray(), ...c[i + 1].toArray()); }
    cables = new LineSegments2(new LineSegmentsGeometry().setPositions(pts), new LineMaterial({ linewidth: 2.4, dashed: true, dashSize: .009, gapSize: .005 }));
    cables.computeLineDistances(); cables.renderOrder = 7; cables.frustumCulled = false; cables.material.userData.full = glow.clone(); scene.add(cables);
  }
  // Any module fits either side. A second copy is made only if someone picks the same one twice.
  function moduleFor(side, kind) {
    const s = slots[side]; if (s[kind]) return s[kind];
    const src = parts[kind]; if ((kind === 'display') === (side === 'left')) return s[kind] = src;
    const n = src.clone(); n.userData.home = src.userData.home.clone(); n.userData.dx = side === 'left' ? -SWAP : SWAP;
    n.traverse(o => { if (o.isMesh && /^RPM_LED/.test(o.material.name)) o.material = ledMaterial(o.material, side); }); lightSide(n, side); gather(n);
    scene.add(n); return s[kind] = n;
  }
  // Every shift light can be set on its own: each corner of the mesh knows which light it belongs to.
  function ledMaterial(src, side) {
    const m = src.clone(); m.emissive.set(0); m.color.setRGB(.006, .006, .007); m.clearcoat = .2; m.specularIntensity = .3; /* unlit lights stay darker than the plate around them */
    m.onBeforeCompile = h => { h.uniforms.uLed = { value: led[side] };
      h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLed; varying float vLed;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLed = aLed;');
      h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vLed; uniform vec3 uLed[${LEDS}];`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uLed[int(vLed + .5)] * 1.05;'); };
    m.customProgramCacheKey = () => 'led'; return m;
  }
  function setupLeds(part, side) {
    part.traverse(o => { if (!o.isMesh || !/^RPM_LED/.test(o.material.name)) return;
      const p = o.geometry.attributes.position, a = new Float32Array(p.count), v = new THREE.Vector3(), cx = side === 'left' ? -.2343 : .2343; o.updateWorldMatrix(true, false);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); a[i] = Math.max(0, Math.min(LEDS - 1, Math.round((v.x - cx + .126) / .018))); }
      o.geometry.setAttribute('aLed', new THREE.BufferAttribute(a, 1)); o.material = ledMaterial(o.material, side); });
  }
  // On low fuel the strips go out along their length, level with the last lit LED. `drain` is where the light ends, in meters.
  function drains(m) {
    m.onBeforeCompile = h => { h.uniforms.uDrain = drain;
      h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDx;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDx = (modelMatrix * vec4(position, 1.)).x;');
      h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDx; uniform float uDrain;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1. - smoothstep(uDrain - .006, uDrain + .006, vDx);'); };
    m.customProgramCacheKey = () => 'drain';
  }
  // The ambient strips on each side can show a different color.
  function lightSide(part, side) {
    part.traverse(o => { if (!o.isMesh || !/^(Cap_light|Ambient_diff)/.test(o.material.name)) return;
      const name = o.material.name; let m = glowMats[side].find(q => q.name === name); if (!m) { m = o.material.clone(); m.name = name; m.emissiveIntensity = HOT; m.color.setRGB(.02, .02, .02); glowMats[side].push(m); lit.push([m, HOT]); drains(m); } o.material = m; });
  }
  // Finds the parts of a module that can be touched.
  function gather(part) {
    part.traverse(o => {
      const k = o.name.match(/^(key|knob)_(\w+)$/);
      if (k && !touch.has(o)) { const t = { kind: k[1], name: k[2].replace(/_/g, ' '), node: o, z: o.position.z, q: o.quaternion.clone(), press: 0, flash: 0, turn: 0, to: 0, part }; (k[1] === 'key' ? keys : knobs).push(t); o.traverse(c => { touch.set(c, t); if (c.isMesh && /legend/.test(c.material.name)) t.label = c.material; }); }
      if (o.isMesh && /^Screen_DDU/.test(o.material.name)) { touch.set(o, { kind: 'screen', part }); screens.push(o); }
    });
    for (const t of keys) if (t.label && !t.label.emissiveMap) { t.label.emissiveMap = t.label.map; t.label.emissive.set('#fff'); t.label.emissiveIntensity = 0; t.label.needsUpdate = true; }
  }
  // Outlines of the end modules in development, and a dot matrix on the face of the left end cap.
  function setupConcepts() {
    for (const name in CONCEPTS) { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(CONCEPTS[name].flatMap(p => V(...p).divideScalar(1000).toArray())), new LineMaterial({ color: '#d5d8e2', linewidth: 1.3, dashed: true, dashSize: .0042, gapSize: .0032, transparent: true, depthWrite: false }));
      l.computeLineDistances(); l.renderOrder = 12; l.frustumCulled = false; l.visible = false; scene.add(l); ghosts[name] = l; }
    { // a dark body inside the housing outline, so its far edges don't show through
      const { plan, z } = HOUSING, n = plan.length, pos = [...z.flatMap(h => plan.map(([x, y]) => V(x, y, h).divideScalar(1000).toArray())).flat()], idx = [];
      for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1, n, n + i + 1, n + i); for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, n + j, i, n + j, n + i); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      const body = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#0c0d10', transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 6 })); body.renderOrder = 11; body.frustumCulled = false; body.visible = false; scene.add(body); ghosts.housing.userData.body = body; }
    const { x, cols, rows, y0, z0, pitch, size } = CAP_DOTS, pos = [], idx = [], h = size / 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const y = y0 + c * pitch, z = z0 + r * pitch, b = pos.length / 3; for (const [dy, dz] of [[-h, -h], [h, -h], [h, h], [-h, h]]) pos.push(...V(x, y + dy, z + dz).divideScalar(1000).toArray()); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
    dots = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); dots.renderOrder = 12; dots.frustumCulled = false; dots.visible = false; scene.add(dots);
  }
  function drawDots(t, a) { // arrows running up the cap, in the ambient color
    const { cols, rows } = CAP_DOTS, col = dots.geometry.attributes.color, mid = (cols - 1) / 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const on = (((r + Math.abs(c - mid) - Math.floor(t * 7)) % 7) + 7) % 7 < 2 ? 1.5 : .07, b = (r * cols + c) * 4; for (let k = 0; k < 4; k++) col.setXYZ(b + k, glow.r * on * a, glow.g * on * a, glow.b * on * a); }
    col.needsUpdate = true;
  }
  function drawMatrix(t) { // chequered flag, position board, blue flag
    const c = mat, phase = still ? 0 : Math.floor(t / 3.2) % 3, F = { P: ['11110', '10001', '10001', '10001', '11110', '10000', '10000', '10000', '10000'], 3: ['01110', '10001', '00001', '00001', '00110', '00001', '00001', '10001', '01110'] };
    for (let y = 0; y < 16; y++) for (let x = 0; x < 44; x++) {
      let on, col; if (phase === 0) { on = (Math.floor((x + Math.floor(t * 4)) / 3) + Math.floor(y / 3)) % 2; col = '#f2f2f2'; } else if (phase === 1) { const gx = x - 16, i = Math.floor(gx / 7); on = gx >= 0 && i < 2 && y >= 3 && y < 12 && F['P3'[i]][y - 3][gx % 7] === '1'; col = '#ffb020'; } else { on = (x + y + Math.floor(t * 20)) % 12 < 6; col = '#2f7bff'; }
      c.fillStyle = on ? col : '#000'; c.fillRect(x, y, 1, 1);
    }
    matTex.needsUpdate = true;
  }

  // ---------- drawing ----------
  let shown = null; // the dash whose screen is on the shared screen texture right now
  // Moves the shared model into the state one view needs.
  function apply(v, ps) {
    const { rect, cam } = ps, W = v.W, H = v.H, m = v.mods, yaw = cam.yaw + v.drag, pitch = clamp(cam.pitch + v.tilt, -.1, 1.2);
    const t = V(...cam.target).divideScalar(1000), d = cam.dist / 1000, cp = Math.cos(pitch);
    camera.position.copy(t).add(V(Math.sin(yaw) * cp, -Math.cos(yaw) * cp, Math.sin(pitch)).multiplyScalar(d)); camera.lookAt(t);
    camera.aspect = rect.w / rect.h; camera.setViewOffset(rect.w, rect.h, -(rect.x + cam.shift[0] * rect.w), -(rect.y - cam.shift[1] * rect.h), W, H); camera.updateMatrixWorld();
    const pos = { ...ps.parts }; // a module being swapped takes its end cap along
    for (const [side, cap] of [['left', 'capL'], ['right', 'capR']]) { const w = v.swap[side]; if (w?.off && (side === 'left' || !ps.visible.matrix)) for (const k of [side, cap]) pos[k] = pos[k].map((n, i) => n + w.off[i]); }
    const put = (n, o) => n.position.copy(n.userData.home).add(V(o[0] + (n.userData.dx || 0), o[1], o[2]).divideScalar(1000)), see = k => ps.visible[k] !== 0 && ps.visible[k] !== false;
    parts.display.visible = parts.command.visible = false; // the originals too: a saved build with the sides switched never puts them in a slot
    for (const s of ['left', 'right']) for (const k in slots[s]) slots[s][k].visible = false;
    for (const k of ['housing', 'wheelbase', 'bolts', 'matrix', 'capL', 'capR']) { put(parts[k], pos[k]); parts[k].visible = see(k); }
    for (const k of ['capL', 'capR']) { // an end cap can also turn around its own middle
      const a = ps.turn?.[k] || 0, n = parts[k], c = V(k === 'capL' ? -378.4 : 378.4, 21.25, 0).divideScalar(1000); n.rotation.y = a; if (!a) continue;
      n.position.copy(n.userData.home).sub(c).applyAxisAngle(UP, a).add(c).add(V(...pos[k]).divideScalar(1000)); }
    for (const s of ['left', 'right']) { const n = moduleFor(s, m[s]); n.visible = see(s); if (n.visible) put(n, pos[s]); }
    for (const k in ghosts) { const a = ps.ghost?.[k] ?? 0, g = ghosts[k]; g.visible = a > .003; g.material.opacity = a * .9; g.position.copy(V(...pos.left).divideScalar(1000)); const b = g.userData.body; if (b) { b.visible = g.visible; b.material.opacity = Math.min(1, a * 1.6) * .94; b.position.copy(g.position); } }
    if (dots) { const a = ps.ghost?.dots ?? 0; dots.visible = a > .003 && see('capL'); if (dots.visible) { dots.position.copy(V(...pos.capL).divideScalar(1000)); drawDots(v.dash.t, a); } }
    if (line) { line.position.copy(V(...pos.wheelbase).divideScalar(1000)); showWheelbase(...ps.wb); cables.visible = !!ps.cables; cables.material.color.copy(cables.material.userData.full).multiplyScalar(ps.wb[0]); }
    const A = U.uA.value; ['left', 'right', 'matrix'].forEach((k, i) => { const o = pos[k]; A[i].set((i ? .2343 : -.2343) + o[0] / 1000, (-62.5 + o[2] - FLOOR) / 1000, -(.0273 + o[1] / 1000), see(k) ? 1 : 0); });
    ['capL', 'capR'].forEach((k, i) => { const o = pos[k]; U.uE.value[i].set((i ? .388 : -.388) + o[0] / 1000, (-61 + o[2] - FLOOR) / 1000, -(.0213 + o[1] / 1000), see(k) ? 1 : 0); });
    // Night mode turns the room down, dims every light on the dash and puts the screen in one color.
    const nk = Math.max(nightK, ps.night ?? 0), env = (ps.env ?? 1) * (1 - .82 * nk), dim = 1 - .5 * nk; v.nk = nk;
    ins.intensity = 3.2 * ps.inspect * (1 - nk); gloss.uEnv.value = BRIGHT * env;
    ins2.intensity = 2 * ps.inspect * (1 - nk);
    floor.material.uniforms.uBase.value.set(...v.base); floor.material.uniforms.uSpot.value = (v.base[0] > .06 ? .5 : 1) * BRIGHT * env; scene.environmentIntensity = BRIGHT * env; /* turns the studio lights down */ const power = (ps.power ?? 1) * dim; for (const [q, full] of lit) q.emissiveIntensity = full * power; U.uPow.value = power;
    const own = [glow.r, glow.g, glow.b], state = { drive: v.dash.drive, t: v.dash.t, alert: v.dash.alert, calm: still || v.calm }, G = U.uG.value, cue = keyCue(state);
    for (const k of keys) if (k.label) { // the keys are backlit in the ambient color, and flash when pressed. When one key needs attention, the rest go dark
      if (!cue) { k.label.color.setRGB(1, 1, 1).lerp(glow, .85 * power); k.label.emissive.copy(glow); k.label.emissiveIntensity = (.8 + k.flash * 1.4) * power; continue; }
      const on = k.name === cue.name ? cue.v : 0; k.label.color.setRGB(.3, .3, .3).lerp(new THREE.Color(...cue.color), on); k.label.emissive.setRGB(...cue.color); k.label.emissiveIntensity = (on * 2.4 + k.flash * 1.4) * power; }
    const bars = state.alert?.mode === 'fuel' ? clamp(state.alert.laps / 6, 0, 1) * LEDS * 2 : LEDS * 2; // LEDs still lit, counted from the left
    drain.value = bars >= LEDS * 2 ? 9 : bars <= 0 ? -9 : (bars <= LEDS ? -.3603 : .1083 - LEDS * .018) + bars * .018; v.ambFill = { left: clamp(bars / LEDS, 0, 1), right: clamp(bars / LEDS - 1, 0, 1) };
    for (const s of ['left', 'right']) { const c = ambient(s, state, own, amb[s]); v.amb = amb; const cap = v.dash.capColor?.[s]; for (const m of glowMats[s]) m.emissive.setRGB(...(cap && /^Cap_light/.test(m.name) ? cap : c)); G[s === 'left' ? 0 : 1].setRGB(...c); const f = cap || c, n = v.ambFill[s] > (s === 'left' ? 0 : .95) ? 1 : 0; U.uC.value[s === 'left' ? 0 : 1].setRGB(f[0] * n, f[1] * n, f[2] * n); } G[2].copy(G[1]);
    for (const s of ['left', 'right']) { lights(s, { drive: v.dash.drive, t: v.dash.t, alert: v.dash.alert, calm: still || v.calm }, v.dash.led[s]); for (let i = 0; i < LEDS * 3; i++) led[s][i] = v.dash.led[s][i] * power * (1 - .3 * nk); }
  }
  function paintScreen(v) { // the screen repaints 30 times a second, or at once when another view needs it
    const d = v.dash, hasScreen = v.mods.left === 'display' || v.mods.right === 'display';
    const night = v.nk || 0;
    if (shown !== d || d.age > .032 || Math.abs(night - shownNight) > .004) { d.age = 0; shown = d; shownNight = night; if (hasScreen) { drawScreen(scr, { drive: d.drive, t: d.t, layout: d.layout, driver, accent, alert: d.alert, calm: still || v.calm, night }); scrTex.needsUpdate = true; } if (parts.matrix.visible) drawMatrix(d.t); }
  }
  function render(v, ps, w, h, out) {
    apply(v, ps); paintScreen(v);
    renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h); renderer.setScissorTest(true); renderer.render(scene, camera);
    const gl = renderer.domElement, pw = Math.round(w * ratio), ph = Math.round(h * ratio); if (out.canvas.width !== pw || out.canvas.height !== ph) { out.canvas.width = pw; out.canvas.height = ph; out.globalCompositeOperation = 'copy'; }
    out.drawImage(gl, 0, gl.height - ph, pw, ph, 0, 0, pw, ph);
  }
  // The shared picture has to be as big as the biggest view.
  function fitAll() { let w = 2, h = 2; for (const v of views) { w = Math.max(w, v.W); h = Math.max(h, v.H); } if (w !== maxW || h !== maxH) { maxW = w; maxH = h; renderer?.setSize(w, h, false); } }

  // ---------- one section's view ----------
  class View {
    constructor(el, { pose, dash, mods, interactive = true, free = false, onscreen, onkey, ondraw }) {
      Object.assign(this, { el, pose, dash, mods: { ...mods }, free, onscreen, onkey, ondraw, swap: {}, drag: 0, tilt: 0, W: 0, H: 0, seen: false, dirty: true, down: null, held: null });
      const c = document.createElement('canvas'); c.className = 'view3d'; c.setAttribute('aria-hidden', 'true'); this.canvas = c; this.out = c.getContext('2d'); el.appendChild(c); views.add(this);
      const size = () => { this.W = el.clientWidth; this.H = el.clientHeight; this.dirty = true; fitAll(); }; size(); new ResizeObserver(size).observe(el);
      new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.dirty = true; }, { rootMargin: '10%' }).observe(el);
      this.base = backdrop(el);
      if (interactive) this.listen(); else c.style.pointerEvents = 'none';
    }
    set(pose) { this.pose = pose; this.dirty = true; }
    setMods(b) {
      for (const side of ['left', 'right']) { const to = b[side], w = this.swap[side]; if (!to || to === (w?.out ? w.to : this.mods[side])) continue;
        if (still || !this.seen || !loaded) { this.mods[side] = to; this.swap[side] = null; } else this.swap[side] = { t: w?.out ? w.t : 0, out: true, to }; }
      this.dirty = true;
    }
    // A swap lifts the old module off its rail and out to the side, then brings the new one in and drops it to lock.
    step(dt) {
      let on = false;
      for (const side in this.swap) { const w = this.swap[side]; if (!w) continue; on = true; w.t += dt;
        if (w.out && w.t > .6) { this.mods[side] = w.to; w.out = false; w.t = 0; } else if (!w.out && w.t > 1.15) { this.swap[side] = null; continue; }
        const s = side === 'left' ? -1 : 1, e = (a, b) => ease((w.t - a) / b);
        w.off = w.out ? [s * 760 * e(.18, .42) ** 1.4, 0, DOCK * e(0, .2)] : [s * 760 * (1 - outExpo(Math.min(1, w.t / .95))), 0, DOCK * (1 - e(.85, .3))]; }
      if (this.down == null && !this.free && Math.abs(this.drag) + Math.abs(this.tilt) > .0005) { const k = Math.exp(-dt * 4.2); this.drag *= k; this.tilt *= k; on = true; }
      return on;
    }
    touchAt(e) {
      if (!loaded) return null; const r = this.canvas.getBoundingClientRect(); apply(this, this.pose(this.W, this.H)); scene.updateMatrixWorld();
      ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, camera);
      const list = []; for (const t of [...keys, ...knobs]) if (t.part.visible) list.push(t.node); for (const o of screens) if (touch.get(o).part.visible) list.push(o);
      return touch.get(ray.intersectObjects(list, true)[0]?.object) || null;
    }
    listen() {
      const c = this.canvas, cursor = k => { c.style.cursor = k === 'knob' ? 'ew-resize' : k ? 'pointer' : 'grab'; }; let hover = 0;
      c.addEventListener('pointerdown', e => { const t = this.touchAt(e);
        if (t?.kind === 'key') { t.press = t.flash = 1; this.onkey?.(t.name); return; }
        this.tap = t?.kind === 'screen' ? [e.clientX, e.clientY] : null; this.held = t?.kind === 'knob' ? t : null; this.down = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); c.style.cursor = this.held ? 'ew-resize' : 'grabbing'; });
      c.addEventListener('pointermove', e => {
        if (!this.down) { if (e.pointerType === 'mouse' && e.timeStamp - hover > 50) { hover = e.timeStamp; cursor(this.touchAt(e)?.kind); } return; }
        const dx = e.clientX - this.down[0], dy = e.clientY - this.down[1]; this.down = [e.clientX, e.clientY]; if (this.tap && Math.hypot(e.clientX - this.tap[0], e.clientY - this.tap[1]) > 6) this.tap = null;
        if (this.held) { this.held.to += dx * .03; onknob(this.held.name, this.held.to); } else { this.drag -= dx * .005; if (e.pointerType === 'mouse') this.tilt = clamp(this.tilt + dy * .003, -.3, .7); } this.dirty = true; });
      const up = () => { if (this.tap) this.onscreen?.(); this.down = this.held = this.tap = null; cursor(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', () => { this.tap = null; up(); });
    }
    draw() {
      if (!this.W || !this.H) return; const ps = this.pose(this.W, this.H); this.dirty = false;
      if (loaded) { render(this, ps, this.W, this.H, this.out); if (!this.ready) { this.ready = true; this.el.classList.add('is-live'); } } this.ondraw?.(ps);
    }
  }
  const all = fn => { for (const v of views) { fn(v); v.dirty = true; } };

  return {
    view: (el, o) => new View(el, o), get loaded() { return loaded; }, get ratio() { return ratio; }, get info() { return { ...renderer.info.render, ...renderer.info.memory }; },
    async load() {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
      const dpr = devicePixelRatio || 1; phone = Math.min(screen.width, screen.height) < 600; ratio = phone ? Math.min(dpr, 2) : clamp(dpr, 1.5, 2.25);
      renderer.setPixelRatio(ratio); renderer.setSize(maxW, maxH, false); renderer.toneMapping = THREE.NeutralToneMapping; renderer.setClearColor(0, 0); renderer.domElement.addEventListener('webglcontextlost', () => this.lite());
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(VFOV * 180 / Math.PI, 1, .4, 14); scene.environment = await loadStudio(); gloss.uPano.value = await new THREE.TextureLoader().loadAsync(front); Object.assign(gloss.uPano.value, { wrapS: THREE.RepeatWrapping, generateMipmaps: false, minFilter: THREE.LinearFilter });
      ins = new THREE.DirectionalLight(0xffffff, 0); ins.position.copy(V(-.9, -.9, .75)); ins2 = new THREE.DirectionalLight(0xffffff, 0); ins2.position.copy(V(.1, -.5, 1.1)); scene.add(ins, ins2); makeFloor();
      const [g, ol] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(model), fetch(outline).then(r => r.json()), Promise.all([...views].map(v => loadLayout(v.dash.layout))),
        Promise.race([Promise.all([600, 700, 800].map(w => document.fonts.load(`${w} 40px "Mona Sans"`))), new Promise(r => setTimeout(r, 1500))]).catch(() => {})]);
      if (stopped) return;
      for (const n of [...g.scene.children]) { const k = n.name.replace('g_', ''); parts[k === 'box' ? 'command' : k] = n; n.userData.home = n.position.clone(); scene.add(n); }
      const shrunk = new Set(), shrink = t => { // phones: key labels at 256 px, the rest at half size
        if (!phone || shrunk.has(t.source)) return; shrunk.add(t.source); const i = t.image, k = Math.max(256 / i.width, .5); if (k >= 1) return;
        const q = document.createElement('canvas'); q.width = Math.round(i.width * k); q.height = Math.round(i.height * k); q.getContext('2d').drawImage(i, 0, 0, q.width, q.height); t.source.data = q; };
      const canvas = (w, h) => { const q = document.createElement('canvas'); q.width = w; q.height = h; const t = new THREE.CanvasTexture(q); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 16; return [q.getContext('2d'), t]; };
      [scr, scrTex] = canvas(phone ? SW / 2 | 0 : SW, phone ? SH / 2 | 0 : SH); [mat, matTex] = canvas(44, 16); matTex.magFilter = THREE.NearestFilter; matTex.generateMipmaps = false; matTex.minFilter = THREE.LinearFilter;
      const seen = new Set();
      scene.traverse(o => {
        for (const m of o.material ? [].concat(o.material) : []) {
          if (seen.has(m)) continue; seen.add(m);
          if (/^Screen_DDU/.test(m.name)) { m.emissiveIntensity = 1.3; m.emissiveMap = scrTex; }
          if (/^Dot_matrix/.test(m.name)) { m.emissiveIntensity = 1.3; m.emissiveMap = matTex; }
          if (/^(Screen_DDU|Dot_matrix)/.test(m.name)) lit.push([m, m.emissiveIntensity]);
          if (/^Gloss_black_front/.test(m.name)) { m.dithering = true; darkGloss(m, gloss); }
          if (/^Key_plastic/.test(m.name)) { keyMats.add(m); m.userData.base = m.color.clone(); }
          if (/^(SECTOR_decal|Screw_decal)/.test(m.name)) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
          if (/^SECTOR_decal/.test(m.name)) m.onBeforeCompile = h => { // keeps the letters' weight: the lit letters are brighter than white, so their soft edges read as white too
            h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ diffuseColor.a = 1. - pow(1.-diffuseColor.a, 2.6); }'); };
          for (const t of [m.map, m.emissiveMap]) if (t && t !== scrTex && t !== matTex) { shrink(t); t.anisotropy = 16; t.needsUpdate = true; }
        }
      });
      setupWheelbase(ol); setupLeds(parts.display, 'left'); setupLeds(parts.command, 'right'); setupLeds(parts.matrix, 'right'); for (const [k, s] of [['display', 'left'], ['capL', 'left'], ['command', 'right'], ['matrix', 'right'], ['capR', 'right']]) lightSide(parts[k], s); setupCables(); setupConcepts();
      gather(parts.display); gather(parts.command); drawMatrix(0);
      this.glow(accent); this.caps(caps); for (const n of Object.values(parts)) n.visible = true;
      await renderer.compileAsync(scene, camera); if (stopped) return; loaded = true; all(() => {});
    },
    glow(hex) { accent = hex; glow.set(hex); if (hex === '#ffa23a') glow.setRGB(1, .33, .03); if (cables) cables.material.userData.full.copy(glow); all(v => { v.dash.age = 1; }); },
    caps(name) { caps = name; for (const m of keyMats) KEYS[name] ? m.color.set(KEYS[name]) : m.color.copy(m.userData.base); all(() => {}); },
    driver(s) { driver = s; all(v => { v.dash.age = 1; }); },
    night(on) { nightTo = on ? 1 : 0; if (still) nightK = nightTo; all(() => {}); }, get isNight() { return nightTo === 1; },
    dirty: () => all(() => {}),
    // Gives up on 3D for this visit: no usable graphics, or far too slow even at the lowest resolution.
    lite() { if (stopped) return; stopped = true; loaded = false; for (const v of views) v.el.classList.remove('is-live'); renderer?.dispose(); onlite(); },
    get stopped() { return stopped; },
    tick(t) { // called once per frame by the page
      const gap = t - lastT, dt = lastT ? Math.min(.05, gap / 1000) : 0; lastT = t; if (stopped) return;
      const on = [...views].filter(v => v.seen); if (!on.length) return;
      if (loaded) {
        for (const d of new Set(on.map(v => v.dash))) d.step(dt);
        let moved = false; for (const v of on) if (v.step(dt)) v.dirty = true;
        if (nightK !== nightTo) { nightK = clamp(nightK + Math.sign(nightTo - nightK) * dt * 1.8, 0, 1); if (Math.abs(nightK - nightTo) < .01) nightK = nightTo; moved = true; }
        for (const k of keys) if (k.press || k.flash) { k.press = Math.max(0, k.press - dt * 5); k.flash = Math.max(0, k.flash - dt * 1.6); k.node.position.z = k.z - Math.sin(Math.min(1, k.press) * Math.PI) * .0035; moved = true; }
        for (const k of knobs) if (Math.abs(k.to - k.turn) > .001) { k.turn += (k.to - k.turn) * Math.min(1, dt * 16); k.node.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -k.turn).multiply(k.q); moved = true; }
        if (moved || (!still && ++beat % (gap > 12 ? 2 : 4) === 0)) for (const v of on) v.dirty = true; // at rest the dash redraws 30 times a second
        // Eases the resolution down on devices that can't keep up, and falls back to pictures if even that is hopeless.
        if (busy > 0 && gap < 250 && document.hasFocus()) { busy--; slow = Math.max(0, slow + (gap > 24 ? 1 : -.34)); crawl = gap > 70 ? crawl + 1 : Math.max(0, crawl - 2);
          if (slow > 12 && ratio > 1) { ratio = Math.max(1, ratio * .82); renderer.setPixelRatio(ratio); slow = 0; all(() => {}); } else if (ratio <= 1 && crawl > 60) return this.lite(); }
      }
      let drew = false; for (const v of on) if (v.dirty) { v.draw(); drew = true; } if (drew && loaded) busy = 30;
    },
    // A single picture of the product, for the cards further down the page.
    async snapshot({ pose, mods, dash, w, h, base = [0, 0, 0], scale = 1, type = 'image/webp', quality = .9 }) {
      await loadLayout(dash.layout); const cw = w * scale / ratio, ch = h * scale / ratio;
      if (cw > maxW || ch > maxH) renderer.setSize(Math.max(cw, maxW), Math.max(ch, maxH), false);
      const c = document.createElement('canvas'), v = { W: cw, H: ch, mods, dash, swap: {}, drag: 0, tilt: 0, base, calm: true }; dash.age = 1; render(v, pose(cw, ch), cw, ch, c.getContext('2d')); shown = null; renderer.setSize(maxW, maxH, false); all(() => {});
      return new Promise(r => c.toBlob(r, type, quality));
    },
    bench(v, n = 60) { const gl = renderer.getContext(), px = new Uint8Array(4), t = [], ps = v.pose(v.W, v.H); for (let i = 0; i < n; i++) { const a = performance.now(); render(v, ps, v.W, v.H, v.out); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((a, b) => a - b); return +t[n >> 1].toFixed(2); },
    debug: { keys, knobs, get camera() { return camera; }, get scene() { return scene; }, slots, parts },
  };
}
