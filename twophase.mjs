// Herbert Kociemba's two-phase algorithm for the 3x3 cube, written from the
// published cubejs 1.3.2 design (coordinates, move tables, pruning tables and
// the two IDA* searches). Phase 1 drives the cube into the subgroup
// <U, D, R2, F2, L2, B2> (all edges oriented, corners oriented, slice edges
// in the slice); phase 2 solves inside it. The search keeps looking for
// shorter solutions until the node budget is spent, so the answer is the
// shortest found, not merely the first. Node counts — never the clock —
// decide when to stop, so the same input always gives the same output.
//
// V2 adds a third pairwise phase-1 pruning table, (flip, twist), on top of
// the two slice tables: the phase-1 bound is the max of all three, which
// prunes the phase-1 tree harder and leaves more of the node budget for
// finding shorter solutions.
//
//   initTables()                                   build all tables once
//   solve(cube, {maxLength, nodes, first})         {moves, nodes}
//
// Moves are numbers m = face*3 + power (face 0..5 = U,R,F,D,L,B; power
// 0 quarter clockwise, 1 half, 2 counter-clockwise quarter), as in cube.mjs.

import { BASIC, Cube } from './cube.mjs';

// ------------------------------------------------------------------ helpers

// Binomial coefficient, with C(n,k) = 0 for n < k.
function binom(n, k) {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
}
const fact = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };

// Rotate a[ l .. r ] one step left / right.
function rotL(a, l, r) { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; }
function rotR(a, l, r) { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; }

// ------------------------------------------------------------------ coordinates

// A permutation coordinate: the positions of cubies `start..end` (corners or
// edges) ranked as (combination of which slots they occupy) * (maxOur+1)!
// + (Lehmer code of their order). `fromEnd` scans the slots from the far end,
// which is how the FRtoBR coordinate is defined.
function permCoord(corners, start, end, fromEnd = false) {
  const nOur = end - start;                 // cubies tracked, minus one
  const nFact = fact(nOur + 1);             // permutations of the tracked set
  const nAll = corners ? 7 : 11;            // last slot index
  const key = corners ? 'cp' : 'ep';
  return {
    read(cube) {
      const perm = cube[key];
      const ours = new Array(nOur + 1).fill(-1);
      let combo = 0, lehmer = 0, seen = 0;
      if (fromEnd) {
        for (let j = nAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            combo += binom(nAll - j, seen + 1);
            ours[nOur - seen] = perm[j];
            seen++;
          }
        }
      } else {
        for (let j = 0; j <= nAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            combo += binom(j, seen + 1);
            ours[seen] = perm[j];
            seen++;
          }
        }
      }
      for (let j = nOur; j >= 0; j--) {
        let k = 0;
        while (ours[j] !== start + j) { rotL(ours, 0, j); k++; }
        lehmer = (j + 1) * lehmer + k;
      }
      return combo * nFact + lehmer;
    },
    write(cube, index) {
      const ours = [];
      for (let i = 0; i <= nOur; i++) ours[i] = i + start;
      let b = index % nFact;
      let a = (index / nFact) | 0;
      const perm = cube[key];
      for (let i = 0; i <= nAll; i++) perm[i] = -1;
      for (let j = 1; j <= nOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) { rotR(ours, 0, j); k--; }
      }
      let x = nOur;
      if (fromEnd) {
        for (let j = 0; j <= nAll; j++) {
          const c = binom(nAll - j, x + 1);
          if (a - c >= 0) { perm[j] = ours[nOur - x]; a -= c; x--; }
        }
      } else {
        for (let j = nAll; j >= 0; j--) {
          const c = binom(j, x + 1);
          if (a - c >= 0) { perm[j] = ours[x]; a -= c; x--; }
        }
      }
      return cube;
    },
  };
}

// Corner twist: base-3 digits co[0..6]; co[7] follows from the twist sum.
const twistCoord = {
  read(cube) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  write(cube, v) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) { const o = v % 3; v = (v / 3) | 0; cube.co[i] = o; parity += o; }
    cube.co[7] = (3 - (parity % 3)) % 3;
    return cube;
  },
};
// Edge flip: base-2 digits eo[0..10]; eo[11] follows from the flip sum.
const flipCoord = {
  read(cube) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  write(cube, v) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) { const o = v % 2; v = (v / 2) | 0; cube.eo[i] = o; parity += o; }
    cube.eo[11] = (2 - (parity % 2)) % 2;
    return cube;
  },
};

const COORD = {
  twist: twistCoord,
  flip: flipCoord,
  URFtoDLF: permCoord(true, 0, 5),
  URtoUL: permCoord(false, 0, 2),
  UBtoDF: permCoord(false, 3, 5),
  URtoDF: permCoord(false, 0, 5),
  FRtoBR: permCoord(false, 8, 11, true),
};

// Parity of the corner permutation (0 even, 1 odd).
function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}

// ------------------------------------------------------------------ table sizes

const N_TWIST = 2187;      // 3^7
const N_FLIP = 2048;       // 2^11
const N_FRtoBR = 11880;    // C(12,4) * 4!
const N_SLICE1 = 495;      // C(12,4)
const N_SLICE2 = 24;       // 4!
const N_URFtoDLF = 20160;  // P(8,6)
const N_URtoDF = 20160;    // P(12,6)
const N_URtoUL = 1320;     // P(12,3)
const N_UBtoDF = 1320;
const N_PARITY = 2;
const N_FLIPTWIST = N_FLIP * N_TWIST; // 2048 * 2187 = 4,478,976

