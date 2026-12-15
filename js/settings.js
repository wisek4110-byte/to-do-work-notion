// 설정: 기본값 · 내 기기 저장(localStorage) · 서버(KV) 동기화
import { debounce } from './util.js';

export const TABS = [
  { id: 'urgent', label: '긴급', icon: '🔥', title: '지금 바로 해야 할 일' },
  { id: 'basic', label: '기본', icon: '✏️', title: '기본 체크리스트' },
  { id: 'priority', label: '우선순위', icon: '🥇', title: '우선순위별로 보기' },
  { id: 'due', label: '마감순', icon: '⏰', title: '마감 빠른 순서' },
  { id: 'week', label: '주간', icon: '📅', title: '주별 일정' },
];

export const PAPER_SWATCHES = [
  '#FFF0A8', '#FFE1B8', '#FFD3CC', '#FFD6E8', '#E6DAFF', '#CFE3FF',
  '#CDEFD6', '#E2F2C4', '#F3EAD8', '#E9E9EC', '#FFFFFF', '#3E3B39',
];

export const DEFAULT_SETTINGS = {
  v: 1,
  updatedAt: 0,
  theme: 'light', // light | dark | auto
  mono: false, // 흑백(그레이스케일) 필터
  tabColors: { urgent: '#FFD3CC', basic: '#FFF0A8', priority: '#CDEFD6', due: '#CFE3FF', week: '#E6DAFF' },
  background: { mode: 'none', color: '#F6F1E7', url: '', version: 0, fit: 'cover', dim: 0 },
  cat: { preset: 'tuxedo', interval: 15, side: 'right' },
  music: { links: ['https://www.youtube.com/watch?v=jfKfPfyJRdk'], shuffle: false },
  menuUrl: 'https://www.dju.ac.kr/dju/fm/foodmenu/foodmenuView.do?foodmenuSn=1&mi=7064',
  lunch: { start: '11:00', end: '14:00' },
  urgentToday: true,
};

const LOCAL_KEY = 'todo-cat:settings';
const CONN_KEY = 'todo-cat:conn';
const BG_KEY = 'todo-cat:bg';

const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);

export function mergeSettings(base, patch) {
  const out = clone(base);
  if (!isObj(patch)) return out;
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in base)) continue;
    if (isObj(base[k]) && isObj(v)) {
      out[k] = { ...base[k] };
      for (const [k2, v2] of Object.entries(v)) out[k][k2] = v2;
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function writeJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

/* ── 연결 정보: 주소창(?key= / ?api=&key=)이 우선, 없으면 이 기기에 저장된 값 ──
 *  Vercel: 위젯과 서버가 같은 주소라서 ?key= 만 있으면 됨
 *  Cloudflare 등 다른 서버: ?api=서버주소&key= */
const SAME = 'same';
const resolveApi = (api) => (!api || api === SAME ? location.origin : api);
export function readConnection() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  const api = q.get('api') || h.get('api');
  const key = q.get('key') || h.get('key');
  if (api || key) return { api: resolveApi(api), key: key || '', same: !api, from: 'url' };
  const saved = readJSON(CONN_KEY);
  if (saved && (saved.api || saved.key)) return { api: resolveApi(saved.api), key: saved.key || '', same: !saved.api || saved.api === SAME, from: 'local' };
  return { api: '', key: '', same: false, from: 'none' };
}
// api 가 비어 있으면 "이 위젯과 같은 주소의 서버"
export function saveConnection(conn) {
  if (conn && (conn.api || conn.key)) writeJSON(CONN_KEY, { api: conn.api || SAME, key: conn.key || '' });
  else localStorage.removeItem(CONN_KEY);
}
export function embedUrl(conn) {
  const u = new URL(location.href.split('?')[0].split('#')[0]);
  if (conn.api && conn.api !== location.origin) u.searchParams.set('api', conn.api);
  if (conn.key) u.searchParams.set('key', conn.key);
  return u.toString();
}

/* ── 배경 이미지 캐시 ── */
export function cachedBackground() {
  return readJSON(BG_KEY);
}
export function cacheBackground(version, image) {
  return writeJSON(BG_KEY, { version, image });
}

/**
 * 설정 저장소
 *  - 바꾸면 즉시 이 기기에 저장 + 잠시 뒤 서버(KV)에 저장
 *  - 다른 기기에서 바꾼 설정은 pull()로 가져옴 (더 최근 것이 이김)
 */
export function createSettingsStore(api, onChange, onStatus = () => {}) {
  let settings = mergeSettings(DEFAULT_SETTINGS, readJSON(LOCAL_KEY));
  let remote = api.mode === 'live' ? 'unknown' : 'demo';

  const status = (state, msg) => onStatus({ state, msg, remote });

  const push = debounce(async () => {
    if (api.mode !== 'live' || remote === 'nokv') return;
    status('saving', '설정 저장 중…');
    try {
      await api.putSettings(settings);
      remote = 'ok';
      status('saved', '☁️ 어디서나 같은 설정으로 저장됐어요');
    } catch (e) {
      if (e.status === 501) remote = 'nokv';
      status('error', e.message);
    }
  }, 800);

  async function pull() {
    if (api.mode !== 'live') {
      status('local', '이 기기에만 저장돼요 (노션 연결 전 미리보기)');
      return;
    }
    try {
      const r = await api.getSettings();
      if (!r.kv) {
        remote = 'nokv';
        status('local', '서버에 설정 저장소(Upstash)가 없어 이 기기에만 저장돼요');
        return;
      }
      remote = 'ok';
      const theirs = r.settings;
      if (theirs && (theirs.updatedAt || 0) > (settings.updatedAt || 0)) {
        settings = mergeSettings(DEFAULT_SETTINGS, theirs);
        writeJSON(LOCAL_KEY, settings);
        onChange(settings, 'remote');
        status('saved', '☁️ 다른 기기의 설정을 불러왔어요');
      } else if (!theirs || (settings.updatedAt || 0) > (theirs.updatedAt || 0)) {
        push();
      } else {
        status('saved', '☁️ 설정이 동기화되어 있어요');
      }
    } catch (e) {
      status('error', '설정 동기화 실패: ' + e.message);
    }
  }

  function update(patch) {
    settings = mergeSettings(settings, patch);
    settings.updatedAt = Date.now();
    writeJSON(LOCAL_KEY, settings);
    onChange(settings, 'local');
    push();
  }

  function replace(next) {
    settings = mergeSettings(DEFAULT_SETTINGS, next);
    settings.updatedAt = Date.now();
    writeJSON(LOCAL_KEY, settings);
    onChange(settings, 'local');
    push();
  }

  return {
    get: () => settings,
    update,
    replace,
    reset: () => replace(DEFAULT_SETTINGS),
    pull,
    remote: () => remote,
  };
}
