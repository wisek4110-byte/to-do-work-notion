// 고양이 그림 (SVG) — 모습만 담당. 행동 결정은 brain.js
//  모드: idle(기본) · eat(밥먹기) · play(놀기) · music(음악듣기) · read(책읽기) · alert(긴급알림)

// 'mine' = 직접 그린 고양이 그림(img/cat/*.webp). 나머지는 색을 바꿀 수 있는 그림 고양이
export const MY_CAT = { id: 'mine', name: '내 고양이', thumb: 'img/cat/idle.webp' };

export const CAT_PRESETS = {
  cheese: { name: '치즈', fur: '#F7C47F', stripe: '#E5944A', belly: '#FFF5E6', muzzle: '#FFF5E6', ear: '#F7A9A2', nose: '#EE8B86', eye: '#3B2E2A', pupil: '#3B2E2A', outline: '#6B4A35', mouth: '#6B4A35', whisker: '#6B4A35', blush: '#FFAFA8' },
  mackerel: { name: '고등어', fur: '#BEC1CB', stripe: '#6B6F80', belly: '#F6F6F8', muzzle: '#F6F6F8', ear: '#F2B3B8', nose: '#E58A94', eye: '#2F3140', pupil: '#2F3140', outline: '#4A4D5C', mouth: '#4A4D5C', whisker: '#4A4D5C', blush: '#F7B6C0' },
  white: { name: '흰둥이', fur: '#FFFFFF', stripe: 'transparent', belly: '#FFFFFF', muzzle: '#FFFFFF', ear: '#FFC2C7', nose: '#F29AA5', eye: '#3A3333', pupil: '#3A3333', outline: '#7D6E66', mouth: '#7D6E66', whisker: '#9C8E86', blush: '#FFC2C7' },
  calico: { name: '삼색이', fur: '#FFFDF8', stripe: 'transparent', belly: '#FFFDF8', muzzle: '#FFFDF8', ear: '#F8B4B0', nose: '#EE8F8B', eye: '#3B2E2A', pupil: '#3B2E2A', outline: '#6E5546', mouth: '#6E5546', whisker: '#6E5546', blush: '#FFB9B4', patch1: '#F0A452', patch2: '#4A403C' },
  gray: { name: '회색이', fur: '#A9ABB7', stripe: 'transparent', belly: '#E9E9EE', muzzle: '#E9E9EE', ear: '#EFB2BA', nose: '#DB8C97', eye: '#2B2D38', pupil: '#2B2D38', outline: '#4E505D', mouth: '#4E505D', whisker: '#4E505D', blush: '#F1B3BD' },
  tuxedo: { name: '턱시도', fur: '#35353F', stripe: 'transparent', belly: '#FFFFFF', muzzle: '#FFFFFF', ear: '#E49AA5', nose: '#E58A97', eye: '#F2C94C', pupil: '#1E1E22', outline: '#19191E', mouth: '#4A4048', whisker: '#E9E4DC', blush: '#F2A3B0' },
  black: { name: '까망이', fur: '#2E2E36', stripe: 'transparent', belly: '#3A3A44', muzzle: '#2E2E36', ear: '#C98592', nose: '#C9808E', eye: '#F2C94C', pupil: '#1A1A1E', outline: '#121216', mouth: '#D8D2C8', whisker: '#D8D2C8', blush: '#B8707E' },
};

export const CAT_MODES = {
  idle: { label: '기본', icon: '🐾' },
  eat: { label: '밥먹기', icon: '🍚' },
  play: { label: '놀기', icon: '🧶' },
  music: { label: '음악듣기', icon: '🎧' },
  read: { label: '책읽기', icon: '📖' },
  alert: { label: '긴급알림', icon: '❗' },
};

