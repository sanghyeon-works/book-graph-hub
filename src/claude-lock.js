// 공유 잠금: 같은 기기에서 도는 여러 프로젝트(ai-news-hub 등)가 claude 를 동시에 띄우지 않게 한다.
// 잠금 파일을 'wx'(없을 때만 생성)로 만들어 차지하고, 끝나면 지운다.
// 프로세스가 죽어 남은 잠금은 LOCK_STALE_MIN 이 지나면 치운다.
import { openSync, writeSync, closeSync, readFileSync, unlinkSync, statSync } from 'node:fs';
import { CLAUDE_LOCK, LOCK_STALE_MIN, LOCK_WAIT_MIN } from './config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tryAcquire(owner) {
  try {
    const fd = openSync(CLAUDE_LOCK, 'wx');
    writeSync(fd, JSON.stringify({ owner, pid: process.pid, at: new Date().toISOString() }));
    closeSync(fd);
    return true;
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    // 오래된 잠금이면 치우고 다음 시도에 다시 잡는다
    try {
      const age = Date.now() - statSync(CLAUDE_LOCK).mtimeMs;
      if (age > LOCK_STALE_MIN * 60_000) unlinkSync(CLAUDE_LOCK);
    } catch {}
    return false;
  }
}

export function lockHolder() {
  try {
    return JSON.parse(readFileSync(CLAUDE_LOCK, 'utf8'));
  } catch {
    return null;
  }
}

// fn 을 잠금 안에서 실행. 잠금을 못 잡으면 LOCK_WAIT_MIN 동안 기다리다 실패.
export async function withClaudeLock(owner, fn) {
  const deadline = Date.now() + LOCK_WAIT_MIN * 60_000;
  let waited = false;
  while (!tryAcquire(owner)) {
    if (Date.now() > deadline) {
      const h = lockHolder();
      throw new Error(`claude 잠금 대기 시간 초과${h ? ` (사용 중: ${h.owner})` : ''}`);
    }
    if (!waited) {
      const h = lockHolder();
      console.log(`[잠금] 다른 작업이 claude 사용 중${h ? ` (${h.owner})` : ''} — 기다리는 중`);
      waited = true;
    }
    await sleep(3000);
  }
  try {
    return await fn();
  } finally {
    try {
      const h = lockHolder();
      if (!h || h.pid === process.pid) unlinkSync(CLAUDE_LOCK);
    } catch {}
  }
}
