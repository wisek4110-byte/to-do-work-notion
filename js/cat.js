// 고양이 그림 — 모습만 담당. 행동 결정은 brain.js
//  모드: idle(기본) · eat(밥먹기) · play(놀기) · music(음악듣기) · read(책읽기) · alert(긴급알림)
//  그림: img/cat/<털무늬>/<모드>.webp  (턱시도 = 직접 그린 원본)

export const CAT_MODES = {
  idle: { label: '기본', icon: '🐾' },
  eat: { label: '밥먹기', icon: '🍚' },
  play: { label: '놀기', icon: '🧶' },
  music: { label: '음악듣기', icon: '🎧' },
  read: { label: '책읽기', icon: '📖' },
  alert: { label: '긴급알림', icon: '❗' },
};

// 무대 너비 대비 그림 너비(%) — 자세가 바뀌어도 고양이 크기가 비슷해 보이도록 맞춘 값
export const CAT_PRESETS = {
  cheese: { name: '치즈', w: { idle: 89.8, eat: 85.4, play: 95.6, music: 77.3, read: 89.1, alert: 75.8 } },
  mackerel: { name: '고등어', w: { idle: 92.1, eat: 85.4, play: 97.5, music: 78.8, read: 90.2, alert: 75.8 } },
  white: { name: '흰둥이', w: { idle: 90.6, eat: 85.4, play: 100, music: 78.7, read: 93, alert: 68.5 } },
  calico: { name: '삼색이', w: { idle: 94, eat: 85.4, play: 88, music: 75.9, read: 86.1, alert: 71.1 } },
  tuxedo: { name: '턱시도', w: { idle: 89.5, eat: 85.4, play: 96.5, music: 100, read: 91.8, alert: 97.6 } },
  black: { name: '까망이', w: { idle: 92, eat: 85.4, play: 91, music: 72.8, read: 87.2, alert: 66.6 } },
};
export const DEFAULT_CAT = 'tuxedo';

// 예전 설정값 이어받기 ('mine' = 직접 그린 턱시도, 회색이는 고등어로)
export function catId(id) {
  if (id === 'mine') return 'tuxedo';
  if (id === 'gray') return 'mackerel';
  return CAT_PRESETS[id] ? id : DEFAULT_CAT;
}

export const catImage = (id, mode = 'idle') => `img/cat/${catId(id)}/${mode}.webp`;

const MODES = Object.keys(CAT_MODES);

const STAGE = `
<div class="cat-stage" aria-hidden="true">
  <span class="cat-glow"></span>
  <span class="cat-shadow"></span>
  ${MODES.map((m) => `<img class="sprite sp-${m}" alt="" draggable="false" decoding="async">`).join('')}
  <span class="sfx sfx-music s1">♪</span><span class="sfx sfx-music s2">♫</span><span class="sfx sfx-music s3">♪</span>
  <span class="sfx sfx-eat s1">냠</span><span class="sfx sfx-eat s2">냠</span>
  <span class="sfx sfx-play s1">✦</span><span class="sfx sfx-play s2">✧</span>
  <span class="sfx sfx-read s1">·</span><span class="sfx sfx-read s2">·</span><span class="sfx sfx-read s3">·</span>
  <span class="sfx sfx-alert s1">!</span><span class="sfx sfx-alert s2">!</span>
  <span class="sfx sfx-idle s1">♡</span>
</div>`;

export function createCat(root) {
  root.innerHTML = STAGE;
  const stage = root.querySelector('.cat-stage');
  const imgs = Object.fromEntries(MODES.map((m) => [m, root.querySelector(`.sp-${m}`)]));
  let mode = 'idle';
  let coat = '';
  const restart = (cls) => {
    stage.classList.remove('hop', 'poke');
    stage.getBoundingClientRect(); // 애니메이션 다시 시작
    stage.classList.add(cls);
  };
  root.dataset.mode = mode;
  return {
    el: root,
    get mode() {
      return mode;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      root.dataset.mode = next;
      restart('hop');
    },
    setCoat(id) {
      const next = catId(id);
      if (next === coat) return;
      coat = next;
      root.dataset.coat = next;
      const w = CAT_PRESETS[next].w;
      for (const m of MODES) {
        imgs[m].src = catImage(next, m);
        imgs[m].style.width = `${w[m]}%`;
      }
    },
    poke() {
      restart('poke');
    },
  };
}
