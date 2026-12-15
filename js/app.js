// 투두 고양이 위젯 — 메인
import { createApi } from './api.js';
import { TABS, readConnection, createSettingsStore, cachedBackground, cacheBackground } from './settings.js';
import { createCat } from './cat.js';
import { createBrain } from './brain.js';
import { createMusic } from './music.js';
import { openTaskForm, openEventForm } from './forms.js';
import { openSettings } from './panel.js';
import {
  esc, ymd, todayYmd, addDays, daysBetween, weekStart, weekLabel, localYmd, timeText, shortDate,
  cmp, paperPalette, notionColor, DOW, parseYmd, tornPath,
} from './util.js';

const $ = (s, el = document) => el.querySelector(s);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

/* ───────────── 상태 ───────────── */
const conn = readConnection();
const api = createApi(conn);
const state = {
  tasks: new Map(), // 할 일 (미완료 + 그룹 제목용 상위 항목)
  sessionDone: new Set(), // 이번에 체크한 항목은 새로고침 전까지 줄 그은 채로 보여주기
  priorities: [],
  kinds: [],
  loaded: false,
  error: null,
  lastFetch: 0,
  stack: [], // 메모장 쌓인 순서 (맨 앞이 0)
  week: { offset: 0, cache: new Map(), loading: false, error: null },
  urgentSeen: false,
  urgentGrace: 0,
};

const els = {
  app: $('#app'),
  bg: $('#bg'),
  stack: $('#stack'),
  bubble: $('#bubble'),
  cat: $('#cat'),
  fx: $('#fx'),
  modes: $('#modes'),
  music: $('#music'),
  modal: $('#modal'),
  toast: $('#toast'),
  dot: $('#conn-dot'),
  sync: $('#sync-state'),
};

const store = createSettingsStore(api, applySettings, (st) => {
  els.sync.textContent = st.state === 'saving' ? '☁️…' : st.state === 'error' ? '⚠️' : '';
  els.sync.title = st.msg || '';
  if (st.state === 'error') toast(st.msg);
});
const S = () => store.get();

/* ───────────── 할 일 계산 ───────────── */
function derive(t) {
  return { ...t, dueYmd: localYmd(t.due), priorityRank: t.priorityRank ?? 99 };
}

function urgencyOf(t, today = todayYmd()) {
  if (!t.dueYmd || t.context) return null;
  const d = daysBetween(today, t.dueYmd);
  if (d < 0) return 'overdue';
  if (d === 0 && S().urgentToday) return 'today';
  return null;
}

function baseVisible() {
  return [...state.tasks.values()].filter((t) => !t.context && (!t.done || state.sessionDone.has(t.id)));
}
const urgentTasks = () => baseVisible().filter((t) => !t.done && urgencyOf(t));

function stats() {
  const today = todayYmd();
  const open = [...state.tasks.values()].filter((t) => !t.context && !t.done);
  return {
    remaining: open.length,
    urgent: open.filter((t) => urgencyOf(t, today)).length,
    today: open.filter((t) => t.dueYmd === today).length,
    soon: open.filter((t) => t.dueYmd && daysBetween(today, t.dueYmd) > 0 && daysBetween(today, t.dueYmd) <= 3).length,
  };
}

/* 정렬 기준 — has: 그 항목에 기준 값이 있는지 (없으면 하위 항목 기준을 빌려옴) */
const FAR = '9999-12-31';
const KEYS = {
  basic: (t) => ({ has: true, key: [t.created || '', t.title] }),
  priority: (t) => ({ has: t.priorityRank < 99, key: [t.priorityRank, t.dueYmd || FAR, t.created || '', t.title] }),
  due: (t) => ({ has: !!t.dueYmd, key: [t.dueYmd || FAR, t.priorityRank, t.created || '', t.title] }),
};
KEYS.urgent = KEYS.due;

/**
 * 상위 항목별로 묶기.
 *  - 하위 항목은 항상 상위 항목 아래에 붙어서 함께 움직임
 *  - 묶음의 위치는 '상위 항목'의 우선순위/마감일로 정함 (상위에 값이 없으면 하위 중 가장 앞선 값)
 */
function buildGroups(all, ids, keyFn) {
  const nodes = new Map();
  const node = (t, ghost) => {
    let n = nodes.get(t.id);
    if (!n) {
      n = { task: t, ghost, children: [], child: false };
      nodes.set(t.id, n);
    } else if (!ghost) n.ghost = false;
    return n;
  };
  for (const id of ids) {
    const t = all.get(id);
    if (!t) continue;
    let cur = node(t, false);
    let guard = 0;
    while (cur.task.parentId && all.has(cur.task.parentId) && guard++ < 6) {
      const p = node(all.get(cur.task.parentId), true);
      if (p === cur) break;
      if (!p.children.includes(cur)) p.children.push(cur);
      cur.child = true;
      cur = p;
    }
  }
  const memo = new Map();
  const gkey = (n) => {
    if (memo.has(n)) return memo.get(n);
    const own = keyFn(n.task);
    let k = own.key;
    if (!own.has && n.children.length) {
      let best = null;
      for (const c of n.children) {
        const ck = gkey(c);
        if (!best || cmp(ck, best) < 0) best = ck;
      }
      if (best && cmp(best, k) < 0) k = best;
    }
    memo.set(n, k);
    return k;
  };
  const sortRec = (list) => {
    list.sort((a, b) => cmp(gkey(a), gkey(b)));
    list.forEach((n) => sortRec(n.children));
    return list;
  };
  const roots = sortRec([...nodes.values()].filter((n) => !n.child));
  return { roots, key: gkey };
}

