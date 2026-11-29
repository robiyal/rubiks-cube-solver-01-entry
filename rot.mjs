// Whole-cube rotations + cube inversion, for multi-axis / NISS search.
// Pure geometry: each facelet index (0..53, Kociemba order U,R,F,D,L,B) has a
// 3D position p and outward normal n. A rotation matrix M (entries 0/+-1,
// det +1) moves sticker (p,n) to (M.p, M.n). The transformed facelet string
// s''[rho(i)] = pi(s[i]) is a valid Kociemba string (centres stay correct)
// naming the same cube with a different face labelling, so the two-phase
// subgroup axis changes. A move of face g in the new frame is a move of face
// pi^-1(g), same power, in the original frame.

// Facelet geometry, derived from cube.mjs CORNER_FACELET / EDGE_FACELET.
const GEOM = (() => {
  const g = [];
  for (let f = 0; f < 6; f++) {
    for (let n = 1; n <= 9; n++) {
      const r = ((n - 1) / 3) | 0, c = (n - 1) % 3;
      let p, normal;
      if (f === 0) { p = [c - 1, 1, r - 1]; normal = [0, 1, 0]; }        // U
      else if (f === 1) { p = [1, 1 - r, 1 - c]; normal = [1, 0, 0]; }   // R
      else if (f === 2) { p = [c - 1, 1 - r, 1]; normal = [0, 0, 1]; }   // F
      else if (f === 3) { p = [c - 1, -1, 1 - r]; normal = [0, -1, 0]; } // D
      else if (f === 4) { p = [-1, 1 - r, c - 1]; normal = [-1, 0, 0]; } // L
      else { p = [1 - c, 1 - r, -1]; normal = [0, 0, -1]; }              // B
      g.push({ p, n: normal });
    }
  }
  return g;
})();

const FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

function matVec(m, v) {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}
function matMul(a, b) { // (a o b)(v) = a(b(v))
  const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    for (let k = 0; k < 3; k++) out[i][j] += a[i][k] * b[k][j];
  return out;
}
const matKey = (m) => m.flat().join(',');
const matEq = (a, b) => matKey(a) === matKey(b);

// The 24 rotation matrices of the cube, generated from two 90-degree turns.
function allRotations() {
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // A: +90 deg about Y (U axis): +x -> -z, +z -> +x.
  const A = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]];
  // B: +90 deg about X (R axis): +y -> +z, +z -> -y.
  const B = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
  const seen = new Map();
  const queue = [I];
  seen.set(matKey(I), I);
  while (queue.length) {
    const m = queue.shift();
    for (const g of [A, B]) {
      const c = matMul(g, m);
      if (!seen.has(matKey(c))) { seen.set(matKey(c), c); queue.push(c); }
    }
  }
  if (seen.size !== 24) throw new Error(`rotation group has ${seen.size} elements, expected 24`);
  return [...seen.values()];
}

// For a rotation matrix: rho (facelet position permutation) and pi (face
// permutation, as an array face -> face), plus the inverse face map.
function rotationMaps(m) {
  const indexOf = new Map();
  GEOM.forEach((g, i) => indexOf.set(g.p.join(',') + '|' + g.n.join(','), i));
  const rho = new Array(54);
  for (let i = 0; i < 54; i++) {
    const p2 = matVec(m, GEOM[i].p), n2 = matVec(m, GEOM[i].n);
    rho[i] = indexOf.get(p2.join(',') + '|' + n2.join(','));
    if (rho[i] === undefined) throw new Error('rotation maps a sticker off the cube');
  }
  const pi = new Array(6);
  for (let f = 0; f < 6; f++) {
    const n2 = matVec(m, FACE_NORMAL[f]);
    pi[f] = FACE_NORMAL.findIndex((n) => n[0] === n2[0] && n[1] === n2[1] && n[2] === n2[2]);
  }
  const piInv = new Array(6);
  for (let f = 0; f < 6; f++) piInv[pi[f]] = f;
  return { rho, pi, piInv };
}

// All 24 rotations as {rho, pi, piInv, axis} where axis = the UD axis of the
// rotated frame as a face pair key ('UD' | 'RL' | 'FB').
export const ROTATIONS = allRotations().map((m) => {
  const { rho, pi, piInv } = rotationMaps(m);
  const up = pi[0]; // which original face is U in the new frame
  const axis = (up === 0 || up === 3) ? 'UD' : (up === 1 || up === 4) ? 'RL' : 'FB';
  return { rho, pi, piInv, axis, up };
});

// The rotated+relabelled facelet string for rotation r.
export function rotateFacelets(s, r) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[r.rho[i]] = 'URFDLB'[r.pi['URFDLB'.indexOf(s[i])]];
  return out.join('');
}

// Map a move (in the rotated frame) back to the original frame.
export const mapMoveBack = (m, r) => r.piInv[(m / 3) | 0] * 3 + (m % 3);

// The inverse of a cube state (cubie level).
export function invertCube(cube) {
  const inv = cube.clone();
  for (let i = 0; i < 8; i++) {
    inv.cp[cube.cp[i]] = i;
    inv.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[cube.ep[i]] = i;
    inv.eo[cube.ep[i]] = cube.eo[i];
  }
  return inv;
}

// Inverse of a move list: reverse order, each move inverted (power 0<->2, 1 stays).
export const invertMoves = (moves) => moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (m % 3 === 1 ? 1 : 2 - (m % 3)));
