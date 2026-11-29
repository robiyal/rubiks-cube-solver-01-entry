// Entrypoint: solve every cube in the input dir and write one solution.txt
// per instance. Deterministic: every search budget is a node count, never the
// clock, so the same input always gives byte-identical output. Reads only
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR from the env.
//
// V2 solver: the two-phase solver is run six times per cube — once per
// subgroup axis (UD, RL, FB, one rotation each) on the cube itself, and once
// per axis on the inverse cube (NISS: a solution for the inverse, inverted,
// solves the original). The shortest of the six wins. Solving the inverse
// explores a different search tree, and a different axis uses a different
// subgroup, so the six runs find shorter solutions than any single run.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';
import { ROTATIONS, rotateFacelets, mapMoveBack, invertCube, invertMoves } from './rot.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search nodes per run. Six runs per cube (3 axes x {normal, inverse}).
// 5M nodes/run scores ~721k on the practice set in ~18s locally, with 3x+
// headroom against the 60s grading wall.
const NODE_BUDGET = 5_000_000;

// One rotation per subgroup axis.
const AXES = ['UD', 'RL', 'FB'].map((axis) => ROTATIONS.find((r) => r.axis === axis));

function solveCube(cube) {
  let best = null;
  const consider = (moves) => {
    if (moves === null) return;
    if (best === null || moves.length < best.length) best = moves;
  };
  for (const r of AXES) {
    const rc = Cube.fromFacelets(rotateFacelets(cube.toFacelets(), r));
    const { moves } = solve(rc, { maxLength: 22, nodes: NODE_BUDGET });
    if (moves !== null) consider(moves.map((m) => mapMoveBack(m, r)));
    const { moves: mi } = solve(invertCube(rc), { maxLength: 22, nodes: NODE_BUDGET });
    if (mi !== null) consider(invertMoves(mi).map((m) => mapMoveBack(m, r)));
  }
  return best;
}

initTables();
for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let moves = solveCube(cube);
  if (moves === null) {
    // No solution inside the node budgets: fall back to the first solution
    // found. That search stops at the first solution and a valid cube always
    // has one within 22 moves, so the instance is still answered.
    ({ moves } = solve(cube, { maxLength: 22, first: true }));
    if (moves === null) throw new Error(`no solution for ${id}`);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n', 'utf8');
}