const SVG = `
<svg class="cat-svg" viewBox="0 0 200 232" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <ellipse class="shadow" cx="100" cy="221" rx="66" ry="7"/>

  <!-- 꼬리 -->
  <g class="tail">
    <path class="ol-stroke" d="M142 200 C 182 204, 196 168, 180 136" stroke-width="22" fill="none" stroke-linecap="round"/>
    <path class="fur-stroke" d="M142 200 C 182 204, 196 168, 180 136" stroke-width="15" fill="none" stroke-linecap="round"/>
    <path class="stripe-stroke" d="M186 160 l-12 -2 M188 176 l-12 -4" stroke-width="4" fill="none" stroke-linecap="round"/>
  </g>

  <!-- 몸 -->
  <g class="body">
    <ellipse class="fur ol" cx="100" cy="172" rx="58" ry="48"/>
    <ellipse class="patch1" cx="138" cy="160" rx="16" ry="20"/>
    <ellipse class="belly" cx="100" cy="182" rx="32" ry="32"/>
    <path class="stripe-stroke" d="M50 160 q8 2 12 8 M46 176 q8 0 12 6 M150 160 q-8 2 -12 8 M154 176 q-8 0 -12 6" stroke-width="4" fill="none" stroke-linecap="round"/>
    <ellipse class="fur ol" cx="58" cy="212" rx="18" ry="10"/>
    <ellipse class="fur ol" cx="142" cy="212" rx="18" ry="10"/>
  </g>

  <!-- 앞발 -->
  <g class="paws">
    <g class="paw paw-l"><ellipse class="fur ol" cx="83" cy="212" rx="14" ry="10"/><path class="toe" d="M79 216 v-5 M87 216 v-5"/></g>
    <g class="paw paw-r"><ellipse class="fur ol" cx="117" cy="212" rx="14" ry="10"/><path class="toe" d="M113 216 v-5 M121 216 v-5"/></g>
  </g>

  <!-- 밥그릇 (밥먹기) -->
  <g class="prop prop-eat">
    <ellipse cx="100" cy="196" rx="44" ry="10" fill="#F4E1B8" class="ol"/>
    <path d="M70 194 q8 -12 16 -4 q6 -12 14 -2 q8 -10 14 0 q8 -8 14 4 z" fill="#F7D79A" class="ol-thin"/>
    <path d="M90 186 q10 -8 20 0 q-10 8 -20 0 z M110 186 l6 -4 v8 z" fill="#8FC3E8" class="ol-thin"/>
    <path class="ol bowl" d="M54 196 h92 q-4 30 -46 30 q-42 0 -46 -30 z"/>
    <path d="M70 210 q30 8 60 0" stroke="#fff" stroke-width="3" fill="none" opacity=".55" stroke-linecap="round"/>
    <text class="fx-text nyam" x="150" y="150">냠</text>
    <text class="fx-text nyam n2" x="36" y="142">냠</text>
  </g>

  <!-- 털실 (놀기) -->
  <g class="prop prop-play">
    <path class="yarn-string" d="M122 205 C 140 222, 150 196, 164 210" fill="none" stroke-width="2.5" stroke-linecap="round"/>
    <g class="yarn">
      <circle cx="170" cy="208" r="16" class="ol yarn-ball"/>
      <path d="M158 200 q12 6 22 -4 M156 210 q14 6 28 -6 M162 220 q10 -4 20 -16 M166 193 q2 14 -6 26" class="yarn-line" fill="none" stroke-width="2"/>
    </g>
  </g>

  <!-- 머리 -->
  <g class="head">
    <g class="ear ear-l">
      <path class="fur ol" d="M44 76 L 50 18 L 96 52 Z" stroke-linejoin="round"/>
      <path class="ear-in" d="M55 64 L 58 34 L 84 54 Z"/>
    </g>
    <g class="ear ear-r">
      <path class="fur ol" d="M156 76 L 150 18 L 104 52 Z" stroke-linejoin="round"/>
      <path class="ear-in" d="M145 64 L 142 34 L 116 54 Z"/>
    </g>
    <ellipse class="fur ol" cx="100" cy="94" rx="66" ry="52"/>
    <path class="patch1" d="M56 52 q-22 18 -18 52 q22 -8 34 -36 q-4 -14 -16 -16 z"/>
    <path class="patch2" d="M146 52 q22 18 18 48 q-24 -6 -34 -32 q4 -14 16 -16 z"/>
    <path class="stripe-stroke" d="M100 46 v14 M86 48 q2 7 5 12 M114 48 q-2 7 -5 12" stroke-width="4.5" fill="none" stroke-linecap="round"/>
    <path class="stripe-stroke" d="M36 90 h13 M38 101 h11 M164 90 h-13 M162 101 h-11" stroke-width="4" fill="none" stroke-linecap="round"/>
    <ellipse class="muzzle" cx="100" cy="114" rx="27" ry="17"/>
    <ellipse class="blush" cx="58" cy="114" rx="11" ry="6.5"/>
    <ellipse class="blush" cx="142" cy="114" rx="11" ry="6.5"/>

    <g class="eyes eyes-open">
      <g class="eye"><ellipse class="eye-c" cx="74" cy="94" rx="8" ry="10"/><ellipse class="pupil" cx="74" cy="95" rx="4" ry="8"/><circle cx="71" cy="90" r="2.8" fill="#fff"/></g>
      <g class="eye"><ellipse class="eye-c" cx="126" cy="94" rx="8" ry="10"/><ellipse class="pupil" cx="126" cy="95" rx="4" ry="8"/><circle cx="123" cy="90" r="2.8" fill="#fff"/></g>
    </g>
    <g class="eyes eyes-happy">
      <path d="M65 97 q9 -11 18 0 M117 97 q9 -11 18 0" class="line-mouth" stroke-width="4" fill="none" stroke-linecap="round"/>
    </g>
    <g class="eyes eyes-down">
      <ellipse class="eye-c" cx="74" cy="99" rx="8" ry="5"/><ellipse class="eye-c" cx="126" cy="99" rx="8" ry="5"/>
      <path d="M65 97 q9 -3 18 0 M117 97 q9 -3 18 0" class="line-mouth" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    </g>

    <path class="nose" d="M94 106 h12 l-6 7 z" stroke-linejoin="round"/>
    <path class="mouth mouth-w line-mouth" d="M100 113 q-5 8 -12 3 M100 113 q5 8 12 3" stroke-width="3" fill="none" stroke-linecap="round"/>
    <ellipse class="mouth mouth-o" cx="100" cy="120" rx="5" ry="6.5"/>
    <g class="whiskers">
      <path d="M48 108 L 20 102 M48 116 L 20 120 M152 108 L 180 102 M152 116 L 180 120" stroke-width="2.2" stroke-linecap="round"/>
    </g>

    <!-- 헤드폰 (음악듣기) -->
    <g class="prop prop-music">
      <path d="M34 96 C 30 30, 170 30, 166 96" fill="none" stroke="#4B4453" stroke-width="9" stroke-linecap="round"/>
      <path d="M34 96 C 30 30, 170 30, 166 96" fill="none" stroke="#7C7187" stroke-width="3" stroke-linecap="round" opacity=".6"/>
      <rect x="20" y="78" width="24" height="38" rx="11" class="hp-cup ol"/>
      <rect x="156" y="78" width="24" height="38" rx="11" class="hp-cup ol"/>
    </g>
  </g>

  <!-- 음표 -->
  <g class="prop prop-music notes">
    <text class="note n1" x="170" y="58">♪</text>
    <text class="note n2" x="16" y="52">♫</text>
    <text class="note n3" x="178" y="96">♬</text>
  </g>

  <!-- 책 (책읽기) -->
  <g class="prop prop-read">
    <path d="M100 150 L 52 140 L 52 190 L 100 200 L 148 190 L 148 140 Z" class="book-cover ol"/>
    <path d="M100 152 L 57 144 L 57 186 L 100 195 Z" fill="#FFFDF7" class="ol-thin"/>
    <path d="M100 152 L 143 144 L 143 186 L 100 195 Z" fill="#FFFDF7" class="ol-thin"/>
    <path d="M64 156 l28 5 M64 165 l28 5 M64 174 l22 4 M108 161 l28 -5 M108 170 l28 -5 M108 179 l20 -4" class="book-line" stroke-width="2.4" stroke-linecap="round"/>
    <path class="page-flip ol-thin" d="M100 152 L 143 144 L 143 186 L 100 195 Z" fill="#FFF8E8"/>
    <ellipse class="fur ol" cx="56" cy="180" rx="12" ry="9"/>
    <ellipse class="fur ol" cx="144" cy="180" rx="12" ry="9"/>
  </g>

  <!-- 긴급 알림 -->
  <g class="prop prop-alert">
    <g class="alert-sign">
      <circle cx="166" cy="32" r="22" class="alert-ring"/>
      <circle cx="166" cy="32" r="17" fill="#FF5A5F" stroke="#B83A3E" stroke-width="2.5"/>
      <rect x="163" y="20" width="6" height="15" rx="3" fill="#fff"/>
      <circle cx="166" cy="41" r="3.2" fill="#fff"/>
    </g>
    <path class="sweat" d="M40 64 q-6 9 0 12 q6 -3 0 -12 z" fill="#9FD3F5" stroke="#5FA8D8" stroke-width="1.5"/>
  </g>
</svg>`;