/* ───────────── 그리기: 할 일 ───────────── */
const prioIcon = (t) => {
  if (!t.priority) return '';
  const emoji = (t.priority.match(/^\S+/) || [''])[0];
  const label = /\d/.test(emoji) ? `P${t.priorityRank}` : emoji;
  return `<span class="badge prio" title="${esc(t.priority)}">${esc(label)}</span>`;
};

function dueBadge(t, mode) {
  if (!t.dueYmd) return '';
  const d = daysBetween(todayYmd(), t.dueYmd);
  let cls = 'due';
  let text;
  if (t.done) text = shortDate(t.dueYmd);
  else if (d < 0) {
    cls += ' overdue';
    text = `🔥 D+${-d}`;
  } else if (d === 0) {
    cls += ' today';
    text = 'D-DAY';
  } else {
    if (d <= 3) cls += ' soon';
    text = `D-${d}`;
  }
  if (mode === 'due' && !t.done && d !== 0) text = `${shortDate(t.dueYmd)} · ${text}`;
  return `<span class="badge ${cls}" title="마감 ${esc(t.dueYmd)}">${text}</span>`;
}

function taskRow(t, { ghost, mode, kids }) {
  const urgent = !t.done && urgencyOf(t);
  const memo = t.memo && !ghost ? `<div class="memo" title="${esc(t.memo)}">${esc(t.memo)}</div>` : '';
  const title = `<span class="t-title">${t.icon ? esc(t.icon) + ' ' : ''}${esc(t.title)}</span>`;
  const linked = t.url ? `<a class="t-link" href="${esc(t.url)}" target="_blank" rel="noopener" title="노션에서 열기">${title}</a>` : title;
  return `
    <div class="row${t.done ? ' done' : ''}${ghost ? ' ghost' : ''}${urgent ? ' u-' + urgent : ''}" data-id="${esc(t.id)}">
      ${ghost ? '<span class="ghost-mark" aria-hidden="true">📁</span>' : `<button type="button" class="check" role="checkbox" aria-checked="${t.done}" aria-label="${esc(t.title)} 완료"></button>`}
      <div class="t-main">${linked}${memo}</div>
      <div class="badges">${kids ? `<span class="badge kids" title="하위 항목">⤷${kids}</span>` : ''}${dueBadge(t, mode)}${prioIcon(t)}</div>
    </div>`;
}

function renderNodes(nodes, mode) {
  return nodes
    .map((n) => {
      const kids = n.children.length;
      return `<li class="node${kids ? ' group' : ''}">${taskRow(n.task, { ghost: n.ghost, mode, kids })}${
        kids ? `<ul class="kids">${renderNodes(n.children, mode)}</ul>` : ''
      }</li>`;
    })
    .join('');
}

function sectionOf(mode, key) {
  if (mode === 'priority') {
    const rank = key[0];
    if (rank >= 99) return { id: 'none', label: '우선순위 없음' };
    const p = state.priorities.find((x) => x.rank === rank);
    return { id: 'p' + rank, label: p ? p.name : `${rank}순위` };
  }
  if (mode === 'due') {
    const d = key[0];
    if (d === FAR) return { id: 'none', label: '마감일 없음' };
    const diff = daysBetween(todayYmd(), d);
    if (diff < 0) return { id: 'over', label: '🔥 마감 지남' };
    if (diff === 0) return { id: 'today', label: '⏰ 오늘' };
    if (diff <= 7) return { id: 'week', label: '📌 일주일 안' };
    return { id: 'later', label: '🗓️ 그 뒤' };
  }
  return null;
}

