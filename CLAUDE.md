# 독서 모임 프로젝트 (book-graph-hub) — 작업 인수인계 (Claude 세션용)

사용법은 [README.md](README.md), 전체 기획은 [docs/PLAN.md](docs/PLAN.md). 여기서는 **결정·맥락·남은 일**만.

## 핵심 결정

- 구조는 형제 폴더 `../ai-news-hub` 와 같게: Node.js(Express) + `node:sqlite` + 빌드 없는 `public/`.
- AI 는 **Claude Pro 구독 로그인한 `claude -p`** 를 서버가 호출 (API 키 X). Anthropic 정책상 다른 사람에게
  구독을 제공할 수 없으므로 **나 혼자 쓰는 용도**로만. 모임 기능은 결과물을 이미지·링크로 내보내 공유하는 방식.
- 운영 목표: 갤럭시 탭(32비트, Termux, Claude Code 2.1.112 고정)에서 ai-news-hub 와 함께 상시 실행, Tailscale 로 접속.
  포트는 3001 (ai-news-hub 가 3000).
- `~/.claude-lock` 공유 잠금으로 탭 전체에서 claude 를 한 번에 하나만. ai-news-hub 에도 같은 잠금 적용(12-02, `../ai-news-hub/src/claude-lock.js` — 두 파일 방식을 맞출 것).
- OCR 은 `--tools Read --allowedTools Read`, cwd 를 `data/uploads` 로 두고 그 폴더 사진만 읽게 함. 그 외 claude 호출은 도구 없이.
- 책 전문은 저장하지 않는다 (저작권). 사용자가 고른 밑줄 문장·메모만.

## 진행 상황

- [x] 기획안, 아키텍처 그림 (2026-12-02)
- [x] 1단계: 책·밑줄·메모 CRUD, 사진 OCR 대기열, 공유 잠금, 웹 화면 (2026-12-02)
- [ ] 2단계: 인물·개념 추출(extractor.js), 인물 네트워크·개념 마인드맵(Cytoscape.js), 노드 편집
- [ ] 3단계: 한 장 인포그래픽 PNG
- [ ] 4단계: 발제문·반론, 모임 공유 내보내기
- [ ] 5단계: 탭 배포, remote-ai, 탭에서 sonnet 동작 확인

## 주의

- Windows 에서 claude 는 shell 경유로 띄우므로 인자에 사용자 입력을 넣지 말 것 (프롬프트는 stdin 으로).
- 사용자 개인정보(이메일 등)를 외부 요청에 넣지 말 것.
