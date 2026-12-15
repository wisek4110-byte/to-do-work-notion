// 설정 창
import { TABS, PAPER_SWATCHES, PAPER_PRESETS, DEFAULT_SETTINGS, embedUrl, saveConnection, mergeSettings } from './settings.js';
import { CAT_PRESETS, catId, catImage } from './cat.js';
import { openModal } from './forms.js';
import { esc } from './util.js';

// 위쪽 테마 버튼과 같은 선 아이콘 (◐ 자동 · ☀ 라이트 · ☽ 다크)
const ICON = {
  auto: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path class="fill" d="M12 4a8 8 0 0 0 0 16z"/></svg>',
  light: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.35 5.35l1.6 1.6M17.05 17.05l1.6 1.6M5.35 18.65l1.6-1.6M17.05 6.95l1.6-1.6"/></svg>',
  dark: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.6 14.6A8 8 0 1 1 9.4 4.4a6.4 6.4 0 0 0 10.2 10.2z"/></svg>',
};

const seg = (name, value, options) =>
  `<div class="seg" role="radiogroup">${options
    .map(([v, label]) => `<label><input type="radio" name="${name}" value="${v}"${v === value ? ' checked' : ''}><span>${label}</span></label>`)
    .join('')}</div>`;

/** 이미지 파일 → 크기 줄인 data URL */
export async function shrinkImage(file, maxSide = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('이미지를 읽을 수 없어요'));
      i.src = url;
    });
    let quality = 0.84;
    let side = maxSide;
    for (let attempt = 0; attempt < 4; attempt++) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', quality);
      if (data.length < 2.6 * 1024 * 1024) return data;
      quality -= 0.12;
      side = Math.round(side * 0.8);
    }
    throw new Error('이미지가 너무 커요. 더 작은 이미지를 골라주세요');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 설정 창
 *  - 바꾸는 동안에는 화면에 미리보기만 하고, [저장]을 눌러야 이 기기 + 서버에 저장됨
 *  - [취소]·✕·Esc 로 닫으면 저장하기 전 상태로 되돌림
 *  ctx.preview(draft, bgImage)  미리보기
 *  ctx.saveBackgroundImage(dataUrl) → version,  ctx.deleteBackgroundImage()
 */