function renderList(mode) {
  let ids = baseVisible();
  if (mode === 'urgent') ids = ids.filter((t) => urgencyOf(t));
  const { roots, key } = buildGroups(state.tasks, ids.map((t) => t.id), KEYS[mode]);
  if (!roots.length) {
    return mode === 'urgent'
      ? '<p class="empty">긴급한 일이 없어요 🎉</p>'
      : '<p class="empty">할 일이 없어요! 고양이랑 쉬어요 🐾</p>';
  }
  if (mode !== 'priority' && mode !== 'due') return `<ul class="tree">${renderNodes(roots, mode)}</ul>`;
  // 우선순위·마감순: 구간 제목을 끼워 넣되, 묶음은 쪼개지 않음
  let html = '';
  let cur = null;
  let buf = [];
  const flush = () => {
    if (buf.length) html += `<ul class="tree">${renderNodes(buf, mode)}</ul>`;
    buf = [];
  };
  for (const r of roots) {
    const sec = sectionOf(mode, key(r));
    if (!cur || sec.id !== cur) {
      flush();
      html += `<h4 class="divider">${esc(sec.label)}</h4>`;
      cur = sec.id;
    }
    buf.push(r);
  }
  flush();
  return html;
}

/* ───────────── 그리기: 주간 ───────────── */
function weekRange(offset = state.week.offset) {
  const mon = addDays(weekStart(new Date()), offset * 7);
  return { mon, start: ymd(mon), end: ymd(addDays(mon, 6)) };
}

function renderWeek() {
  const sheet = sheets.week;
  const { mon, start } = weekRange();
  const data = state.week.cache.get(start);
  const today = todayYmd();
  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i)));
  const tmap = data ? data.taskMap : new Map();
  const events = data
    ? data.events.map((e) => ({ ...e, s: localYmd(e.start), e: localYmd(e.end || e.start) })).sort((a, b) => cmp([a.s, a.start], [b.s, b.start]))
    : [];
  const all = [...tmap.values()];

  const perDay = days.map((day) => {
    const evs = events.filter((e) => e.s <= day && day <= e.e);
    const due = all.filter((t) => !t.context && t.dueYmd === day);
    const under = new Set();
    for (const ev of evs) {
      if ((ev.s < start ? start : ev.s) === day) ev.taskIds.forEach((id) => tmap.has(id) && under.add(id));
    }
    const holiday = evs.some((e) => /공휴일|휴일|holiday/i.test(e.kind || ''));
    return { day, evs, due, under, holiday, done: due.filter((t) => t.done).length };
  });

  const strip = perDay
    .map(({ day, evs, due, holiday, done }) => {
      const d = parseYmd(day);
      const dow = d.getDay();
      const pct = due.length ? done / due.length : 0;
      const C = 94.25;
      const dots = evs
        .slice(0, 3)
        .map((e) => `<i style="background:${notionColor(e.kindColor)[1]}"></i>`)
        .join('');
      return `<button type="button" class="day${day === today ? ' is-today' : ''}${holiday || dow === 0 ? ' sun' : dow === 6 ? ' sat' : ''}" data-day="${day}" title="${esc(shortDate(day))} · 할 일 ${due.length}개, 일정 ${evs.length}개">
        <span class="dow">${DOW[dow]}</span>
        <span class="ring-wrap"><svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="ring-bg" cx="18" cy="18" r="15"/>${
          done ? `<circle class="ring-fill" cx="18" cy="18" r="15" stroke-dasharray="${(pct * C).toFixed(1)} ${C}"/>` : ''
        }</svg><span class="num">${d.getDate()}</span>${due.length && done === due.length ? '<span class="paw">🐾</span>' : ''}</span>
        <span class="dots">${dots}</span>
      </button>`;
    })
    .join('');

  let body;
  if (!data && state.week.loading) body = '<p class="empty">일정을 불러오는 중… 🐾</p>';
  else if (!data && state.week.error) body = `<p class="empty err">${esc(state.week.error)}<br><button type="button" class="ghost-btn" data-act="week-retry">다시 시도</button></p>`;
  else {
    body = perDay
      .map(({ day, evs, due, under }) => {
        const d = parseYmd(day);
        const evHtml = evs
          .map((ev) => {
            const [bg, fg] = notionColor(ev.kindColor);
            const multi = ev.s !== ev.e;
            const first = (ev.s < start ? start : ev.s) === day;
            const time = timeText(ev.start);
            const tEnd = ev.end ? timeText(ev.end) : '';
            const linked = first
              ? ev.taskIds.map((id) => tmap.get(id)).filter(Boolean).sort((a, b) => cmp(KEYS.due(a).key, KEYS.due(b).key))
              : [];
            const title = ev.url ? `<a href="${esc(ev.url)}" target="_blank" rel="noopener">${esc(ev.title)}</a>` : esc(ev.title);
            if (multi && !first) {
              // 여러 날 이어지는 일정은 둘째 날부터 한 줄로 짧게
              return `<li class="event cont" style="--ev-bg:${bg};--ev-fg:${fg}"><div class="ev-row"><span class="ev-bar"></span>
                <div class="ev-main"><div class="ev-title">${title} <span class="ev-range">~ ${esc(shortDate(ev.e))}</span></div></div></div></li>`;
            }
            return `<li class="event" style="--ev-bg:${bg};--ev-fg:${fg}">
              <div class="ev-row">
                <span class="ev-bar"></span>
                <div class="ev-main">
                  <div class="ev-title">${time ? `<span class="ev-time">${time}${tEnd && !multi ? '~' + tEnd : ''}</span>` : ''}${title}</div>
                  <div class="ev-meta">${ev.kind ? `<span class="ev-kind">${esc(ev.kind)}</span>` : ''}${
                    multi ? `<span class="ev-range">${esc(shortDate(ev.s))} ~ ${esc(shortDate(ev.e))}</span>` : ''
                  }</div>
                  ${ev.memo ? `<div class="memo">${esc(ev.memo)}</div>` : ''}
                </div>
              </div>
              ${linked.length ? `<ul class="kids ev-tasks">${linked.map((t) => `<li class="node">${taskRow(t, { mode: 'due' })}</li>`).join('')}</ul>` : ''}
            </li>`;
          })
          .join('');
        const rest = due.filter((t) => !under.has(t.id));
        const { roots } = buildGroups(tmap, rest.map((t) => t.id), KEYS.priority);
        const tasksHtml = roots.length ? `<ul class="tree">${renderNodes(roots, 'week')}</ul>` : '';
        const empty = !evHtml && !tasksHtml ? '<p class="day-empty">—</p>' : '';
        return `<section class="day-sec${day === today ? ' is-today' : ''}" data-day="${day}">
          <h4 class="day-head"><span>${d.getMonth() + 1}/${d.getDate()} (${DOW[d.getDay()]})</span>${day === today ? '<em>오늘</em>' : ''}
            <button type="button" class="mini-add" data-add="event" data-date="${day}" title="이 날 일정 추가">＋</button></h4>
          ${evHtml ? `<ul class="events">${evHtml}</ul>` : ''}${tasksHtml}${empty}
        </section>`;
      })
      .join('');
  }

  $('.week-label', sheet).textContent = weekLabel(mon);
  $('.week-strip', sheet).innerHTML = strip;
  $('.sheet-body', sheet).innerHTML = body;
  $('.sheet-tab .count', sheet).textContent = '';
}

