import { fretLayout } from "./layout.js";
import {
  instruments,
  names,
  positions,
  game,
  tick,
  hit,
  miss,
} from "./engine.js";
const $ = (id) => document.getElementById(id),
  inst = $("inst"),
  mode = $("mode"),
  level = $("level"),
  board = $("board"),
  panel = $("panel");
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const storeKey = "rush-v1",
  read = () => JSON.parse(localStorage.getItem(storeKey) || '{"history":[]}');
let data = read(),
  save = () => localStorage.setItem(storeKey, JSON.stringify(data));
for (const k in instruments) inst.add(new Option(k, k));
const config = [inst, mode, level];
config.forEach((el, i) => {
  el.selectedIndex = data.options?.[i] || 0;
  el.onchange = () => {
    if (i === 0) data.custom = null;
    data.options = config.map((x) => x.selectedIndex);
    save();
    reset();
  };
});
let g,
  cells,
  q,
  phase,
  bag,
  key,
  origin,
  now,
  paused,
  frame,
  ctx,
  focusId,
  layout,
  highRange,
  vertical,
  results,
  feedback;
const clock = () => (performance.now() - origin) / 1000;
const best = () =>
  data.history
    .filter((x) => x.key === key)
    .reduce((v, x) => Math.max(v, x.score), 0);
const xp = () => data.history.reduce((v, x) => v + x.xp, 0);
function sound(midi) {
  if (data.mute || !window.AudioContext) return;
  ctx ??= new AudioContext();
  ctx.resume();
  const t = ctx.currentTime,
    f = 440 * 2 ** ((midi - 69) / 12);
  for (const [i, amp] of [0.25, 0.085, 0.042, 0.022].entries()) {
    const a = ctx.createOscillator(),
      v = ctx.createGain();
    a.frequency.value = f * (i + 1);
    v.gain.setValueAtTime(amp, t);
    v.gain.exponentialRampToValueAtTime(0.0001, t + 1.8 / (1 + i));
    a.connect(v).connect(ctx.destination);
    a.start();
    a.stop(t + 2);
  }
}
function reset() {
  cancelAnimationFrame(frame);
  phase = "ready";
  highRange = false;
  document.querySelector('meta[name="theme-color"]').content = "#f4f0e6";
  now = 0;
  g = game();
  bag = [];
  results = [];
  feedback = "";
  q = null;
  const tuning = data.custom || instruments[inst.value];
  key = JSON.stringify([tuning, mode.selectedIndex, level.selectedIndex]);
  cells = positions(tuning, level.selectedIndex);
  $("tuning").textContent = data.custom ? "カスタム" : "スタンダード";
  $("best").textContent = "BEST  " + best().toLocaleString();
  $("xp").textContent = "TOTAL  " + xp() + " XP";
  $("audio").textContent = data.mute ? "音 OFF" : "音 ON";
  $("setup").hidden = false;
  $("play").hidden = true;
  $("description").textContent = [
    "音名をタップ。左フリックで♭、右で♯。",
    "指定された音を指板から1つ探します。",
    "指定された音を範囲内ですべて探します。",
    "指定された弦から音を1つ探します。",
    "4種類を出題。音名は左フリックで♭、右で♯。",
  ][mode.selectedIndex];
  $("skip").disabled = true;
  for (const el of [...config, $("settings"), $("stats")]) el.disabled = false;
  hud();
}
function noteButton(name, pitch) {
  const button = document.createElement("button");
  button.textContent = name;
  button.setAttribute("aria-label", name + "、左でフラット、右でシャープ");
  let drag;
  function offset(e) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) return null;
    return Math.abs(dx) < 16 ? 0 : Math.sign(dx);
  }
  function clear() {
    drag = null;
    button.textContent = name;
    delete button.dataset.preview;
  }
  function submit(delta) {
    if (delta !== null && phase === "run") answer((pitch + delta + 12) % 12);
  }
  button.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || phase !== "run") return;
    button.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  button.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const d = offset(e);
    const preview = d === null ? "取消" : name + ["♭", "", "♯"][d + 1];
    button.textContent = preview;
    button.dataset.preview = preview;
  };
  button.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const delta = offset(e);
    clear();
    submit(delta);
  };
  button.onlostpointercapture = button.onpointercancel = clear;
  button.oncontextmenu = (e) => e.preventDefault();
  // Keyboard and assistive clicks have no pointer sequence.
  button.onclick = (e) => {
    if (e.detail === 0) submit(0);
  };
  button.onkeydown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    if (!e.repeat) submit(e.key === "ArrowLeft" ? -1 : 1);
  };
  return button;
}

