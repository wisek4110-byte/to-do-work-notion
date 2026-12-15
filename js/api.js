// 데이터 가져오기: Worker(노션 연결) 또는 미리보기(데모) 모드
import { demoTasks, demoEvents, DEMO_QUOTES, DEMO_PRIORITIES, DEMO_KINDS } from './demo.js';
import { localYmd, uid } from './util.js';

export function createApi(conn) {
  return conn && conn.api ? liveApi(conn) : demoApi();
}

/* ───────── 노션 연결 (Cloudflare Worker) ───────── */
function liveApi({ api, key }) {
  const base = api.replace(/\/+$/, '');
  async function call(path, { method = 'GET', body } = {}) {
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: { 'X-Widget-Key': key || '', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new Error('서버에 연결하지 못했어요. Worker 주소를 확인하세요.');
    }
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* 빈 응답 */
    }
    if (!res.ok) {
      const err = new Error(data.error || `서버 오류 (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }
  return {
    mode: 'live',
    tasks: () => call('/api/tasks'),
    setDone: (id, done) => call(`/api/tasks/${encodeURIComponent(id)}`, { method: 'POST', body: { done } }),
    addTask: (t) => call('/api/tasks', { method: 'POST', body: t }), // → { task, subtasks }
    addEvent: (e) => call('/api/events', { method: 'POST', body: e }).then((r) => r.event),
    meta: () => call('/api/meta'),
    week: (start, end) => call(`/api/week?start=${start}&end=${end}`),
    quotes: () => call('/api/quotes').then((r) => r.quotes || []),
    getSettings: () => call('/api/settings'),
    putSettings: (settings) => call('/api/settings', { method: 'PUT', body: { settings } }),
    getBackground: () => call('/api/background'),
    putBackground: (image) => call('/api/background', { method: 'PUT', body: { image } }),
  };
}

/* ───────── 미리보기 (노션 연결 전) ───────── */
const DEMO_KEY = 'todo-cat:demo';

function demoApi() {
  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(DEMO_KEY)) || {};
    } catch {
      return {};
    }
  };
  const save = (s) => {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(s));
    } catch {
      /* 저장 공간 부족 */
    }
  };
  const all = () => {
    const s = load();
    const list = demoTasks().concat(s.added || []);
    for (const t of list) if (s.done && t.id in s.done) t.done = s.done[t.id];
    return list;
  };
  const withParents = (picked, list) => {
    const byId = new Map(list.map((t) => [t.id, t]));
    const have = new Set(picked.map((t) => t.id));
    const out = [...picked];
    for (let i = 0; i < out.length; i++) {
      const pid = out[i].parentId;
      if (pid && !have.has(pid) && byId.has(pid)) {
        have.add(pid);
        out.push({ ...byId.get(pid), context: true });
      }
    }
    return out;
  };
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 120));

  return {
    mode: 'demo',
    tasks: () => {
      const list = all();
      return wait({ tasks: withParents(list.filter((t) => !t.done), list), priorities: DEMO_PRIORITIES });
    },
    setDone: (id, done) => {
      const s = load();
      s.done = { ...(s.done || {}), [id]: done };
      save(s);
      return wait({ ok: true });
    },
    addTask: (t) => {
      const s = load();
      const list = all();
      const parent = t.parentId ? list.find((x) => x.id === t.parentId) : null;
      const priority = parent ? parent.priority : t.priority || null; // 하위 항목은 상위와 같은 우선순위
      const rankOf = (p) => (p ? Number((p.match(/\d+/) || [99])[0]) : 99);
      const mk = (title, due, parentId, memo) => ({
        id: uid(),
        title,
        done: false,
        due: due || null,
        priority,
        priorityRank: rankOf(priority),
        parentId: parentId || null,
        memo: memo || '',
        scheduleIds: [],
        created: new Date().toISOString(),
        url: null,
      });
      const task = mk(t.title, t.due, t.parentId, t.memo);
      const subtasks = (t.subtasks || []).filter((x) => x.title).map((x) => mk(x.title, x.due, task.id));
      s.added = [...(s.added || []), task, ...subtasks];
      save(s);
      return wait({ task, subtasks });
    },
    addEvent: (e) => {
      const s = load();
      const ev = { id: uid(), title: e.title, start: e.start, end: e.end || null, kind: e.kind || null, kindColor: (DEMO_KINDS.find((k) => k.name === e.kind) || {}).color || null, memo: e.memo || '', taskIds: e.taskIds || [] };
      s.events = [...(s.events || []), ev];
      save(s);
      return wait(ev);
    },
    meta: () => wait({ priorities: DEMO_PRIORITIES, kinds: DEMO_KINDS }),
    week: (start, end) => {
      const list = all();
      const events = demoEvents().concat(load().events || []).filter((e) => (localYmd(e.end || e.start)) >= start && localYmd(e.start) <= end);
      const linked = new Set(events.flatMap((e) => e.taskIds));
      const picked = list.filter((t) => (t.due && t.due >= start && t.due <= end) || linked.has(t.id));
      return wait({ start, end, events, tasks: withParents(picked, list) });
    },
    quotes: () => wait(DEMO_QUOTES),
    getSettings: () => wait({ settings: null, kv: false, demo: true }),
    putSettings: () => wait({ ok: true, local: true }),
    getBackground: () => wait({ image: null, kv: false }),
    putBackground: () => wait({ ok: true, local: true }),
  };
}