/* ───────────── 메모장 묶음 ───────────── */
const sheets = {};

function buildSheets() {
  TABS.forEach((t, n) => {
    const el = document.createElement('section');
    el.className = 'sheet';
    el.dataset.tab = t.id;
    // 메모장마다 조금씩 다르게 찢어진 종이 (오른쪽·아래가 찢긴 모양)
    el.style.setProperty('--torn', tornPath(41 + n * 17, { top: 0.8, right: 5, bottom: 4.5, left: 0.6 }));
    const isWeek = t.id === 'week';
    el.innerHTML = `
      <div class="paper" aria-hidden="true"></div>
      <button type="button" class="sheet-tab" data-tab="${t.id}"><span class="tab-ic">${t.icon}</span><span class="tab-lb">${t.label}</span><span class="count"></span></button>
      <div class="sheet-inner">
        <header class="sheet-head">
          ${isWeek
            ? `<div class="wk-nav"><strong class="week-label"></strong>
                <button type="button" class="nav-btn" data-act="week-prev" aria-label="지난주">‹</button>
                <button type="button" class="nav-btn today-btn" data-act="week-today">오늘</button>
                <button type="button" class="nav-btn" data-act="week-next" aria-label="다음 주">›</button></div>`
            : `<div class="sh-title"><strong>${t.title}</strong><span class="sh-sub"></span></div>`}
          <div class="add-btns">
            <button type="button" class="add-btn" data-add="task">＋ 할 일</button>
            <button type="button" class="add-btn" data-add="event">＋ 일정</button>
          </div>
        </header>
        ${isWeek ? '<div class="week-strip"></div>' : ''}
        <div class="sheet-body"></div>
      </div>`;
    els.stack.appendChild(el);
    sheets[t.id] = el;
  });
  // 메모장 뒤에 깔린 종이 조각들
  $('.scrap.kraft').style.clipPath = tornPath(7, { top: 4, right: 5, bottom: 5, left: 4, step: 1.8 });
  $('.scrap.print').style.clipPath = tornPath(23, { top: 4, right: 5, bottom: 4, left: 5, step: 1.8 });
}

function visibleTabs() {
  // 긴급 메모장은 긴급한 일이 있을 때만 (마지막 긴급을 체크하면 잠깐 보여준 뒤 사라짐)
  return TABS.map((t) => t.id).filter((id) => id !== 'urgent' || urgentTasks().length > 0 || Date.now() < state.urgentGrace);
}