function next() {
  let type = mode.selectedIndex;
  if (type === 4) {
    if (!bag.length) bag = [0, 1, 2, 3];
    type = bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
  }
  const valid = cells.filter((p) => p.valid);
  const token = (p) => (type === 0 ? p.id : type === 3 ? p.s * 12 + p.n : p.n);
  const pool = [...new Map(valid.map((p) => [token(p), p])).values()];
  const target = pick(
    pool.filter(
      (p) =>
        pool.length === 1 || q?.type !== type || token(p) !== token(q.target),
    ),
  );
  const correct = valid.filter(
    (p) => p.n === target.n && (type !== 3 || p.s === target.s),
  );
  q = {
    type,
    target,
    correct,
    found: new Set(),
    errors: 0,
    start: now,
    labels: pick(names),
  };
  focusId = null;
  $("answers").replaceChildren();
  if (!type) {
    for (const n of [0, 2, 4, 5, 7, 9, 11])
      $("answers").append(noteButton(names[0][n], n));
  }
  promptText();
  draw();
}
function promptText() {
  const { type, target: p, labels, correct, found } = q,
    n = labels[p.n];
  $("question").textContent = [
    "この音は？",
    n + " を探す",
    n + "　残り " + (correct.length - found.size),
    p.s + 1 + "弦の " + n + " を探す",
  ][type];
  $("hint").textContent = feedback;
}
function compactScreen() {
  return Math.min(innerWidth, innerHeight) <= 600 || innerWidth <= 760;
}
function setRange(high) {
  if (phase !== "run") return;
  highRange = high;
  focusId = null;
  promptText();
  draw();
}
$("low").onclick = () => setRange(false);
$("high").onclick = () => setRange(true);

