// Entrypoint: solve every cube in the input dir with the two-phase solver and
// write one solution.txt per instance. Deterministic: the search budget is a
// node count, never the clock, so the same input always gives byte-identical
// output. Reads only MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR from the env.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search nodes spent per cube. 10M nodes scores ~654k on the practice set in
// ~4s locally, with 3x+ headroom against the 60s grading wall.
const NODE_BUDGET = 10_000_000;

initTables();
for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let { moves } = solve(cube, { maxLength: 22, nodes: NODE_BUDGET });
  if (moves === null) {
    // No solution inside the node budget: fall back to the first solution
    // found. That search stops at the first solution and a valid cube always
    // has one within 22 moves, so the instance is still answered.
    ({ moves } = solve(cube, { maxLength: 22, first: true }));
    if (moves === null) throw new Error(`no solution for ${id}`);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n', 'utf8');
}
