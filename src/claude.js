// claude CLI(Claude Pro 구독 로그인) 비대화형 호출 공통 모듈.
// ai-news-hub 의 src/claude.js 를 바탕으로, 공유 잠금과 도구 허용(OCR 의 이미지 읽기)을 더함.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { CLAUDE_BIN } from './config.js';
import { withClaudeLock } from './claude-lock.js';

const IS_WIN = process.platform === 'win32';

/**
 * claude -p 실행. 프롬프트는 stdin 으로 넘김(명령줄 길이 제한 회피).
 * @param {string} prompt
 * @param {object} o
 * @param {string} o.model     haiku / sonnet / opus 또는 정확한 모델 이름
 * @param {string[]} o.tools   허용할 도구 (기본: 없음). OCR 은 ['Read']
 * @param {string} o.cwd       실행 위치 (기본: 임시폴더 — 프로젝트 CLAUDE.md 를 읽지 않게)
 * @param {number} o.timeoutMs
 * @param {string} o.owner     잠금 파일에 남길 이름
 */
export function runClaude(prompt, { model = 'haiku', tools = [], cwd = tmpdir(), timeoutMs = 180_000, owner = 'book-graph-hub' } = {}) {
  return withClaudeLock(owner, () => spawnClaude(prompt, { model, tools, cwd, timeoutMs }));
}

function spawnClaude(prompt, { model, tools, cwd, timeoutMs }) {
  const toolList = tools.join(',');
  // --tools: 쓸 수 있는 도구를 이것만으로 제한, --allowedTools: 권한 확인 없이 허용 (비대화형이라 물어볼 수 없음)
  const args = ['-p', '--model', model, '--tools', toolList || (IS_WIN ? '""' : ''), '--no-session-persistence', '--output-format', 'text'];
  if (toolList) args.push('--allowedTools', toolList);

  return new Promise((resolve, reject) => {
    const opts = {
      cwd,
      windowsHide: true,
      // 32비트 탭은 순수 JS 마지막 버전(2.1.112)에 고정해야 하므로 자동 업데이트를 항상 끔
      env: { ...process.env, DISABLE_AUTOUPDATER: '1' },
    };
    // Windows 의 claude 는 .cmd 래퍼일 수 있어 shell 경유. 인자는 고정값이라 한 줄로 합쳐 넘김
    const child = IS_WIN ? spawn(`"${CLAUDE_BIN}" ${args.join(' ')}`, { ...opts, shell: true }) : spawn(CLAUDE_BIN, args, opts);
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      // Windows 는 shell 아래에 claude 가 떠 있어 트리째 종료
      if (IS_WIN) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      else child.kill();
      reject(new Error(`시간 초과(${timeoutMs / 1000}초)`));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e.code === 'ENOENT' ? new Error(`'${CLAUDE_BIN}' 명령을 찾을 수 없음 (Claude Code 설치/PATH 확인)`) : e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const text = out.trim();
      if (code === 0 && text) resolve(text);
      else reject(new Error((err || out).trim().slice(0, 300) || `종료 코드 ${code}`));
    });
    child.stdin.end(prompt);
  });
}

// 응답에서 JSON 객체 하나를 꺼냄 (코드블록·앞뒤 설명이 붙어 와도 처리)
export function parseJsonObject(text) {
  const s = text.indexOf('{');
  const e = text.lastIndexOf('}');
  if (s < 0 || e <= s) throw new Error(`JSON 응답이 아님: ${text.slice(0, 120)}`);
  return JSON.parse(text.slice(s, e + 1));
}
