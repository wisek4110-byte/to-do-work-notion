# 🐱 투두 고양이 위젯 (노션 임베드용)

노션 To-do list·업무일정 데이터베이스와 연결되는 메모장 + 고양이 위젯입니다.

- **탭**: 🔥 긴급(있을 때만, 맨 앞) · ✏️ 기본(추가한 순서) · 🥇 우선순위 · ⏰ 마감순 · 📅 주간(업무일정 연동)
- 할 일은 **상위 항목별로 묶어서** 모두 펼쳐 보여주고, 하위 항목은 상위 항목의 우선순위·마감을 따라 함께 움직여요.
- 탭을 바꾸면 뒤에 있던 메모장이 앞으로 넘어와요. 탭마다 메모장 색을 고를 수 있어요.
- **＋ 할 일 / ＋ 일정** 버튼으로 노션에 바로 추가. 하위 항목은 상위 항목과 같은 우선순위로 저장되고, 날짜는 따로 정하거나 비워둘 수 있어요.
- 고양이(직접 그린 그림)는 기본·밥먹기·놀기·음악듣기·책읽기·긴급알림을 번갈아 하며 살짝살짝 움직여요.
  - 🍚 밥먹기: 점심시간(기본 11:00~14:00)에만 나와요. 누르면 학교 식단 페이지로 이동 (주소 변경 가능)
  - 🎧 음악듣기: 누르면 미리 넣어둔 유튜브 음악 재생 (설정에서 바꾸기)
  - 📖 책읽기: 노션에 저장한 명언·책 구절을 말풍선으로 보여줘요
  - ❗ 긴급알림: 긴급한 할 일이 있을 때만 나와요
- 🌙 밝게/어둡게 전환, 흑백 모드, 배경(기본 투명 · 단색 · 이미지 업로드 · 이미지 주소)
- 모든 설정(고양이·음악·식단 주소·메모장 색·배경)은 서버(Cloudflare KV)에 저장돼서 **어느 기기·어느 페이지에서 열어도 똑같이** 보여요.

연결 없이 열면 예시 데이터로 움직이는 **체험 모드**가 돼요.

---

## 구조

```
노션 페이지 ─/embed─▶ GitHub Pages (이 저장소: index.html, css, js, img)
                         │  ?api=워커주소&key=비밀번호
                         ▼
                  Cloudflare Worker (worker/worker.js)  ──▶  Notion API
                         └─ KV(SETTINGS): 설정·배경 이미지 저장
```

노션 API는 브라우저에서 직접 부를 수 없어서(CORS), 토큰을 숨겨두고 대신 불러주는 작은 서버(Worker)가 필요해요. Cloudflare 무료 요금제로 충분합니다.

---

## 설정 순서

### 1. 노션 통합(Integration) 만들기

1. <https://www.notion.so/profile/integrations> → **새 통합** → 이름(예: 투두 고양이) → 저장
2. **내부 통합 시크릿**(`ntn_…`)을 복사해 둡니다. → 나중에 `NOTION_TOKEN`
3. 기능(Capabilities)에서 **콘텐츠 읽기 · 업데이트 · 삽입**을 켭니다. (완료 체크, 할 일·일정 추가에 필요)
4. 노션에서 **To-do list DB**, **업무일정 DB**, (있다면) **명언 DB/페이지**를 각각 열고
   오른쪽 위 `•••` → **연결(Connections)** → 방금 만든 통합 추가

> 데이터베이스 ID는 DB를 전체 페이지로 열었을 때 주소의 `notion.so/` 뒤 32자리 영문·숫자예요.
> 주소를 통째로 넣어도 알아서 ID만 뽑아 써요.

### 2. Cloudflare Worker 만들기

**방법 A — 대시보드에서 붙여넣기 (쉬움)**

1. <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Create Worker** → 이름 `todo-cat` → Deploy
2. **Edit code** → 기본 코드를 지우고 [`worker/worker.js`](worker/worker.js) 내용을 전부 붙여넣기 → Deploy
3. 왼쪽 **Storage & Databases → KV** → **Create** → 이름 `todo-cat-settings`
4. Worker → **Settings → Bindings** → **Add → KV namespace** → Variable name `SETTINGS`, 방금 만든 KV 선택
5. Worker → **Settings → Variables and Secrets** 에 아래 값 추가

| 이름 | 종류 | 값 |
|---|---|---|
| `NOTION_TOKEN` | Secret | 1단계에서 복사한 `ntn_…` |
| `WIDGET_KEY` | Secret | 내가 정하는 비밀번호 (영문·숫자 아무거나 길게) |
| `TODO_DB` | Text | To-do list DB 주소 또는 ID |
| `SCHEDULE_DB` | Text | 업무일정 DB 주소 또는 ID (주간 탭용) |
| `QUOTES_ID` | Text | 명언·책 구절 DB 또는 페이지 주소 (선택) |
| `ALLOWED_ORIGIN` | Text | `https://wisek4110-byte.github.io` (선택, 비우면 모두 허용) |

6. Worker 주소(예: `https://todo-cat.아이디.workers.dev`)를 복사해 둡니다.
   브라우저에서 `워커주소/api/ping?key=비밀번호` 를 열어 보세요.
   `"ok":true` 와 함께 `notion`·`todo`·`schedule`·`kv` 가 `true` 로 나오면 설정 완료예요. (`false`인 항목은 값이 빠진 것)

