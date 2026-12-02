// Express 서버 + REST API + 웹 화면
// 인증이 없으므로 외부에 공개하지 말 것 (Tailscale 로 내 기기에서만 접속)
import express from 'express';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { PORT, PUBLIC_DIR, UPLOAD_DIR, OCR_MODEL } from './config.js';
import * as store from './storage.js';
import { runAiJobs, aiStatus } from './ai-jobs.js';

const app = express();
app.use(express.json({ limit: '12mb' })); // 사진은 브라우저에서 줄인 JPEG(base64)로 받음
app.use(express.static(PUBLIC_DIR));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

const id = (req) => parseInt(req.params.id);
const wrap = (fn) => (req, res) => {
  try {
    const out = fn(req, res);
    if (out === null || out === undefined) return res.status(404).json({ error: '찾을 수 없음' });
    if (out !== res) res.json(out);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
const removeFile = (name) => {
  try {
    unlinkSync(join(UPLOAD_DIR, name));
  } catch {}
};

// ---------- 책 ----------
app.get('/api/books', wrap((req) => ({ books: store.listBooks(req.query), counts: store.bookCounts() })));
app.post('/api/books', wrap((req, res) => res.status(201).json(store.createBook(req.body || {}))));
app.get('/api/books/:id', wrap((req) => {
  const book = store.getBook(id(req));
  if (!book) return null;
  return { book, notes: store.listNotes(book.id), photos: store.listPhotos(book.id) };
}));
app.patch('/api/books/:id', wrap((req) => store.updateBook(id(req), req.body || {})));
app.delete('/api/books/:id', wrap((req) => {
  const files = store.deleteBook(id(req));
  if (!files) return null;
  files.forEach(removeFile);
  return { ok: true };
}));

// ---------- 밑줄 문장·메모 ----------
app.post('/api/books/:id/notes', wrap((req, res) => {
  if (!store.getBook(id(req))) return null;
  return res.status(201).json(store.createNote(id(req), req.body || {}));
}));
app.patch('/api/notes/:id', wrap((req) => store.updateNote(id(req), req.body || {})));
app.delete('/api/notes/:id', wrap((req) => (store.deleteNote(id(req)) ? { ok: true } : null)));

// ---------- 페이지 사진 → OCR ----------
// 본문: { "image": "data:image/jpeg;base64,..." }
app.post('/api/books/:id/photos', wrap((req, res) => {
  if (!store.getBook(id(req))) return null;
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(req.body?.image || '');
  if (!m) throw new Error('이미지(data URL: jpeg/png/webp)가 필요합니다');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 1000) throw new Error('이미지가 너무 작습니다');
  const filename = `${Date.now()}-${randomBytes(4).toString('hex')}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  writeFileSync(join(UPLOAD_DIR, filename), buf);
  const photo = store.addPhoto(id(req), filename);
  runAiJobs(); // 응답 먼저, OCR 은 백그라운드
  return res.status(201).json(photo);
}));
app.post('/api/photos/:id/retry', wrap((req) => {
  if (!store.retryPhoto(id(req))) return null;
  runAiJobs();
  return { ok: true };
}));
app.delete('/api/photos/:id', wrap((req) => {
  const p = store.getPhoto(id(req));
  if (!p) return null;
  if (p.status === 'running') throw new Error('OCR 중인 사진은 끝난 뒤에 지울 수 있습니다');
  store.deletePhoto(p.id);
  removeFile(p.filename);
  return { ok: true };
}));

// ---------- 현황 ----------
app.get('/api/status', wrap(() => ({ books: store.bookCounts(), ai: { ...aiStatus(), model: OCR_MODEL } })));

app.listen(PORT, () => {
  console.log(`독서 모임 프로젝트(book-graph-hub) 서버: http://localhost:${PORT}`);
  runAiJobs(); // 밀린 OCR 처리
});
