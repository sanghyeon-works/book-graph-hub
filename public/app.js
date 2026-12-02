// 독서 모임 프로젝트 웹 화면 — 빌드 없는 순수 JS. 해시 라우팅: #/ (서재), #/book/:id (책 상세)
const $view = document.getElementById('view');
const STATUS = { wish: '읽고 싶은 책', reading: '읽는 중', done: '다 읽음' };

// ---------- 공통 ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
const pct = (b) => (b.total_pages ? Math.min(100, Math.round((b.current_page / b.total_pages) * 100)) : b.status === 'done' ? 100 : 0);
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
const fail = (e) => toast(`⚠ ${e.message}`);
const html = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), '');

// ---------- 상단 OCR 현황 ----------
let pollTimer = null;
async function refreshStatus() {
  const el = document.getElementById('ai-badge');
  try {
    const { ai } = await api('/api/status');
    const busy = ai.photos.pending + ai.photos.running;
    el.className = 'ai-badge' + (busy ? ' busy' : ai.lastError ? ' err' : '');
    if (!ai.enabled) el.textContent = 'OCR 꺼짐';
    else if (busy) el.textContent = `OCR 처리 중 · 대기 ${busy}장`;
    else if (ai.lastError) el.textContent = 'OCR 오류 — 책 화면에서 다시 시도';
    else el.textContent = `OCR 대기 없음 · ${ai.model}`;
    return busy;
  } catch {
    el.textContent = '서버 연결 안 됨';
    return 0;
  }
}

// ---------- 라우터 ----------
async function route() {
  clearInterval(pollTimer);
  const m = location.hash.match(/^#\/book\/(\d+)/);
  try {
    if (m) await renderBook(parseInt(m[1]));
    else await renderLibrary();
  } catch (e) {
    $view.innerHTML = `<div class="empty">불러오지 못했습니다: ${esc(e.message)}</div>`;
  }
  refreshStatus();
}
window.addEventListener('hashchange', route);

// ---------- 서재 ----------
const lib = { status: '', q: '', sort: 'recent', adding: false };

async function renderLibrary() {
  const qs = new URLSearchParams({ status: lib.status, q: lib.q, sort: lib.sort });
  const { books, counts } = await api(`/api/books?${qs}`);
  const tab = (k, label) => `<button data-status="${k}" class="${lib.status === k ? 'on' : ''}">${label}<span class="n">${counts[k || 'all']}</span></button>`;
  $view.innerHTML = html`
    <div class="lib-head">
      <div class="tabs">${tab('', '전체')}${tab('reading', '읽는 중')}${tab('wish', '읽고 싶은 책')}${tab('done', '다 읽음')}</div>
      <input type="search" id="q" placeholder="제목·저자 검색" value="${esc(lib.q)}">
      <select id="sort">
        <option value="recent" ${lib.sort === 'recent' ? 'selected' : ''}>최근 순</option>
        <option value="rating" ${lib.sort === 'rating' ? 'selected' : ''}>별점 순</option>
        <option value="title" ${lib.sort === 'title' ? 'selected' : ''}>제목 순</option>
      </select>
      <span class="grow"></span>
      <button class="btn primary" id="add-toggle">${lib.adding ? '닫기' : '+ 책 추가'}</button>
    </div>
    ${lib.adding ? addFormHtml() : ''}
    ${books.length ? `<div class="grid">${books.map(bookCard).join('')}</div>`
      : `<div class="empty">${counts.all ? '조건에 맞는 책이 없습니다.' : '아직 등록한 책이 없습니다. <b>+ 책 추가</b>로 시작해 보세요.'}</div>`}`;

  $view.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => { lib.status = b.dataset.status; renderLibrary().catch(fail); }));
  let t;
  $view.querySelector('#q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { lib.q = e.target.value.trim(); renderLibrary().then(() => { const q = $view.querySelector('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }).catch(fail); }, 250); };
  $view.querySelector('#sort').onchange = (e) => { lib.sort = e.target.value; renderLibrary().catch(fail); };
  $view.querySelector('#add-toggle').onclick = () => { lib.adding = !lib.adding; renderLibrary().catch(fail); };
  $view.querySelectorAll('.book').forEach((c) => (c.onclick = () => (location.hash = `#/book/${c.dataset.id}`)));
  const form = $view.querySelector('#add-form');
  if (form) {
    form.querySelector('[name=title]').focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      try {
        const b = await api('/api/books', { method: 'POST', body });
        lib.adding = false;
        location.hash = `#/book/${b.id}`;
      } catch (err) { fail(err); }
    };
  }
}

