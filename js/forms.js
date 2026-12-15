// 할 일 추가 · 일정 추가 창
import { esc, notionColor, pad } from './util.js';

/**
 * 창 열기. beforeClose()가 false를 돌려주면 닫지 않음 (저장 안 한 설정 확인용).
 * close(true)는 확인 없이 바로 닫기
 */
function openModal(modal, html, { onOpen, wide, beforeClose } = {}) {
  if (modal._close) modal._close(true); // 이전 창의 이벤트 정리
  modal.innerHTML = `<div class="modal-back" data-close></div><div class="modal-card${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="m-title">${html}</div>`;
  modal.hidden = false;
  const card = modal.querySelector('.modal-card');
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  const onClick = (e) => {
    if (e.target.closest('[data-close]')) close();
  };
  function close(force = false) {
    if (!force && beforeClose && beforeClose() === false) return false;
    modal.hidden = true;
    modal.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    modal.removeEventListener('click', onClick);
    if (modal._close === close) modal._close = null;
    return true;
  }
  modal._close = close;
  document.addEventListener('keydown', onKey);
  modal.addEventListener('click', onClick);
  if (onOpen) onOpen(card, close);
  const first = card.querySelector('input:not([type=hidden]), textarea, select');
  if (first) setTimeout(() => first.focus(), 30);
  return { card, close };
}

const prioEmoji = (name) => (name ? (String(name).match(/^\S+/) || [''])[0] : '');

function tzOffset() {
  const m = -new Date().getTimezoneOffset();
  const s = m >= 0 ? '+' : '-';
  return `${s}${pad(Math.floor(Math.abs(m) / 60))}:${pad(Math.abs(m) % 60)}`;
}

/* ───────────── 할 일 추가 ───────────── */
export function openTaskForm(modal, { priorities, parents, defaults = {}, onSubmit }) {
  const prioChips = [{ name: '', label: '없음' }]
    .concat(priorities.map((p) => ({ name: p.name, label: p.name })))
    .map(
      (p, i) => `<label class="chip"><input type="radio" name="priority" value="${esc(p.name)}"${(defaults.priority || '') === p.name || (!defaults.priority && i === 0) ? ' checked' : ''}><span>${esc(p.label)}</span></label>`
    )
    .join('');
  const parentOpts = parents
    .map((p) => `<option value="${esc(p.id)}" data-priority="${esc(p.priority || '')}"${defaults.parentId === p.id ? ' selected' : ''}>${p.depth ? '　'.repeat(p.depth) + '└ ' : ''}${esc(prioEmoji(p.priority))} ${esc(p.title)}</option>`)
    .join('');

  const html = `
    <header class="m-head"><h2 id="m-title">✏️ 할 일 추가</h2><button type="button" class="icon-btn" data-close aria-label="닫기">✕</button></header>
    <form class="m-form" novalidate>
      <label class="field"><span class="lbl">할 일</span><input name="title" maxlength="300" placeholder="무엇을 해야 하나요?" required autocomplete="off"></label>
      <label class="field"><span class="lbl">상위 항목</span>
        <select name="parentId"><option value="">없음 — 새 할 일</option>${parentOpts}</select>
      </label>
      <div class="field"><span class="lbl">우선순위</span>
        <div class="chips prio-chips">${prioChips}</div>
        <p class="note inherit-note" hidden>🔗 상위 항목과 <b>같은 우선순위</b>로 저장돼요</p>
      </div>
      <div class="field"><span class="lbl">마감일</span>
        <div class="inline"><input type="date" name="due" value="${esc(defaults.due || '')}"><button type="button" class="ghost-btn" data-clear="due">비우기</button></div>
      </div>
      <label class="field"><span class="lbl">메모</span><textarea name="memo" rows="2" maxlength="1800" placeholder="(선택)"></textarea></label>
      <fieldset class="field subs">
        <legend class="lbl">하위 항목 <small>우선순위는 위와 같게 · 날짜는 따로 정하거나 비워두기</small></legend>
        <div class="sub-list"></div>
        <button type="button" class="ghost-btn add-sub">＋ 하위 항목 추가</button>
      </fieldset>
      <p class="form-error" role="alert"></p>
      <footer class="m-foot"><button type="button" class="ghost-btn" data-close>취소</button><button type="submit" class="primary-btn">저장</button></footer>
    </form>`;

  return openModal(modal, html, {
    onOpen(card, close) {
      const form = card.querySelector('form');
      const subList = card.querySelector('.sub-list');
      const note = card.querySelector('.inherit-note');
      const addSub = (title = '', due = '') => {
        const row = document.createElement('div');
        row.className = 'sub-row';
        row.innerHTML = `<input name="sub-title" placeholder="하위 할 일" maxlength="300" value="${esc(title)}" autocomplete="off"><input type="date" name="sub-due" value="${esc(due)}" aria-label="하위 항목 마감일"><button type="button" class="icon-btn rm" aria-label="빼기">✕</button>`;
        subList.appendChild(row);
        row.querySelector('input').focus();
      };
      const syncParent = () => {
        const opt = form.parentId.selectedOptions[0];
        const inherited = opt && opt.value ? opt.dataset.priority : null;
        const radios = form.querySelectorAll('input[name=priority]');
        radios.forEach((r) => {
          r.disabled = inherited !== null;
          if (inherited !== null) r.checked = r.value === inherited;
        });
        note.hidden = inherited === null;
      };
      form.parentId.addEventListener('change', syncParent);
      syncParent();
      card.querySelector('.add-sub').addEventListener('click', () => addSub());
      subList.addEventListener('click', (e) => {
        if (e.target.closest('.rm')) e.target.closest('.sub-row').remove();
      });
      card.querySelector('[data-clear=due]').addEventListener('click', () => (form.due.value = ''));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = card.querySelector('.form-error');
        const title = form.elements.title.value.trim();
        if (!title) {
          err.textContent = '할 일 제목을 적어주세요';
          form.elements.title.focus();
          return;
        }
        const subtasks = [...subList.querySelectorAll('.sub-row')]
          .map((r) => ({ title: r.querySelector('[name=sub-title]').value.trim(), due: r.querySelector('[name=sub-due]').value || null }))
          .filter((s) => s.title);
        const checked = form.querySelector('input[name=priority]:checked');
        const data = {
          title,
          parentId: form.parentId.value || null,
          priority: checked && checked.value ? checked.value : null,
          due: form.due.value || null,
          memo: form.memo.value.trim(),
          subtasks,
        };
        const btn = form.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = '저장 중…';
        try {
          await onSubmit(data);
          close();
        } catch (ex) {
          err.textContent = ex.message;
          btn.disabled = false;
          btn.textContent = '저장';
        }
      });
    },
  });
}

