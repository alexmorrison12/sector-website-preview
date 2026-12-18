// What the dash shows: a small driving simulation, the screen layouts and the light patterns.
// Screen layouts match the Blender files in 3_Screens, at the real screen size (195.5 x 59.5 mm).
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const LEDS = 15, SW = 1955, SH = 595;
const C = { bg: '#050506', fg: '#f4f4f2', dim: '#7c7f86', good: '#35d07f', bad: '#ff4d4d', shift: '#3d7bff', amber: '#ffab1f' };
// The dash starts in fourth gear, right at the shift point, so the first thing it does is shift.
const START = { gear: 4, rpm: 8540, speed: 197.7, lap: 12, lapT: 45.4, last: 107.392, best: 106.918, delta: -0.184, fuel: 18.4, phase: 'accel', phaseT: 0, ci: 3, cut: 0, t: 0, boost: 1.25 };

export class Drive {
  constructor() {
    this.ratios = [0, 3.1, 2.25, 1.75, 1.42, 1.2, 1.04, 0.92]; this.shiftRpm = 8550; this.maxRpm = 8800;
    this.corners = [{ hold: 6.2, v: 88 }, { hold: 3.8, v: 142 }, { hold: 5.4, v: 72 }, { hold: 7.5, v: 118 }, { hold: 4.2, v: 96 }, { hold: 8.8, v: 64 }];
    Object.assign(this, START);
  }
  rpmFor(v, g) { return clamp(1100 + v * this.ratios[g] * 26.5, 1100, this.maxRpm); }
  step(dt) {
    this.t += dt; this.phaseT += dt; this.lapT += dt; const c = this.corners[this.ci];
    if (this.phase === 'accel') {
      this.speed = Math.min(298, this.speed + [0, 16, 13, 10.5, 8.2, 6.4, 5, 3.8][this.gear] * (this.cut > 0 ? 0.1 : 1) * dt * 1.35);
      if (this.phaseT > c.hold) { this.phase = 'brake'; this.phaseT = 0; }
    } else if (this.phase === 'brake') {
      this.speed = Math.max(c.v, this.speed - 62 * dt); if (this.speed <= c.v + 0.5) { this.phase = 'apex'; this.phaseT = 0; }
    } else if (this.phaseT > 0.9) { this.phase = 'accel'; this.phaseT = 0; this.ci = (this.ci + 1) % this.corners.length; if (!this.ci) { this.lap = this.lap % 24 + 1; this.last = 106.7 + Math.random() * 1.2; this.lapT = 0; this.delta = (Math.random() - 0.6) * 0.3; } }
    this.cut = Math.max(0, this.cut - dt); let r = this.rpmFor(this.speed, this.gear);
    if (this.phase === 'accel' && r >= this.shiftRpm + 60 && this.gear < 7) { this.gear++; this.cut = 0.09; r = this.rpmFor(this.speed, this.gear); }
    if (this.phase !== 'accel' && r < 4300 && this.gear > 1) { this.gear--; r = this.rpmFor(this.speed, this.gear); }
    this.rpm += (r - this.rpm) * Math.min(1, dt * 18); this.fuel = Math.max(0, this.fuel - dt * 0.004); const b = this.phase === 'accel' && !this.cut ? .35 + 1.05 * this.rpm / this.shiftRpm : -.65; this.boost += (b - this.boost) * Math.min(1, dt * 5);
    this.delta += (Math.sin(this.t * 0.37) * 0.002 - 0.0004) * dt * 10;
  }
  // Holds the engine at one speed, for the scroll-driven section.
  hold(rpm, gear, k = 1) { this.gear = gear; this.rpm += (rpm - this.rpm) * k; this.speed = (this.rpm - 1100) / (this.ratios[gear] * 26.5); }
  get bar() { return clamp((this.rpm - 6400) / (this.shiftRpm - 6400), 0, 1); }
}

