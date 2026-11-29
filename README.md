# Rubik's Cube Solver — make.fun rubiks-cube-solver-01-run-20261129

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/robiyal/rubiks-cube-solver-01-entry/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/robiyal/rubiks-cube-solver-01-entry/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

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
  the same input always produces byte-identical output. V2 adds a third
  pairwise phase-1 pruning table, (flip, twist), so the phase-1 bound is the
  max of three tables instead of two.
- `rot.mjs` — whole-cube rotations (3D facelet geometry) and cube inversion.
  V2 runs the solver six times per cube: once per subgroup axis (UD, RL, FB)
  on the cube, and once per axis on the inverse cube (NISS — a solution for
  the inverse, inverted, solves the original). The shortest of the six wins.
- `main.ts` — entrypoint (Node 22). Reads `MAKEFUN_INPUT_DIR` (default
  `/input`), solves each cube with 6 runs x `{ maxLength: 22, nodes: 5_000_000 }`,
  writes `/output/<id>/solution.txt` (moves separated by spaces).

## Practice score

| | score | avg moves |
|---|---|---|
| House baseline two-phase 1.0.0 (first solution ≤22) | 564.967 | ~21.0 |
| V1 (single axis, 10M nodes/cube) | 653.831 | 19.70 |
| **V2 (3 axes x NISS, 5M nodes/run, flipTwist)** | **721.246** | **18.40** |

Passed 10/10, all solutions 16–20 moves (≤22). Local wall ~18s for the
whole 10-cube set (grading wall is 60s). On two self-drawn 10-cube sets the
same configuration averaged 18.10 and 18.30 moves (scores 742.638 / 742.632),
so the result generalises beyond the practice set.

## Grade locally

```sh
KIT=<path to the bounty kit>
MAKEFUN_INPUT_DIR=$KIT/practice/input MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
MAKEFUN_OUTPUT_DIR=/tmp/out MAKEFUN_REFERENCE_DIR=$KIT/practice/reference \
  MAKEFUN_SCORES_DIR=/tmp/scores node $KIT/program/scorer/score.ts
cat /tmp/scores/scores.json
```