/* ───────────── 일정 추가 ───────────── */
export function openEventForm(modal, { kinds, tasks = [], defaults = {}, onSubmit }) {
  const kindChips = kinds
    .map((k, i) => {
      const [bg, fg] = notionColor(k.color);
      return `<label class="chip kind" style="--chip-bg:${bg};--chip-fg:${fg}"><input type="radio" name="kind" value="${esc(k.name)}"${i === 0 ? ' checked' : ''}><span>${esc(k.name)}</span></label>`;
    })
    .join('');
  const taskOpts = tasks.map((t) => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('');
  const html = `
    <header class="m-head"><h2 id="m-title">📅 일정 추가</h2><button type="button" class="icon-btn" data-close aria-label="닫기">✕</button></header>
    <form class="m-form" novalidate>
      <label class="field"><span class="lbl">일정</span><input name="title" maxlength="300" placeholder="어떤 일정인가요?" required autocomplete="off"></label>
      <div class="field"><span class="lbl">날짜</span>
        <div class="inline wrap">
          <input type="date" name="start" value="${esc(defaults.date || '')}" required aria-label="시작일">
          <span class="tilde">~</span>
          <input type="date" name="end" aria-label="종료일 (선택)">
        </div>
        <p class="note">하루 일정이면 뒤쪽 날짜는 비워두세요</p>
      </div>
      <div class="field"><span class="lbl">시간 <small>(선택)</small></span>
        <div class="inline wrap">
          <input type="time" name="startTime" aria-label="시작 시간"><span class="tilde">~</span><input type="time" name="endTime" aria-label="끝나는 시간">
          <button type="button" class="ghost-btn" data-clear="time">비우기</button>
        </div>
      </div>
      ${kinds.length ? `<div class="field"><span class="lbl">일정 종류</span><div class="chips">${kindChips}</div></div>` : ''}
      <label class="field"><span class="lbl">메모</span><textarea name="memo" rows="2" maxlength="1800" placeholder="(선택)"></textarea></label>
      ${tasks.length ? `<label class="field"><span class="lbl">관련 할 일 <small>(선택 · Ctrl·Cmd 누르고 여러 개)</small></span><select name="taskIds" multiple size="4">${taskOpts}</select></label>` : ''}
      <p class="form-error" role="alert"></p>
      <footer class="m-foot"><button type="button" class="ghost-btn" data-close>취소</button><button type="submit" class="primary-btn">저장</button></footer>
    </form>`;

  return openModal(modal, html, {
    onOpen(card, close) {
      const form = card.querySelector('form');
      card.querySelector('[data-clear=time]').addEventListener('click', () => {
        form.startTime.value = '';
        form.endTime.value = '';
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = card.querySelector('.form-error');
        const title = form.elements.title.value.trim();
        const sd = form.start.value;
        if (!title) return void (err.textContent = '일정 제목을 적어주세요');
        if (!sd) return void (err.textContent = '날짜를 골라주세요');
        const ed = form.end.value && form.end.value > sd ? form.end.value : '';
        const st = form.startTime.value;
        const et = form.endTime.value;
        const tz = tzOffset();
        let start = sd;
        let end = ed || null;
        if (st) {
          start = `${sd}T${st}:00${tz}`;
          if (et) end = `${ed || sd}T${et}:00${tz}`;
          else if (ed) end = `${ed}T${st}:00${tz}`;
          if (end && end <= start) end = null;
        }
        const kind = form.querySelector('input[name=kind]:checked');
        const data = {
          title,
          start,
          end,
          kind: kind ? kind.value : null,
          memo: form.memo.value.trim(),
          taskIds: form.taskIds ? [...form.taskIds.selectedOptions].map((o) => o.value) : [],
        };
        const btn = form.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = '저장 중…';
        try {
          await onSubmit(data);
          close();
        } catch (ex) {
          err.textContent = ex.message;
          btn.disabled = false;
          btn.textContent = '저장';
        }
      });
    },
  });
}

export { openModal };
