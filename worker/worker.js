/**
 * 투두 고양이 위젯 — Notion 연결 서버 (Vercel · Cloudflare 공용)
 *
 * 브라우저(노션 임베드)는 보안 정책(CORS) 때문에 Notion API를 직접 부를 수 없어서,
 * 이 서버가 중간에서 Notion 토큰을 안전하게 보관하고 대신 요청을 보냅니다.
 *   - Vercel     : api/index.js 가 이 파일을 불러 씀 (위젯 화면과 같은 주소에서 동작)
 *   - Cloudflare : 이 파일을 그대로 Worker로 배포
 *
 * 필요한 설정 (환경 변수)
 *   NOTION_TOKEN   (비밀)  노션 통합(Integration) 토큰  ntn_...
 *   WIDGET_KEY     (비밀)  위젯 접속 비밀번호. 임베드 주소의 key= 값과 같아야 함
 *   TODO_DB        To-do list 데이터베이스 주소 또는 ID
 *   SCHEDULE_DB    업무일정 데이터베이스 주소 또는 ID            (주간 탭용, 선택)
 *   QUOTES_ID      명언·책 구절 데이터베이스 또는 페이지 주소    (책 읽는 고양이용, 선택)
 *   ALLOWED_ORIGIN 다른 주소에서 부를 때만: 위젯 주소 (비우면 모두 허용)
 *   설정 저장소    Vercel: Upstash Redis 연결 / Cloudflare: KV 바인딩 SETTINGS
 *                  — 어느 기기에서나 같은 설정(고양이·메모장 색·배경)을 쓰기 위함
 */

const NOTION_VERSION = '2025-09-03';
const NOTION_API = 'https://api.notion.com/v1';

// 속성 이름 후보 (노션 DB의 속성 이름이 바뀌어도 최대한 찾아가도록)
const TODO_PROPS = {
  done: { names: ['완료', 'Done', '완료 여부', '체크'], type: 'checkbox', fallback: true },
  due: { names: ['마감일', '마감', 'Due', 'Due date', '날짜'], type: 'date', fallback: true },
  priority: { names: ['우선순위', 'Priority'], type: ['select', 'status'], fallback: false },
  parent: { names: ['상위 항목', '상위항목', 'Parent item', 'Parent'], type: 'relation', fallback: false },
  memo: { names: ['메모', 'Notes', '노트'], type: 'rich_text', fallback: false },
  schedule: { names: ['관련 일정'], type: 'relation', fallback: false },
};
const SCHEDULE_PROPS = {
  date: { names: ['날짜', 'Date', '일시'], type: 'date', fallback: true },
  kind: { names: ['일정종류', '종류', '구분', 'Type'], type: ['select', 'multi_select'], fallback: true },
  memo: { names: ['일정메모', '메모', 'Notes'], type: 'rich_text', fallback: false },
  tasks: { names: ['관련 할 일', '할 일', 'Tasks'], type: 'relation', fallback: true },
};

const ID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// 메모리 캐시 (서버가 켜져 있는 동안만 유지)
const cache = { ds: new Map(), quotes: null, quotesAt: 0 };

// Cloudflare Worker 입구. (Vercel은 api/index.js 가 같은 handleRequest 를 불러 씀)
export default {
  fetch: (request, env) => handleRequest(request, env),
};

/**
 * 모든 요청 처리
 * @param env  { NOTION_TOKEN, WIDGET_KEY, TODO_DB, SCHEDULE_DB, QUOTES_ID, ALLOWED_ORIGIN,
 *               SETTINGS: { get(k), put(k, v), delete(k) } }  ← 설정 저장소 (Cloudflare KV / Upstash Redis)
 * @param pathOverride  실제 경로 (주소 바꿔쓰기로 들어온 경우)
 */