function addFormHtml() {
  return html`<form id="add-form" class="card add-form">
    <label class="f">제목 *<input type="text" name="title" required maxlength="300"></label>
    <label class="f">저자<input type="text" name="author" maxlength="200"></label>
    <label class="f">전체 쪽수<input type="number" name="total_pages" min="1"></label>
    <label class="f">상태<select name="status"><option value="reading">읽는 중</option><option value="wish">읽고 싶은 책</option><option value="done">다 읽음</option></select></label>
    <label class="f full">표지 이미지 주소 (선택)<input type="url" name="cover_url" placeholder="https://..."></label>
    <div class="full row"><span class="grow"></span><button class="btn primary">등록</button></div>
  </form>`;
}

function coverHtml(b) {
  // 표지 주소가 깨지면 제목 글자로 대신 보여 줌
  const label = esc(b.title.slice(0, 12));
  return `<div class="cover" data-t="${label}">${b.cover_url ? `<img src="${esc(b.cover_url)}" alt="" onerror="this.parentNode.textContent=this.parentNode.dataset.t">` : label}</div>`;
}

function bookCard(b) {
  return html`<article class="card book" data-id="${b.id}">
    ${coverHtml(b)}
    <div class="row"><span class="pill ${b.status}">${STATUS[b.status]}</span><span class="stars">${stars(b.rating)}</span></div>
    <h3>${esc(b.title)}</h3>
    ${b.author ? `<div class="author">${esc(b.author)}</div>` : ''}
    ${b.status === 'reading' ? `<div class="bar" title="${pct(b)}%"><i style="width:${pct(b)}%"></i></div>` : ''}
    <div class="counts"><span>밑줄 ${b.quote_count}</span><span>메모 ${b.memo_count}</span></div>
  </article>`;
}

// ---------- 책 상세 ----------
const detail = { type: 'quote', filter: 'all' };

