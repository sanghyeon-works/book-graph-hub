# 독서 모임 프로젝트 (book-graph-hub) 기획안

> 읽고, 잇고, 나누는 독서 지식 그래프
> 최종 갱신: 2026-12-02 · 아키텍처 그림: [architecture-images/architecture.png](architecture-images/architecture.png)

## 1. 개요

- **한 줄 소개:** 책에서 밑줄 친 문장과 메모를 모으고, 그 안의 인물·개념을 그래프로 이어서
  나만의 지식 지도를 만들고, 독서 모임에서 그 결과를 나누는 개인 서비스
- **사용자:** 나 혼자 (휴대폰·PC 브라우저에서 접속)
- **AI:** Claude Pro 구독으로 로그인한 Claude Code(`claude -p`)를 서버가 호출한다. API 키는 쓰지 않는다.
- **구조:** [ai-news-hub](../../ai-news-hub) 와 같은 방식 — Node.js(Express) 서버 하나 + 내장 SQLite + 빌드 없는 웹 화면,
  갤럭시 탭(Termux)에서 상시 실행, Tailscale 로 내 기기에서만 접속

## 2. 묶은 기능 6개

| 번호 | 기능 | 역할 |
|---|---|---|
| 4 | 밑줄 문장 아카이브 | 책 페이지 사진 → OCR → 밑줄 문장·쪽수 저장. 모든 기능의 원재료 |
| B4 | 인물 관계 네트워크 | 문장·메모 속 인물이 함께 나오는 관계를 그래프로 |
| E8 | 개념 연결 마인드맵 | 여러 책에서 나온 개념을 이어 나만의 지식 그래프로 |
| A3 | 한 권을 한 장으로 | 핵심 개념 + 인물 관계도 + 타임라인을 한 장짜리 인포그래픽(PNG)으로 |
| 9 | 독서 모임 운영 | 일정·발제·멤버 관리, 결과물 공유 |
| 2 | 독서 토론 파트너 | 밑줄 문장을 근거로 발제 질문과 반론 생성 |

### 사용자 흐름

```
① 수집 (4)        페이지 사진 → OCR → 밑줄 문장·메모 저장
② 구조화 (B4·E8)  문장·메모에서 인물·개념 추출 → 인물 네트워크, 개념 마인드맵
③ 요약 (A3)       한 권을 한 장 인포그래픽으로
④ 나눔 (9·2)      발제문·반론 생성 → 모임에 이미지·링크로 공유
```

## 3. Claude Pro 구독 사용 원칙

- Anthropic 정책상 다른 사람에게 claude.ai 로그인이나 구독 사용량을 제공할 수 없다.
  → **AI 기능은 나 혼자 쓰는 용도로만** 만든다. 서버는 외부에 공개하지 않고 Tailscale 로만 접속한다.
- 모임 기능은 다른 멤버가 AI 를 직접 부르지 않는다. **내가 만든 결과(그래프·한 장 요약·발제문)를 이미지·링크로 내보내** 공유한다.
- 멤버가 직접 AI 를 써야 하는 기능이 생기면 그 부분만 API 키 방식으로 바꾼다(`claude.js` 한 곳만 교체).
- 구독 한도는 claude.ai·다른 Claude Code 사용과 공유한다. 작업별로 모델을 나눠 사용량을 줄인다.

| 작업 | 기본 모델 | 환경변수 |
|---|---|---|
| OCR (밑줄 문장 추출) | haiku | `OCR_MODEL` |
| 인물·개념 추출 | sonnet (탭에서 동작 확인 후) | `EXTRACT_MODEL` |
| 한 장 요약·발제문 | sonnet (탭에서 동작 확인 후) | `SUMMARY_MODEL`, `DISCUSS_MODEL` |

## 4. 아키텍처

