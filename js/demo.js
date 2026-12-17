// 노션에 연결하기 전 미리보기용 예시 데이터 (오늘 날짜 기준으로 자동 생성)
import { ymd, addDays, weekStart } from './util.js';

const P = {
  1: '🥇 1순위',
  2: '🥈 2순위',
  3: '🥉 3순위',
  4: '🏅 4순위',
  5: '🎖️ 5순위',
};
export const DEMO_PRIORITIES = [1, 2, 3, 4, 5].map((n) => ({ name: P[n], rank: n }));
export const DEMO_KINDS = [
  { name: '팀/업무', color: 'green' },
  { name: '학사일정', color: 'blue' },
  { name: '행사/이벤트', color: 'brown' },
  { name: '교육/출장', color: 'yellow' },
  { name: '회의', color: 'purple' },
  { name: '개인', color: 'pink' },
  { name: '기타', color: 'gray' },
  { name: '공휴일', color: 'red' },
];

export function demoTasks() {
  const now = new Date();
  const T = (n) => ymd(addDays(now, n));
  const created = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString();
  const t = (o) => ({
    done: false,
    due: null,
    dueEnd: null,
    priority: null,
    parentId: null,
    memo: '',
    scheduleIds: [],
    url: null,
    ...o,
    priorityRank: o.p ? o.p : 99,
    priority: o.p ? P[o.p] : null,
  });
  return [
    t({ id: 'd1', title: '신착 도서 목록 정리', due: T(-1), p: 1, created: created(9000), memo: '지난주 입고분까지' }),
    t({ id: 'p1', title: '전자책 구독 서비스 도입', due: T(16), p: 2, created: created(8000) }),
    t({ id: 'c1', parentId: 'p1', title: '1) 업체 견적 요청', done: true, due: T(-5), p: 2, created: created(7990) }),
    t({ id: 'c2', parentId: 'p1', title: '2) 서비스 비교표 작성', due: T(2), p: 2, created: created(7990) }),
    t({ id: 'c3', parentId: 'p1', title: '3) 도입(안) 내부결재', due: T(6), p: 2, created: created(7990), scheduleIds: ['e3'] }),
    t({ id: 'c4', parentId: 'p1', title: '4) 계약서 검토', due: T(12), p: 2, created: created(7990) }),
    t({ id: 'd2', title: '주간 회의 자료 준비', due: T(0), p: 2, created: created(6000) }),
    t({ id: 'd3', title: '신규 도서 편목 (120권)', p: 3, created: created(5000), memo: '등록번호 순서대로 작업\n완료 후 열람실 인계' }),
    t({ id: 'p2', title: '겨울 독서 이벤트 운영', due: T(20), p: 2, created: created(4000) }),
    t({ id: 'c5', parentId: 'p2', title: '홍보 포스터 만들기', due: T(-2), p: 2, created: created(3990), scheduleIds: ['e4'] }),
    t({ id: 'c6', parentId: 'p2', title: '참여 신청서 양식 만들기', due: T(3), p: 2, created: created(3980), scheduleIds: ['e4'] }),
    t({ id: 'c7', parentId: 'p2', title: '경품 목록 정하기', due: T(5), p: 2, created: created(3970) }),
    t({ id: 'd4', title: '월간 추천도서 선정', due: T(9), p: 4, created: created(3000) }),
    t({ id: 'd5', title: '자료실 서가 정리', p: 5, created: created(2000) }),
    t({ id: 'd6', title: '희망도서 신청 확인', due: T(1), p: 2, created: created(1000) }),
  ];
}

export function demoEvents() {
  const mon = weekStart(new Date());
  const D = (n) => ymd(addDays(mon, n));
  const at = (n, h, m = 0) => {
    const d = addDays(mon, n);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  return [
    { id: 'e1', title: '팀 주간회의', start: at(0, 10), end: null, kind: '회의', kindColor: 'purple', memo: '지난주 업무 공유', taskIds: [] },
    { id: 'e2', title: '기록관리 세미나 출장', start: D(2), end: D(3), kind: '교육/출장', kindColor: 'yellow', memo: '오전 9시 출발', taskIds: [] },
    { id: 'e3', title: '전자책 도입 설명회', start: at(3, 14), end: null, kind: '팀/업무', kindColor: 'green', memo: '', taskIds: ['c3'] },
    { id: 'e4', title: '겨울 독서 이벤트 오픈', start: D(4), end: null, kind: '행사/이벤트', kindColor: 'brown', memo: '', taskIds: ['c5', 'c6'] },
    { id: 'e5', title: '기말고사 기간', start: D(0), end: D(4), kind: '학사일정', kindColor: 'blue', memo: '', taskIds: [] },
    { id: 'e6', title: '친구 생일 🎂', start: D(5), end: null, kind: '개인', kindColor: 'pink', memo: '', taskIds: [] },
  ];
}

export const DEMO_QUOTES = [
  { text: '삶이 있는 한 희망은 있다', source: '키케로' },
  { text: '천 리 길도 한 걸음부터.', source: '속담' },
  { text: '시작이 반이다.', source: '속담' },
  { text: '티끌 모아 태산.', source: '속담' },
  { text: '아는 것이 힘이다.', source: '프랜시스 베이컨' },
  { text: '배우고 때때로 익히면 또한 기쁘지 아니한가.', source: '공자', work: '논어' },
  { text: '역사란 무엇인가? 역사란, 역사가와 사실들 사이 상호작용의 부단한 과정이며, 현재와 과거와의 끊임없는 대화이다.', source: 'E. H. 카', work: '역사란 무엇인가' },
  { text: '천천히 가는 것을 두려워 말고, 멈추는 것을 두려워하라.', source: '중국 속담' },
  { text: '오늘 할 수 있는 일을 내일로 미루지 마라.', source: '속담' },
  { text: '노션에서 명언 페이지를 연결하면 여기에 내 문장들이 나와요 📖', source: '투두 고양이' },
];