// ---------- shift lights ----------
// Colors are linear light. Each LED gets [r, g, b]; order counts from the outer edge of the dash to the middle.
const GREEN = [.02, .638, .202], AMBER = [1, .527, .027], RED = [1, .044, .044], BLUE = [.045, .2, 1], CAR = [1, .28, .008], YELLOW = [1, .72, .01], YELLOW_GLOW = [1, .46, .01]; // as ambient light the LED yellow turns green when it dims
const fuelColor = laps => laps < 2 ? RED : laps < 4 ? AMBER : GREEN;
// Delta: time gained on your best lap fills the right side green from the middle out, time lost fills the left side red. Full at half a second.
const DELTA_FULL = .5, deltaSide = d => d >= 0 ? 'right' : 'left', deltaFill = d => clamp(Math.abs(d) / DELTA_FULL, 0, 1);
const pulse = (t, calm) => calm ? 1 : .5 + .5 * Math.sin(t * 6); // about once a second, well under the rate that can trigger seizures
export function lights(side, { drive, t, alert, calm }, out) {
  const bar = drive.bar, lit = bar * LEDS;
  const flash = bar >= .999 && (calm || Math.floor(t * 12) % 2 === 0), warnOff = !calm && bar >= .95 && bar < .999 && Math.floor(t * 8) % 2 === 0;
  for (let i = 0; i < LEDS; i++) {
    const order = side === 'left' ? i : LEDS - 1 - i, x = side === 'left' ? i : i + LEDS; let c, v = 0;
    if (alert) {
      if (alert.mode === 'car') { c = CAR; v = side === 'left' ? .65 + .35 * Math.sin(t * 6) : 0; }
      else if (alert.mode === 'blue') { c = BLUE; v = .3 + .7 * (.5 + .5 * Math.sin(t * 6 - x * .35)); }
      else if (alert.mode === 'yellow') { c = YELLOW; v = .25 + .75 * pulse(t, calm); }
      else if (alert.mode === 'delta') { c = alert.delta >= 0 ? GREEN : RED; v = side === deltaSide(alert.delta) ? clamp(deltaFill(alert.delta) * LEDS - (LEDS - 1 - order), 0, 1) : 0; }
      else { const l = alert.laps; c = fuelColor(l); v = clamp(l / 6 * LEDS * 2 - x, 0, 1); }
    } else if (flash) { c = BLUE; v = 1; } else { c = order < 5 ? GREEN : order < 10 ? AMBER : RED; v = warnOff && order >= 10 ? 0 : clamp(lit - order, 0, 1); if (v > .99) v = 1; }
    for (let k = 0; k < 3; k++) out[i * 3 + k] = c[k] * v;
  }
  return out;
}

// ---------- ambient light ----------
// The strips under the modules and on the end caps. They hold the visitor's color, and join in with the LEDs when there's an alert.
export function ambient(side, { t, alert, calm }, own, out) {
  let c = own, v = 1;
  if (alert) {
    if (alert.mode === 'car') { c = CAR; v = side === 'left' ? .35 + .65 * pulse(t, calm) : 0; }
    else if (alert.mode === 'yellow') { c = YELLOW_GLOW; v = .25 + .75 * pulse(t, calm); }
    else if (alert.mode === 'blue') { c = BLUE; v = .3 + .7 * pulse(t - (side === 'left' ? 0 : .45), calm); }
    else if (alert.mode === 'delta') { c = alert.delta >= 0 ? GREEN : RED; v = side === deltaSide(alert.delta) ? .2 + .8 * deltaFill(alert.delta) : 0; }
    else { c = fuelColor(alert.laps); v = alert.laps < 2 ? .3 + .7 * pulse(t, calm) : 1; }
  }
  for (let k = 0; k < 3; k++) out[k] = c[k] * v;
  return out;
}

// ---------- keys ----------
// When one key needs attention the others go dark and it lights alone: the fuel key flashes when it's time to box, the delta key shows gain or loss.
export function keyCue({ t, alert, calm }) {
  if (alert?.mode === 'fuel' && alert.laps < 2) return { name: 'Fuel full', color: RED, v: calm ? 1 : .15 + .85 * (Math.floor(t * 3.2) % 2) };
  if (alert?.mode === 'delta') return { name: 'Delta', color: alert.delta >= 0 ? GREEN : RED, v: .35 + .65 * deltaFill(alert.delta) };
  return null;
}

