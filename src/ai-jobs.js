// AI 작업 대기열: 지금은 OCR 하나. 한 번에 하나씩 처리하고, 실패하면 그 회차를 멈춘다
// (한도 초과·로그인 만료일 때 계속 두드리지 않도록). 다음 회차(새 업로드, 재시도, 서버 재시작)에 이어서 처리.
import { AI_OCR } from './config.js';
import * as store from './storage.js';
import { ocrPhoto } from './ocr.js';

let running = false;
let current = null; // 지금 처리 중인 사진 id
let lastError = null;

export function aiStatus() {
  return { enabled: AI_OCR, running, current, lastError, photos: store.photoStats() };
}

export async function runAiJobs() {
  if (!AI_OCR || running) return;
  running = true;
  try {
    for (let p = store.nextPendingPhoto(); p; p = store.nextPendingPhoto()) {
      current = p.id;
      store.markPhotoRunning(p.id);
      const t0 = Date.now();
      try {
        const result = await ocrPhoto(p.filename);
        store.savePhotoResult(p, result);
        lastError = null;
        console.log(`[OCR] 사진 #${p.id} 완료 — 밑줄 ${result.quotes.length}개 (${Math.round((Date.now() - t0) / 1000)}초)`);
      } catch (e) {
        store.markPhotoFailed(p.id, e.message);
        lastError = { photo: p.id, message: e.message, at: new Date().toISOString() };
        console.error(`[OCR] 사진 #${p.id} 실패: ${e.message} — 이번 회차 중단`);
        break;
      }
    }
  } finally {
    running = false;
    current = null;
  }
}