```
휴대폰·PC 브라우저 ──Tailscale──▶ 갤럭시 탭 (Termux, Termux:Boot 자동 시작)
                                   ├─ public/        웹 화면 (HTML·JS, Cytoscape.js, PNG 저장)
                                   └─ Node.js 서버
                                       ├─ server.js       Express REST API
                                       ├─ ocr / extractor / summarizer / discussion   AI 작업 모듈
                                       ├─ ai-jobs.js      대기열 (한 번에 하나, 실패 시 재시도)
                                       ├─ claude.js       claude -p 호출 + ~/.claude-lock 잠금
                                       ├─ node:sqlite     data/book-club.db
                                       └─ data/uploads/   책 페이지 사진
                                                │ claude -p
                                                ▼
                                       Claude (Pro 구독)
```

- **공유 잠금(`~/.claude-lock`):** 같은 탭에서 ai-news-hub 도 claude 를 부른다. 오래된 32비트 탭이 버벅이지 않고
  사용량이 한꺼번에 몰리지 않도록, 두 프로젝트가 같은 잠금 파일로 **탭 전체에서 claude 를 한 번에 하나만** 실행한다.
  (ai-news-hub 에도 같은 잠금 적용 — 2026-12-02)
- **remote-ai:** 탭의 옛 Claude Code(2.1.112, 32비트용)가 동작하지 않거나 sonnet 을 못 쓰면, PC 의 최신 claude 가 탭 서버의 작업을 대신 처리한다.
- **32비트 탭과 모델:** 모델은 Anthropic 서버에서 돌기 때문에 탭이 32비트여도 모델 선택과는 관계없다.
  다만 옛 CLI 가 최신 모델 이름을 받는지는 탭에서 직접 확인해야 한다.

## 5. 데이터 모델

```
books   id, title, author, cover_url, total_pages, current_page,
        status(wish|reading|done), rating, review, started_at, finished_at
notes   id, book_id, type(quote|memo), content, page, source(manual|ocr), photo_id
photos  id, book_id, filename, status(pending|done|error), tries, error, found
-- 2단계 이후
entities   id, book_id, kind(person|concept), name, description
relations  id, from_id, to_id, label, evidence_note_id
summaries  id, book_id, kind(card|discussion), content(JSON)
```

저작권: 책 전문은 저장하지 않는다. 사용자가 직접 고른 밑줄 문장과 메모만 저장한다.

## 6. 단계별 진행

| 단계 | 범위 | 결과물 |
|---|---|---|
| **1** | 서버 뼈대, 책 등록·상태·진행률, 밑줄 문장·메모, **사진 OCR**, 공유 잠금 | 혼자 쓰는 밑줄 아카이브 |
| 2 | 인물·개념 추출, 인물 네트워크(B4), 개념 마인드맵(E8), 노드 직접 수정 | 그래프 화면 |
| 3 | 한 장 인포그래픽(A3) — HTML/SVG 템플릿에 데이터를 채워 PNG 저장 | 이미지 내보내기 |
| 4 | 발제문·반론(2), 모임 공유용 내보내기(9) | 공유 페이지·이미지 |
| 5 | 탭 배포 (Termux, Termux:Boot, Tailscale, remote-ai) | 상시 운영 |

## 7. 위험 요소와 대응

| 위험 | 대응 |
|---|---|
| 범위가 넓다 | 단계마다 그 자체로 쓸 수 있는 결과물을 낸다. 1~3단계(혼자 쓰는 그래프)를 먼저 완성 |
| 밑줄이 적으면 그래프가 빈약 | 노드·관계를 직접 고치고 추가하는 편집 기능 |
| 구독 한도 | 작업별 모델 분리, 대기열로 한 번에 하나씩, 실패 시 그 회차 중단 후 재시도 |
| 탭 성능 | 무거운 그래프는 휴대폰 브라우저에서 그림, 사진은 브라우저에서 줄여서 업로드 |
| 동시 실행 | `~/.claude-lock` 으로 탭 전체에서 claude 하나만 실행 |
