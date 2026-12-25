export const instruments = {
  "6弦ギター": [40, 45, 50, 55, 59, 64],
  "7弦ギター": [35, 40, 45, 50, 55, 59, 64],
  "8弦ギター": [30, 35, 40, 45, 50, 55, 59, 64],
  "4弦ベース": [28, 33, 38, 43],
  "5弦ベース": [23, 28, 33, 38, 43],
  "6弦ベース": [23, 28, 33, 38, 43, 48],
};
export const names = [
  "C C♯ D D♯ E F F♯ G G♯ A A♯ B",
  "C D♭ D E♭ E F G♭ G A♭ A B♭ B",
].map((s) => s.split(" "));
export function positions(strings, level) {
  return [...strings].reverse().flatMap((open, s) =>
    Array.from({ length: 25 }, (_, f) => {
      const midi = open + f,
        n = midi % 12;
      return {
        s,
        f,
        midi,
        n,
        id: s * 25 + f,
        valid:
          f <= [5, 12, 24][level] && (level !== 0 || names[0][n].length === 1),
      };
    }),
  );
}
export function game() {
  return {
    score: 0,
    combo: 0,
    end: 60,
    fever: 0,
    hits: 0,
    next: 30,
    last: false,
    max: 0,
  };
}
export function finishFever(g, t) {
  if (!g.fever) return;
  g.fever = 0;
  g.next = g.combo + 30;
  if (g.last) {
    g.end = t;
    return;
  }
  g.end = Math.min(
    180,
    g.end + [0, 2, 5, 10, 15][[1, 5, 10, 20].filter((x) => g.hits >= x).length],
  );
}
export function tick(g, t) {
  if (g.end <= t && g.fever > g.end && !g.last) {
    g.last = true;
    g.end = g.fever;
  }
  if (t >= g.end && (!g.fever || g.end <= g.fever)) return false;
  if (g.fever && t >= g.fever) finishFever(g, g.fever);
  return t < g.end;
}
export function miss(g, t) {
  g.combo = 0;
  g.next = 30;
  finishFever(g, t);
}
export function hit(g, t, elapsed, errors, all, done) {
  g.max = Math.max(g.max, ++g.combo);
  const factor = g.fever ? 30 : Math.min(20, 10 + 2 * Math.floor(g.combo / 5));
  const points = all
    ? 5 * factor + (done ? Math.floor(300 / 2 ** errors) : 0)
    : Math.floor(
        ((elapsed <= 1 ? 20 : elapsed <= 2 ? 15 : 10) * factor) / 2 ** errors,
      );
  g.score += points;
  if (!g.last && g.combo % 5 === 0) g.end = Math.min(180, g.end + 5);
  if (g.fever) {
    g.hits++;
    if (!g.last) g.fever = Math.min(t + 10, g.fever + 1);
  } else if (g.combo === g.next) {
    g.fever = t + 10;
    g.hits = 0;
  }
  return points;
}
