// 날짜·문자열·색상 도우미 (모두 '내 컴퓨터 시간' 기준)

export const pad = (n) => String(n).padStart(2, '0');
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseYmd(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const todayYmd = () => ymd(new Date());

export function addDays(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}
export function daysBetween(a, b) {
  return Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
}
export function weekStart(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // 월요일 시작
  return x;
}
export function weekLabel(monday) {
  const thu = addDays(monday, 3);
  return `${thu.getMonth() + 1}월 ${Math.ceil(thu.getDate() / 7)}주차`;
}

/** 노션 날짜 값('2026-12-18' 또는 '2026-12-18T14:00:00.000+09:00')을 내 시간대 날짜로 */
export function localYmd(s) {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d) ? String(s).slice(0, 10) : ymd(d);
}
export function hasTime(s) {
  return !!s && /T\d{2}:\d{2}/.test(s);
}
export function timeText(s) {
  if (!hasTime(s)) return '';
  const d = new Date(s);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function shortDate(y) {
  const d = parseYmd(y);
  return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function cmp(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    const r = String(x).localeCompare(String(y), 'ko', { numeric: true });
    if (r) return r;
  }
  return 0;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/* ── 색상 ── */
export function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (isNaN(n) || h.length !== 6) return { r: 255, g: 255, b: 255 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
export function rgbToHex({ r, g, b }) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function mix(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}
export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export const isDark = (hex) => luminance(hex) < 0.32;

/** 메모장 한 장의 색 묶음 (라이트/다크 모드에 맞춰 자동 계산) */
export function paperPalette(base, dark) {
  if (dark) {
    const paper = mix(base, '#1d1d22', 0.74);
    return {
      paper,
      ink: '#ECE8E1',
      sub: mix('#ECE8E1', paper, 0.38),
      line: mix(base, paper, 0.72),
      accent: mix(base, '#ffffff', 0.05),
      edge: mix(paper, '#000000', 0.35),
      tab: mix(base, '#1d1d22', 0.6),
    };
  }
  const ink = isDark(base) ? '#FFFFFF' : '#3A3330';
  return {
    paper: base,
    ink,
    sub: mix(ink, base, 0.42),
    line: mix(base, '#5a4a3a', 0.12),
    accent: mix(base, '#3a2a1a', 0.45),
    edge: mix(base, '#3a2a1a', 0.2),
    tab: mix(base, '#3a2a1a', 0.06),
  };
}

/** Notion 선택지 색 이름 → [배경, 글자/점] */
const NOTION_COLORS = {
  default: ['#E9E8E6', '#787774'],
  gray: ['#E3E2E0', '#9B9A97'],
  brown: ['#EEE0DA', '#A27763'],
  orange: ['#FADEC9', '#D9730D'],
  yellow: ['#FDECC8', '#CB912F'],
  green: ['#DBEDDB', '#448361'],
  blue: ['#D3E5EF', '#337EA9'],
  purple: ['#E8DEEE', '#9065B0'],
  pink: ['#F5E0E9', '#C14C8A'],
  red: ['#FFE2DD', '#D44C47'],
};
export function notionColor(name) {
  return NOTION_COLORS[name] || NOTION_COLORS.default;
}

export function uid() {
  return 'local-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/* ── 종이 모양 ── */
/** 같은 seed면 늘 같은 값을 주는 난수 (메모장마다 찢어진 모양이 매번 바뀌지 않게) */
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/**
 * 찢어진 종이 테두리 clip-path.
 * edges: 각 변이 얼마나 들쭉날쭉한지(px). 0이면 곧은 변.
 * 이웃 점과 이어지게(random walk) 흔들어서 실제로 찢은 것처럼 보이게 함
 */
export function tornPath(seed, { top = 0, right = 0, bottom = 0, left = 0, step = 1.4 } = {}) {
  const rnd = seeded(seed);
  const pts = [];
  const walk = (amp) => {
    let v = amp / 2;
    return () => {
      v += (rnd() - 0.5) * amp * 0.9;
      v = Math.max(0, Math.min(amp, v));
      return Math.max(0, v + (rnd() - 0.5) * amp * 0.25).toFixed(1);
    };
  };
  const side = (amp, fn) => {
    const off = walk(amp);
    const n = amp ? Math.round(100 / (step * (0.7 + rnd() * 0.6))) : 1;
    for (let i = 0; i < n; i++) {
      const p = amp ? Math.max(0, Math.min(100, (i / n) * 100 + (rnd() - 0.5) * step * 0.5)) : 0;
      fn(p.toFixed(2), amp ? off() : 0);
    }
  };
  side(top, (p, o) => pts.push(`${p}% ${o}px`));
  side(right, (p, o) => pts.push(`calc(100% - ${o}px) ${p}%`));
  side(bottom, (p, o) => pts.push(`${(100 - p).toFixed(2)}% calc(100% - ${o}px)`));
  side(left, (p, o) => pts.push(`${o}px ${(100 - p).toFixed(2)}%`));
  return `polygon(${pts.join(',')})`;
}