function layoutStack() {
  const vis = visibleTabs();
  state.stack = state.stack.filter((id) => vis.includes(id));
  for (const id of vis) if (!state.stack.includes(id)) state.stack.push(id);
  for (const t of TABS) {
    const el = sheets[t.id];
    const d = state.stack.indexOf(t.id);
    if (d < 0) {
      el.hidden = true;
      el.classList.remove('front', 'pulling');
      continue;
    }
    el.hidden = false;
    el.style.setProperty('--i', vis.indexOf(t.id));
    el.style.setProperty('--n', vis.length);
    el.style.setProperty('--d', d);
    el.style.setProperty('--rot', d === 0 ? '0deg' : d % 2 ? '0.7deg' : '-0.6deg');
    el.style.zIndex = 50 - d;
    el.classList.toggle('front', d === 0);
    $('.sheet-inner', el).inert = d !== 0;
    $('.sheet-tab', el).setAttribute('aria-selected', d === 0);
  }
}

// slide: 새 메모장이 어느 쪽으로 빠졌다 들어올지 (1 오른쪽, -1 왼쪽, 없으면 기본)
function activate(id, { animate = true, slide = 0 } = {}) {
  if (!sheets[id] || state.stack[0] === id) return;
  const from = state.stack.indexOf(id);
  state.stack = [id, ...state.stack.filter((x) => x !== id)];
  try {
    localStorage.setItem('todo-cat:tab', id);
  } catch {
    /* 무시 */
  }
  const el = sheets[id];
  if (animate && from > 0 && !reduceMotion.matches) {
    el.style.setProperty('--fd', from);
    if (slide) {
      el.style.setProperty('--slide', slide > 0 ? '36%' : '-36%');
      el.style.setProperty('--slide-rot', slide > 0 ? '6deg' : '-6deg');
    }
    el.classList.remove('pulling');
    el.getBoundingClientRect();
    el.classList.add('pulling');
    el.addEventListener(
      'animationend',
      () => {
        el.classList.remove('pulling');
        el.style.removeProperty('--slide');
        el.style.removeProperty('--slide-rot');
      },
      { once: true }
    );
  }
  layoutStack();
  if (id === 'week') ensureWeek();
}

function renderAll() {
  const urgentBefore = state.stack.includes('urgent');
  layoutStack();
  const hasUrgent = state.stack.includes('urgent');
  // 긴급이 새로 생기면 기본 메모장보다 앞으로
  if (hasUrgent && (!urgentBefore || !state.urgentSeen) && state.loaded) {
    state.urgentSeen = true;
    activate('urgent', { animate: urgentBefore });
  }
  if (!hasUrgent) state.urgentSeen = false;

  const st = stats();
  for (const t of TABS) {
    if (t.id === 'week') continue;
    const el = sheets[t.id];
    const body = $('.sheet-body', el);
    if (!state.loaded) body.innerHTML = state.error ? errorHtml(state.error) : '<p class="empty">할 일을 불러오는 중… 🐾</p>';
    else body.innerHTML = renderList(t.id);
    const count = t.id === 'urgent' ? st.urgent : st.remaining;
    $('.sheet-tab .count', el).textContent = state.loaded && count ? count : '';
    $('.sh-sub', el).textContent = !state.loaded
      ? ''
      : t.id === 'urgent'
        ? `${st.urgent}개 · 마감 지남${S().urgentToday ? '/오늘 마감' : ''}`
        : `남은 할 일 ${st.remaining}개${st.urgent ? ` · 긴급 ${st.urgent}` : ''}`;
  }
  renderWeek();
  if (brain) brain.refresh();
}

function errorHtml(msg) {
  return `<div class="empty err"><p>😿 ${esc(msg)}</p><button type="button" class="ghost-btn" data-act="retry">다시 시도</button></div>`;
}

/* ───────────── 데이터 ───────────── */
async function loadTasks({ quiet = false } = {}) {
  try {
    const r = await api.tasks();
    const map = new Map();
    for (const t of r.tasks) map.set(t.id, derive(t));
    // 이번에 체크한 항목은 목록에서 바로 사라지지 않게 유지
    for (const id of state.sessionDone) {
      const old = state.tasks.get(id);
      if (old && !map.has(id) && old.done) map.set(id, old);
    }
    state.tasks = map;
    if (r.priorities && r.priorities.length) state.priorities = r.priorities;
    state.loaded = true;
    state.error = null;
    state.lastFetch = Date.now();
    els.dot.dataset.state = api.mode;
  } catch (e) {
    state.error = e.message;
    els.dot.dataset.state = 'error';
    if (state.loaded && !quiet) toast('새로고침 실패: ' + e.message);
  }
  renderAll();
}

async function ensureWeek(force = false) {
  const { start, end } = weekRange();
  const c = state.week.cache.get(start);
  if (c && !force && Date.now() - c.at < 5 * 60000) return renderWeek();
  state.week.loading = true;
  state.week.error = null;
  renderWeek();
  try {
    const data = await api.week(start, end);
    const taskMap = new Map(data.tasks.map((t) => [t.id, derive(t)]));
    state.week.cache.set(start, { ...data, taskMap, at: Date.now() });
  } catch (e) {
    state.week.error = e.message;
  }
  state.week.loading = false;
  renderWeek();
}

