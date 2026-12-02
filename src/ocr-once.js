// 서버 없이 밀린 OCR 만 1회 처리하고 종료 (npm run ocr)
import { runAiJobs, aiStatus } from './ai-jobs.js';

await runAiJobs();
console.log('OCR 현황:', aiStatus().photos);
