// Drawing and hit testing share the same fret boundaries.
export function fretLayout(length, compact, level, high) {
  const first = compact && level === 2 && high ? 13 : 0;
  const last = compact ? [5, 12, high ? 24 : 12][level] : 24;
  const slots = last - first + 1;
  const edge = compact
    ? (f) => (length * (f - first + 1)) / slots
    : (f) => (f < 0 ? 0 : 32 + ((length - 32) * (1 - 2 ** (-f / 12))) / 0.75);
  function fretAt(distance) {
    for (let f = first; f < last; f++) if (distance <= edge(f)) return f;
    return last;
  }
  return { first, last, edge, fretAt };
}
