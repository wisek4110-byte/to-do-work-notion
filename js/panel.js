// 설정 창
import { TABS, PAPER_SWATCHES, DEFAULT_SETTINGS, embedUrl, saveConnection } from './settings.js';
import { CAT_PRESETS, MY_CAT } from './cat.js';
import { openModal } from './forms.js';
import { esc } from './util.js';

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

export function openSettings(modal, ctx) {
  const { store, conn, api, onBackgroundFile, onBackgroundRemove, toast } = ctx;
  const s = store.get();

  const paperRows = TABS.map(
    (t) => `
    <div class="paper-row" data-tab="${t.id}">
      <span class="paper-name">${t.icon} ${t.label}</span>
      <div class="swatches">${PAPER_SWATCHES.map((c) => `<button type="button" class="sw${c.toLowerCase() === String(s.tabColors[t.id]).toLowerCase() ? ' on' : ''}" style="--c:${c}" data-color="${c}" aria-label="${c}"></button>`).join('')}
        <label class="sw custom" title="직접 고르기"><input type="color" value="${esc(s.tabColors[t.id])}" aria-label="${t.label} 메모장 색 직접 고르기"></label>
      </div>
    </div>`
  ).join('');

  const myCat = `<button type="button" class="cat-sw mine${s.cat.preset === 'mine' ? ' on' : ''}" data-preset="mine"><img src="${MY_CAT.thumb}" alt=""><span>${MY_CAT.name}</span></button>`;
  const catPresets = myCat + Object.entries(CAT_PRESETS)
    .map(
      ([id, p]) => `<button type="button" class="cat-sw${s.cat.preset === id && !s.cat.custom ? ' on' : ''}" data-preset="${id}" style="--f:${p.fur};--s:${p.stripe === 'transparent' ? p.fur : p.stripe};--b:${p.belly};--p1:${p.patch1 || p.fur};--p2:${p.patch2 || p.fur}"><i></i><span>${p.name}</span></button>`
    )
    .join('');
  const custom = s.cat.custom || {};
  const base = CAT_PRESETS[s.cat.preset] || CAT_PRESETS.cheese; // '내 고양이'일 때는 치즈 색에서 시작

  const live = api.mode === 'live';
  const remote = store.remote();
  const syncText = !live
    ? '노션 연결 전이라 설정이 <b>이 기기에만</b> 저장돼요.'
    : remote === 'nokv'
      ? 'Worker에 KV(SETTINGS)가 연결되지 않아 <b>이 기기에만</b> 저장돼요.'
      : '☁️ 설정은 서버에 저장되어 <b>어느 기기에서나 똑같이</b> 보여요.';

  const html = `
  <header class="m-head"><h2 id="m-title">⚙️ 위젯 설정</h2><button type="button" class="icon-btn" data-close aria-label="닫기">✕</button></header>
  <div class="m-form settings">
    <p class="sync-note">${syncText}</p>

    <section><h3>🎨 화면</h3>
      <div class="field"><span class="lbl">밝기 모드</span>${seg('theme', s.theme, [['light', '☀️ 라이트'], ['dark', '🌙 다크'], ['auto', '🖥️ 기기 설정 따라']])}</div>
      <label class="check-line"><input type="checkbox" name="mono"${s.mono ? ' checked' : ''}> 흑백(그레이스케일)으로 보기</label>
      <div class="field"><span class="lbl">위젯 배경</span>${seg('bgmode', s.background.mode, [['none', '투명'], ['color', '단색'], ['image', '이미지'], ['url', '이미지 주소']])}</div>
      <div class="bg-opts" data-for="color"><input type="color" name="bgcolor" value="${esc(s.background.color)}" aria-label="배경 색"></div>
      <div class="bg-opts" data-for="image">
        <label class="file-btn">🖼️ 이미지 올리기<input type="file" name="bgfile" accept="image/*" hidden></label>
        <button type="button" class="ghost-btn" data-act="bg-remove">이미지 지우기</button>
        <p class="note">${live ? '올린 이미지는 서버에 저장되어 다른 기기에서도 보여요.' : '노션 연결 전에는 이 기기에만 저장돼요.'}</p>
      </div>
      <div class="bg-opts" data-for="url"><input type="url" name="bgurl" placeholder="https://… 이미지 주소" value="${esc(s.background.url)}"></div>
      <div class="bg-opts" data-for="image url">
        <div class="field"><span class="lbl">맞춤</span>${seg('bgfit', s.background.fit, [['cover', '꽉 채우기'], ['contain', '전체 보기'], ['repeat', '바둑판']])}</div>
        <label class="field"><span class="lbl">배경 흐리게 <output>${Math.round(s.background.dim * 100)}%</output></span><input type="range" name="bgdim" min="0" max="0.8" step="0.05" value="${s.background.dim}"></label>
      </div>
    </section>

    <section><h3>📒 메모장 색</h3>${paperRows}</section>

    <section><h3>🐱 고양이</h3>
      <div class="cat-presets">${catPresets}</div>
      <p class="note">‘내 고양이’는 직접 그린 그림이에요. 다른 고양이는 털 색을 바꿀 수 있어요.</p>
      <details class="custom-cat"${s.cat.custom ? ' open' : ''}><summary>털 색 직접 고르기 (그림 고양이)</summary>
        <div class="inline wrap">
          <label class="mini">털 <input type="color" name="c-fur" value="${esc(custom.fur || base.fur)}"></label>
          <label class="mini">무늬 <input type="color" name="c-stripe" value="${esc(custom.stripe && custom.stripe !== 'transparent' ? custom.stripe : base.stripe === 'transparent' ? base.fur : base.stripe)}"></label>
          <label class="mini">배·입 <input type="color" name="c-belly" value="${esc(custom.belly || base.belly)}"></label>
          <label class="mini">눈 <input type="color" name="c-eye" value="${esc(custom.eye || base.eye)}"></label>
          <button type="button" class="ghost-btn" data-act="cat-custom-off">원래대로</button>
        </div>
      </details>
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
      <p class="note">${live ? `연결됨 · <code>${esc(conn.api)}</code>${conn.from === 'url' ? ' (임베드 주소에서 읽음)' : ''}` : '아직 연결 전이에요 (예시 데이터로 보여주는 중).'}</p>
      <label class="field"><span class="lbl">Worker 주소</span><input type="url" name="api" value="${esc(conn.api)}" placeholder="https://todo-cat.○○○.workers.dev"></label>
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
  </div>`;

  return openModal(modal, html, {
    wide: true,
    onOpen(card) {
      const q = (sel) => card.querySelector(sel);
      const val = (name) => (card.querySelector(`[name="${name}"]:checked`) || card.querySelector(`[name="${name}"]`) || {}).value;

      const showBgOpts = () => {
        const m = val('bgmode');
        card.querySelectorAll('.bg-opts').forEach((el) => (el.hidden = !el.dataset.for.split(' ').includes(m)));
      };
      showBgOpts();

      const bg = () => ({ ...store.get().background });
      const copy = async (text, ok) => {
        try {
          await navigator.clipboard.writeText(text);
          toast(ok);
        } catch {
          window.prompt('아래 내용을 복사하세요', text);
        }
      };

      card.addEventListener('change', async (e) => {
        const t = e.target;
        switch (t.name) {
          case 'theme':
            return store.update({ theme: t.value });
          case 'mono':
            return store.update({ mono: t.checked });
          case 'bgmode':
            showBgOpts();
            if (t.value === 'image' && !store.get().background.version) {
              q('[name=bgfile]').click();
              return;
            }
            return store.update({ background: { ...bg(), mode: t.value } });
          case 'bgcolor':
            return store.update({ background: { ...bg(), mode: 'color', color: t.value } });
          case 'bgurl': {
            const u = t.value.trim();
            if (u && !/^https:\/\//i.test(u)) return toast('https:// 로 시작하는 이미지 주소를 넣어주세요');
            return store.update({ background: { ...bg(), mode: 'url', url: u } });
          }
          case 'bgfit':
            return store.update({ background: { ...bg(), fit: t.value } });
          case 'bgdim':
            return store.update({ background: { ...bg(), dim: Number(t.value) } });
          case 'bgfile': {
            const file = t.files && t.files[0];
            if (!file) return;
            try {
              toast('이미지 올리는 중…');
              await onBackgroundFile(file);
              toast('배경 이미지를 바꿨어요 🖼️');
            } catch (ex) {
              toast(ex.message);
            }
            t.value = '';
            return;
          }
          case 'interval':
            return store.update({ cat: { ...store.get().cat, interval: Math.max(5, Number(t.value) || 15) } });
          case 'side':
            return store.update({ cat: { ...store.get().cat, side: t.value } });
          case 'c-fur':
          case 'c-stripe':
          case 'c-belly':
          case 'c-eye': {
            const cur = store.get().cat;
            const c = { fur: val('c-fur'), stripe: val('c-stripe'), belly: val('c-belly'), muzzle: val('c-belly'), eye: val('c-eye'), pupil: val('c-eye') };
            card.querySelectorAll('.cat-sw').forEach((b) => b.classList.remove('on'));
            const preset = cur.preset === 'mine' ? 'cheese' : cur.preset;
            return store.update({ cat: { ...cur, preset, custom: c } });
          }
          case 'music':
            return store.update({ music: { ...store.get().music, links: t.value.split('\n').map((x) => x.trim()).filter(Boolean) } });
          case 'shuffle':
            return store.update({ music: { ...store.get().music, shuffle: t.checked } });
          case 'menuUrl':
            return store.update({ menuUrl: t.value.trim() || DEFAULT_SETTINGS.menuUrl });
          case 'lunchStart':
          case 'lunchEnd':
            return store.update({ lunch: { start: val('lunchStart') || '11:00', end: val('lunchEnd') || '14:00' } });
          case 'urgentToday':
            return store.update({ urgentToday: t.checked });
          default:
            if (t.type === 'color' && t.closest('.paper-row')) {
              const tab = t.closest('.paper-row').dataset.tab;
              t.closest('.swatches').querySelectorAll('.sw').forEach((b) => b.classList.remove('on'));
              t.closest('.sw').classList.add('on');
              return store.update({ tabColors: { ...store.get().tabColors, [tab]: t.value } });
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
          return store.update({ tabColors: { ...store.get().tabColors, [row.dataset.tab]: sw.dataset.color } });
        }
        const cp = e.target.closest('.cat-sw');
        if (cp) {
          card.querySelectorAll('.cat-sw').forEach((b) => b.classList.toggle('on', b === cp));
          return store.update({ cat: { ...store.get().cat, preset: cp.dataset.preset, custom: null } });
        }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        switch (act.dataset.act) {
          case 'bg-remove':
            await onBackgroundRemove();
            card.querySelector('[name=bgmode][value=none]').checked = true;
            showBgOpts();
            return toast('배경 이미지를 지웠어요');
          case 'cat-custom-off':
            return store.update({ cat: { ...store.get().cat, custom: null } });
          case 'conn-save': {
            const next = { api: val('api').trim(), key: val('key').trim() };
            if (next.api && !/^https:\/\//i.test(next.api)) return toast('Worker 주소는 https:// 로 시작해야 해요');
            saveConnection(next);
            // 주소창에 연결 정보가 있으면 그게 우선이라, 저장한 값으로 다시 열기
            location.href = next.api ? embedUrl(next) : location.href.split('?')[0];
            return;
          }
          case 'copy-embed': {
            const next = { api: val('api').trim(), key: val('key').trim() };
            if (!next.api) return toast('먼저 Worker 주소를 넣어주세요');
            return copy(embedUrl(next), '임베드 주소를 복사했어요 📋');
          }
          case 'export':
            return copy(btoa(unescape(encodeURIComponent(JSON.stringify(store.get())))), '설정을 복사했어요. 다른 곳에서 붙여넣기 하세요');
          case 'import': {
            const text = window.prompt('복사해 둔 설정을 붙여넣으세요');
            if (!text) return;
            try {
              const obj = JSON.parse(decodeURIComponent(escape(atob(text.trim()))));
              store.replace(obj);
              toast('설정을 불러왔어요');
              ctx.reopen();
            } catch {
              toast('설정 형식이 올바르지 않아요');
            }
            return;
          }
          case 'reset':
            if (!window.confirm('모든 설정을 처음 상태로 되돌릴까요?')) return;
            store.reset();
            toast('기본 설정으로 되돌렸어요');
            return ctx.reopen();
        }
      });
    },
  });
}
