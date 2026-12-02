// 책 페이지 사진 → 밑줄·형광펜 표시된 문장 추출 (기능 4)
// claude 에게 Read 도구만 허용하고, 업로드 폴더 안에서 실행해 그 폴더의 사진만 읽게 한다.
import { join } from 'node:path';
import { UPLOAD_DIR, OCR_MODEL, OCR_TIMEOUT_SEC } from './config.js';
import { runClaude, parseJsonObject } from './claude.js';

function buildPrompt(path) {
  return `다음 이미지 파일은 책 한 페이지를 찍은 사진입니다: ${path}
Read 도구로 이 파일을 열어 보고, 독자가 밑줄·형광펜·괄호·동그라미 등으로 표시한 문장만 찾아 원문 그대로 옮겨 적으세요.

규칙:
- 표시된 부분만 적습니다. 표시가 없는 본문은 적지 않습니다.
- 표시가 줄을 넘어 이어지면 하나로 합쳐 한 항목으로 적습니다. 줄바꿈 하이픈은 없앱니다.
- 글자를 고치거나 요약하지 말고, 흐려서 읽기 어려운 글자는 [?] 로 둡니다.
- 페이지 번호가 보이면 page 에 숫자로 적고, 안 보이면 null 로 둡니다.
- 표시된 문장이 하나도 없으면 quotes 를 빈 배열로 둡니다.

다른 말 없이 아래 형식의 JSON 하나만 출력하세요:
{"page": 123, "quotes": ["표시된 문장 1", "표시된 문장 2"]}`;
}

/** @returns {Promise<{page:number|null, quotes:{text:string,page:number|null}[]}>} */
export async function ocrPhoto(filename) {
  const path = join(UPLOAD_DIR, filename);
  const text = await runClaude(buildPrompt(path), {
    model: OCR_MODEL,
    tools: ['Read'],
    cwd: UPLOAD_DIR,
    timeoutMs: OCR_TIMEOUT_SEC * 1000,
    owner: 'book-graph-hub:ocr',
  });
  const json = parseJsonObject(text);
  const page = Number.isInteger(json.page) ? json.page : parseInt(json.page) || null;
  const quotes = (Array.isArray(json.quotes) ? json.quotes : [])
    .map((q) => (typeof q === 'string' ? q : q?.text))
    .map((q) => String(q || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((t) => ({ text: t, page }));
  return { page, quotes };
}
