// Vercel 서버 함수 — /api/* 요청을 받아 노션과 연결 (실제 처리는 worker/worker.js)
//
// Vercel 프로젝트 → Settings → Environment Variables 에 넣을 값
//   NOTION_TOKEN, WIDGET_KEY, TODO_DB, SCHEDULE_DB, QUOTES_ID(선택)
// 설정 동기화: Vercel 프로젝트 → Storage → Upstash(Redis) 연결
//   → KV_REST_API_URL / KV_REST_API_TOKEN 같은 값이 자동으로 들어옴 (이름 앞부분이 달라도 찾아 씀)
import { handleRequest } from '../worker/worker.js';

const PREFIX = 'todo-cat:';

// Upstash Redis(REST)를 Cloudflare KV처럼 쓰기: get / put / delete
// 연결할 때 붙는 이름 앞부분(KV_, UPSTASH_REDIS_, STORAGE_ …)이 달라도 찾아내기
function findRedisEnv(e = process.env) {
  const known = [
    ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
    ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
  ];
  for (const [u, t] of known) if (e[u] && e[t]) return { url: e[u], token: e[t] };
  for (const k of Object.keys(e).sort()) {
    let m = k.match(/^(.+)_REST_API_URL$/);
    if (m && e[`${m[1]}_REST_API_TOKEN`]) return { url: e[k], token: e[`${m[1]}_REST_API_TOKEN`] };
    m = k.match(/^(.+)_REDIS_REST_URL$/);
    if (m && e[`${m[1]}_REDIS_REST_TOKEN`]) return { url: e[k], token: e[`${m[1]}_REDIS_REST_TOKEN`] };
  }
  return null;
}

function redisStore() {
  const found = findRedisEnv();
  if (!found) return null;
  const { url, token } = found;
  async function run(command) {
    let res;
    try {
      res = await fetch(url.replace(/\/+$/, ''), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
    } catch {
      throw Object.assign(new Error('설정 저장소(Upstash)에 연결하지 못했어요.'), { status: 502 });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      throw Object.assign(new Error(`설정 저장소(Upstash) 오류: ${data.error || res.status}`), { status: 502 });
    }
    return data.result ?? null;
  }
  return {
    get: (key) => run(['GET', PREFIX + key]),
    put: (key, value) => run(['SET', PREFIX + key, value]),
    delete: (key) => run(['DEL', PREFIX + key]),
  };
}

function env() {
  const e = process.env;
  return {
    NOTION_TOKEN: e.NOTION_TOKEN,
    WIDGET_KEY: e.WIDGET_KEY,
    TODO_DB: e.TODO_DB,
    SCHEDULE_DB: e.SCHEDULE_DB,
    QUOTES_ID: e.QUOTES_ID,
    ALLOWED_ORIGIN: e.ALLOWED_ORIGIN,
    SETTINGS: redisStore(),
  };
}

// vercel.json 이 /api/<경로> 를 이 함수로 보내면서 __path=<경로> 를 붙여줌
function routePath(url) {
  const sub = url.searchParams.get('__path') ?? url.searchParams.get('path');
  if (url.pathname.startsWith('/api/') && url.pathname !== '/api/index') return url.pathname;
  if (sub) return `/api/${sub.replace(/^\/+/, '')}`;
  return url.pathname;
}

async function handler(request) {
  return handleRequest(request, env(), routePath(new URL(request.url)));
}

export { handler as GET, handler as POST, handler as PUT, handler as OPTIONS };