**방법 B — 명령어(wrangler)**

```bash
cd worker
```

```bash
npx wrangler kv namespace create SETTINGS
```

나온 id를 `wrangler.toml`의 `kv_namespaces` → `id`에 넣고, `[vars]`에 DB 주소를 채운 뒤:

```bash
npx wrangler secret put NOTION_TOKEN
```

```bash
npx wrangler secret put WIDGET_KEY
```

```bash
npx wrangler deploy
```

> ⚠️ 이 저장소는 공개 저장소라서, `wrangler.toml`에 DB 주소를 넣었다면 커밋하지 마세요.

### 3. GitHub Pages 켜기

저장소 **Settings → Pages** → Source: **Deploy from a branch** → 위젯 파일이 있는 브랜치(보통 `main`), 폴더 `/ (root)` → Save

몇 분 뒤 `https://wisek4110-byte.github.io/to-do-work-notion/` 에서 열려요.

### 4. 노션에 넣기

위젯 주소 뒤에 Worker 주소와 비밀번호를 붙여요.

```
https://wisek4110-byte.github.io/to-do-work-notion/?api=https://todo-cat.아이디.workers.dev&key=비밀번호
```

노션에서 `/embed` → 위 주소 붙여넣기 → 크기 조절. (가로 600px 이상이면 고양이가 메모장 옆에, 좁으면 오른쪽 아래에 앉아요.)

> 주소를 직접 만들기 귀찮으면: 위젯의 ⚙️ 설정 → **연결** 칸에 Worker 주소·비밀번호를 넣고
> **노션 임베드 주소 복사** 를 누르면 완성된 주소가 복사돼요.

---

## 노션 DB에서 쓰는 속성

이름이 조금 달라도 비슷한 이름·같은 종류의 속성을 찾아서 써요.

**To-do list**: 이름(제목) · 완료(체크박스) · 마감일(날짜) · 우선순위(선택: `🥇 1순위`처럼 숫자가 들어간 이름이면 순서대로 정렬) · 상위 항목/하위 항목(관계형) · 관련 일정(관계형) · 메모(텍스트)

**업무일정**: 이름 · 날짜(기간 가능) · 일정종류(선택 — 노션의 색이 그대로 나와요) · 일정메모 · 관련 할 일(관계형)

**명언·책 구절** (둘 중 편한 방식)
- **데이터베이스**: 한 줄에 하나씩. 제목이나 `문장`·`구절`·`명언` 속성을 본문으로, `출처`·`저자`·`책` 속성을 출처로 보여줘요.
- **페이지**: 문단·인용·글머리 기호 하나에 하나씩. `문장 — 출처` 처럼 쓰면 출처를 따로 떼어 보여줘요.

### 긴급의 기준

마감일이 **지났거나**, **오늘 마감**인 미완료 할 일 (오늘 마감 포함 여부는 설정에서 끌 수 있어요).

---

## 설정 (⚙️)

| 항목 | 내용 |
|---|---|
| 화면 | 밝게 / 어둡게, 흑백 모드 |
| 배경 | 투명(기본) · 단색 · 이미지 업로드 · 이미지 주소, 채우기 방식, 어둡게 |
| 메모장 색 | 탭마다 색 고르기 (직접 고르기 가능) |
| 고양이 | 내 고양이(그림) / 털 색 바꿀 수 있는 그린 고양이, 행동 바꾸는 간격, 왼쪽·오른쪽 자리 |
| 음악 | 유튜브 주소 여러 개 (한 줄에 하나, 재생목록 주소도 OK), 섞어 듣기 |
| 식단 | 밥 먹는 고양이를 누르면 열릴 주소, 점심시간 |
| 백업 | 설정을 글자로 내보내기 / 불러오기 |

설정을 바꾸면 Worker의 KV에 저장되고, 다른 기기에서 위젯을 열거나 다시 보이게 될 때 자동으로 불러와요.

### 다크 모드 팁

노션을 어두운 테마로 쓰면 위젯도 ⚙️에서 **어둡게**로 맞춰 주세요. 테마가 서로 다르면 브라우저가 임베드 뒤에 흰/검은 판을 깔아서 배경이 투명하게 안 보일 수 있어요.

### 고양이 그림 바꾸기

`img/cat/` 폴더의 `idle`(기본) · `eat`(밥) · `play`(놀기) · `music`(음악) · `read`(책) · `alert`(긴급) `.webp` 파일을 같은 이름의 배경이 투명한 그림으로 바꾸면 돼요. 크기가 많이 다르면 `css/style.css`의 `.sp-idle { width: … }` 비율을 조절하세요.

---

## 파일

```
index.html          화면 뼈대
css/style.css       디자인 · 애니메이션
js/app.js           탭·목록·주간 보기·추가
js/cat.js           고양이 (그림 + 그린 고양이)
js/brain.js         고양이 행동·말풍선
js/music.js         유튜브 재생
js/forms.js         할 일·일정 추가 창
js/panel.js         설정 창
js/settings.js      설정 저장·동기화
js/api.js           Worker 연결 (없으면 체험 모드)
js/demo.js          체험 모드 예시 데이터
img/cat/*.webp      고양이 그림
worker/worker.js    Cloudflare Worker (노션 연결 · 설정 저장)
```
