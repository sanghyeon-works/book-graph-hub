// node:sqlite 저장소 — 책, 밑줄 문장·메모, 페이지 사진(OCR 대기열)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { DATA_DIR, DB_PATH, UPLOAD_DIR, OCR_MAX_TRIES } from './config.js';

mkdirSync(UPLOAD_DIR, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT,
  cover_url TEXT,
  total_pages INTEGER,
  current_page INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'wish' CHECK (status IN ('wish','reading','done')),
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  review TEXT,
  started_at TEXT,
  finished_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','error')),
  tries INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  found INTEGER,
  created_at TEXT NOT NULL,
  done_at TEXT
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'quote' CHECK (type IN ('quote','memo')),
  content TEXT NOT NULL,
  page INTEGER,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','ocr')),
  photo_id INTEGER REFERENCES photos(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_book ON notes(book_id);
CREATE INDEX IF NOT EXISTS idx_photos_book ON photos(book_id);
CREATE INDEX IF NOT EXISTS idx_photos_status ON photos(status);
`);
// 서버가 OCR 도중 꺼졌으면 다음 시작 때 다시 대기로
db.exec(`UPDATE photos SET status = 'pending' WHERE status = 'running'`);

const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);

// ---------- 값 정리 ----------
function int(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseInt(v);
  return Number.isFinite(n) ? n : null;
}
function str(v, max = 2000) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

// ---------- 책 ----------
const BOOK_FIELDS = ['title', 'author', 'cover_url', 'total_pages', 'current_page', 'status', 'rating', 'review', 'started_at', 'finished_at'];

function cleanBook(input) {
  const out = {};
  for (const k of BOOK_FIELDS) {
    if (!(k in input)) continue;
    const v = input[k];
    if (k === 'total_pages' || k === 'rating') out[k] = int(v);
    else if (k === 'current_page') out[k] = Math.max(0, int(v) ?? 0);
    else if (k === 'review') out[k] = str(v, 5000);
    else out[k] = str(v, 500);
  }
  if ('status' in out && !['wish', 'reading', 'done'].includes(out.status)) delete out.status;
  if (out.rating !== undefined && out.rating !== null && (out.rating < 1 || out.rating > 5)) out.rating = null;
  return out;
}

// 상태가 바뀔 때 날짜·진행률 자동 처리
function applyStatusRules(next, prev = {}) {
  const status = next.status ?? prev.status;
  if (status === 'reading' && !(next.started_at ?? prev.started_at)) next.started_at = today();
  if (status === 'done') {
    if (!(next.started_at ?? prev.started_at)) next.started_at = today();
    if (!(next.finished_at ?? prev.finished_at)) next.finished_at = today();
    const total = next.total_pages ?? prev.total_pages;
    if (total) next.current_page = total;
  }
  const total = next.total_pages ?? prev.total_pages;
  if (total && (next.current_page ?? 0) > total) next.current_page = total;
  return next;
}

export function createBook(input) {
  const b = applyStatusRules(cleanBook(input));
  if (!b.title) throw new Error('제목은 꼭 입력해야 합니다');
  const t = now();
  const cols = [...Object.keys(b), 'created_at', 'updated_at'];
  const vals = [...Object.values(b), t, t];
  const r = db.prepare(`INSERT INTO books (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...vals);
  return getBook(Number(r.lastInsertRowid));
}

export function updateBook(id, input) {
  const prev = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!prev) return null;
  const b = applyStatusRules(cleanBook(input), prev);
  if ('title' in b && !b.title) throw new Error('제목은 비울 수 없습니다');
  const keys = Object.keys(b);
  if (keys.length) {
    db.prepare(`UPDATE books SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
      .run(...Object.values(b), now(), id);
  }
  return getBook(id);
}

export function deleteBook(id) {
  const files = db.prepare('SELECT filename FROM photos WHERE book_id = ?').all(id).map((p) => p.filename);
  const r = db.prepare('DELETE FROM books WHERE id = ?').run(id);
  return r.changes ? files : null;
}

const BOOK_LIST_SQL = `
SELECT b.*,
  (SELECT COUNT(*) FROM notes n WHERE n.book_id = b.id AND n.type = 'quote') AS quote_count,
  (SELECT COUNT(*) FROM notes n WHERE n.book_id = b.id AND n.type = 'memo') AS memo_count
FROM books b`;

export function getBook(id) {
  return db.prepare(`${BOOK_LIST_SQL} WHERE b.id = ?`).get(id) || null;
}

export function listBooks({ status, q, sort } = {}) {
  const where = [];
  const args = [];
  if (['wish', 'reading', 'done'].includes(status)) {
    where.push('b.status = ?');
    args.push(status);
  }
  if (q) {
    where.push('(b.title LIKE ? OR b.author LIKE ?)');
    args.push(`%${q}%`, `%${q}%`);
  }
  const order = {
    rating: 'b.rating IS NULL, b.rating DESC, b.updated_at DESC',
    title: 'b.title COLLATE NOCASE',
  }[sort] || 'b.updated_at DESC';
  return db.prepare(`${BOOK_LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`).all(...args);
}

export function bookCounts() {
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM books GROUP BY status').all();
  const out = { all: 0, wish: 0, reading: 0, done: 0 };
  for (const r of rows) {
    out[r.status] = r.n;
    out.all += r.n;
  }
  return out;
}

// ---------- 밑줄 문장·메모 ----------
export function listNotes(bookId) {
  return db.prepare('SELECT * FROM notes WHERE book_id = ? ORDER BY page IS NULL, page, id').all(bookId);
}

export function createNote(bookId, input, extra = {}) {
  const content = str(input.content, 5000);
  if (!content) throw new Error('내용을 입력해 주세요');
  const type = input.type === 'memo' ? 'memo' : 'quote';
  const t = now();
  const r = db.prepare(
    'INSERT INTO notes (book_id, type, content, page, source, photo_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
  ).run(bookId, type, content, int(input.page), extra.source || 'manual', extra.photo_id ?? null, t, t);
  touchBook(bookId);
  return db.prepare('SELECT * FROM notes WHERE id = ?').get(Number(r.lastInsertRowid));
}

export function updateNote(id, input) {
  const prev = db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
  if (!prev) return null;
  const content = 'content' in input ? str(input.content, 5000) : prev.content;
  if (!content) throw new Error('내용을 비울 수 없습니다');
  const type = 'type' in input ? (input.type === 'memo' ? 'memo' : 'quote') : prev.type;
  const page = 'page' in input ? int(input.page) : prev.page;
  db.prepare('UPDATE notes SET content = ?, type = ?, page = ?, updated_at = ? WHERE id = ?').run(content, type, page, now(), id);
  return db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
}

export function deleteNote(id) {
  return db.prepare('DELETE FROM notes WHERE id = ?').run(id).changes > 0;
}

function touchBook(bookId) {
  db.prepare('UPDATE books SET updated_at = ? WHERE id = ?').run(now(), bookId);
}

// ---------- 페이지 사진 (OCR 대기열) ----------
export function addPhoto(bookId, filename) {
  const r = db.prepare('INSERT INTO photos (book_id, filename, created_at) VALUES (?,?,?)').run(bookId, filename, now());
  return db.prepare('SELECT * FROM photos WHERE id = ?').get(Number(r.lastInsertRowid));
}

export function listPhotos(bookId) {
  return db.prepare('SELECT * FROM photos WHERE book_id = ? ORDER BY id DESC').all(bookId);
}

export function getPhoto(id) {
  return db.prepare('SELECT * FROM photos WHERE id = ?').get(id) || null;
}

export function deletePhoto(id) {
  const p = getPhoto(id);
  if (!p) return null;
  db.prepare('DELETE FROM photos WHERE id = ?').run(id);
  return p;
}

// 다음에 OCR 할 사진 (오래된 것부터)
export function nextPendingPhoto() {
  return db.prepare(`SELECT * FROM photos WHERE status = 'pending' ORDER BY id LIMIT 1`).get() || null;
}

export function markPhotoRunning(id) {
  db.prepare(`UPDATE photos SET status = 'running', tries = tries + 1, error = NULL WHERE id = ?`).run(id);
}

// OCR 결과 저장: 밑줄 문장을 notes 에 넣고 사진을 완료로
export function savePhotoResult(photo, { page, quotes }) {
  db.exec('BEGIN');
  try {
    for (const q of quotes) createNote(photo.book_id, { type: 'quote', content: q.text, page: q.page ?? page }, { source: 'ocr', photo_id: photo.id });
    db.prepare(`UPDATE photos SET status = 'done', found = ?, done_at = ?, error = NULL WHERE id = ?`).run(quotes.length, now(), photo.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// 실패: 재시도 횟수가 남았으면 대기로 되돌림
export function markPhotoFailed(id, message) {
  const p = getPhoto(id);
  if (!p) return;
  const status = p.tries >= OCR_MAX_TRIES ? 'error' : 'pending';
  db.prepare('UPDATE photos SET status = ?, error = ? WHERE id = ?').run(status, String(message).slice(0, 500), id);
}

export function retryPhoto(id) {
  const r = db.prepare(`UPDATE photos SET status = 'pending', tries = 0, error = NULL WHERE id = ? AND status IN ('error','done')`).run(id);
  return r.changes > 0;
}

export function photoStats() {
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM photos GROUP BY status').all();
  const out = { pending: 0, running: 0, done: 0, error: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}
