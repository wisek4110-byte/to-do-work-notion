// 유튜브 음악 플레이어 (설정에 넣은 링크들을 차례로 재생)

export function parseYouTube(link) {
  const s = String(link || '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return { type: 'video', id: s };
  const tape = s.match(/^v:([\w-]{11})$/);
  if (tape) return { type: 'video', id: tape[1] };
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const list = u.searchParams.get('list');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    id = u.searchParams.get('v') || (u.pathname.match(/\/(?:embed|shorts|live|v)\/([\w-]{11})/) || [])[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) return { type: 'video', id };
  if (list) return { type: 'playlist', list };
  return null;
}

let apiPromise = null;
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve();
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error('유튜브를 불러오지 못했어요'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

/**
 * @param box   플레이어가 들어갈 요소
 * @param onChange ({playing, active, title}) 상태가 바뀔 때 호출
 */
export function createMusic(box, onChange = () => {}) {
  let player = null;
  let queue = [];
  let idx = 0;
  let playing = false;
  let active = false;

  const emit = () => {
    let title = '';
    try {
      title = (player && player.getVideoData && player.getVideoData().title) || '';
    } catch {
      /* 아직 준비 안 됨 */
    }
    onChange({ playing, active, title });
  };

  function playCurrent() {
    const item = queue[idx];
    if (!item || !player) return;
    if (item.type === 'video') player.loadVideoById(item.id);
    else player.loadPlaylist({ list: item.list, listType: 'playlist' });
  }

  async function ensurePlayer() {
    await loadYouTubeApi();
    if (player) return;
    const mount = document.createElement('div');
    box.querySelector('.yt-frame').replaceChildren(mount);
    await new Promise((resolve) => {
      player = new window.YT.Player(mount, {
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => resolve(),
          onStateChange: (e) => {
            const S = window.YT.PlayerState;
            if (e.data === S.PLAYING) playing = true;
            else if (e.data === S.PAUSED || e.data === S.CUED) playing = false;
            else if (e.data === S.ENDED) {
              const item = queue[idx];
              let lastOfList = true;
              if (item && item.type === 'playlist') {
                const pl = player.getPlaylist() || [];
                lastOfList = player.getPlaylistIndex() >= pl.length - 1;
              }
              if (lastOfList) next();
            }
            emit();
          },
          onError: () => setTimeout(next, 800), // 퍼가기 막힌 영상 등은 건너뛰기
        },
      });
    });
  }

  async function start(links, shuffle) {
    queue = (links || []).map(parseYouTube).filter(Boolean);
    if (!queue.length) throw new Error('설정에 유튜브 음악 링크를 넣어주세요');
    if (shuffle) queue.sort(() => Math.random() - 0.5);
    idx = 0;
    active = true;
    box.hidden = false;
    emit();
    await ensurePlayer();
    playCurrent();
  }

  function next() {
    if (!queue.length) return;
    idx = (idx + 1) % queue.length;
    playCurrent();
  }

  function toggle() {
    if (!player) return false;
    if (playing) player.pauseVideo();
    else player.playVideo();
    return true;
  }

  function stop() {
    try {
      if (player) player.stopVideo();
    } catch {
      /* 무시 */
    }
    playing = false;
    active = false;
    box.hidden = true;
    emit();
  }

  return {
    start,
    next,
    toggle,
    stop,
    get playing() {
      return playing;
    },
    get active() {
      return active;
    },
  };
}
