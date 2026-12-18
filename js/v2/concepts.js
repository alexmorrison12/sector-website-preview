// Outlines of end modules that are still in development. They are drawn dashed, like the wheelbase outline: not a real part yet.
// Each is a list of line ends, two per line, in millimetres and Blender's axes (x right, y away from the driver, z up).
// They sit on the left end of the left module, where an end cap goes.
const END = -384.3, ZC = 10.8, Q = Math.SQRT1_2;
const HINGE = [END - 6, 0];            // the outer front edge of the mounting plate
const U = [-Q, -Q], B = [-Q, Q];        // along the angled panel (out and towards the driver), and through its thickness
const at = (a, z, d = 0) => [HINGE[0] + U[0] * a + B[0] * d, HINGE[1] + U[1] * a + B[1] * d, z];
const loop = pts => pts.flatMap((p, i) => [p, pts[(i + 1) % pts.length]]);
const path = pts => pts.slice(1).flatMap((p, i) => [pts[i], p]);
const ring = (a, z, r, n = 40, d = 0) => loop(Array.from({ length: n }, (_, i) => at(a + r * Math.cos(i / n * 2 * Math.PI), z + r * Math.sin(i / n * 2 * Math.PI), d)));
const rect = (a0, a1, z0, z1, d = 0) => loop([at(a0, z0, d), at(a1, z0, d), at(a1, z1, d), at(a0, z1, d)]);
const slab = (a0, a1, z0, z1, t) => [...rect(a0, a1, z0, z1), ...rect(a0, a1, z0, z1, t), ...[[a0, z0], [a1, z0], [a1, z1], [a0, z1]].flatMap(([a, z]) => [at(a, z), at(a, z, t)])];
// The plate that slides onto the module's rail, the same footprint as an end cap.
const plate = (() => { const c = x => [[x, 0, -61.7], [x, 42.5, -61.7], [x, 42.5, 83.3], [x, 0, 83.3]], a = c(END), b = c(END - 6); return [...loop(b), ...a.flatMap((p, i) => [p, b[i]])]; })();

const S = 124, R = 54; // fan: a square frame, turned 45 degrees to face the driver
const blades = Array.from({ length: 7 }, (_, i) => path(Array.from({ length: 7 }, (_, k) => { const r = 14 + (R - 18) * k / 6, th = i / 7 * 2 * Math.PI + 1.0 * k / 6; return at(S / 2 + r * Math.cos(th), ZC + r * Math.sin(th)); }))).flat();
const fan = [...plate, ...slab(0, S, ZC - S / 2, ZC + S / 2, 26), ...ring(S / 2, ZC, R), ...ring(S / 2, ZC, 14, 20), ...blades,
  ...[[9, 9], [S - 9, 9], [S - 9, S - 9], [9, S - 9]].flatMap(([a, z]) => ring(a, ZC - S / 2 + z, 3, 10))];

const MW = 168, MH = 62; // mirror: a small wide screen in the same position, showing the road behind
const mirror = [...plate, ...slab(0, MW, ZC - MH / 2, ZC + MH / 2, 12), ...rect(7, MW - 7, ZC - MH / 2 + 7, ZC + MH / 2 - 7),
  ...path([at(7, ZC + 5), at(MW - 7, ZC + 5)]), ...path([at(MW / 2 - 46, ZC - MH / 2 + 7), at(MW / 2 - 5, ZC + 5)]), ...path([at(MW / 2 + 46, ZC - MH / 2 + 7), at(MW / 2 + 5, ZC + 5)])];

export const CONCEPTS = { fan, mirror };
// Dot matrix on the outside face of an end cap: 6 by 21 dots.
export const CAP_DOTS = { x: END - 12.25, cols: 6, rows: 21, y0: 5, z0: -55.2, pitch: 6.6, size: 3.6 };
