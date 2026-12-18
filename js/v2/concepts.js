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
// The housing: the same section as a module (145 mm tall, 42.5 mm deep). It slides on where an end cap goes, turns 45 degrees towards the driver,
// runs for a square face, and ends in a rail of its own, so the end cap finishes it off.
const Z0 = -61.7, Z1 = 83.3, D = 42.5, L = Z1 - Z0;
const M = [HINGE[0] - D * (Math.SQRT2 - 1), D];   // where the two back faces meet
export const HOUSING = { plan: [[END, 0], HINGE, at(L, 0).slice(0, 2), at(L, 0, D).slice(0, 2), M, [END, D]], z: [Z0, Z1] };
const housing = [...[Z0, Z1].flatMap(z => [...loop(HOUSING.plan.map(([x, y]) => [x, y, z])), [...HINGE, z], [...M, z]]), ...HOUSING.plan.flatMap(([x, y]) => [[x, y, Z0], [x, y, Z1]])];
// Where the end cap sits on the end of the housing: turned 45 degrees about its own middle, then moved. CAP_MID is the point the engine turns it around.
const CAP_MID = [-378.4, 21.25], r = [(END - CAP_MID[0]) * Q + CAP_MID[1] * Q, (END - CAP_MID[0]) * Q - CAP_MID[1] * Q], e = at(L, 0);
export const CAP_ON_HOUSING = { turn: Math.PI / 4, move: [e[0] - CAP_MID[0] - r[0], e[1] - CAP_MID[1] - r[1]], out: U };

const C = L / 2, R = 61; // fan: fills the square face
const blades = Array.from({ length: 7 }, (_, i) => path(Array.from({ length: 9 }, (_, k) => { const r = 16 + (R - 20) * k / 8, th = i / 7 * 2 * Math.PI + 1.1 * k / 8; return at(C + r * Math.cos(th), ZC + r * Math.sin(th)); }))).flat();
const fan = [...ring(C, ZC, R, 56), ...ring(C, ZC, R + 4, 56), ...ring(C, ZC, 16, 24), ...blades, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, z]) => ring(C + a * 62, ZC + z * 62, 3, 10))];

const MW = 92, MH = 126, m0 = C - MW / 2, m1 = C + MW / 2, zb = ZC - MH / 2 + 6, zh = ZC + 14; // mirror: an upright screen in the same face, showing the road behind
const mirror = [...rect(m0, m1, ZC - MH / 2, ZC + MH / 2), ...rect(m0 + 6, m1 - 6, zb, ZC + MH / 2 - 6),
  ...path([at(m0 + 6, zh), at(m1 - 6, zh)]), ...path([at(m0 + 10, zb), at(C - 4, zh)]), ...path([at(m1 - 10, zb), at(C + 4, zh)]),
  ...path([at(C, zb + 8), at(C, zb + 24)]), ...path([at(C, zb + 38), at(C, zb + 50)]), ...path([at(C, zb + 60), at(C, zb + 68)])];

export const CONCEPTS = { housing, fan, mirror };
// Dot matrix on the outside face of an end cap: 6 by 21 dots.
export const CAP_DOTS = { x: END - 12.25, cols: 6, rows: 21, y0: 5, z0: -55.2, pitch: 6.6, size: 3.6 };
