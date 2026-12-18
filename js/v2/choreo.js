// The scroll story: where the camera and every part are at each point.
// Units are millimetres in Blender's axes: x right, y away from the driver, z up.

export const ASPECT = 16 / 9;
export const VFOV = 22 * Math.PI / 180;
export const FLOOR = -128;
const DOCK = 54; // a module goes in from the side this much too high, then drops to lock
const clamp = x => Math.max(0, Math.min(1, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Interpolates [p, ...values] rows.
function track(rows, p) {
  if (p <= rows[0][0]) return rows[0].slice(1);
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    if (p <= b[0]) { const t = smooth(a[0], b[0], p); return a.slice(1).map((v, k) => mix(v, b[k + 1], t)); }
  }
  return rows[rows.length - 1].slice(1);
}

//        p    yaw   pitch  dist  target x, y, z   shift x, y (fractions of the frame)
const CAM = [
  [0.00, -0.30, 0.13, 1640,   0, 20,  10,  0.00, 0.12],
  [0.18, -0.58, 0.28, 2020,  10, 60,  10,  0.05, 0.08],
  [0.40, -0.58, 0.28, 2020,  10, 60,  10,  0.05, 0.08],
  [0.52, -0.40, 0.22, 1780,  20, 20,  20,  0.05, 0.08],
  [0.72, -0.40, 0.22, 1700,   0, 20,  10,  0.05, 0.08],
  [0.90, -0.26, 0.15, 1640,   0, 20,  10,  0.04, 0.10],
  [1.00, -0.26, 0.15, 1640,   0, 20,  10,  0.04, 0.10],
];
const WHEELBASE = [[0.02, 0, 0, 0], [0.18, 0, 200, 0], [0.40, 0, 200, 0], [0.50, 0, 0, 0]];
const BOLTS = [[0.02, 0, 0, 0], [0.18, 0, -120, 0], [0.40, 0, -120, 0], [0.47, 0, 0, 0]];
const DISPLAY = [
  [0.02, 0, 0, 0], [0.07, 0, 0, DOCK], [0.18, -150, 0, DOCK], [0.40, -150, 0, DOCK],
  [0.50, -105, 0, DOCK], [0.57, -105, 0, DOCK], [0.63, 0, 0, DOCK], [0.67, 0, 0, 0],
];
const BOX = [
  [0.02, 0, 0, 0], [0.07, 0, 0, DOCK], [0.18, 150, 0, DOCK], [0.40, 150, 0, DOCK],
  [0.50, 105, 0, DOCK], [0.61, 105, 0, DOCK], [0.67, 0, 0, DOCK], [0.71, 0, 0, 0],
  [0.74, 0, 0, 0], [0.77, 0, 0, DOCK], [0.83, 1100, 0, DOCK],
];
const MATRIX = [[0.77, 130, 0, 560], [0.84, 130, 0, DOCK], [0.88, 0, 0, DOCK], [0.92, 0, 0, 0]];
// end caps come off downwards, then out
const CAP = [[0.02, 0, 0, 0], [0.07, 0, 0, 0], [0.10, 0, 0, -DOCK], [0.18, 45, 0, -DOCK], [0.40, 45, 0, -DOCK], [0.46, 0, 0, -DOCK], [0.50, 0, 0, 0]];

export const SWITCH = 0.83; // the right end cap leaves with the control deck and returns on the new module
export function pose(p) {
  const [yaw, pitch, dist, tx, ty, tz, sx, sy] = track(CAM, p);
  const display = track(DISPLAY, p), box = track(BOX, p), matrix = track(MATRIX, p), cap = track(CAP, p);
  const host = p < SWITCH ? box : matrix;
  return {
    cam: { yaw, pitch, dist, target: [tx, ty, tz], shift: [sx, sy] },
    parts: {
      housing: [0, 0, 0], wheelbase: track(WHEELBASE, p), bolts: track(BOLTS, p),
      left: display, right: box, matrix,
      capL: [display[0] - cap[0], display[1], display[2] + cap[2]],
      capR: [host[0] + cap[0], host[1], host[2] + cap[2]],
    },
    visible: { right: p < SWITCH, matrix: p > 0.77 },
    inspect: smooth(0.04, 0.18, p) * (1 - smooth(0.66, 0.8, p)), // extra light while the parts are apart
  };
}

// Camera position and axes for a pose.
export function camera({ yaw, pitch, dist, target }) {
  const f = [-Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch)];
  const r = [Math.cos(yaw), Math.sin(yaw), 0];
  const u = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, r, u, pos: target.map((t, i) => t - f[i] * dist) };
}
// World point to fractions of the 16:9 frame (0..1, y down) plus depth.
export function project(cam, pt) {
  const c = camera(cam), d = pt.map((v, i) => v - c.pos[i]);
  const dot = a => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  const z = dot(c.f), k = 1 / (2 * Math.tan(VFOV / 2) * z);
  return { x: 0.5 + dot(c.r) * k / ASPECT + cam.shift[0], y: 0.5 - dot(c.u) * k - cam.shift[1], z };
}
// Where the 16:9 frame sits inside the visible stage.
export function frameRect(w, h) {
  if (w / h >= 0.95) { const s = Math.max(w / ASPECT, h); return { x: (w - s * ASPECT) / 2, y: (h - s) / 2, w: s * ASPECT, h: s }; }
  const fw = w * 1.17; // phones: the product stays inside the screen, higher up
  return { x: (w - fw) / 2 - w * 0.005, y: h * 0.36 - fw / ASPECT / 2, w: fw, h: fw / ASPECT };
}

export const ANCHORS = {
  wheelbase: ['wheelbase', [-20, 175, 72]], bolts: ['bolts', [57, 34, -50]], base: ['housing', [62, 0, 80]],
  rail: ['housing', [-92, 21, 55]], pins: ['housing', [-96, 21, -42]],
};
