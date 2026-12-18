// 고양이 행동 결정: 언제 어떤 행동을 할지, 눌렀을 때 무엇을 할지
import { CAT_MODES } from './cat.js';
import { esc } from './util.js';
import { unfold, creaseBackground } from './crumple.js';

function inLunch(lunch, now = new Date()) {
  const toMin = (s) => {
    const [h, m] = String(s || '0:0').split(':').map(Number);
    return h * 60 + (m || 0);
  };
  const t = now.getHours() * 60 + now.getMinutes();
  return t >= toMin(lunch.start) && t < toMin(lunch.end);
}

export function createBrain({ cat, bubble, modeBar, fxLayer, music, getSettings, getStats, loadQuotes, actions }) {
  let timer = null;
  let holdUntil = 0;
  let quotes = null;
  let quoteOrder = [];
  let lastQuote = null;

  const available = () => {
    const s = getSettings();
    const st = getStats();
    const list = ['idle', 'play', 'music', 'read'];
    if (inLunch(s.lunch)) list.splice(1, 0, 'eat');
    if (st.urgent > 0) list.push('alert');
    return list;
  };

  let talkSeq = 0; // 말할 때마다 +1 (읽는 중에 다른 말을 하면 명언은 안 보여줌)

  function say(html, { sticky = false } = {}) {
    talkSeq++;
    bubble.dataset.kind = 'talk';
    bubble.innerHTML = html;
    bubble.classList.remove('pop');
    bubble.getBoundingClientRect();
    bubble.classList.add('pop', 'show');
    bubble.classList.toggle('sticky', sticky);
  }

  // 쪽지 아래 줄: "— 이름 | 출처" (출처는 있을 때만)
  function quoteCaption(q) {
    const name = (q.source || '').trim();
    const work = (q.work || '').trim();
    if (!name && !work) return '';
    const parts = [name && `<span class="qname">${esc(name)}</span>`, work && `<cite class="qwork">${esc(work)}</cite>`].filter(Boolean);
    return `<figcaption class="qsrc">— ${parts.join('<span class="qsep" aria-hidden="true">|</span>')}</figcaption>`;
  }

  // 명언은 '기본' 메모장 색의 쪽지로: 구겨진 종이가 펴지면서 나타남
  function sayQuote(q) {
    const seed = (Date.now() ^ (q.text.length * 2654435761)) >>> 0;
    bubble.dataset.kind = 'quote';
    bubble.classList.remove('pop');
    bubble.innerHTML = `<figure class="qnote">
        <span class="qtape" aria-hidden="true"></span>
        <i class="qcrease" aria-hidden="true" style="background:${creaseBackground(seed)}"></i>
        <blockquote class="qtext">${esc(q.text)}</blockquote>
        ${quoteCaption(q)}
      </figure>`;
    bubble.classList.add('show', 'sticky');
    const note = bubble.querySelector('.qnote');
    unfold(note, { seed, text: [...note.querySelectorAll('.qtext, .qsrc')], crease: note.querySelector('.qcrease') });
  }

  // 책 읽는 중: 말풍선에 점 세 개(…)가 차례로 나타났다가 명언 쪽지로
  const READ_DOTS = '<span class="read-dots" role="img" aria-label="책 읽는 중"><i>·</i><i>·</i><i>·</i></span>';

  async function nextQuote() {
    say(READ_DOTS);
    const my = talkSeq;
    const load = quotes
      ? null
      : loadQuotes()
          .then((list) => (quotes = list))
          .catch(() => (quotes = []));
    await Promise.all([load, new Promise((r) => setTimeout(r, 2200))]);
    if (my !== talkSeq || cat.mode !== 'read') return; // 그새 다른 행동·말로 바뀌었으면 그만
    if (!quotes.length) {
      say('노션에 명언·책 구절을 연결하면<br>여기서 읽어줄게요 📖');
      return;
    }
    if (!quoteOrder.length) quoteOrder = quotes.map((_, i) => i).sort(() => Math.random() - 0.5);
    let i = quoteOrder.pop();
    if (quotes.length > 1 && quotes[i] === lastQuote && quoteOrder.length) i = quoteOrder.pop();
    lastQuote = quotes[i];
    const q = quotes[i];
    sayQuote(q);
  }

  function idleLine() {
    const st = getStats();
    const h = new Date().getHours();
    const lines = [];
    if (st.remaining === 0) lines.push('할 일을 다 끝냈다옹! 최고야 ✨');
    else {
      lines.push(`남은 할 일 <b>${st.remaining}</b>개! 하나씩 해보자옹 🐾`);
      if (st.today) lines.push(`오늘 마감이 <b>${st.today}</b>개 있어요 ⏰`);
      if (st.soon) lines.push(`3일 안에 마감 <b>${st.soon}</b>개! 미리미리 🐾`);
    }
    if (h < 11) lines.push('좋은 아침이에요 ☀️ 오늘도 화이팅!');
    else if (h >= 18) lines.push('오늘도 수고했어요 🌙');
    else lines.push('잠깐 기지개 켜고 해요 🙆');
    lines.push('물 한 잔 마시고 해요. 💧', '티 타임은 어때요? ☕');
    return lines[Math.floor(Math.random() * lines.length)];
  }

  function talkFor(mode) {
    const st = getStats();
    switch (mode) {
      case 'eat':
        return say('냠냠… 오늘 점심 뭐예요? 🍚<br><span class="hint">누르면 식단 보기</span>');
      case 'play':
        return say('같이 놀자옹~ 🧶<br><span class="hint">눌러서 털실 굴리기</span>');
      case 'music':
        return say(music.playing ? '♪ 음악 듣는 중…<br><span class="hint">누르면 잠깐 멈춤</span>' : '음악 틀어줄까? 🎧<br><span class="hint">눌러서 재생</span>');
      case 'read':
        return nextQuote();
      case 'alert':
        return say(`긴급한 일 <b>${st.urgent}</b>개! 🔥<br><span class="hint">눌러서 확인하기</span>`, { sticky: true });
      default:
        return say(idleLine());
    }
  }

  function renderModeBar() {
    const modes = available();
    modeBar.innerHTML = modes
      .map((m) => `<button type="button" class="mode-btn${m === cat.mode ? ' on' : ''}${m === 'alert' ? ' alert' : ''}" data-mode="${m}" title="${CAT_MODES[m].label}" aria-label="${CAT_MODES[m].label}">${CAT_MODES[m].icon}</button>`)
      .join('');
  }

  function setMode(mode, { manual = false } = {}) {
    if (!available().includes(mode)) mode = 'idle';
    if (manual) holdUntil = Date.now() + 60000;
    const changed = mode !== cat.mode;
    cat.setMode(mode);
    renderModeBar();
    if (changed || manual) talkFor(mode);
  }

  function pick() {
    const modes = available();
    const cur = cat.mode;
    if (modes.includes('alert') && cur !== 'alert' && Math.random() < 0.45) return 'alert';
    const pool = modes.filter((m) => m !== cur && m !== 'alert');
    return pool[Math.floor(Math.random() * pool.length)] || 'idle';
  }

  function tick() {
    const modes = available();
    if (!modes.includes(cat.mode)) return setMode('idle');
    if (music.playing && cat.mode === 'music') return; // 음악 듣는 동안은 그대로
    if (Date.now() < holdUntil) return;
    setMode(pick());
  }

  function restart() {
    clearInterval(timer);
    const sec = Math.max(5, Number(getSettings().cat.interval) || 15);
    timer = setInterval(tick, sec * 1000);
  }

  function hearts(symbols = ['♥', '♡', '🐾']) {
    for (let i = 0; i < 5; i++) {
      const h = document.createElement('span');
      h.className = 'fx-heart';
      h.textContent = symbols[i % symbols.length];
      h.style.left = 30 + Math.random() * 40 + '%';
      h.style.animationDelay = i * 0.08 + 's';
      fxLayer.appendChild(h);
      setTimeout(() => h.remove(), 1600);
    }
  }

  async function click() {
    const s = getSettings();
    cat.poke();
    switch (cat.mode) {
      case 'eat':
        actions.open(s.menuUrl);
        return say('식단 보러 가자옹 🍱');
      case 'play':
        hearts(['🧶', '✨', '🐾']);
        return say(['냥! 🐾', '잡았다옹!', '한 번 더~ 🧶'][Math.floor(Math.random() * 3)]);
      case 'music':
        holdUntil = Date.now() + 60000;
        try {
          if (music.active && music.toggle()) {
            setTimeout(() => talkFor('music'), 400);
          } else {
            say('음악 트는 중… 🎶');
            await music.start(s.music.links, s.music.shuffle);
          }
        } catch (e) {
          say(esc(e.message));
        }
        return;
      case 'read':
        holdUntil = Date.now() + 45000;
        return nextQuote();
      case 'alert':
        actions.openUrgent();
        return say('긴급 메모장을 앞으로 꺼냈어요! 🔥');
      default:
        hearts();
        return say(idleLine());
    }
  }

  modeBar.addEventListener('click', (e) => {
    const b = e.target.closest('.mode-btn');
    if (b) setMode(b.dataset.mode, { manual: true });
  });

  return {
    start() {
      setMode(getStats().urgent > 0 ? 'alert' : 'idle');
      restart();
    },
    restart,
    click,
    setMode,
    say,
    refresh() {
      // 데이터가 바뀌었을 때 (긴급 생김/사라짐, 점심시간 등)
      const modes = available();
      if (!modes.includes(cat.mode)) setMode('idle');
      else {
        renderModeBar();
        if (cat.mode === 'alert' || cat.mode === 'idle') talkFor(cat.mode);
      }
    },
    musicChanged() {
      if (music.playing && cat.mode !== 'music') setMode('music');
      else if (cat.mode === 'music') talkFor('music');
    },
    resetQuotes() {
      quotes = null;
      quoteOrder = [];
    },
  };
}