export function openSettings(modal, ctx, start = null) {
  const { store, conn, api, toast } = ctx;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let draft = clone(start ? start.draft : store.get());
  let pendingImage = start ? start.pendingImage : null; // 새로 고른 배경 이미지 (저장 전)
  let pendingRemove = start ? start.pendingRemove : false;
  let dirty = !!start;
  const s = draft;

  const paperRows = TABS.map(
    (t) => `
    <div class="paper-row" data-tab="${t.id}">
      <span class="paper-name">${t.icon} ${t.label}</span>
      <div class="swatches">${PAPER_SWATCHES.map((c) => `<button type="button" class="sw${c.toLowerCase() === String(s.tabColors[t.id]).toLowerCase() ? ' on' : ''}" style="--c:${c}" data-color="${c}" aria-label="${c}"></button>`).join('')}
        <label class="sw custom" title="직접 고르기"><input type="color" value="${esc(s.tabColors[t.id])}" aria-label="${t.label} 메모장 색 직접 고르기"></label>
      </div>
    </div>`
  ).join('');

  const curCat = catId(s.cat.preset);
  const catPresets = Object.entries(CAT_PRESETS)
    .map(([id, p]) => `<button type="button" class="cat-sw${curCat === id ? ' on' : ''}" data-preset="${id}"><img src="${catImage(id)}" alt="" loading="lazy"><span>${p.name}</span></button>`)
    .join('');

  const live = api.mode === 'live';
  const remote = store.remote();
  const syncText = !live
    ? '노션 연결 전이라 설정이 <b>이 기기에만</b> 저장돼요.'
    : remote === 'nokv'
      ? '서버에 설정 저장소(Upstash Redis)가 연결되지 않아 <b>이 기기에만</b> 저장돼요.'
      : '☁️ 설정은 서버에 저장되어 <b>어느 기기에서나 똑같이</b> 보여요.';
  const saveHint = ' 바꾼 뒤 맨 아래 <b>저장</b>을 눌러야 적용돼요.';

  const html = `
  <header class="m-head"><h2 id="m-title">⚙️ 위젯 설정</h2><button type="button" class="icon-btn" data-close aria-label="닫기">✕</button></header>
  <div class="m-form settings">
    <p class="sync-note">${syncText}${saveHint}</p>

    <section><h3>🎨 화면</h3>
      <div class="field"><span class="lbl">테마 <small>오른쪽 위 버튼으로도 ${ICON.auto} → ${ICON.light} → ${ICON.dark} 순서로 바뀌어요</small></span>${seg('theme', s.theme, [['auto', `${ICON.auto} 자동`], ['light', `${ICON.light} 라이트`], ['dark', `${ICON.dark} 다크`]])}</div>
      <label class="check-line"><input type="checkbox" name="mono"${s.mono ? ' checked' : ''}> 흑백(그레이스케일)으로 보기</label>
      <label class="check-line"><input type="checkbox" name="deco"${s.deco !== false ? ' checked' : ''}> 메모장 꾸미기 (나뭇잎 · 테이프 · 뒤에 깔린 종이)</label>
      <div class="field"><span class="lbl">위젯 배경</span>${seg('bgmode', s.background.mode, [['none', '투명'], ['color', '단색'], ['image', '이미지'], ['url', '이미지 주소']])}</div>
      <div class="bg-opts" data-for="color"><input type="color" name="bgcolor" value="${esc(s.background.color)}" aria-label="배경 색"></div>
      <div class="bg-opts" data-for="image">
        <label class="file-btn">🖼️ 이미지 올리기<input type="file" name="bgfile" accept="image/*" hidden></label>
        <button type="button" class="ghost-btn" data-act="bg-remove">이미지 지우기</button>
        <p class="note">${live ? '저장하면 이미지가 서버에 올라가 다른 기기에서도 보여요.' : '노션 연결 전에는 이 기기에만 저장돼요.'}</p>
      </div>
      <div class="bg-opts" data-for="url"><input type="url" name="bgurl" placeholder="https://… 이미지 주소" value="${esc(s.background.url)}"></div>
      <div class="bg-opts" data-for="image url">
        <div class="field"><span class="lbl">맞춤</span>${seg('bgfit', s.background.fit, [['cover', '꽉 채우기'], ['contain', '전체 보기'], ['repeat', '바둑판']])}</div>
        <label class="field"><span class="lbl">배경 흐리게 <output>${Math.round(s.background.dim * 100)}%</output></span><input type="range" name="bgdim" min="0" max="0.8" step="0.05" value="${s.background.dim}"></label>
      </div>
    </section>

    <section><h3>📒 메모장 색</h3>
      <div class="inline wrap preset-row"><span class="lbl">한 번에</span>${Object.entries(PAPER_PRESETS)
        .map(([id, p]) => `<button type="button" class="ghost-btn paper-preset" data-paper="${id}"><span class="pp-dots">${Object.values(p.colors).map((c) => `<i style="background:${c}"></i>`).join('')}</span>${p.name}</button>`)
        .join('')}</div>
      ${paperRows}
      <p class="note">💬 고양이가 읽어주는 명언 쪽지는 <b>기본</b> 메모장과 같은 색이에요.</p>
    </section>

    <section><h3>🐱 고양이</h3>
      <div class="cat-presets">${catPresets}</div>
      <div class="inline wrap">
        <label class="field grow"><span class="lbl">행동 바꾸는 간격</span><span class="inline"><input type="number" name="interval" min="5" max="600" value="${s.cat.interval}"> 초</span></label>
        <div class="field grow"><span class="lbl">고양이 자리</span>${seg('side', s.cat.side, [['right', '오른쪽'], ['left', '왼쪽']])}</div>
      </div>
    </section>

    <section><h3>🎧 음악 (고양이 눌러서 재생)</h3>
      <label class="field"><span class="lbl">유튜브 링크 <small>한 줄에 하나 · 영상 또는 재생목록</small></span>
        <textarea name="music" rows="4" placeholder="https://www.youtube.com/watch?v=…">${esc(s.music.links.join('\n'))}</textarea></label>
      <label class="check-line"><input type="checkbox" name="shuffle"${s.music.shuffle ? ' checked' : ''}> 섞어서 재생</label>
    </section>

    <section><h3>🍚 점심 &amp; 식단</h3>
      <label class="field"><span class="lbl">식단 페이지 주소 <small>밥 먹는 고양이를 누르면 열려요</small></span><input type="url" name="menuUrl" value="${esc(s.menuUrl)}"></label>
      <div class="field"><span class="lbl">점심시간 <small>이때만 밥 먹는 모습이 나와요</small></span>
        <div class="inline"><input type="time" name="lunchStart" value="${esc(s.lunch.start)}"><span class="tilde">~</span><input type="time" name="lunchEnd" value="${esc(s.lunch.end)}"></div></div>
    </section>

    <section><h3>🔥 긴급 기준</h3>
      <p class="note">마감일이 지난 할 일은 항상 긴급이에요.</p>
      <label class="check-line"><input type="checkbox" name="urgentToday"${s.urgentToday ? ' checked' : ''}> 오늘 마감인 할 일도 긴급으로 보기</label>
    </section>

    <section><h3>🔗 노션 연결</h3>
      <p class="note">${live ? `연결됨 · <code>${esc(conn.same ? '이 위젯 주소(Vercel)' : conn.api)}</code>${conn.from === 'url' ? ' (임베드 주소에서 읽음)' : ''}` : '아직 연결 전이에요 (예시 데이터로 보여주는 중).'}</p>
      <label class="field"><span class="lbl">서버 주소 <small>(Vercel이면 비워두기)</small></span><input type="url" name="api" value="${esc(conn.same ? '' : conn.api)}" placeholder="비워두면 이 위젯 주소의 서버를 사용"></label>
      <label class="field"><span class="lbl">접속 키 (WIDGET_KEY)</span><input type="password" name="key" value="${esc(conn.key)}" autocomplete="off"></label>
      <div class="inline wrap">
        <button type="button" class="primary-btn" data-act="conn-save">연결하고 새로고침</button>
        <button type="button" class="ghost-btn" data-act="copy-embed">📋 노션 임베드 주소 복사</button>
      </div>
      <p class="note">노션에서 <b>/임베드</b> 블록에 복사한 주소를 붙여넣으면, 어느 기기에서 노션을 열어도 같은 위젯이 떠요.</p>
    </section>

    <section><h3>💾 백업</h3>
      <div class="inline wrap">
        <button type="button" class="ghost-btn" data-act="export">설정 복사</button>
        <button type="button" class="ghost-btn" data-act="import">설정 붙여넣기</button>
        <button type="button" class="ghost-btn danger" data-act="reset">기본값으로</button>
      </div>
    </section>

    <footer class="m-foot set-foot">
      <span class="dirty-note" hidden>● 저장하지 않은 변경이 있어요</span>
      <button type="button" class="ghost-btn" data-close>취소</button>
      <button type="button" class="primary-btn" data-act="save">저장</button>
    </footer>
  </div>`;

  const revert = () => ctx.preview(store.get());
  let closeFn = null;

  return openModal(modal, html, {
    wide: true,
    beforeClose() {
      if (dirty && !window.confirm('저장하지 않은 변경이 있어요.\n저장하지 않고 닫을까요?')) return false;
      if (dirty) revert();
      return true;
    },
    onOpen(card, close) {
      closeFn = close;
      const q = (sel) => card.querySelector(sel);
      const markDirty = () => {
        dirty = true;
        q('.dirty-note').hidden = false;
      };
      if (dirty) q('.dirty-note').hidden = false;
      // 미리보기만: 저장은 [저장] 버튼에서
      const change = (patch) => {
        draft = mergeSettings(draft, patch);
        markDirty();
        ctx.preview(draft, draft.background.mode === 'image' ? pendingImage : null);
      };
      if (start) ctx.preview(draft, draft.background.mode === 'image' ? pendingImage : null);
      const val = (name) => (card.querySelector(`[name="${name}"]:checked`) || card.querySelector(`[name="${name}"]`) || {}).value;

      const showBgOpts = () => {
        const m = val('bgmode');
        card.querySelectorAll('.bg-opts').forEach((el) => (el.hidden = !el.dataset.for.split(' ').includes(m)));
      };
      showBgOpts();

      const bg = () => ({ ...draft.background });
      const copy = async (text, ok) => {
        try {
          await navigator.clipboard.writeText(text);
          toast(ok);
        } catch {
          window.prompt('아래 내용을 복사하세요', text);
        }
      };

      // 글자 칸은 바로 저장 버튼을 눌러도 빠지지 않게 한 번 더 읽음
      const readFields = () => {
        const links = (val('music') || '').split('\n').map((x) => x.trim()).filter(Boolean);
        const menu = (val('menuUrl') || '').trim();
        draft = mergeSettings(draft, {
          music: { ...draft.music, links },
          menuUrl: menu || DEFAULT_SETTINGS.menuUrl,
          lunch: { start: val('lunchStart') || '11:00', end: val('lunchEnd') || '14:00' },
          cat: { ...draft.cat, interval: Math.max(5, Number(val('interval')) || 15) },
        });
      };

      async function save(btn) {
        readFields();
        btn.disabled = true;
        btn.textContent = '저장 중…';
        try {
          if (pendingImage && draft.background.mode === 'image') {
            const version = await ctx.saveBackgroundImage(pendingImage);
            draft = mergeSettings(draft, { background: { ...draft.background, version } });
          } else if (pendingRemove) {
            await ctx.deleteBackgroundImage();
          }
          store.replace(draft);
          dirty = false;
          closeFn(true);
          toast(live && store.remote() !== 'nokv' ? '설정을 저장했어요 ☁️ 어느 기기에서나 똑같이 보여요' : '설정을 저장했어요');
        } catch (ex) {
          btn.disabled = false;
          btn.textContent = '저장';
          toast('저장하지 못했어요: ' + ex.message);
        }
      }

      card.addEventListener('change', async (e) => {
        const t = e.target;
        switch (t.name) {
          case 'theme':
            return change({ theme: t.value });
          case 'mono':
            return change({ mono: t.checked });
          case 'deco':
            return change({ deco: t.checked });
          case 'bgmode':
            showBgOpts();
            if (t.value === 'image' && !draft.background.version && !pendingImage) {
              q('[name=bgfile]').click();
              return;
            }
            return change({ background: { ...bg(), mode: t.value } });
          case 'bgcolor':
            return change({ background: { ...bg(), mode: 'color', color: t.value } });
          case 'bgurl': {
            const u = t.value.trim();
            if (u && !/^https:\/\//i.test(u)) return toast('https:// 로 시작하는 이미지 주소를 넣어주세요');
            return change({ background: { ...bg(), mode: 'url', url: u } });
          }
          case 'bgfit':
            return change({ background: { ...bg(), fit: t.value } });
          case 'bgdim':
            return change({ background: { ...bg(), dim: Number(t.value) } });
          case 'bgfile': {
            const file = t.files && t.files[0];
            if (!file) return;
            try {
              pendingImage = await shrinkImage(file);
              pendingRemove = false;
              change({ background: { ...bg(), mode: 'image' } });
              toast('미리보기 중이에요. 저장을 누르면 적용돼요 🖼️');
            } catch (ex) {
              toast(ex.message);
            }
            t.value = '';
            return;
          }
          case 'interval':
            return change({ cat: { ...draft.cat, interval: Math.max(5, Number(t.value) || 15) } });
          case 'side':
            return change({ cat: { ...draft.cat, side: t.value } });
          case 'music':
            return change({ music: { ...draft.music, links: t.value.split('\n').map((x) => x.trim()).filter(Boolean) } });
          case 'shuffle':
            return change({ music: { ...draft.music, shuffle: t.checked } });
          case 'menuUrl':
            return change({ menuUrl: t.value.trim() || DEFAULT_SETTINGS.menuUrl });
          case 'lunchStart':
          case 'lunchEnd':
            return change({ lunch: { start: val('lunchStart') || '11:00', end: val('lunchEnd') || '14:00' } });
          case 'urgentToday':
            return change({ urgentToday: t.checked });
          default:
            if (t.type === 'color' && t.closest('.paper-row')) {
              const tab = t.closest('.paper-row').dataset.tab;
              t.closest('.swatches').querySelectorAll('.sw').forEach((b) => b.classList.remove('on'));
              t.closest('.sw').classList.add('on');
              return change({ tabColors: { ...draft.tabColors, [tab]: t.value } });
            }
        }
      });

      card.addEventListener('input', (e) => {
        if (e.target.name === 'bgdim') e.target.closest('.field').querySelector('output').textContent = Math.round(e.target.value * 100) + '%';
      });

      card.addEventListener('click', async (e) => {
        const sw = e.target.closest('.sw[data-color]');
        if (sw) {
          const row = sw.closest('.paper-row');
          row.querySelectorAll('.sw').forEach((b) => b.classList.remove('on'));
          sw.classList.add('on');
          row.querySelector('input[type=color]').value = sw.dataset.color;
          return change({ tabColors: { ...draft.tabColors, [row.dataset.tab]: sw.dataset.color } });
        }
        const pp = e.target.closest('.paper-preset');
        if (pp) {
          const colors = PAPER_PRESETS[pp.dataset.paper].colors;
          change({ tabColors: { ...draft.tabColors, ...colors } });
          card.querySelectorAll('.paper-row').forEach((row) => {
            const c = String(colors[row.dataset.tab] || '').toLowerCase();
            row.querySelectorAll('.sw[data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color.toLowerCase() === c));
            if (c) row.querySelector('input[type=color]').value = c;
          });
          return toast(`메모장을 ${PAPER_PRESETS[pp.dataset.paper].name} 색으로 바꿨어요`);
        }
        const cp = e.target.closest('.cat-sw');
        if (cp) {
          card.querySelectorAll('.cat-sw').forEach((b) => b.classList.toggle('on', b === cp));
          return change({ cat: { ...draft.cat, preset: cp.dataset.preset } });
        }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        switch (act.dataset.act) {
          case 'bg-remove':
            pendingImage = null;
            pendingRemove = true;
            change({ background: { ...bg(), mode: 'none', version: 0 } });
            card.querySelector('[name=bgmode][value=none]').checked = true;
            showBgOpts();
            return toast('저장을 누르면 배경 이미지가 지워져요');
          case 'save':
            return save(act);
          case 'conn-save': {
            const next = { api: val('api').trim(), key: val('key').trim() };
            if (next.api && !/^https:\/\//i.test(next.api)) return toast('서버 주소는 https:// 로 시작해야 해요');
            if (!next.api && !next.key) {
              saveConnection(null);
              location.href = location.href.split('?')[0];
              return;
            }
            saveConnection(next);
            // 주소창에 연결 정보가 있으면 그게 우선이라, 저장한 값으로 다시 열기
            location.href = embedUrl(next);
            return;
          }
          case 'copy-embed': {
            const next = { api: val('api').trim(), key: val('key').trim() };
            if (!next.key) return toast('먼저 접속 키를 넣어주세요');
            return copy(embedUrl(next), '임베드 주소를 복사했어요 📋');
          }
          case 'export':
            return copy(btoa(unescape(encodeURIComponent(JSON.stringify(draft)))), '설정을 복사했어요. 다른 곳에서 붙여넣기 하세요');
          case 'import': {
            const text = window.prompt('복사해 둔 설정을 붙여넣으세요');
            if (!text) return;
            try {
              const obj = JSON.parse(decodeURIComponent(escape(atob(text.trim()))));
              const next = mergeSettings(DEFAULT_SETTINGS, obj);
              closeFn(true);
              ctx.reopen({ draft: next, pendingImage: null, pendingRemove: false });
              toast('설정을 불러왔어요. 저장을 누르면 적용돼요');
            } catch {
              toast('설정 형식이 올바르지 않아요');
            }
            return;
          }
          case 'reset':
            if (!window.confirm('모든 설정을 처음 상태로 되돌릴까요?\n(저장을 눌러야 적용돼요)')) return;
            closeFn(true);
            ctx.reopen({ draft: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), pendingImage: null, pendingRemove: false });
            return toast('기본값을 미리보기 중이에요. 저장을 누르면 적용돼요');
        }
      });
    },
  });
}