async function loadMeta() {
  try {
    const m = await api.meta();
    if (m.priorities && m.priorities.length) state.priorities = m.priorities;
    state.kinds = m.kinds || [];
  } catch {
    /* 추가 창에서 기본값 사용 */
  }
}

function findTask(id) {
  if (state.tasks.has(id)) return state.tasks.get(id);
  for (const c of state.week.cache.values()) if (c.taskMap.has(id)) return c.taskMap.get(id);
  return null;
}

function setDoneLocal(id, done) {
  const base = findTask(id);
  if (!base) return;
  const upd = (m) => m.has(id) && m.set(id, { ...m.get(id), done });
  upd(state.tasks);
  for (const c of state.week.cache.values()) upd(c.taskMap);
  if (!state.tasks.has(id)) state.tasks.set(id, { ...base, done, context: false });
}

async function toggleTask(id) {
  const t = findTask(id);
  if (!t) return;
  const next = !t.done;
  if (next) state.sessionDone.add(id);
  const wasUrgent = stats().urgent;
  setDoneLocal(id, next);
  if (next && wasUrgent && !stats().urgent && state.stack.includes('urgent')) {
    state.urgentGrace = Date.now() + 1400;
    setTimeout(renderAll, 1500);
  }
  renderAll();
  if (next) catCheer();
  try {
    await api.setDone(id, next);
  } catch (e) {
    setDoneLocal(id, !next);
    renderAll();
    toast('저장하지 못했어요: ' + e.message);
  }
}

function catCheer() {
  const left = stats().remaining;
  if (!brain) return;
  brain.say(left ? `잘했어요! 이제 <b>${left}</b>개 남았다옹 🐾` : '다 끝냈다옹!! 최고야 ✨🎉');
  cat.poke();
}

/* ───────────── 추가하기 ───────────── */
function parentOptions() {
  const open = [...state.tasks.values()].filter((t) => !t.context && !t.done);
  const ids = new Set(open.map((t) => t.id));
  const { roots } = buildGroups(state.tasks, [...ids], KEYS.basic);
  const out = [];
  const walk = (nodes, depth) => {
    for (const n of nodes) {
      if (!n.ghost) out.push({ id: n.task.id, title: n.task.title, priority: n.task.priority, depth });
      walk(n.children, depth + (n.ghost ? 0 : 1));
    }
  };
  walk(roots, 0);
  return out;
}

function addTask(defaults = {}) {
  openTaskForm(els.modal, {
    priorities: state.priorities,
    parents: parentOptions(),
    defaults,
    async onSubmit(data) {
      const r = await api.addTask(data);
      const created = [r.task, ...(r.subtasks || [])].filter(Boolean);
      for (const t of created) state.tasks.set(t.id, derive(t));
      state.week.cache.clear();
      renderAll();
      if (state.stack[0] === 'week') ensureWeek(true);
      toast(created.length > 1 ? `할 일 ${created.length}개를 추가했어요 ✏️` : '할 일을 추가했어요 ✏️');
    },
  });
}

function addEvent(defaults = {}) {
  const open = [...state.tasks.values()].filter((t) => !t.context && !t.done);
  openEventForm(els.modal, {
    kinds: state.kinds,
    tasks: open,
    defaults: { date: defaults.date || todayYmd() },
    async onSubmit(data) {
      await api.addEvent(data);
      state.week.cache.clear();
      // 추가한 날짜가 있는 주로 이동해서 보여주기
      const target = weekStart(parseYmd(localYmd(data.start)));
      state.week.offset = Math.round((target - weekStart(new Date())) / (7 * 86400000));
      activate('week');
      await ensureWeek(true);
      toast('일정을 추가했어요 📅');
    },
  });
}

/* ───────────── 설정 적용 ───────────── */
// 테마 버튼: ◐ 자동 → ☀ 라이트 → ☽ 다크 → ◐ …
const THEME_NEXT = { auto: 'light', light: 'dark', dark: 'auto' };
const THEME_NAME = { auto: '자동 (기기 설정 따라)', light: '라이트', dark: '다크' };

let lastInterval = null;
// source: 'local' | 'remote' | 'preview'(설정 창에서 저장 전 미리보기), bgImage: 미리보기용 배경 이미지
function applySettings(s, source, bgImage = null) {
  const root = document.documentElement;
  const mode = THEME_NEXT[s.theme] ? s.theme : 'light';
  const dark = mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.classList.toggle('mono', !!s.mono);
  const tb = $('#btn-theme');
  tb.dataset.mode = mode;
  tb.title = `화면: ${THEME_NAME[mode]} · 누르면 ${THEME_NAME[THEME_NEXT[mode]]}`;

  for (const t of TABS) {
    const p = paperPalette(s.tabColors[t.id] || '#F5EFE0', dark);
    const el = sheets[t.id];
    for (const [k, v] of Object.entries(p)) el.style.setProperty('--' + k, v);
  }
  // 명언 메모는 '기본' 메모장과 같은 색
  const q = paperPalette(s.tabColors.basic || '#F5EFE0', dark);
  for (const k of ['paper', 'ink', 'sub', 'line']) els.app.style.setProperty('--q-' + k, q[k]);
  els.app.classList.toggle('no-deco', s.deco === false);
  els.app.classList.toggle('has-bg', s.background.mode !== 'none');
  els.app.classList.toggle('cat-left', s.cat.side === 'left');
  if (cat) cat.setCoat(s.cat.preset);
  applyBackground(s, bgImage);
  if (source !== 'preview') {
    if (brain && s.cat.interval !== lastInterval) brain.restart();
    lastInterval = s.cat.interval;
  }
  if (source) renderAll();
}