export async function handleRequest(request, env, pathOverride) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      const url = new URL(request.url);
      const path = (pathOverride || url.pathname).replace(/\/+$/, '') || '/';

      if (path === '/' || path === '/api') {
        return json({ ok: true, name: 'todo-cat', hint: '/api/ping?key=접속키 로 연결을 확인하세요' }, 200, cors);
      }
      if (!path.startsWith('/api/')) return json({ error: '없는 주소예요' }, 404, cors);

      if (!authorized(request, url, env)) {
        return json({ error: '접속 키(key)가 맞지 않아요. 임베드 주소의 key 값을 확인하세요.' }, 401, cors);
      }
      if (!env.NOTION_TOKEN && path !== '/api/ping' && !path.startsWith('/api/settings')) {
        return json({ error: '서버 설정(환경 변수)에 NOTION_TOKEN이 없어요.' }, 500, cors);
      }

      const route = `${request.method} ${path}`;
      let m;
      if (route === 'GET /api/ping') return json(await ping(env), 200, cors);
      if (route === 'GET /api/tasks') return json(await listTasks(env), 200, cors);
      if (route === 'POST /api/tasks') return json(await createTask(env, await readBody(request)), 200, cors);
      if (request.method === 'POST' && (m = path.match(/^\/api\/tasks\/([^/]+)$/))) {
        return json(await updateTask(env, m[1], await readBody(request)), 200, cors);
      }
      if (route === 'GET /api/meta') return json(await meta(env), 200, cors);
      if (route === 'POST /api/events') return json(await createEvent(env, await readBody(request)), 200, cors);
      if (route === 'GET /api/week') {
        return json(await weekData(env, url.searchParams.get('start'), url.searchParams.get('end')), 200, cors);
      }
      if (route === 'GET /api/quotes') return json(await quotes(env, url.searchParams.has('fresh')), 200, cors);
      if (route === 'GET /api/settings') return json(await getSettings(env), 200, cors);
      if (route === 'PUT /api/settings' || route === 'POST /api/settings') {
        return json(await putSettings(env, await readBody(request)), 200, cors);
      }
      if (route === 'GET /api/background') return json(await getBackground(env), 200, cors);
      if (route === 'PUT /api/background' || route === 'POST /api/background') {
        return json(await putBackground(env, await readBody(request, 4 * 1024 * 1024)), 200, cors);
      }
      return json({ error: '없는 주소예요' }, 404, cors);
    } catch (err) {
      const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
      return json({ error: friendlyError(err), code: err.code || null }, status, cors);
    }
}

/* ───────────────────────── 공통 ───────────────────────── */