// ---------- screen ----------
const FONT = '"Mona Sans", system-ui, sans-serif', f = (w, px) => `${w} ${px}px ${FONT}`;
const track = (c, px) => { if ('letterSpacing' in c) c.letterSpacing = `${px}px`; };
const put = (c, s, x, y, font, color, align = 'left', sp = 0) => { c.font = font; c.fillStyle = color; c.textAlign = align; track(c, sp); c.fillText(s, x + (align === 'right' ? sp : 0), y); track(c, 0); };
const lapTime = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
// Pictures for the two detailed layouts, fetched the first time someone picks one.
const pics = {}, picUrl = name => new URL(`../../assets/v2/screen-${name}.webp`, import.meta.url).href;
export function loadLayout(name) {
  if (name !== 'radio' && name !== 'gauges') return Promise.resolve();
  if (!pics[name]) { const i = new Image(); i.src = picUrl(name); pics[name] = { i, ready: i.decode().then(() => { pics[name].ok = true; }).catch(() => { delete pics[name]; }) }; }
  return pics[name].ready;
}
function art(c, name) { if (!pics[name]?.ok) { loadLayout(name); return false; } c.drawImage(pics[name].i, 0, 0, SW, SH); return true; }
function needle(c, x, deg) { // same needle as the Blender gauges
  c.save(); c.translate(x, 297.5); c.rotate(deg * Math.PI / 180);
  c.save(); c.shadowColor = 'rgba(255,50,30,.75)'; c.shadowBlur = 11 * c.canvas.width / SW;
  const g = c.createLinearGradient(-7, 0, 7, 0); [[0, '#c9170d'], [.46, '#ff4a34'], [.5, '#ffd9cf'], [.54, '#ff4a34'], [1, '#b51008']].forEach(a => g.addColorStop(...a));
  c.beginPath(); c.moveTo(-7, 0); c.lineTo(-2.1, -216); c.quadraticCurveTo(0, -221, 2.1, -216); c.lineTo(7, 0); c.closePath(); c.fillStyle = g; c.fill(); c.restore();
  for (const [r0, r, ...s] of [[30, 52, [0, 'rgba(0,0,0,.9)'], [1, 'rgba(0,0,0,0)']], [32, 40, [0, '#24272c'], [.45, '#a9b0b8'], [1, '#2b2e33']], [2, 34, [0, '#25282d'], [.7, '#0f1114'], [1, '#050607']]]) {
    const h = c.createRadialGradient(0, 0, r0, 0, 0, r); s.forEach(a => h.addColorStop(...a)); c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fillStyle = h; c.fill(); }
  c.restore();
}
const DRAW = {
  race(c, { drive: d, t, calm, accent }) { // same layout as Screen_DDU in Blender
    const L = 76, R = SW - 76, flash = !calm && d.rpm >= d.shiftRpm - 30 && d.gear < 7 && Math.floor(t * 14) % 2 === 0;
    put(c, `LAP ${d.lap}/24`, L, 82, f(600, 40), C.dim, 'left', 4); put(c, 'P3', SW / 2 + 2, 82, f(600, 40), C.dim, 'center', 4); put(c, `${d.fuel.toFixed(1)} L`, R, 82, f(600, 40), C.dim, 'right', 4);
    put(c, String(d.gear), SW / 2, 470, f(700, 418), flash ? C.shift : C.fg, 'center');
    put(c, String(Math.round(d.speed)), L - 8, 284, f(600, 176), C.fg); put(c, 'KM/H', L, 334, f(600, 36), C.dim, 'left', 4);
    put(c, String(Math.round(d.rpm / 10) * 10), L - 2, 440, f(600, 90), C.fg); put(c, 'RPM', L, 486, f(600, 36), C.dim, 'left', 4);
    put(c, `${d.delta <= 0 ? '−' : '+'}${Math.abs(d.delta).toFixed(2)}`, R, 280, f(600, 164), d.delta <= 0 ? C.good : C.bad, 'right'); put(c, 'DELTA', R, 334, f(600, 36), C.dim, 'right', 4);
    put(c, lapTime(d.last), R, 440, f(600, 90), C.fg, 'right'); put(c, 'LAST', R, 486, f(600, 36), C.dim, 'right', 4);
    c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(L, 536, R - L, 7); c.fillStyle = accent; c.fillRect(L, 536, (R - L) * (d.lapT % 108) / 108, 7);
  },
  radio(c, { t }) { // Screen_Radio in Blender: the lit face is a picture, only the level bars move
    if (!art(c, 'radio')) return; const k = SW / 1561, n = 16, bw = 330 / n; c.save(); c.scale(k, k);
    for (let i = 0; i < n; i++) { const v = .5 + .27 * Math.sin(t * 5.1 + i * .9) + .2 * Math.sin(t * 8.3 + i * 2.1), lit = Math.round(clamp(v * (1 - i / n * .35), 0, 1) * 11);
      for (let r = 0; r < lit; r++) { c.globalAlpha = .55 + .45 * r / 11; c.fillStyle = r > 8 ? '#d9feff' : '#27dfe8'; c.fillRect(900 + i * bw, 262 - r * 8.6, bw - 4.5, 6); } }
    c.restore();
  },
  gauges(c, { drive: d }) { // Screen_Gauges in Blender: the dials are a picture, the needles follow the car
    if (!art(c, 'gauges')) return;
    needle(c, 337.5, d.boost >= 0 ? 246 + 68 * d.boost : 246 + 66 * d.boost); needle(c, 977.5, 180 + .9 * clamp(d.speed, 0, 300)); needle(c, 1617.5, 180 + 270 * clamp(d.fuel / 30, 0, 1));
  },
  driver(c, { t, accent, driver }) {
    const text = (driver || '').trim(), m = text.match(/^(.*?)\s*(\d{1,3})$/), name = (m ? m[1] : text) || 'DRIVER', num = m ? m[2] : '';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(num ? 760 : 160, 0); c.lineTo(num ? 620 : 20, SH); c.lineTo(0, SH); c.closePath(); c.fillStyle = accent; c.fill();
    if (num) put(c, num, 345, num.length > 2 ? 400 : 436, f(800, num.length > 2 ? 290 : 380), '#0b0b0c', 'center', -8);
    const x = num ? 830 : 220, room = SW - x - 76; c.font = f(800, 230); const px = Math.min(230, 230 * room / Math.max(1, c.measureText(name).width));
    put(c, name, x, 336, f(800, px), C.fg); c.fillStyle = accent; c.fillRect(x, 396, room * (.35 + .65 * Math.abs(Math.sin(t * .8))), 11); put(c, 'SECTOR', x, 486, f(600, 42), C.dim, 'left', 6);
  },
  clip(c, { t }) { // a looping pixel clip: night road into a low sun
    const P = 20, cols = Math.ceil(SW / P), rows = 30, hz = 15, mid = cols / 2 - .5;
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      const dx = Math.abs(x - mid); let col;
      if (r < hz) { const sun = Math.hypot(x - mid, (r - 10) * 1.05) < 8.5; col = sun && !(r > 8 && r % 2 === 0) ? r < 7 ? '#ffd75a' : r < 11 ? '#ff9a3c' : '#ff4f7a' : r < 5 ? '#150a2e' : r < 10 ? '#2a0f45' : '#48165a'; if (!sun && r < 9 && (x * 7 + r * 13) % 41 === 0) col = Math.sin(t * 3 + x) > 0 ? '#f4e9ff' : '#7a6a9a'; }
      else { const d = (r - hz + 1) / (rows - hz), half = 2 + d * 30, z = Math.floor(5 / d + t * 7); col = dx < half ? dx < .4 + d * .8 && z % 2 ? '#ffe9a8' : '#17151f' : dx < half + 1 + d * 2 ? z % 2 ? '#ff3b4e' : '#f2f2f2' : z % 2 ? '#1d1236' : '#26174a'; }
      c.fillStyle = col; c.fillRect(x * P - .5, r * P - .5, P + 1, P + 1);
    }
  },
};
const ALERT = {
  yellow(c) { c.fillStyle = '#ffd21f'; c.fillRect(0, 0, SW, SH); put(c, 'YELLOW FLAG', SW / 2, 330, f(800, 240), '#14120a', 'center'); put(c, 'Hazard ahead. No passing', SW / 2, 452, f(600, 76), '#14120a', 'center'); },
  blue(c) { c.fillStyle = C.shift; c.fillRect(0, 0, SW, SH); put(c, 'BLUE FLAG', SW / 2, 330, f(800, 240), '#fff', 'center'); put(c, 'Faster car behind', SW / 2, 452, f(600, 76), '#fff', 'center'); },
  fuel(c, { alert: { laps } }) {
    const col = laps < 2 ? C.bad : laps < 4 ? '#ffc02e' : C.good; put(c, 'FUEL', 76, 104, f(600, 56), C.dim, 'left', 6); put(c, laps.toFixed(1), 62, 340, f(800, 260), col); put(c, laps < 2 ? 'Box this lap' : 'laps left', SW - 76, 336, f(600, 108), C.fg, 'right');
    const n = 18, w = (SW - 152) / n; for (let i = 0; i < n; i++) { c.fillStyle = i < laps / 6 * n ? col : 'rgba(255,255,255,.1)'; c.fillRect(76 + i * w, 404, w - 12, 108); }
    put(c, 'E', 76, 564, f(700, 40), C.dim); put(c, 'F', SW - 88, 564, f(700, 40), C.dim, 'right');
  },
  delta(c, { alert: { delta: d } }) { // a bar from the middle: right and green for time gained, left and red for time lost
    const col = d >= 0 ? C.good : C.bad, mid = SW / 2, half = SW / 2 - 76, w = half * deltaFill(d);
    put(c, 'DELTA', 76, 104, f(600, 56), C.dim, 'left', 6); put(c, 'TO BEST LAP', SW - 76, 104, f(600, 56), C.dim, 'right', 6);
    put(c, `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`, mid, 350, f(800, 270), col, 'center');
    c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(76, 404, half * 2, 108); c.fillStyle = col; c.fillRect(d >= 0 ? mid : mid - w, 404, w, 108); c.fillStyle = C.fg; c.fillRect(mid - 4, 388, 8, 140);
    put(c, 'LOST', 76, 564, f(700, 40), C.dim); put(c, 'GAINED', SW - 76, 564, f(700, 40), C.dim, 'right');
  },
  car(c, { t, alert: { k } }) { // top-down radar: the other car draws level on the left
    const me = 760, car = (x, y, col) => { c.fillStyle = '#1b1c20'; for (const [a, b] of [[-76, -118], [52, -118], [-76, 66], [52, 66]]) c.fillRect(x + a, y + b, 24, 56); c.fillStyle = col; c.beginPath(); c.roundRect(x - 56, y - 156, 112, 312, 38); c.fill(); c.fillRect(x - 74, y + 124, 148, 24); c.fillStyle = 'rgba(5,5,6,.75)'; c.beginPath(); c.roundRect(x - 38, y - 56, 76, 104, 20); c.fill(); };
    c.fillStyle = `rgba(255,171,31,${(.16 + .1 * Math.sin(t * 6)).toFixed(3)})`; c.fillRect(0, 0, me - 100, SH); c.fillStyle = 'rgba(255,255,255,.16)'; for (let y = -80; y < SH; y += 120) c.fillRect(me - 103, y + t * 260 % 120, 6, 60);
    car(me, SH / 2, C.fg); car(me - 206, SH / 2 + 330 * (1 - Math.min(1, k * 1.8)), C.amber); put(c, 'CAR', 1080, 284, f(800, 190), C.amber); put(c, 'LEFT', 1080, 460, f(800, 190), C.amber);
  },
};
export function drawScreen(c, s) { // s: { drive, t, layout, driver, accent, alert, calm, night }
  c.save(); c.setTransform(c.canvas.width / SW, 0, 0, c.canvas.height / SH, 0, 0); c.textBaseline = 'alphabetic'; c.fillStyle = C.bg; c.fillRect(0, 0, SW, SH);
  s.alert ? ALERT[s.alert.mode](c, s) : (DRAW[s.layout] || DRAW.race)(c, s);
  if (s.night > .003) { c.globalAlpha = s.night; c.globalCompositeOperation = 'saturation'; c.fillStyle = '#000'; c.fillRect(0, 0, SW, SH); c.globalCompositeOperation = 'multiply'; c.fillStyle = s.accent; c.fillRect(0, 0, SW, SH); } // night mode: everything in one color
  c.restore();
}