let bgSeq = 0;
async function applyBackground(s, previewImage = null) {
  const seq = ++bgSeq; // 늦게 도착한 이전 요청이 덮어쓰지 않게
  const bg = s.background;
  const layer = els.bg;
  layer.style.backgroundImage = '';
  layer.style.backgroundColor = '';
  layer.dataset.fit = bg.fit;
  layer.style.setProperty('--dim', bg.dim);
  layer.hidden = bg.mode === 'none';
  if (bg.mode === 'color') layer.style.backgroundColor = bg.color;
  else if (bg.mode === 'url' && /^https:\/\//i.test(bg.url)) layer.style.backgroundImage = `url(${JSON.stringify(bg.url)})`;
  else if (bg.mode === 'image' && previewImage) layer.style.backgroundImage = `url(${JSON.stringify(previewImage)})`;
  else if (bg.mode === 'image') {
    const c = cachedBackground();
    if (c && c.image && (c.version === bg.version || api.mode !== 'live')) {
      layer.style.backgroundImage = `url(${JSON.stringify(c.image)})`;
    } else if (api.mode === 'live') {
      try {
        const r = await api.getBackground();
        if (r.image && seq === bgSeq) {
          cacheBackground(r.version, r.image);
          layer.style.backgroundImage = `url(${JSON.stringify(r.image)})`;
        }
      } catch {
        /* 배경 없이 */
      }
    }
  }
}

// 설정 창의 [저장]에서 부름: 이미지를 서버(+이 기기)에 올리고 버전 번호를 돌려줌
async function saveBackgroundImage(image) {
  let version = Date.now();
  if (api.mode === 'live' && store.remote() !== 'nokv') {
    const r = await api.putBackground(image);
    version = r.version || version;
  }
  cacheBackground(version, image);
  return version;
}

async function deleteBackgroundImage() {
  if (api.mode === 'live' && store.remote() !== 'nokv') {
    try {
      await api.putBackground(null);
    } catch {
      /* 무시 */
    }
  }
  try {
    localStorage.removeItem('todo-cat:bg');
  } catch {
    /* 무시 */
  }
}

/* ───────────── 알림 ───────────── */
let toastTimer;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3200);
}

/* ───────────── 시작 ───────────── */
buildSheets();
const cat = createCat(els.cat);
let brain = null;
const music = createMusic(els.music, ({ active, title }) => {
  els.music.classList.toggle('on', active);
  els.app.classList.toggle('music-on', active); // 말풍선만 음악 창 아래로 (고양이·메모장은 그대로)
  $('.music-title', els.music).textContent = title || '유튜브 음악';
  els.music.title = title || '';
  if (brain) brain.musicChanged();
});
applySettings(S());

brain = createBrain({
  cat,
  bubble: els.bubble,
  modeBar: els.modes,
  fxLayer: els.fx,
  music,
  getSettings: S,
  getStats: stats,
  loadQuotes: () => api.quotes(),
  actions: {
    open: (url) => window.open(url, '_blank', 'noopener'),
    openUrgent: () => (state.stack.includes('urgent') ? activate('urgent') : null),
  },
});

// 처음 보여줄 메모장: 긴급이 있으면 긴급, 아니면 지난번에 보던 것
try {
  const last = localStorage.getItem('todo-cat:tab');
  if (last && last !== 'urgent' && TABS.some((t) => t.id === last)) state.stack = [last];
} catch {
  /* 무시 */
}
if (!state.stack.length) state.stack = ['basic'];
layoutStack();
renderAll();

els.cat.addEventListener('click', () => brain.click());