function draw() {
  if (!q || $("play").hidden) return;
  vertical = data.dir === 2 || (!data.dir && innerWidth < innerHeight);
  const compact = compactScreen();
  const high = q.type ? highRange : q.target.f >= 13;
  const split = compact && level.selectedIndex === 2 && q.type !== 0;
  $("range").hidden = !split;
  if (split) {
    for (const [index, button] of [$("low"), $("high")].entries()) {
      const selected = Boolean(index) === high;
      button.setAttribute("aria-pressed", String(selected));
      button.disabled = phase === "reveal";
      const remaining = q.correct.filter(
        (p) => Number(p.f >= 13) === index && !q.found.has(p.id),
      ).length;
      const title = index ? "13–24F" : "0–12F";
      button.textContent = q.type === 2 ? title + "　残り " + remaining : title;
    }
  }
  const count = cells.length / 25;
  const w = board.clientWidth,
    h = board.clientHeight;
  const L = (vertical ? h : w) - 38;
  const width = vertical ? w - 48 : h - 32;
  if (L <= 32 || width <= 0) return;
  const unit = width / count;
  layout = fretLayout(
    L,
    compact && !(split && phase === "reveal"),
    level.selectedIndex,
    high,
  );
  const { first, last, edge } = layout;
  const xy = (a, b) =>
    vertical ? [data.left ? width - b : b, a] : [data.left ? L - a : a, b];
  const pt = (a, b) => xy(a, b).join(" ");
  const line = (a, b, c, d, color, size) =>
    '<path d="M' +
    pt(a, b) +
    " L" +
    pt(c, d) +
    '" stroke="' +
    color +
    '" stroke-width="' +
    size +
    '"/>';
  const dot = (a, b, r, color) =>
    '<circle transform="translate(' +
    pt(a, b) +
    ')" r="' +
    r +
    '" fill="' +
    color +
    '"/>';
  const txt = (a, b, t, col, size = 11) =>
    '<text transform="translate(' +
    pt(a, b) +
    ')" text-anchor="middle" dominant-baseline="central" fill="' +
    col +
    '" font-size="' +
    size +
    '" font-family="monospace">' +
    t +
    "</text>";
  let s =
    '<defs><linearGradient id="wood" x2="0" y2="1"><stop stop-color="#47332d"/><stop offset=".45" stop-color="#281f21"/><stop offset="1" stop-color="#392a26"/></linearGradient></defs><rect width="' +
    (vertical ? width : L) +
    '" height="' +
    (vertical ? L : width) +
    '" rx="6" fill="url(#wood)"/>';
  for (let i = 0; i < width; i += 2)
    s += line(0, i, L, i + Math.sin(i) * 2, i % 3 ? "#ffffff08" : "#0002", 1);
  for (let f = first; f <= last; f++) {
    const a = (edge(f - 1) + edge(f)) / 2;
    s += line(
      edge(f),
      0,
      edge(f),
      width,
      f ? "#a59d91" : "#f4dfbc",
      f ? 1.6 : 5,
    );
    if ([3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(f)) {
      for (const y of f % 12 ? [0.5] : [0.24, 0.76])
        s += dot(a, width * y, Math.min(6, L / 94), "#e9e4d59a");
      s += txt(
        a,
        width + 14,
        f,
        "#e5dfcf",
        compact ? 14 : Math.min(12, L / 34),
      );
    } else if (compact && (f === first || f === last)) {
      s += txt(a, width + 14, f, "#e5dfcf", 14);
    }
  }
  const stringAt = (i) => unit * (vertical ? count - i - 0.5 : i + 0.5);
  for (let i = 0; i < count; i++) {
    const b = stringAt(i);
    s +=
      line(0, b + 2, L, b + 2, "#0007", 2 + i * 0.4) +
      line(0, b, L, b, "#d3c8b7", 1 + i * 0.42) +
      line(0, b, L, b, "#fff9", 0.6);
  }
  if (!compact && level.selectedIndex < 2) {
    const e = edge([5, 12][level.selectedIndex]);
    s += line((L + e) / 2, 0, (L + e) / 2, width, "#030a13a8", L - e);
  }
  for (const p of cells) {
    if (p.f < first || p.f > last) continue;
    const a = (edge(p.f - 1) + edge(p.f)) / 2,
      b = stringAt(p.s),
      target = !q.type && p === q.target,
      found = q.found.has(p.id),
      hover = focusId === p.id;
    if (target || found || hover) {
      const r = Math.min(
        compact ? 17 : 11,
        unit * 0.4,
        Math.max(4, (edge(p.f) - edge(p.f - 1)) * 0.42),
      );
      const color = hover ? "#fff" : found ? "#77ff97" : "#34ffdf";
      s +=
        dot(a, b, r + 6, color + "33") +
        dot(a, b, r, color) +
        dot(a, b, r * 0.38, "#07242c");
    }
  }
  board.innerHTML =
    '<svg viewBox="-14 -6 ' +
    w +
    " " +
    h +
    '" xmlns="http://www.w3.org/2000/svg">' +
    s +
    "</svg>";
}
function hud() {
  $("time").textContent = Math.max(0, g.end - now).toFixed(1);
  $("score").textContent = g.score.toLocaleString();
  $("combo").textContent = g.combo;
  $("mult").textContent = g.fever
    ? " FEVER ×3　" + Math.ceil(g.fever - now) + "s"
    : "";
}
function update() {
  now = clock();
  if (!tick(g, now)) {
    end();
    return false;
  }
  hud();
  return true;
}
function loop() {
  if (phase === "run" && update()) frame = requestAnimationFrame(loop);
}
function start() {
  if (phase !== "ready") return;
  phase = "run";
  origin = performance.now();
  $("skip").disabled = false;
  document.querySelector('meta[name="theme-color"]').content = "#141715";
  $("setup").hidden = true;
  $("play").hidden = false;
  next();
  $("pause").focus({ preventScroll: true });
  for (const el of [...config, $("settings"), $("stats")]) el.disabled = true;
  promptText();
  loop();
}
function answer(n, p, skip = false) {
  if (phase !== "run" || !update()) return;
  if (!skip) sound((p || q.target).midi);
  if (p && (q.found.has(p.id) || p.f > [5, 12, 24][level.selectedIndex])) {
    feedback = q.found.has(p.id) ? "発見済み" : "出題範囲外";
    promptText();
    draw();
    return;
  }
  const elapsed = now - q.start,
    all = q.type === 2;
  if (!skip && n === q.target.n && (q.type !== 3 || p.s === q.target.s)) {
    if (p) q.found.add(p.id);
    const done = !all || q.found.size === q.correct.length;
    const points = hit(g, now, elapsed, q.errors, all, done);
    feedback =
      (g.fever ? "FEVER! " : elapsed <= 1 ? "PERFECT! " : "GOOD! ") +
      "+" +
      points;
    if (data.vibrate !== false) navigator.vibrate?.(g.combo % 5 ? 12 : 38);
    if (done) {
      results.push({ ok: !q.errors, time: elapsed });
      next();
    } else {
      if (
        compactScreen() &&
        level.selectedIndex === 2 &&
        !q.correct.some((x) => !q.found.has(x.id) && x.f >= 13 === highRange)
      )
        highRange = !highRange;
      promptText();
      draw();
    }
  } else {
    q.errors++;
    miss(g, now);
    feedback = skip ? "正解　" + q.labels[q.target.n] : "ミス！ もう一度";
    if (data.vibrate !== false) navigator.vibrate?.([18, 40, 18]);
    if (skip) {
      results.push({ ok: false, time: null });
      q.correct
        .filter((x) => q.type !== 3 || x.s === q.target.s)
        .forEach((x) => q.found.add(x.id));
      phase = "reveal";
      $("skip").disabled = true;
      const current = q;
      setTimeout(() => {
        if (q === current && phase === "reveal") {
          phase = "run";
          $("skip").disabled = false;
          if (update()) {
            feedback = "";
            next();
            loop();
          }
        }
      }, 1500);
    }
    promptText();
    draw();
  }
  hud();
  $("hint").classList.remove("pop");
  void $("hint").offsetWidth;
  $("hint").classList.add("pop");
  if (g.last && !g.fever) end();
}
function show(html, close = "閉じる") {
  $("body").innerHTML = html;
  $("close").textContent = close;
  panel.showModal();
}
function end() {
  phase = "over";
  cancelAnimationFrame(frame);
  const score = g.score,
    ok = results.filter((x) => x.ok).length,
    old = best();
  const rank =
    score >= 35000 && results.every((r) => r.ok) && !q.errors
      ? "GOD"
      : ["D", "C", "B", "A", "S", "SS", "SSS"][
          [1000, 2500, 5000, 10000, 20000, 35000].filter((x) => score >= x)
            .length
        ];
  const entry = {
    key,
    score,
    max: g.max,
    count: results.length,
    ok,
    xp: 10 + results.length * 2,
    date: Date.now(),
  };
  data.history.push(entry);
  save();
  show(
    "<label>" +
      (score > old ? "NEW BEST" : "RESULT") +
      "</label><h1>" +
      rank +
      "　" +
      score +
      " pt</h1><p>初回正解 " +
      ok +
      " / " +
      entry.count +
      " 問　最大 " +
      g.max +
      " コンボ</p><p>+" +
      entry.xp +
      ' XP</p><button id="retry">もう一度</button>',
    "選択画面へ",
  );
  $("retry").onclick = () => {
    panel.close();
    reset();
    start();
  };
}
function pause() {
  paused = clock();
  phase = "pause";
  cancelAnimationFrame(frame);
  show(
    '<h2>一時停止</h2><button id="quit">終了して選択画面へ</button>',
    "再開",
  );
  $("quit").onclick = () => {
    phase = "over";
    panel.close();
  };
}
panel.onclose = () => {
  if (phase === "pause") {
    phase = "run";
    origin = performance.now() - paused * 1000;
    loop();
  } else if (phase === "over") reset();
};
$("close").onclick = () => panel.close();
$("start").onclick = () => start();
$("pause").onclick = () => phase === "run" && pause();
$("skip").onclick = () => answer(null, null, true);
document.onvisibilitychange = () => {
  if (document.hidden && phase === "run") pause();
};
$("audio").onclick = () => {
  data.mute = !data.mute;
  save();
  $("audio").textContent = data.mute ? "音 OFF" : "音 ON";
  sound(57);
};
$("settings").onclick = () => {
  show(
    '<h2>設定</h2>指板の向き <select id="dir"><option>自動</option><option>横</option><option>縦</option></select><p><label><input style="width:auto" type="checkbox" id="left">左利き用</label></p><p>チューニング（低音弦から）</p><select id="preset"><option>標準</option><option>半音下げ</option><option>全音下げ</option><option>最低弦のみ全音下げ</option><option>カスタム</option></select><input id="notes" aria-label="開放音"><p id="err">例　E2 A2 D3 G3 B3 E4</p><button id="apply">適用</button>',
  );
  $("dir").selectedIndex = data.dir || 0;
  $("left").checked = !!data.left;
  const standard = instruments[inst.value];
  const fill = (t) =>
    ($("notes").value = t
      .map((x) => names[0][x % 12] + (Math.floor(x / 12) - 1))
      .join(" "));
  fill(data.custom || standard);
  $("preset").selectedIndex = data.custom ? 4 : 0;
  $("notes").oninput = () => ($("preset").selectedIndex = 4);
  $("preset").onchange = () => {
    let k = $("preset").selectedIndex;
    if (k < 4) fill(standard.map((x, i) => x - (k === 3 ? (i ? 0 : 2) : k)));
  };
  $("apply").onclick = () => {
    const notes = $("notes")
      .value.trim()
      .split(/\s+/)
      .map((s) => {
        const m = s.match(/^([a-gA-G])([#♯b♭]?)(-?\d)$/);
        if (!m) return NaN;
        return (
          names[0].indexOf(m[1].toUpperCase()) +
          (Number(m[3]) + 1) * 12 +
          (!m[2] ? 0 : /[#♯]/.test(m[2]) ? 1 : -1)
        );
      });
    if (
      notes.length !== standard.length ||
      notes.some((x) => !(x >= 0 && x <= 103))
    ) {
      $("err").textContent = "各弦の音名とオクターブを確認してください";
      return;
    }
    data.custom = $("preset").selectedIndex ? notes : null;
    data.dir = $("dir").selectedIndex;
    data.left = $("left").checked;
    save();
    panel.close();
    reset();
  };
};
$("stats").onclick = () => {
  show(
    "<h2>プレイ記録</h2><strong>合計 " +
      xp() +
      " XP</strong><p>現在の条件での直近10回</p>" +
      (data.history
        .filter((x) => x.key === key)
        .slice(-10)
        .reverse()
        .map(
          (x) =>
            "<p>" +
            new Date(x.date).toLocaleDateString() +
            "　" +
            x.score +
            " pt　正解 " +
            x.ok +
            "/" +
            x.count +
            "　" +
            x.max +
            " combo</p>",
        )
        .join("") || "<p>まだ記録がありません</p>") +
      '<button id="backup">JSONを書き出す</button>',
  );
  $("backup").onclick = () => {
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
    );
    a.download = "fret-rush.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
};
function pointer(e) {
  if (!q.type || !["ready", "run"].includes(phase)) return;
  const svg = board.firstChild,
    pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.getScreenCTM().inverse(),
    );
  const svgLength = vertical
    ? board.firstChild.viewBox.baseVal.height - 38
    : board.firstChild.viewBox.baseVal.width - 38;
  const along = vertical ? pt.y : data.left ? svgLength - pt.x : pt.x;
  const fret = layout.fretAt(along);
  const count = cells.length / 25;
  const width = vertical
    ? svg.viewBox.baseVal.width - 48
    : svg.viewBox.baseVal.height - 32;
  const across = vertical ? (data.left ? pt.x : width - pt.x) : pt.y;
  const row = Math.max(
    0,
    Math.min(count - 1, Math.floor((across * count) / width)),
  );
  if (focusId === row * 25 + fret) return;
  focusId = row * 25 + fret;
  const p = cells[focusId];
  $("hint").textContent = p.s + 1 + "弦 " + p.f + "F";
  draw();
}
board.onpointerdown = (e) => {
  if (e.isPrimary && q.type) {
    board.setPointerCapture(e.pointerId);
    pointer(e);
  }
};
board.onpointermove = (e) => {
  if (board.hasPointerCapture(e.pointerId)) pointer(e);
};
board.onpointerup = (e) => {
  if (!board.hasPointerCapture(e.pointerId)) return;
  const p = cells[focusId],
    r = board.getBoundingClientRect();
  focusId = null;
  if (
    p &&
    e.clientX >= r.left &&
    e.clientX <= r.right &&
    e.clientY >= r.top &&
    e.clientY <= r.bottom
  )
    answer(p.n, p);
  else {
    promptText();
    draw();
  }
};
board.onpointercancel = () => {
  focusId = null;
  promptText();
  draw();
};
board.onkeydown = (e) => {
  if (
    !q.type ||
    !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter"].includes(
      e.key,
    )
  )
    return;
  e.preventDefault();
  if (e.key === "Enter") {
    if (focusId !== null && !e.repeat) {
      const p = cells[focusId];
      focusId = null;
      answer(p.n, p);
    }
    return;
  }
  const p = cells[focusId ?? layout.first],
    dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
    dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
  const x = data.left ? -dx : dx;
  const maxFret = compactScreen() ? [5, 12, 24][level.selectedIndex] : 24;
  const f = Math.max(0, Math.min(maxFret, p.f + (vertical ? dy : x)));
  if (compactScreen()) highRange = f >= 13;
  const s = Math.max(
    0,
    Math.min(cells.length / 25 - 1, p.s + (vertical ? -x : dy)),
  );
  focusId = s * 25 + f;
  $("hint").textContent = s + 1 + "弦 " + f + "F";
  draw();
};
window.onresize = () => {
  focusId = null;
  draw();
};
if (window.ResizeObserver) new ResizeObserver(draw).observe(board);
reset();
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .then(() => ($("offline").textContent = "オフライン準備完了"))
    .catch(() => {});
