// 경로·환경변수 한 곳에서 관리
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const ROOT = root;
export const DATA_DIR = process.env.DATA_DIR || join(root, 'data');
export const DB_PATH = join(DATA_DIR, 'book-club.db');
export const UPLOAD_DIR = join(DATA_DIR, 'uploads');
export const PUBLIC_DIR = join(root, 'public');

export const PORT = parseInt(process.env.PORT) || 3001;

// AI (claude -p, Claude Pro 구독 로그인)
export const AI_OCR = (process.env.AI_OCR || 'on') !== 'off';
export const CLAUDE_BIN = process.env.CLAUDE_BIN || 'claude';
export const OCR_MODEL = process.env.OCR_MODEL || 'haiku';
export const OCR_TIMEOUT_SEC = parseInt(process.env.OCR_TIMEOUT_SEC) || 240;
export const OCR_MAX_TRIES = 3;

// 탭 전체에서 claude 를 한 번에 하나만 실행하기 위한 공유 잠금 (ai-news-hub 와 같은 파일)
export const CLAUDE_LOCK = process.env.CLAUDE_LOCK || join(homedir(), '.claude-lock');
// 이 시간보다 오래된 잠금은 죽은 프로세스가 남긴 것으로 보고 치움
export const LOCK_STALE_MIN = parseInt(process.env.LOCK_STALE_MIN) || 15;
// 잠금을 기다리는 최대 시간
export const LOCK_WAIT_MIN = parseInt(process.env.LOCK_WAIT_MIN) || 20;
