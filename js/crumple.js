// 구겨진 종이가 펴지는 움직임 (명언 메모)
import { seeded } from './util.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// 사각형 둘레를 따라 같은 개수의 점 (변마다 k개). e만큼 바깥으로 넓혀 그림자가 잘리지 않게
function rectPoints(w, h, k, e) {
  const L = -e;
  const T = -e;
  const R = w + e;
  const B = h + e;
  const pts = [];
  for (let i = 0; i < k; i++) pts.push([L + ((R - L) * i) / k, T]);
  for (let i = 0; i < k; i++) pts.push([R, T + ((B - T) * i) / k]);
  for (let i = 0; i < k; i++) pts.push([R - ((R - L) * i) / k, B]);
  for (let i = 0; i < k; i++) pts.push([L, B - ((B - T) * i) / k]);
  return pts;
}
const poly = (pts) => `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`;

/** 펴진 뒤에도 남는 구김 자국 (접힌 선 + 면마다 다른 밝기) */
export function creaseBackground(seed) {
  const rnd = seeded(seed ^ 0x5bd1e995);
  const layers = [];
  for (let i = 0; i < 7; i++) {
    const a = Math.round(rnd() * 180);
    const p = 12 + rnd() * 76;
    layers.push(
      `linear-gradient(${a}deg, transparent ${(p - 1.6).toFixed(1)}%, var(--crease-d) ${p.toFixed(1)}%, var(--crease-l) ${(p + 0.6).toFixed(1)}%, transparent ${(p + 2).toFixed(1)}%)`
    );
  }
  for (let i = 0; i < 3; i++) {
    const x = (15 + rnd() * 70).toFixed(0);
    const y = (15 + rnd() * 70).toFixed(0);
    layers.push(
      `conic-gradient(from ${Math.round(rnd() * 360)}deg at ${x}% ${y}%, var(--crease-d), transparent 20%, var(--crease-l) 45%, transparent 70%, var(--crease-d))`
    );
  }
  return layers.join(',');
}

/**
 * el(메모 종이)을 구겨진 공 모양에서 펴지게 보여줌
 * text: 펴진 뒤에 나타날 글자들, crease: 구김 자국 겹
 */
export function unfold(el, { seed = Date.now(), text = [], crease = null, duration = 1200 } = {}) {
  if (reduceMotion.matches || typeof el.animate !== 'function') return;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const rnd = seeded(seed);
  const cx = w / 2;
  const cy = h / 2;
  const m = Math.min(w, h);
  const flat = rectPoints(w, h, 6, 18);
  // 공처럼 뭉친 모양: 가운데 모인 들쭉날쭉한 점들 (같은 순서라 꼬이지 않음)
  const ball = flat.map(([x, y]) => {
    const a = Math.atan2(y - cy, x - cx);
    const r = m * 0.2 * (0.68 + rnd() * 0.55);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
  const between = (t, jitter) =>
    flat.map(([x, y], i) => {
      const [bx, by] = ball[i];
      return [bx + (x - bx) * t + (rnd() - 0.5) * jitter * m, by + (y - by) * t + (rnd() - 0.5) * jitter * m];
    });
  const half = between(0.45, 0.24);
  const most = between(0.88, 0.07);
  const opts = { duration, easing: 'cubic-bezier(.25,.75,.3,1)' };
  el.animate(
    [
      { clipPath: poly(ball), transform: 'translateY(-16px) rotate(-28deg) scale(0.92)', filter: 'brightness(0.84)', offset: 0 },
      { clipPath: poly(half), transform: 'translateY(0) rotate(9deg) scale(1)', filter: 'brightness(0.92)', offset: 0.38 },
      { clipPath: poly(most), transform: 'translateY(0) rotate(-3deg) scale(1.035)', filter: 'brightness(0.97)', offset: 0.72 },
      { clipPath: poly(flat), transform: 'translateY(0) rotate(0deg) scale(1)', filter: 'brightness(1)', offset: 1 },
    ],
    opts
  );
  for (const t of text) t.animate([{ opacity: 0 }, { opacity: 0, offset: 0.62 }, { opacity: 1 }], opts);
  if (crease) crease.animate([{ opacity: 1 }, { opacity: 0.85, offset: 0.5 }, { opacity: getComputedStyle(crease).opacity }], opts);
}