// New parity after move m: quarter turns flip it, half turns do not.
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move of face `last` (0..5, 6 = none yet): never the
// same face twice running, and opposite faces only in the order U D, R L, F B,
// so each pair of opposite turns is tried once.
function allowedAfter(last, moves) {
  const out = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
  }
  return Int8Array.from(out);
}
const ALL_MOVES = Array.from({ length: 18 }, (_, m) => m);
const NEXT1 = Array.from({ length: 7 }, (_, last) => allowedAfter(last, ALL_MOVES));
const NEXT2 = Array.from({ length: 7 }, (_, last) => allowedAfter(last, MOVES2));

const T = {};

// ------------------------------------------------------------------ table builders

// Move table for one coordinate: table[i*18 + m] = coordinate after move m.
function buildMoveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].write(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].read(cube);
      }
      cube[apply](BASIC[j]); // fourth turn restores the start
    }
  }
  return table;
}

// Pruning table by breadth-first search: table[i] = fewest moves to 0.
function buildPruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = [0];
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) {
        table[j] = table[i] + 1;
        queue.push(j);
      }
    }
  }
  return table;
}

// Build every table once. Takes about a second; the repo stays small because
// no table is stored in it.
export function initTables() {
  if (T.ready) return;
  T.twist = buildMoveTable(true, 'twist', N_TWIST);
  T.flip = buildMoveTable(false, 'flip', N_FLIP);
  T.FRtoBR = buildMoveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = buildMoveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = buildMoveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = buildMoveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = buildMoveTable(false, 'UBtoDF', N_UBtoDF);

  // Merge the two 3-edge coordinates into the 6-edge URtoDF coordinate.
  T.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.write(a, x);
      COORD.UBtoDF.write(b, y);
      let clash = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { clash = true; break; }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = clash ? -1 : COORD.URtoDF.read(b);
    }
  }

  // Phase-1 distance: slice (which edges sit in the slice) combined with
  // twist / flip. The slice part of a FRtoBR move is read off the table entry
  // for slice*24 (slice-2 part zero) divided by 24.
  T.sliceTwist = buildPruningTable(N_SLICE1 * N_TWIST, ALL_MOVES, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = buildPruningTable(N_SLICE1 * N_FLIP, ALL_MOVES, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  // Joint (flip, twist) distance: the third pairwise phase-1 heuristic.
  // Built with an inline BFS (no closure per edge) because it is 4.48M states.
  // No clock is read here: the BFS order is fixed, so the table is identical
  // on every run.
  {
    T.flipTwist = new Uint8Array(N_FLIPTWIST).fill(255);
    T.flipTwist[0] = 0;
    const q = [0];
    for (let head = 0; head < q.length; head++) {
      const i = q[head];
      const f = (i / N_TWIST) | 0, t = i % N_TWIST;
      const d = T.flipTwist[i] + 1;
      const fb = f * 18, tb = t * 18;
      for (let m = 0; m < 18; m++) {
        const j = T.flip[fb + m] * N_TWIST + T.twist[tb + m];
        if (T.flipTwist[j] === 255) { T.flipTwist[j] = d; q.push(j); }
      }
    }
  }
  // Phase-2 distances: slice-2 (order of the slice edges) combined with the
  // corner / edge permutation coordinates and the parity. Inside the subgroup
  // the FRtoBR coordinate equals its slice-2 part, so the FRtoBR move table
  // is indexed directly by the 0..23 value.
  T.sliceURFtoDLFParity = buildPruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = buildPruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.ready = true;
}

// ------------------------------------------------------------------ the search

// The shortest solution of `cube` the search finds within maxLength moves and
// `nodes` search nodes. With `first` it stops at its first solution (as
// cubejs's solve does); otherwise it goes on for shorter ones until the node
// budget is spent. {moves, nodes}; moves is null when none fits maxLength.
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  initTables();
  const flip0 = COORD.flip.read(cube);
  const twist0 = COORD.twist.read(cube);
  const frtobr0 = COORD.FRtoBR.read(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.read(cube);
  const urtoul0 = COORD.URtoUL.read(cube);
  const ubtodf0 = COORD.UBtoDF.read(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  // Lower bounds on the moves still needed, from the pruning tables.
  // The phase-1 bound is the max of the three pairwise tables.
  const dist1 = (flip, twist, slice) =>
    Math.max(T.sliceFlip[N_SLICE1 * flip + slice], T.sliceTwist[N_SLICE1 * twist + slice], T.flipTwist[flip * N_TWIST + twist]);
  const dist2 = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(
      T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
      T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
    );

  // Phase 2: IDA* inside the subgroup, from `depth`, `togo` moves left.
  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1,
        T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m],
        T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // Try phase 2 after a phase-1 prefix of length d1, for every phase-2 length
  // that could still beat the best solution so far.
  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  // Phase 1: iterative deepening to the subgroup. A prefix ending in a
  // phase-2 move is skipped: that solution is also reached with a shorter
  // phase-1 prefix, so trying it here would only duplicate work.
  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1,
        T.flip[flip * 18 + m], T.twist[twist * 18 + m],
        (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}
