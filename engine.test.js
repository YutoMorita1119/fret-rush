import { test } from "node:test";
import assert from "node:assert/strict";
import {
  game,
  hit,
  miss,
  positions,
  instruments,
  tick,
} from "./docs/engine.js";
test("C positions", () =>
  assert.deepEqual(
    [0, 1, 2].map(
      (l) =>
        positions(instruments["6弦ギター"], l).filter((x) => x.valid && !x.n)
          .length,
    ),
    [3, 6, 12],
  ));
test("completion bonus halves only", () => {
  let g = game();
  for (let i = 0; i < 3; i++) {
    hit(g, i, i, i, true, i === 2);
    if (i < 2) miss(g, i);
  }
  assert.equal(g.score, 225);
});
test("fever and overtime", () => {
  let g = game();
  for (let i = 1; i <= 31; i++) hit(g, i, 1, 0, false, true);
  assert.equal(g.fever, 41);
  g.end = 35;
  assert(tick(g, 35));
  hit(g, 36, 1, 0, false, true);
  assert(!tick(g, 41));
});
test("single miss before correct answer at 1.5s", () => {
  let g = game();
  miss(g, 0.5);
  assert.equal(hit(g, 1.5, 1.5, 1, false, true), 75);
});
test("max time after combo", () => {
  let g = game();
  g.end = 179;
  g.combo = 4;
  hit(g, 178, 1, 0, false, true);
  assert.equal(g.end, 180);
});
test("all instruments cover every fret", () => {
  for (const tuning of Object.values(instruments))
    assert.equal(
      positions(tuning, 2).filter((p) => p.valid).length,
      tuning.length * 25,
    );
});

import { fretLayout } from "./docs/layout.js";
test("phone uses full width for active range, including high frets", () => {
  for (const [level, high, from, to] of [
    [0, false, 0, 5],
    [1, false, 0, 12],
    [2, false, 0, 12],
    [2, true, 13, 24],
  ]) {
    const { first, last, edge, fretAt } = fretLayout(600, true, level, high);
    assert.equal(first, from);
    assert.equal(last, to);
    assert.equal(edge(from - 1), 0);
    assert.equal(edge(to), 600);
    for (let f = from; f <= to; f++) {
      assert(edge(f) - edge(f - 1) > 46);
      assert.equal(fretAt(edge(f) - 1), f);
      assert.equal(fretAt(edge(f - 1) + 1), f);
    }
  }
});
test("desktop preserves physical spacing and 24 frets", () => {
  const { first, last, edge, fretAt } = fretLayout(1232, false, 0, false);
  assert.equal(first, 0);
  assert.equal(last, 24);
  assert.equal(edge(0), 32);
  assert.equal(edge(12), 832);
  for (let f = 0; f <= last; f++)
    assert.equal(fretAt((edge(f) + edge(f - 1)) / 2), f);
});