function corsHeaders(request, env) {
  const allowed = (env.ALLOWED_ORIGIN || '*').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get('Origin') || '';
  let allow = '*';
  if (!allowed.includes('*')) allow = allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Widget-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function authorized(request, url, env) {
  if (!env.WIDGET_KEY) return true; // 키를 정하지 않았다면 누구나 접근 가능 (권장하지 않음)
  const given = request.headers.get('X-Widget-Key') || url.searchParams.get('key') || '';
  return timingSafeEqual(given, env.WIDGET_KEY);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function readBody(request, limit = 64 * 1024) {
  const text = await request.text();
  if (text.length > limit) throw httpError(413, '보낸 내용이 너무 커요');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw httpError(400, 'JSON 형식이 아니에요');
  }
}

function httpError(status, message, code) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

function friendlyError(err) {
  if (err.code === 'object_not_found') {
    return '노션 데이터베이스를 찾을 수 없어요. ID가 맞는지, 그리고 노션에서 해당 데이터베이스에 통합(Integration)을 연결했는지 확인하세요.';
  }
  if (err.code === 'unauthorized') return '노션 토큰(NOTION_TOKEN)이 올바르지 않아요.';
  if (err.code === 'rate_limited') return '노션 요청이 너무 많아요. 잠시 후 다시 시도하세요.';
  return err.message || '알 수 없는 오류';
}

function cleanId(id) {
  const s = String(id || '').trim();
  // 노션 URL을 그대로 넣어도 ID만 뽑아 쓰기
  const m = s.match(/([0-9a-f]{32})(?:[?#].*)?$/i) || s.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  const raw = m ? m[1] : s;
  if (!ID_RE.test(raw)) throw httpError(400, `ID 형식이 아니에요: ${s.slice(0, 60)}`);
  return raw.replace(/-/g, '').toLowerCase();
}

/* ───────────────────────── Notion 호출 ───────────────────────── */

async function notion(env, path, { method = 'GET', body } = {}, attempt = 0) {
  const res = await fetch(NOTION_API + path, {
    method,
    headers: {
      Authorization: `Bearer ${env.NOTION_TOKEN}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429 && attempt < 2) {
    const wait = Math.min(Number(res.headers.get('Retry-After')) || 1, 3);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return notion(env, path, { method, body }, attempt + 1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw httpError(res.status, data.message || `Notion 오류 ${res.status}`, data.code);
  return data;
}

/** 데이터베이스 ID 또는 데이터 소스 ID를 받아서 {id, properties} 데이터 소스 정보를 돌려줌 */
async function dataSource(env, rawId) {
  const id = cleanId(rawId);
  if (cache.ds.has(id)) return cache.ds.get(id);
  let dsId = id;
  try {
    const db = await notion(env, `/databases/${id}`);
    if (db.data_sources && db.data_sources.length) dsId = db.data_sources[0].id;
  } catch (e) {
    if (e.status !== 404 && e.status !== 400) throw e; // 데이터 소스 ID일 수 있음 → 아래에서 확인
  }
  const ds = await notion(env, `/data_sources/${dsId}`);
  const info = { id: ds.id, properties: ds.properties || {} };
  cache.ds.set(id, info);
  return info;
}

async function queryAll(env, dsId, body, max = 400) {
  const out = [];
  let cursor;
  do {
    const data = await notion(env, `/data_sources/${dsId}/query`, {
      method: 'POST',
      body: { ...body, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) },
    });
    out.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor && out.length < max);
  return out;
}

async function getPages(env, ids, limit = 40) {
  const list = [...new Set(ids)].slice(0, limit);
  const out = [];
  for (let i = 0; i < list.length; i += 3) {
    const chunk = await Promise.all(
      list.slice(i, i + 3).map((id) => notion(env, `/pages/${id}`).catch(() => null))
    );
    out.push(...chunk.filter((p) => p && !p.in_trash && !p.archived));
  }
  return out;
}

/* ───────────────────────── 속성 읽기 ───────────────────────── */

function resolveProps(schema, spec) {
  const out = { title: null };
  for (const [name, p] of Object.entries(schema)) if (p.type === 'title') out.title = name;
  for (const [key, s] of Object.entries(spec)) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    let found = s.names.find((n) => schema[n] && types.includes(schema[n].type)) || null;
    if (!found && s.fallback) {
      found = Object.keys(schema).find((n) => types.includes(schema[n].type)) || null;
    }
    out[key] = found;
    out[key + 'Type'] = found ? schema[found].type : null;
  }
  return out;
}

const plain = (rt) => (rt || []).map((t) => t.plain_text).join('');

function propValue(page, name) {
  if (!name) return undefined;
  const p = page.properties && page.properties[name];
  if (!p) return undefined;
  switch (p.type) {
    case 'title': return plain(p.title);
    case 'rich_text': return plain(p.rich_text);
    case 'checkbox': return !!p.checkbox;
    case 'date': return p.date || null;
    case 'select': return p.select ? { name: p.select.name, color: p.select.color } : null;
    case 'status': return p.status ? { name: p.status.name, color: p.status.color } : null;
    case 'multi_select': return p.multi_select && p.multi_select[0]
      ? { name: p.multi_select[0].name, color: p.multi_select[0].color } : null;
    case 'relation': return (p.relation || []).map((r) => r.id);
    case 'formula': {
      const f = p.formula || {};
      return f[f.type] ?? null;
    }
    default: return undefined;
  }
}

function priorityRank(name, schemaProp) {
  if (!name) return 99;
  const digit = String(name).match(/(\d+)/);
  if (digit) return Number(digit[1]);
  const opts = (schemaProp && (schemaProp.select || schemaProp.status) || {}).options || [];
  const idx = opts.findIndex((o) => o.name === name);
  return idx >= 0 ? idx + 1 : 50;
}

function toTask(page, P, schema) {
  const due = propValue(page, P.due);
  const pr = propValue(page, P.priority);
  const parent = propValue(page, P.parent) || [];
  return {
    id: page.id,
    title: propValue(page, P.title) || '(제목 없음)',
    done: !!propValue(page, P.done),
    due: due ? due.start : null,
    dueEnd: due ? due.end : null,
    priority: pr ? pr.name : null,
    priorityColor: pr ? pr.color : null,
    priorityRank: priorityRank(pr && pr.name, P.priority && schema[P.priority]),
    parentId: parent[0] || null,
    memo: propValue(page, P.memo) || '',
    scheduleIds: propValue(page, P.schedule) || [],
    created: page.created_time,
    url: page.url,
    icon: page.icon && page.icon.type === 'emoji' ? page.icon.emoji : null,
  };
}

async function todoSource(env) {
  if (!env.TODO_DB) throw httpError(500, '서버 설정(환경 변수)에 TODO_DB(할 일 데이터베이스 주소)가 없어요.');
  const ds = await dataSource(env, env.TODO_DB);
  const P = resolveProps(ds.properties, TODO_PROPS);
  if (!P.title || !P.done) throw httpError(500, '할 일 DB에서 제목 또는 완료(체크박스) 속성을 찾지 못했어요.');
  return { ds, P };
}

/** 그룹 제목 표시를 위해, 목록에 없는 상위 항목들을 따로 불러옴 */
async function fillParents(env, tasks, P, schema) {
  const known = new Map(tasks.map((t) => [t.id, t]));
  for (let depth = 0; depth < 3; depth++) {
    const missing = [...new Set(tasks.map((t) => t.parentId).filter((id) => id && !known.has(id)))];
    if (!missing.length) break;
    const pages = await getPages(env, missing, 30);
    if (!pages.length) break;
    for (const pg of pages) {
      const t = toTask(pg, P, schema);
      t.context = true; // 그룹 제목용으로만 불러온 항목
      known.set(t.id, t);
      tasks.push(t);
    }
  }
  return tasks;
}

/* ───────────────────────── 기능별 처리 ───────────────────────── */

async function ping(env) {
  return {
    ok: true,
    notion: !!env.NOTION_TOKEN,
    todo: !!env.TODO_DB,
    schedule: !!env.SCHEDULE_DB,
    quotes: !!env.QUOTES_ID,
    kv: !!env.SETTINGS,
    time: new Date().toISOString(),
  };
}

async function listTasks(env) {
  const { ds, P } = await todoSource(env);
  const pages = await queryAll(env, ds.id, {
    filter: { property: P.done, checkbox: { equals: false } },
    sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
  });
  const tasks = pages.map((pg) => toTask(pg, P, ds.properties));
  if (P.parent) await fillParents(env, tasks, P, ds.properties);
  return { tasks, fetchedAt: new Date().toISOString(), priorities: priorityOptions(ds.properties, P) };
}

function priorityOptions(schema, P) {
  if (!P.priority) return [];
  const prop = schema[P.priority];
  const opts = ((prop.select || prop.status) || {}).options || [];
  return opts
    .map((o) => ({ name: o.name, color: o.color, rank: priorityRank(o.name, prop) }))
    .sort((a, b) => a.rank - b.rank);
}

async function updateTask(env, rawId, body) {
  const id = cleanId(rawId);
  const { P } = await todoSource(env);
  if (typeof body.done !== 'boolean') throw httpError(400, 'done 값(true/false)이 필요해요');
  const page = await notion(env, `/pages/${id}`, {
    method: 'PATCH',
    body: { properties: { [P.done]: { checkbox: body.done } } },
  });
  return { ok: true, id: page.id, done: body.done };
}

async function createTask(env, body) {
  const { ds, P } = await todoSource(env);
  const title = String(body.title || '').trim().slice(0, 300);
  if (!title) throw httpError(400, '할 일 제목을 입력하세요');

  let priority = body.priority || null;
  let parentId = body.parentId ? cleanId(body.parentId) : null;
  // 상위 항목이 있으면 우선순위는 상위 항목과 똑같이
  if (parentId && P.priority) {
    const parent = await notion(env, `/pages/${parentId}`);
    const pr = propValue(parent, P.priority);
    priority = pr ? pr.name : null;
  }

  const make = async (t, parent) => {
    const props = { [P.title]: { title: [{ text: { content: t.title } }] }, [P.done]: { checkbox: false } };
    if (t.due && DATE_RE.test(t.due) && P.due) props[P.due] = { date: { start: t.due } };
    if (priority && P.priority) {
      props[P.priority] = P.priorityType === 'status' ? { status: { name: priority } } : { select: { name: priority } };
    }
    if (parent && P.parent) props[P.parent] = { relation: [{ id: parent }] };
    if (t.memo && P.memo) props[P.memo] = { rich_text: [{ text: { content: String(t.memo).slice(0, 1800) } }] };
    const page = await notion(env, '/pages', {
      method: 'POST',
      body: { parent: { type: 'data_source_id', data_source_id: ds.id }, properties: props },
    });
    return toTask(page, P, ds.properties);
  };

  const task = await make({ title, due: body.due, memo: body.memo }, parentId);
  const subtasks = [];
  const subs = Array.isArray(body.subtasks) ? body.subtasks.slice(0, 30) : [];
  for (const sub of subs) {
    const st = String((sub && sub.title) || '').trim().slice(0, 300);
    if (!st) continue;
    subtasks.push(await make({ title: st, due: sub.due }, task.id)); // 하위 항목도 같은 우선순위
  }
  return { ok: true, task, subtasks };
}

async function meta(env) {
  const out = { priorities: [], kinds: [] };
  if (env.TODO_DB) {
    const { ds, P } = await todoSource(env);
    out.priorities = priorityOptions(ds.properties, P);
  }
  if (env.SCHEDULE_DB) {
    const sds = await dataSource(env, env.SCHEDULE_DB);
    const SP = resolveProps(sds.properties, SCHEDULE_PROPS);
    const prop = SP.kind && sds.properties[SP.kind];
    out.kinds = prop ? ((prop.select || prop.multi_select) || {}).options.map((o) => ({ name: o.name, color: o.color })) : [];
  }
  return out;
}

async function createEvent(env, body) {
  if (!env.SCHEDULE_DB) throw httpError(500, '서버 설정(환경 변수)에 SCHEDULE_DB(업무일정 데이터베이스 주소)가 없어요.');
  const sds = await dataSource(env, env.SCHEDULE_DB);
  const SP = resolveProps(sds.properties, SCHEDULE_PROPS);
  const title = String(body.title || '').trim().slice(0, 300);
  if (!title) throw httpError(400, '일정 제목을 입력하세요');
  const DT_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)?)?$/;
  if (!DT_RE.test(body.start || '')) throw httpError(400, '날짜를 선택하세요');
  const props = { [SP.title]: { title: [{ text: { content: title } }] } };
  if (SP.date) {
    const date = { start: body.start };
    if (body.end && DT_RE.test(body.end) && body.end > body.start) date.end = body.end;
    props[SP.date] = { date };
  }
  if (body.kind && SP.kind) {
    props[SP.kind] = SP.kindType === 'multi_select' ? { multi_select: [{ name: body.kind }] } : { select: { name: body.kind } };
  }
  if (body.memo && SP.memo) props[SP.memo] = { rich_text: [{ text: { content: String(body.memo).slice(0, 1800) } }] };
  if (Array.isArray(body.taskIds) && body.taskIds.length && SP.tasks) {
    props[SP.tasks] = { relation: body.taskIds.slice(0, 20).map((id) => ({ id: cleanId(id) })) };
  }
  const page = await notion(env, '/pages', {
    method: 'POST',
    body: { parent: { type: 'data_source_id', data_source_id: sds.id }, properties: props },
  });
  const d = propValue(page, SP.date);
  const kind = propValue(page, SP.kind);
  return {
    ok: true,
    event: {
      id: page.id,
      title,
      start: d ? d.start : body.start,
      end: d ? d.end : null,
      kind: kind ? kind.name : null,
      kindColor: kind ? kind.color : null,
      memo: body.memo || '',
      taskIds: propValue(page, SP.tasks) || [],
      url: page.url,
    },
  };
}

async function weekData(env, start, end) {
  if (!DATE_RE.test(start || '') || !DATE_RE.test(end || '')) throw httpError(400, 'start, end 날짜(YYYY-MM-DD)가 필요해요');
  const { ds: tds, P: TP } = await todoSource(env);

  // 1) 이번 주에 마감인 할 일 (완료 포함)
  const tasks = TP.due
    ? (await queryAll(env, tds.id, {
        filter: {
          and: [
            { property: TP.due, date: { on_or_after: start } },
            { property: TP.due, date: { on_or_before: end } },
          ],
        },
        sorts: [{ property: TP.due, direction: 'ascending' }],
      }, 300)).map((pg) => toTask(pg, TP, tds.properties))
    : [];

  // 2) 이번 주 업무일정
  let events = [];
  if (env.SCHEDULE_DB) {
    const sds = await dataSource(env, env.SCHEDULE_DB);
    const SP = resolveProps(sds.properties, SCHEDULE_PROPS);
    if (SP.date) {
      // 여러 날 이어지는 일정도 잡기 위해 시작일을 넉넉히 앞당겨 조회한 뒤 겹치는 것만 남김
      const from = shiftDate(start, -45);
      const pages = await queryAll(env, sds.id, {
        filter: {
          and: [
            { property: SP.date, date: { on_or_after: from } },
            { property: SP.date, date: { on_or_before: end } },
          ],
        },
        sorts: [{ property: SP.date, direction: 'ascending' }],
      }, 300);
      events = pages
        .map((pg) => {
          const d = propValue(pg, SP.date);
          const kind = propValue(pg, SP.kind);
          return {
            id: pg.id,
            title: propValue(pg, SP.title) || '(제목 없음)',
            start: d ? d.start : null,
            end: d ? d.end : null,
            kind: kind ? kind.name : null,
            kindColor: kind ? kind.color : null,
            memo: propValue(pg, SP.memo) || '',
            taskIds: propValue(pg, SP.tasks) || [],
            url: pg.url,
          };
        })
        .filter((ev) => ev.start && (ev.end || ev.start).slice(0, 10) >= start);
    }
  }

  // 3) 일정에 연결된 할 일 중 목록에 없는 것 + 상위 항목
  const known = new Set(tasks.map((t) => t.id));
  const linked = events.flatMap((ev) => ev.taskIds).filter((id) => !known.has(id));
  if (linked.length) {
    const pages = await getPages(env, linked, 40);
    for (const pg of pages) {
      const t = toTask(pg, TP, tds.properties);
      if (!known.has(t.id)) { known.add(t.id); tasks.push(t); }
    }
  }
  if (TP.parent) await fillParents(env, tasks, TP, tds.properties);

  return { start, end, events, tasks, fetchedAt: new Date().toISOString() };
}

function shiftDate(ymd, days) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ───────────── 명언 · 책 구절 ───────────── */

// 이름: 말한 사람·쓴 사람 / 출처: 책·글 제목 (선택)
const NAME_HINT = /(이름|저자|작가|지은이|글쓴이|인물|말한|author|name|by|who)/i;
const WORK_HINT = /(출처|책|도서|작품|제목|source|book|work)/i;
const QUOTE_HINT = /(구절|문장|명언|내용|quote|text|글귀|말씀)/i;

async function quotes(env, fresh) {
  if (!env.QUOTES_ID) return { quotes: [], source: null };
  if (!fresh && cache.quotes && Date.now() - cache.quotesAt < 15 * 60 * 1000) return cache.quotes;

  const id = cleanId(env.QUOTES_ID);
  let list = [];
  let kind = 'page';
  let ds = null;
  try {
    ds = await dataSource(env, id);
  } catch (e) {
    if (e.status !== 404 && e.status !== 400) throw e;
  }
  if (ds) {
    kind = 'database';
    const pages = await queryAll(env, ds.id, {}, 300);
    list = pages.map((pg) => quoteFromRow(pg, ds.properties)).filter(Boolean);
  } else {
    list = await quotesFromPage(env, id);
  }
  const result = { quotes: list.slice(0, 300), source: kind };
  cache.quotes = result;
  cache.quotesAt = Date.now();
  return result;
}

function quoteFromRow(page, schema) {
  const texts = [];
  for (const [name, p] of Object.entries(schema)) {
    if (p.type !== 'title' && p.type !== 'rich_text' && p.type !== 'select') continue;
    const v = propValue(page, name);
    const s = typeof v === 'string' ? v.trim() : v && v.name ? v.name.trim() : '';
    if (s) texts.push({ name, type: p.type, s });
  }
  if (!texts.length) return null;
  let quote = texts.find((t) => QUOTE_HINT.test(t.name) && t.type !== 'select');
  if (!quote) quote = texts.filter((t) => t.type !== 'select').sort((a, b) => b.s.length - a.s.length)[0];
  if (!quote) return null;
  const rest = texts.filter((t) => t !== quote && t.s.length < 80);
  const work = rest.find((t) => WORK_HINT.test(t.name));
  let name = rest.find((t) => t !== work && NAME_HINT.test(t.name));
  // 칸 이름으로 알 수 없으면 남은 칸을 이름으로
  if (!name && !work) name = rest[0];
  return { text: quote.s, source: name ? name.s : '', work: work ? work.s : '' };
}

async function quotesFromPage(env, pageId) {
  const out = [];
  const TEXT_BLOCKS = ['quote', 'callout', 'paragraph', 'bulleted_list_item', 'numbered_list_item', 'toggle', 'to_do'];
  let cursor;
  let guard = 0;
  do {
    const data = await notion(env, `/blocks/${pageId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    for (const b of data.results) {
      if (!TEXT_BLOCKS.includes(b.type)) continue;
      const text = plain(b[b.type] && b[b.type].rich_text).trim();
      if (text.length < 4) continue;
      // "문장 — 이름 | 출처" 형식이면 이름·출처를 따로 떼어냄
      const m = text.match(/^([\s\S]+?)\s*[—–―-]{1,2}\s*([^—–―\n]{1,80})$/);
      if (!m) { out.push({ text, source: '', work: '' }); continue; }
      const [who, work = ''] = m[2].split(/\s*[|｜]\s*/);
      out.push({ text: m[1].trim(), source: who.trim(), work: work.trim() });
    }
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor && ++guard < 5);
  return out;
}

/* ───────────── 설정 동기화 (KV) ───────────── */

async function getSettings(env) {
  if (!env.SETTINGS) return { settings: null, kv: false };
  const raw = await env.SETTINGS.get('settings');
  return { settings: raw ? JSON.parse(raw) : null, kv: true };
}

async function putSettings(env, body) {
  if (!env.SETTINGS) throw httpError(501, '설정 저장소(Upstash Redis 또는 KV)가 연결되지 않아 설정을 저장할 수 없어요.');
  const s = body && body.settings;
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw httpError(400, 'settings 객체가 필요해요');
  const raw = JSON.stringify(s);
  if (raw.length > 48 * 1024) throw httpError(413, '설정이 너무 커요');
  await env.SETTINGS.put('settings', raw);
  return { ok: true, savedAt: new Date().toISOString() };
}

/* ───────────── 배경 이미지 (KV) ───────────── */

async function getBackground(env) {
  if (!env.SETTINGS) return { image: null, kv: false };
  const raw = await env.SETTINGS.get('background');
  return raw ? { ...JSON.parse(raw), kv: true } : { image: null, kv: true };
}

async function putBackground(env, body) {
  if (!env.SETTINGS) throw httpError(501, '설정 저장소(Upstash Redis 또는 KV)가 연결되지 않아 배경 이미지를 저장할 수 없어요.');
  const image = body && body.image;
  if (image === null) {
    await env.SETTINGS.delete('background');
    return { ok: true, removed: true };
  }
  if (typeof image !== 'string' || !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(image)) {
    throw httpError(400, '이미지(data URL) 형식이 아니에요');
  }
  const version = Date.now();
  await env.SETTINGS.put('background', JSON.stringify({ image, version }));
  return { ok: true, version };
}