async function renderBook(bookId) {
  const { book: b, notes, photos } = await api(`/api/books/${bookId}`);
  document.title = `${b.title} · 독서 모임 프로젝트`;
  const shown = notes.filter((n) => detail.filter === 'all' || n.type === detail.filter);
  const busy = photos.some((p) => p.status === 'pending' || p.status === 'running');

  $view.innerHTML = html`
    <a href="#/" class="back">← 서재로</a>
    <div class="detail">
      <aside class="card side">
        ${coverHtml(b)}
        <div><h2>${esc(b.title)}</h2>${b.author ? `<div class="muted">${esc(b.author)}</div>` : ''}</div>
        <div class="status-switch">${Object.entries(STATUS).map(([k, v]) => `<button data-status="${k}" class="${b.status === k ? 'on' : ''}">${v.replace('읽고 싶은 책', '읽고 싶음')}</button>`).join('')}</div>
        <div>
          <div class="progress-row"><input type="number" id="cur" min="0" value="${b.current_page}"> <span class="muted">/ ${b.total_pages ?? '?'} 쪽</span><span class="grow"></span><b>${pct(b)}%</b></div>
          <div class="bar" style="margin-top:6px"><i style="width:${pct(b)}%"></i></div>
        </div>
        <div class="star-input">${[1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" class="${(b.rating || 0) >= n ? 'on' : ''}" title="${n}점">★</button>`).join('')}</div>
        <label class="f">한 줄 평<textarea id="review" rows="2" placeholder="이 책을 한 줄로">${esc(b.review)}</textarea></label>
        <div class="muted" style="font-size:12px">${b.started_at ? `시작 ${b.started_at}` : ''}${b.finished_at ? ` · 완독 ${b.finished_at}` : ''}</div>
        <details>
          <summary class="muted" style="cursor:pointer;font-size:13px">책 정보 수정</summary>
          <form id="edit-form" style="display:grid;gap:8px;margin-top:8px">
            <label class="f">제목<input type="text" name="title" value="${esc(b.title)}" required></label>
            <label class="f">저자<input type="text" name="author" value="${esc(b.author)}"></label>
            <label class="f">전체 쪽수<input type="number" name="total_pages" min="1" value="${b.total_pages ?? ''}"></label>
            <label class="f">표지 이미지 주소<input type="url" name="cover_url" value="${esc(b.cover_url)}"></label>
            <div class="row"><button class="btn danger" type="button" id="del-book">책 삭제</button><span class="grow"></span><button class="btn primary">저장</button></div>
          </form>
        </details>
      </aside>

      <section>
        <div class="card section">
          <h3>📷 페이지 사진으로 밑줄 모으기</h3>
          <label class="drop" id="drop">밑줄 친 페이지 사진을 올리면 Claude가 표시된 문장만 뽑아 아래에 추가합니다.<br><b>사진 선택 · 끌어다 놓기</b> (여러 장 가능)
            <input type="file" id="file" accept="image/*" multiple hidden></label>
          ${photos.length ? `<div class="photos">${photos.map(photoHtml).join('')}</div>` : ''}
        </div>

        <div class="card section">
          <h3>✍️ 직접 적기</h3>
          <form class="note-form" id="note-form">
            <div class="row">
              <div class="type-toggle"><button type="button" data-type="quote" class="quote ${detail.type === 'quote' ? 'on' : ''}">밑줄 문장</button><button type="button" data-type="memo" class="memo ${detail.type === 'memo' ? 'on' : ''}">내 메모</button></div>
              <input type="number" name="page" class="page-in" placeholder="쪽" min="1">
            </div>
            <textarea name="content" required placeholder="${detail.type === 'quote' ? '책 속 문장을 그대로' : '떠오른 생각, 질문, 연결되는 책'}"></textarea>
            <div class="row"><span class="muted" style="font-size:12px">Ctrl+Enter 로 저장</span><span class="grow"></span><button class="btn primary">추가</button></div>
          </form>
        </div>

        <div class="card section">
          <h3>모은 문장 <span class="muted" style="font-weight:400">${notes.length}</span>
            <span class="filter">${[['all', '전체'], ['quote', '밑줄'], ['memo', '메모']].map(([k, v]) => `<button data-filter="${k}" class="${detail.filter === k ? 'on' : ''}">${v}</button>`).join('')}</span></h3>
          <div class="notes">${shown.length ? shown.map(noteHtml).join('') : '<div class="empty">아직 없습니다.</div>'}</div>
        </div>
      </section>
    </div>`;

  bindBook(b);
  if (busy) {
    // OCR 이 끝나면 화면 갱신
    pollTimer = setInterval(async () => {
      const left = await refreshStatus();
      if (!left) { clearInterval(pollTimer); renderBook(bookId).catch(fail); }
    }, 4000);
  }
}

function photoHtml(p) {
  const st = { pending: p.error ? `재시도 대기 (${p.tries}/3)` : '대기 중', running: '읽는 중…', done: `밑줄 ${p.found ?? 0}개`, error: '실패' }[p.status];
  return html`<div class="photo" title="${esc(p.error || '')}">
    <a href="/uploads/${esc(p.filename)}" target="_blank"><img src="/uploads/${esc(p.filename)}" alt="" loading="lazy"></a>
    <div class="ps"><span class="st ${p.status}">${st}</span>
      <span>${p.status === 'error' || p.status === 'done' ? `<button class="btn ghost" data-retry="${p.id}" title="다시 읽기">↻</button>` : ''}${p.status !== 'running' ? `<button class="btn ghost" data-del-photo="${p.id}" title="사진 삭제">✕</button>` : ''}</span></div>
  </div>`;
}

function noteHtml(n) {
  return html`<div class="note ${n.type}" data-id="${n.id}">
    <div class="text">${esc(n.content)}</div>
    <div class="meta"><span class="tag">${n.type === 'quote' ? '밑줄' : '메모'}</span>${n.page ? `<span>p.${n.page}</span>` : ''}${n.source === 'ocr' ? '<span>📷 사진에서</span>' : ''}
      <span class="sp"></span><button class="btn ghost" data-edit="${n.id}">수정</button><button class="btn ghost" data-del="${n.id}">삭제</button></div>
  </div>`;
}

function bindBook(b) {
  const reload = () => renderBook(b.id).catch(fail);
  const patch = (body) => api(`/api/books/${b.id}`, { method: 'PATCH', body }).then(reload).catch(fail);

  $view.querySelectorAll('.status-switch button').forEach((x) => (x.onclick = () => patch({ status: x.dataset.status })));
  $view.querySelectorAll('.star-input button').forEach((x) => (x.onclick = () => patch({ rating: b.rating === +x.dataset.star ? null : +x.dataset.star })));
  $view.querySelector('#cur').onchange = (e) => patch({ current_page: e.target.value });
  $view.querySelector('#review').onchange = (e) => api(`/api/books/${b.id}`, { method: 'PATCH', body: { review: e.target.value } }).then(() => toast('저장했습니다')).catch(fail);
  $view.querySelector('#edit-form').onsubmit = (e) => { e.preventDefault(); patch(Object.fromEntries(new FormData(e.target))); };
  $view.querySelector('#del-book').onclick = async () => {
    if (!confirm(`'${b.title}'과 모은 문장·사진을 모두 삭제할까요? 되돌릴 수 없습니다.`)) return;
    await api(`/api/books/${b.id}`, { method: 'DELETE' }).catch(fail);
    location.hash = '#/';
  };

  // 직접 적기
  const form = $view.querySelector('#note-form');
  form.querySelectorAll('.type-toggle button').forEach((x) => (x.onclick = () => { detail.type = x.dataset.type; reload(); }));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = { ...Object.fromEntries(new FormData(form)), type: detail.type };
    try { await api(`/api/books/${b.id}/notes`, { method: 'POST', body }); reload(); } catch (err) { fail(err); }
  };
  form.content.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit(); };

  // 목록
  $view.querySelectorAll('.filter button').forEach((x) => (x.onclick = () => { detail.filter = x.dataset.filter; reload(); }));
  $view.querySelectorAll('[data-del]').forEach((x) => (x.onclick = async () => {
    if (!confirm('이 문장을 삭제할까요?')) return;
    await api(`/api/notes/${x.dataset.del}`, { method: 'DELETE' }).then(reload).catch(fail);
  }));
  $view.querySelectorAll('[data-edit]').forEach((x) => (x.onclick = () => editNote(x.closest('.note'), reload)));

  // 사진
  const drop = $view.querySelector('#drop');
  const file = $view.querySelector('#file');
  file.onchange = () => uploadPhotos(b.id, [...file.files]).then(reload);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); uploadPhotos(b.id, [...e.dataTransfer.files]).then(reload); };
  $view.querySelectorAll('[data-retry]').forEach((x) => (x.onclick = () => api(`/api/photos/${x.dataset.retry}/retry`, { method: 'POST' }).then(reload).catch(fail)));
  $view.querySelectorAll('[data-del-photo]').forEach((x) => (x.onclick = async () => {
    if (!confirm('사진을 삭제할까요? (이미 뽑은 문장은 남습니다)')) return;
    await api(`/api/photos/${x.dataset.delPhoto}`, { method: 'DELETE' }).then(reload).catch(fail);
  }));
}

function editNote(el, reload) {
  const id = el.dataset.id;
  const text = el.querySelector('.text').textContent;
  const page = (el.querySelector('.meta').textContent.match(/p\.(\d+)/) || [])[1] || '';
  el.innerHTML = html`<form class="note-form"><textarea name="content" required>${esc(text)}</textarea>
    <div class="row"><input type="number" name="page" class="page-in" placeholder="쪽" value="${page}"><span class="grow"></span>
    <button type="button" class="btn ghost" data-cancel>취소</button><button class="btn primary">저장</button></div></form>`;
  const f = el.querySelector('form');
  f.content.focus();
  f.querySelector('[data-cancel]').onclick = reload;
  f.onsubmit = async (e) => {
    e.preventDefault();
    await api(`/api/notes/${id}`, { method: 'PATCH', body: Object.fromEntries(new FormData(f)) }).then(reload).catch(fail);
  };
}

// 사진은 브라우저에서 긴 변 2000px JPEG 로 줄여 올림 (탭 저장공간·전송량 절약, OCR 에 충분한 해상도)
function shrink(file, max = 2000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error(`${file.name}: 이미지를 읽을 수 없음`));
    img.src = URL.createObjectURL(file);
  });
}

async function uploadPhotos(bookId, files) {
  const imgs = files.filter((f) => f.type.startsWith('image/'));
  if (!imgs.length) return toast('이미지 파일만 올릴 수 있습니다');
  let ok = 0;
  for (const f of imgs) {
    try {
      await api(`/api/books/${bookId}/photos`, { method: 'POST', body: { image: await shrink(f) } });
      ok++;
    } catch (e) { fail(e); }
  }
  if (ok) toast(`사진 ${ok}장을 올렸습니다. 밑줄을 읽는 중…`);
}

route();