const SPRITES = `
<div class="cat-stage" aria-hidden="true">
  <span class="cat-glow"></span>
  <span class="cat-shadow"></span>
  ${Object.keys(CAT_MODES).map((m) => `<img class="sprite sp-${m}" src="img/cat/${m}.webp" alt="" draggable="false" decoding="async">`).join('')}
  <span class="sfx sfx-music s1">♪</span><span class="sfx sfx-music s2">♫</span><span class="sfx sfx-music s3">♪</span>
  <span class="sfx sfx-eat s1">냠</span><span class="sfx sfx-eat s2">냠</span>
  <span class="sfx sfx-play s1">✦</span><span class="sfx sfx-play s2">✧</span>
  <span class="sfx sfx-read s1">·</span><span class="sfx sfx-read s2">·</span><span class="sfx sfx-read s3">·</span>
  <span class="sfx sfx-alert s1">!</span><span class="sfx sfx-alert s2">!</span>
  <span class="sfx sfx-idle s1">♡</span>
</div>`;

export function createCat(root) {
  root.innerHTML = SPRITES + SVG;
  const parts = [root.querySelector('.cat-stage'), root.querySelector('svg')];
  let mode = 'idle';
  const restart = (cls) => {
    for (const el of parts) {
      el.classList.remove('hop', 'poke');
      el.getBoundingClientRect(); // 애니메이션 다시 시작
      el.classList.add(cls);
    }
  };
  root.dataset.mode = mode;
  // 그림 파일을 못 불러오면 그려진 고양이로 대신 보여주기
  root.querySelector('.sp-idle').addEventListener('error', () => root.classList.add('no-sprite'), { once: true });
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
    setColors(presetId, custom) {
      const mine = !presetId || presetId === 'mine';
      root.dataset.style = mine ? 'image' : 'svg';
      if (mine) return;
      const c = { patch1: 'transparent', patch2: 'transparent', ...(CAT_PRESETS[presetId] || CAT_PRESETS.cheese), ...(custom || {}) };
      for (const [k, v] of Object.entries(c)) if (k !== 'name') root.style.setProperty(`--cat-${k}`, v);
    },
    poke() {
      restart('poke');
    },
  };
}
