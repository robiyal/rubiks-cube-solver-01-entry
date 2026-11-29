# Rubik's Cube Solver — make.fun rubiks-cube-solver-01-run-20261129

Herbert Kociemba's two-phase algorithm for the 3x3 cube, written fresh from
the published cubejs 1.3.2 design (see NOTICE in LICENSE).

## How it works

- `cube.mjs` — the cube in cubie form (corner/edge permutation + orientation),
  facelet parsing (Kociemba U,R,F,D,L,B order), the 18 moves.
- `twophase.mjs` — the solver. Phase 1 (IDA*) drives the cube into the
  subgroup `<U, D, R2, F2, L2, B2>`; phase 2 solves inside it. Move and
  pruning tables are built at runtime by `initTables()`, so the repo stays
  small. The search keeps looking for shorter solutions until the node
  budget is spent, so each answer is the shortest found within the budget —
  not merely the first. The budget is a **node count, never the clock**, so
  the same input always produces byte-identical output.
- `main.ts` — entrypoint (Node 22). Reads `MAKEFUN_INPUT_DIR` (default
  `/input`), solves each cube with `{ maxLength: 22, nodes: 10_000_000 }`,
  writes `/output/<id>/solution.txt` (moves separated by spaces).

## Practice score (V1)

| | score |
|---|---|
| House baseline two-phase 1.0.0 (first solution ≤22) | 564.967 |
| **This entry (10M nodes/cube)** | **653.831** |

Passed 10/10, all solutions 16–21 moves (≤22). Local wall ~7s for the
whole 10-cube set (grading wall is 60s).

## Grade locally

```sh
KIT=<path to the bounty kit>
MAKEFUN_INPUT_DIR=$KIT/practice/input MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
MAKEFUN_OUTPUT_DIR=/tmp/out MAKEFUN_REFERENCE_DIR=$KIT/practice/reference \
  MAKEFUN_SCORES_DIR=/tmp/scores node $KIT/program/scorer/score.ts
cat /tmp/scores/scores.json
```
