# 📚 독서 모임 프로젝트 (book-graph-hub)

**읽고, 잇고, 나누는 독서 지식 그래프.** 책에서 밑줄 친 문장과 메모를 모으고(1단계),
그 안의 인물·개념을 그래프로 이어(2단계), 한 장 요약과 발제문으로 나누는(3~4단계) 개인 서비스입니다.

- 기획안: [docs/PLAN.md](docs/PLAN.md) · 아키텍처: [docs/architecture-images/architecture.png](docs/architecture-images/architecture.png)
- 구조는 [ai-news-hub](../ai-news-hub) 와 같습니다: **Node.js(Express) + 내장 SQLite + 빌드 없는 웹 화면**
- AI 는 **Claude Pro 구독으로 로그인한 Claude Code(`claude -p`)** 를 서버가 호출합니다. API 키가 필요 없습니다.
- **나 혼자 쓰는 용도**입니다. 인증이 없으므로 인터넷에 공개하지 말고 Tailscale 로 내 기기에서만 접속하세요.

## 지금 되는 것 (1단계)

- 책 등록·수정·삭제, 상태(읽고 싶은 책 / 읽는 중 / 다 읽음), 진행률, 별점, 한 줄 평
  - 읽는 중으로 바꾸면 시작일, 다 읽음으로 바꾸면 완독일과 진행률 100% 자동 기록
- 서재: 상태 탭, 제목·저자 검색, 최근·별점·제목 순 정렬
- 밑줄 문장·메모 직접 적기 (쪽수 포함), 수정·삭제, 밑줄/메모 필터
- **페이지 사진 OCR**: 밑줄 친 페이지 사진을 올리면 Claude 가 표시된 문장만 뽑아 밑줄 문장으로 추가
  - 사진은 브라우저에서 긴 변 2000px JPEG 로 줄여서 올림
  - 대기열로 한 장씩 처리, 실패하면 그 회차를 멈추고 다음에 재시도(최대 3회), 화면에서 ↻ 로 다시 읽기
- 상단에 OCR 대기 현황 표시

## 요구 사항

- **Node.js 22.5 이상** (내장 `node:sqlite`)
- OCR 을 쓰려면 서버가 도는 기기에 **Claude Code 설치 + Claude Pro 계정 로그인**

## 실행

```bash
npm install
npm start
```

→ 브라우저에서 **http://localhost:3001** (ai-news-hub 가 3000 을 쓰므로 3001)

밀린 OCR 만 서버 없이 1회 처리: `npm run ocr`

## 설정 (환경변수)

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3001` | 웹 서버 포트 |
| `AI_OCR` | `on` | `off` 면 OCR 끔 (사진은 올라가고 대기로 남음) |
| `OCR_MODEL` | `haiku` | OCR 모델. 구독 사용량 절약용으로 haiku 기본 |
| `OCR_TIMEOUT_SEC` | `240` | 사진 1장 OCR 최대 시간 |
| `CLAUDE_BIN` | `claude` | claude 실행 파일 경로 |
| `CLAUDE_LOCK` | `~/.claude-lock` | 공유 잠금 파일 (아래 참고) |
| `LOCK_STALE_MIN` | `15` | 이보다 오래된 잠금은 죽은 프로세스가 남긴 것으로 보고 치움 |
| `LOCK_WAIT_MIN` | `20` | 잠금을 기다리는 최대 시간 |

### 공유 잠금 (`~/.claude-lock`)

갤럭시 탭에서 ai-news-hub 와 함께 돌릴 때, 두 프로젝트가 claude 를 동시에 띄우면 오래된 탭이 버벅이고
구독 사용량이 한꺼번에 몰립니다. 그래서 claude 를 부르기 전에 이 파일을 만들어 차지하고, 끝나면 지웁니다.
이미 있으면 기다립니다. ai-news-hub 도 같은 잠금 파일을 쓰므로(2026-12-02 적용) 두 프로젝트가 서로 기다립니다. `CLAUDE_LOCK` 을 바꾸면 양쪽 모두 바꾸세요.

## 구조

```
src/
  config.js       경로·환경변수
  storage.js      node:sqlite 저장소 (books, notes, photos)
  claude.js       claude -p 호출 공통 모듈 (ai-news-hub 기반 + 잠금 + 도구 허용)
  claude-lock.js  공유 잠금
  ocr.js          페이지 사진 → 밑줄 문장 (Read 도구만 허용, 업로드 폴더 안에서 실행)
  ai-jobs.js      AI 작업 대기열 (한 번에 하나, 실패 시 회차 중단)
  server.js       Express 서버 + API
  ocr-once.js     밀린 OCR 1회 처리 (npm run ocr)
public/
  index.html / app.js / styles.css   웹 화면 (다크/라이트 자동)
data/             (자동 생성, .gitignore)
  book-club.db   SQLite
  uploads/        페이지 사진
docs/
  PLAN.md         기획안
  architecture-images/   아키텍처 그림 (HTML 원본 + PNG)
```

### API

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/books?status=&q=&sort=recent\|rating\|title` | 책 목록 + 상태별 개수 |
| POST | `/api/books` | 책 등록 `{title, author, total_pages, status, cover_url}` |
| GET | `/api/books/:id` | 책 + 밑줄·메모 + 사진 |
| PATCH | `/api/books/:id` | 책 수정 (상태·진행률·별점·한 줄 평 등) |
| DELETE | `/api/books/:id` | 책 삭제 (문장·사진 파일 포함) |
| POST | `/api/books/:id/notes` | 밑줄·메모 추가 `{type: quote\|memo, content, page}` |
| PATCH / DELETE | `/api/notes/:id` | 밑줄·메모 수정 / 삭제 |
| POST | `/api/books/:id/photos` | 사진 업로드 `{image: "data:image/jpeg;base64,..."}` → OCR 대기열 |
| POST | `/api/photos/:id/retry` | OCR 다시 하기 |
| DELETE | `/api/photos/:id` | 사진 삭제 (뽑은 문장은 남음) |
| GET | `/api/status` | 책 개수, OCR 현황 |