els.stack.addEventListener('click', (e) => {
  const tab = e.target.closest('.sheet-tab');
  if (tab) return activate(tab.dataset.tab);
  const sheet = e.target.closest('.sheet');
  if (sheet && !sheet.classList.contains('front')) return activate(sheet.dataset.tab);
  const check = e.target.closest('.check');
  if (check) return toggleTask(check.closest('.row').dataset.id);
  const add = e.target.closest('[data-add]');
  if (add) return add.dataset.add === 'task' ? addTask() : addEvent({ date: add.dataset.date });
  const day = e.target.closest('.day');
  if (day) {
    const sec = sheets.week.querySelector(`.day-sec[data-day="${day.dataset.day}"]`);
    if (sec) {
      sec.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
      sec.classList.remove('flash');
      sec.getBoundingClientRect();
      sec.classList.add('flash');
    }
    return;
  }
  const memo = e.target.closest('.memo');
  if (memo) return memo.classList.toggle('open');
  const act = e.target.closest('[data-act]');
  if (!act) return;
  switch (act.dataset.act) {
    case 'week-prev':
      state.week.offset--;
      return ensureWeek();
    case 'week-next':
      state.week.offset++;
      return ensureWeek();
    case 'week-today':
      state.week.offset = 0;
      return ensureWeek();
    case 'week-retry':
      return ensureWeek(true);
    case 'retry':
      return loadTasks();
  }
});

/* ───────────── 손가락으로 밀어서 메모장 넘기기 (휴대폰·태블릿) ─────────────
 * 쉽게 넘어가지 않도록 둔하게: 옆으로 충분히(메모장 너비의 35%, 최소 100px) 밀고,
 * 위아래보다 옆으로 훨씬 더(2.5배) 움직였을 때만. 목록을 위아래로 스크롤할 때는 넘어가지 않음 */
function setupSwipe() {
  let t0 = null;
  const reset = () => (t0 = null);
  els.stack.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1 || !els.modal.hidden) return reset();
      const p = e.touches[0];
      if (p.clientX < 24 || p.clientX > innerWidth - 24) return reset(); // 화면 가장자리는 휴대폰 '뒤로 가기' 몸짓
      t0 = { x: p.clientX, y: p.clientY, at: performance.now(), maxY: 0 };
    },
    { passive: true }
  );
  els.stack.addEventListener(
    'touchmove',
    (e) => {
      if (!t0) return;
      if (e.touches.length !== 1) return reset();
      t0.maxY = Math.max(t0.maxY, Math.abs(e.touches[0].clientY - t0.y));
    },
    { passive: true }
  );
  els.stack.addEventListener('touchcancel', reset, { passive: true });
  els.stack.addEventListener(
    'touchend',
    (e) => {
      if (!t0) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - t0.x;
      const dy = Math.max(t0.maxY, Math.abs(p.clientY - t0.y));
      const quick = performance.now() - t0.at < 900;
      reset();
      const need = Math.max(100, els.stack.clientWidth * 0.35);
      if (!quick || Math.abs(dx) < need || Math.abs(dx) < dy * 2.5) return;
      if (document.querySelector('.sheet.pulling')) return; // 넘어가는 중
      const order = visibleTabs();
      const i = order.indexOf(state.stack[0]);
      const step = dx < 0 ? 1 : -1; // 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전
      const next = order[(i + step + order.length) % order.length];
      if (next && next !== state.stack[0]) activate(next, { slide: step });
    },
    { passive: true }
  );
}
setupSwipe();

els.music.addEventListener('click', (e) => {
  const b = e.target.closest('[data-music]');
  if (!b) return;
  if (b.dataset.music === 'toggle') music.toggle();
  if (b.dataset.music === 'next') music.next();
  if (b.dataset.music === 'stop') music.stop();
});

function openSettingsPanel(start = null) {
  openSettings(
    els.modal,
    {
      store,
      conn,
      api,
      toast,
      preview: (draft, bgImage) => applySettings(draft, 'preview', bgImage),
      saveBackgroundImage,
      deleteBackgroundImage,
      reopen: (next) => setTimeout(() => openSettingsPanel(next), 50),
    },
    start
  );
}
$('#btn-settings').addEventListener('click', () => openSettingsPanel());
$('#btn-refresh').addEventListener('click', async (e) => {
  e.currentTarget.classList.add('spin');
  state.sessionDone.clear();
  brain.resetQuotes();
  await Promise.all([loadTasks(), state.stack[0] === 'week' ? ensureWeek(true) : null, store.pull()]);
  state.week.cache.clear();
  if (state.stack[0] === 'week') ensureWeek(true);
  $('#btn-refresh').classList.remove('spin');
  toast('새로고침 했어요 🐾');
});
$('#btn-theme').addEventListener('click', () => {
  store.update({ theme: THEME_NEXT[S().theme] || 'auto' });
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => S().theme === 'auto' && applySettings(S()));

// 다른 기기에서 바꾼 설정·할 일을 다시 볼 때 가져오기
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  store.pull();
  if (Date.now() - state.lastFetch > 60000) loadTasks({ quiet: true });
  if (state.stack[0] === 'week') ensureWeek();
});
setInterval(() => document.visibilityState === 'visible' && loadTasks({ quiet: true }), 3 * 60000);
setInterval(() => brain.refresh(), 60000); // 점심시간·날짜 바뀜 반영

await store.pull();
await Promise.all([loadTasks(), loadMeta()]);
brain.start();
if (state.stack[0] === 'week') ensureWeek();
