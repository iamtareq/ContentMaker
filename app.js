(() => {
'use strict';

/* ======================= data ======================= */

// Upload pages from the "Video PDF Upload Menu List" sheet. `sections` are the page's own upload areas,
// used for the "where each file goes" checklist; `exts` limits the image formats an area takes.
const PRESETS = [
  { key: 'individual-lecture', short: 'Manage Individual Lecture', crumb: 'Administration › Lecture Plan › Manage Individual Lecture',
    path: '/Administration/Lecture/IndividualLectureFileUpload?lectureId={Lecture ID}',
    accepts: ['video/*', 'image/*', '.pdf ×3'], fields: ['Lecture ID', 'Course', 'Subject'],
    sections: [
      { kind: 'video', name: 'Video table', hint: 'Video Type `BV Recorded Class` or `EV Recorded Class`' },
      { kind: 'pdf', name: 'Notes', hint: 'File Type `Class Note`' },
      { kind: 'pdf', name: 'Teachers Content', hint: 'File Type `Teacher Content BV` or `Teacher Content EV`' },
      { kind: 'pdf', name: 'Teacher Class Content', hint: 'File Type `Teacher Content`' },
    ] },
  { key: 'class-routine', short: 'Manage Class Routine', crumb: 'Administration › Routine › Manage Class Routine',
    path: '/Administration/ClassRoutine/ClassRoutineFileUpload?Id={Routine ID}',
    accepts: ['video/*', 'image/*', '.pdf'], fields: ['Routine ID', 'Course', 'Class Date'],
    sections: [
      { kind: 'video', name: 'Upload Files › Class Video', hint: 'One video row per room' },
      { kind: 'image', name: 'Class Video › image box', hint: 'Takes `.png` or `.jpg`', exts: ['png', 'jpeg'] },
      { kind: 'pdf', name: 'Upload Files › Class Note', hint: 'Takes `.pdf`' },
    ] },
  { key: 'manage-content', short: 'Manage Content', crumb: 'Administration › Customized Content › Manage Content',
    path: '/Administration/MasterContentUpload/ContentUpload?Id={Content ID}',
    accepts: ['video/*', 'image/*', '.pdf'], fields: ['Content ID', 'Course'],
    sections: [{ kind: 'video', name: 'Video' }, { kind: 'pdf', name: 'Notes' }] },
  { key: 'coursewise', short: 'Coursewise Content Upload', crumb: 'Administration › Customized Content › Coursewise Content Upload',
    path: '/Administration/MasterContentUpload/CoursewiseContentFileUpload',
    accepts: ['video/*', 'image/*', '.pdf'], fields: ['Course', 'Chapter'],
    sections: [
      { kind: 'video', name: 'Video' }, { kind: 'pdf', name: 'Notes' },
      { kind: 'image', name: 'Card image', hint: 'Takes `.png` or `.jpg`', exts: ['png', 'jpeg'] },
    ] },
  { key: 'subjectwise', short: 'Subjectwise Content Upload', crumb: 'Administration › Customized Content › Subjectwise Content Upload',
    path: '/Administration/MasterContentUpload/SubjectwiseContentFileUpload',
    accepts: ['video/*', 'image/*', '.pdf'], fields: ['Subject', 'Chapter'],
    sections: [
      { kind: 'video', name: 'Video' }, { kind: 'pdf', name: 'Notes' },
      { kind: 'image', name: 'Card image', hint: 'Takes `.png` or `.jpg`', exts: ['png', 'jpeg'] },
    ] },
  { key: 'teacher-routine', short: 'Teacher Portal Routine', crumb: 'Teacher Portal › Routine › Past',
    path: '/Teacher/Routine', accepts: ['.pdf'], fields: ['Routine ID', 'Course ID', 'TPIN'], sections: [] },
  { key: 'content-alignment', short: 'Content Alignment', crumb: 'Teacher › Content Alignment › Upload',
    path: '/Teachers/ContentAlignment/ContentAlignmentUpload', accepts: ['.pdf', '.jpg/.jpeg/.png'], fields: ['Course', 'Chapter'], sections: [] },
  { key: 'materials', short: 'Materials Development', crumb: 'Teacher › Teacher Activity › Materials Development Entry',
    path: '/Teachers/TeacherAcademicMaterials/Create', accepts: ['.pdf'], fields: ['Course', 'Subject'], sections: [] },
  { key: 'custom', short: 'Other page', crumb: 'Custom upload page', path: '', accepts: ['any'], fields: [], sections: [] },
];
const COMMON_FIELDS = ['Environment', 'Tester'];

const DEFAULTS = {
  preset: 'individual-lecture',
  title: '',
  fields: [],
  text: '',
  noteAuto: true,
  outputs: { video: true, pdf: true, image: false },
  duration: 30,
  resolution: '1280x720',
  audio: 'tone',
  pdf: { content: 'info-note', count: 1 },
  image: { content: 'info', size: '1280x720', w: 1280, h: 720, format: 'png', count: 1 },
  sourceUrl: '',
  pageCrumb: '',
  source: '',
  sourceRun: '',
  sections: [],
  autoMake: true,
  tester: '',
};

const STORE_FORM = 'umsUploadMaker.form.v1';
const STORE_HIST = 'umsUploadMaker.history.v1';
const STORE_GPU_FAILED = 'umsUploadMaker.gpuEncoderFailed';
const STORE_SPEED = 'umsUploadMaker.videoSpeed.v1';
const HISTORY_MAX = 1000;
const FPS = 30;
const FADE = 0.35;
const IMG_TYPES = {
  png: { mime: 'image/png', ext: 'png', label: 'PNG' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' },
  webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' },
};

/* ======================= storage ======================= */

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: the page still works */ }
}

const saved = (() => { const s = load(STORE_FORM, {}); return s && typeof s === 'object' ? s : {}; })();
let state = Object.assign(structuredClone(DEFAULTS), saved);
state.outputs = Object.assign({}, DEFAULTS.outputs, saved.outputs);
state.pdf = Object.assign({}, DEFAULTS.pdf, saved.pdf);
state.image = Object.assign({}, DEFAULTS.image, saved.image);
// Version 1 kept sample details and the tester inside the form.
if (!state.tester) {
  const t = (state.fields || []).find((f) => /^tester$/i.test(f.label || ''));
  state.tester = t && t.value ? t.value : '';
}
if (saved.example || /^Topics in this lecture:/.test(state.text || '')) {
  Object.assign(state, { title: '', fields: [], text: '', noteAuto: true, source: '' });
}
delete state.example;
delete state.imageFormat;
let history = load(STORE_HIST, []);
if (!Array.isArray(history)) history = [];
let speed = load(STORE_SPEED, {});
if (!speed || typeof speed !== 'object') speed = {};

/* ======================= helpers ======================= */

const $ = (id) => document.getElementById(id);
const presetByKey = (k) => PRESETS.find((p) => p.key === k) || PRESETS[PRESETS.length - 1];
const pad2 = (n) => String(n).padStart(2, '0');
const mmss = (t) => `${Math.floor(t / 60)}:${pad2(Math.floor(t % 60))}`;
const fmtDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
const isAscii = (s) => /^[\x20-\x7E]*$/.test(s);
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yieldUI = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

const RUN_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomTail() {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => RUN_ALPHABET[b % RUN_ALPHABET.length]).join('');
}
function runIdFor(d, tail) {
  return `R${String(d.getFullYear()).slice(2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}-${tail}`;
}
let runTail = randomTail();

function cleanFields(fields) {
  return fields
    .map((f) => ({ label: (f.label || '').trim(), value: (f.value || '').trim() }))
    .filter((f) => f.label || f.value)
    .map((f) => ({ label: f.label || 'Field', value: f.value }));
}
function resolvePath(path, fields) {
  return path.replace(/\{([^}]+)\}/g, (m, name) => {
    const f = fields.find((x) => x.label.toLowerCase() === name.toLowerCase());
    return f && f.value ? f.value : m;
  });
}
const isIdLabel = (label) => /\b(id|tpin)\b/i.test(label);
function keyLine(model) {
  const filled = model.fields.filter((f) => f.value);
  const ids = filled.filter((f) => isIdLabel(f.label));
  const rest = filled.filter((f) => !isIdLabel(f.label));
  return [...ids, ...rest].map((f) => `${f.label} ${f.value}`).join('  ·  ');
}
// The pasted UMS link wins over the menu's path pattern.
function pagePath(preset, fields) {
  if (state.sourceUrl) {
    try { const u = new URL(state.sourceUrl); return u.pathname + u.search; } catch { /* not a full link: use the pattern */ }
  }
  return resolvePath(preset.path, fields);
}
function buildModel(runId, at) {
  let preset = presetByKey(state.preset);
  if (preset.key === 'custom' && state.pageCrumb) preset = { ...preset, crumb: state.pageCrumb };
  const fields = cleanFields(state.fields);
  const title = state.title.trim() || 'Untitled content';
  const path = pagePath(preset, fields);
  const text = state.noteAuto ? autoNote(title, fields, path) : (state.text || '').replace(/\r\n?/g, '\n');
  return { runId, at, preset, fields, path, title, text };
}
// The note written from the details, used until the user writes their own.
function autoNote(title, fields, path) {
  return [
    `Test file for: ${title}`,
    '',
    ...fields.filter((f) => f.value).map((f) => `${f.label}: ${f.value}`),
    '',
    `Upload page: ${state.sourceUrl || path || '-'}`,
    '',
    "Made with UMS Upload Content Maker to test uploads on this page. The Run ID printed on this file can be looked up under Find a run in the app.",
  ].join('\n');
}
function slug(s, n) {
  return s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-{2,}/g, '-').slice(0, n).replace(/-+$/, '');
}
function baseName(model) {
  const ids = model.fields
    .filter((f) => f.value && isIdLabel(f.label))
    .slice(0, 3)
    .map((f) => `${slug(f.label.replace(/\s+/g, ''), 20)}-${slug(f.value, 24)}`)
    .filter((s) => !s.endsWith('-'));
  return [slug(model.title, 40) || 'content', ...ids, model.runId].join('_');
}
function imageSize(img = state.image) {
  if (img.size === 'custom') {
    return [clamp(Math.round(Number(img.w) || 1280), 64, 8000), clamp(Math.round(Number(img.h) || 720), 64, 8000)];
  }
  return img.size.split('x').map(Number);
}

/* ======================= canvas drawing ======================= */

const F = {
  sans: '"IBM Plex Sans", "Nirmala UI", "Segoe UI", sans-serif',
  cond: '"IBM Plex Sans Condensed", "IBM Plex Sans", "Nirmala UI", sans-serif',
  mono: '"IBM Plex Mono", Consolas, "Nirmala UI", monospace',
};
const font = (w, px, fam) => `${w} ${px}px ${fam}`;
// Fixed colours for the generated files, independent of the app theme.
const C = {
  band: '#12305c', bandInk: '#ffffff', bandMuted: '#a9bad6',
  paper: '#f5f7fb', white: '#ffffff', ink: '#16202f', muted: '#56647b',
  line: '#d5dde9', accent: '#2557c7', tag: '#f2b636', tagInk: '#3a2a00',
};
const mctx = document.createElement('canvas').getContext('2d');

function spaced(ctx, px, fn) {
  const prev = ctx.letterSpacing;
  ctx.letterSpacing = `${px}px`;
  try { return fn(); } finally { ctx.letterSpacing = prev; }
}
function ellipsize(ctx, s, maxW) {
  if (ctx.measureText(s).width <= maxW) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(s.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1;
  }
  return s.slice(0, lo) + '…';
}
function wrapText(ctx, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxW) { line = test; continue; }
      if (line) { out.push(line); line = ''; }
      while (ctx.measureText(word).width > maxW) {
        let n = word.length - 1;
        while (n > 1 && ctx.measureText(word.slice(0, n)).width > maxW) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) out.push(line);
  }
  return out;
}
function paginate(lines, firstCap, cap) {
  const pages = [[]];
  let capNow = firstCap;
  for (const l of lines) {
    let page = pages[pages.length - 1];
    if (page.length >= capNow) { pages.push([]); page = pages[pages.length - 1]; capNow = cap; }
    if (page.length === 0 && l === '') continue;
    page.push(l);
  }
  return pages;
}
function pill(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/* ---------- shared pieces for video frames and images (units: short side = 720) ---------- */

const BAND_TOP = 56;
const BAND_BOTTOM = 68;

function drawBands(ctx, model, W, H, rightText, progress) {
  const bottom = H - BAND_BOTTOM;
  // top band: test tag, upload page, run id
  ctx.fillStyle = C.band;
  ctx.fillRect(0, 0, W, BAND_TOP);
  ctx.font = font(600, 14, F.mono);
  const tag = 'UPLOAD TEST';
  const tw = spaced(ctx, 1, () => ctx.measureText(tag).width);
  pill(ctx, 24, 15, tw + 20, 26, 5, C.tag);
  ctx.fillStyle = C.tagInk;
  spaced(ctx, 1, () => ctx.fillText(tag, 34, 33));
  ctx.font = font(600, 17, F.mono);
  const run = `RUN ${model.runId}`;
  const rw = ctx.measureText(run).width;
  ctx.fillStyle = C.bandInk;
  ctx.fillText(run, W - 24 - rw, 35);
  ctx.font = font(500, 17, F.sans);
  ctx.fillStyle = C.bandMuted;
  const cx = 24 + tw + 20 + 16;
  ctx.fillText(ellipsize(ctx, model.preset.crumb, W - 24 - rw - 28 - cx), cx, 35);

  // bottom band: progress line, key IDs, right-hand label
  ctx.fillStyle = C.band;
  ctx.fillRect(0, bottom, W, BAND_BOTTOM);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, bottom, W, 4);
  if (progress != null) {
    ctx.fillStyle = C.tag;
    ctx.fillRect(0, bottom, W * progress, 4);
  }
  ctx.font = font(500, 18, F.mono);
  const rtw = ctx.measureText(rightText).width;
  ctx.fillStyle = C.bandMuted;
  ctx.fillText(rightText, W - 24 - rtw, bottom + 42);
  ctx.fillStyle = C.bandInk;
  ctx.fillText(ellipsize(ctx, keyLine(model) || model.title, W - 48 - rtw - 32), 24, bottom + 42);
}

// Title, field grid, optional note text and the upload-page / run lines, inside area {x, top, w, bottom}.
function drawInfoBlock(ctx, model, a, withNote) {
  const { x, w, bottom } = a;
  let y = a.top + 58;
  ctx.font = font(600, 15, F.cond);
  ctx.fillStyle = C.muted;
  spaced(ctx, 2, () => ctx.fillText(ellipsize(ctx, a.eyebrow, w), x, y));
  ctx.font = font(700, 46, F.sans);
  ctx.fillStyle = C.ink;
  let tl = wrapText(ctx, model.title, w).filter(Boolean);
  if (tl.length > a.titleLines) tl = [...tl.slice(0, a.titleLines - 1), ellipsize(ctx, tl.slice(a.titleLines - 1).join(' '), w)];
  for (const l of tl) { y += 56; ctx.fillText(l, x, y); }
  y += 30;

  const footTop = bottom - 84;
  const fields = model.fields;
  const rowH = 68;
  const fieldLimit = withNote ? Math.min(footTop, y + Math.max(rowH, (footTop - y) * 0.5)) : footTop;
  const maxCols = w >= 1000 ? 4 : w >= 520 ? 2 : 1;
  let cols = Math.min(2, maxCols);
  while (cols < maxCols && Math.ceil(fields.length / cols) * rowH > fieldLimit - y) cols++;
  const maxRows = Math.max(1, Math.floor((fieldLimit - y) / rowH));
  const shown = fields.slice(0, maxRows * cols);
  const colW = w / cols;
  shown.forEach((f, i) => {
    const cx = x + (i % cols) * colW;
    const cy = y + Math.floor(i / cols) * rowH;
    ctx.font = font(600, 14, F.cond);
    ctx.fillStyle = C.muted;
    spaced(ctx, 1.5, () => ctx.fillText(ellipsize(ctx, f.label.toUpperCase(), colW - 24), cx, cy + 16));
    ctx.font = font(600, 26, F.mono);
    ctx.fillStyle = C.ink;
    ctx.fillText(ellipsize(ctx, f.value || '—', colW - 24), cx, cy + 50);
  });
  let gridBottom = y + Math.ceil(shown.length / cols) * rowH;
  if (fields.length > shown.length) {
    ctx.font = font(500, 16, F.sans);
    ctx.fillStyle = C.muted;
    ctx.fillText(`+${fields.length - shown.length} more fields`, x, gridBottom);
    gridBottom += 24;
  }

  let truncated = false;
  if (withNote && model.text.trim()) {
    let ny = gridBottom + 14;
    ctx.fillStyle = C.line;
    ctx.fillRect(x, ny, w, 1.5);
    ny += 40;
    ctx.font = font(600, 15, F.cond);
    ctx.fillStyle = C.muted;
    spaced(ctx, 2, () => ctx.fillText('NOTE', x, ny));
    ctx.font = font(400, 24, F.sans);
    ctx.fillStyle = C.ink;
    const lines = wrapText(ctx, model.text, w);
    while (lines.length && lines[0] === '') lines.shift();
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    const lh = 36;
    const maxLines = Math.max(0, Math.floor((footTop - 10 - ny) / lh));
    truncated = lines.length > maxLines;
    const show = lines.slice(0, maxLines);
    if (truncated) while (show.length > 1 && show[show.length - 1] === '') show.pop();
    show.forEach((l, i) => {
      const last = truncated && i === show.length - 1;
      ctx.fillText(last ? ellipsize(ctx, `${l} …`, w) : l, x, ny + lh * (i + 1));
    });
  }

  ctx.fillStyle = C.line;
  ctx.fillRect(x, bottom - 76, w, 1.5);
  ctx.font = font(400, 16, F.mono);
  ctx.fillStyle = C.muted;
  ctx.fillText(ellipsize(ctx, `Upload page   ${model.path || '—'}`, w), x, bottom - 46);
  ctx.fillText(ellipsize(ctx, `Made          ${fmtDate(model.at)}   ·   Run ${model.runId}`, w), x, bottom - 20);
  return { truncated };
}

/* ---------- video frame (1280 x 720 units) ---------- */

const V = { W: 1280, H: 720, padX: 64, bodyPx: 27, bodyLh: 42, bodyLines: 10 };
V.bottom = V.H - BAND_BOTTOM;

function planVideo(model, duration) {
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.font = font(400, V.bodyPx, F.sans);
  const pages = paginate(wrapText(mctx, model.text, V.W - 2 * V.padX), V.bodyLines, V.bodyLines).filter((p) => p.length);
  const slides = [{ type: 'info' }, ...pages.map((lines, i) => ({ type: 'text', lines, n: i + 1, of: pages.length }))];
  const per = clamp(duration / slides.length, 1.5, 12);
  return { slides, per, duration };
}

function drawTextSlide(ctx, model, slide) {
  const x = V.padX, maxW = V.W - 2 * V.padX;
  const y = BAND_TOP + 56;
  ctx.font = font(400, 17, F.mono);
  const right = `Note ${slide.n} / ${slide.of}`;
  const rw = ctx.measureText(right).width;
  ctx.fillStyle = C.muted;
  ctx.fillText(right, x + maxW - rw, y);
  ctx.font = font(600, 24, F.sans);
  ctx.fillStyle = C.ink;
  ctx.fillText(ellipsize(ctx, model.title, maxW - rw - 32), x, y);
  ctx.fillStyle = C.line;
  ctx.fillRect(x, y + 20, maxW, 1.5);
  ctx.font = font(400, V.bodyPx, F.sans);
  ctx.fillStyle = C.ink;
  slide.lines.forEach((l, i) => ctx.fillText(l, x, y + 70 + i * V.bodyLh));
}

function drawSlide(ctx, model, slide) {
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, BAND_TOP, V.W, V.bottom - BAND_TOP);
  if (slide.type === 'info') {
    drawInfoBlock(ctx, model, { x: V.padX, top: BAND_TOP, w: V.W - 2 * V.padX, bottom: V.bottom, titleLines: 2, eyebrow: 'LECTURE / CONTENT' }, false);
  } else {
    drawTextSlide(ctx, model, slide);
  }
}

function drawVideoFrame(ctx, W, model, plan, t) {
  ctx.setTransform(W / V.W, 0, 0, W / V.W, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
  const n = plan.slides.length;
  const k = Math.floor(t / plan.per);
  const local = t - k * plan.per;
  const cur = plan.slides[k % n];
  if (k > 0 && n > 1 && local < FADE) {
    drawSlide(ctx, model, plan.slides[(k - 1) % n]);
    ctx.globalAlpha = local / FADE;
    drawSlide(ctx, model, cur);
    ctx.globalAlpha = 1;
  } else {
    drawSlide(ctx, model, cur);
  }
  drawBands(ctx, model, V.W, V.H, `${mmss(t)} / ${mmss(plan.duration)}`, clamp(t / plan.duration, 0, 1));
}

/* ---------- image (any size; the short side is 720 units) ---------- */

function drawImageCard(ctx, W, H, model, opts) {
  const s = Math.min(W, H) / 720;
  const Wb = W / s, Hb = H / s;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, Wb, Hb);
  const padX = Wb >= 1000 ? 64 : 44;
  const res = drawInfoBlock(ctx, model,
    { x: padX, top: BAND_TOP, w: Wb - 2 * padX, bottom: Hb - BAND_BOTTOM, titleLines: 3, eyebrow: 'LECTURE / CONTENT' }, opts.note);
  drawBands(ctx, model, Wb, Hb, opts.label, null);
  return res;
}

/* ---------- PDF page (A4 at 200 dpi: 1654 x 2339) ---------- */

const P = { W: 1654, H: 2339, mx: 118, bodyStartN: 292, bodyEnd: 2130, footRule: 2190, bodyPx: 31, lh: 49 };

function drawPdfHeader(ctx, model) {
  ctx.font = font(600, 22, F.mono);
  const tag = 'UPLOAD TEST CONTENT';
  const tw = spaced(ctx, 2, () => ctx.measureText(tag).width);
  pill(ctx, P.mx, 72, tw + 36, 46, 8, C.tag);
  ctx.fillStyle = C.tagInk;
  spaced(ctx, 2, () => ctx.fillText(tag, P.mx + 18, 103));
  ctx.font = font(600, 25, F.mono);
  const run = `RUN ${model.runId}`;
  const rw = ctx.measureText(run).width;
  ctx.fillStyle = C.ink;
  ctx.fillText(run, P.W - P.mx - rw, 104);
  ctx.font = font(400, 24, F.sans);
  ctx.fillStyle = C.muted;
  const cx = P.mx + tw + 36 + 24;
  ctx.fillText(ellipsize(ctx, model.preset.crumb, P.W - P.mx - rw - 32 - cx), cx, 103);
  ctx.fillStyle = C.line;
  ctx.fillRect(P.mx, 146, P.W - 2 * P.mx, 2);
}

// Draws the page-1 title and info box; returns the baseline where body text starts.
function drawPdfFirstTop(ctx, model, withNote, label) {
  const x = P.mx, w = P.W - 2 * P.mx;
  let y = 232;
  ctx.font = font(600, 22, F.cond);
  ctx.fillStyle = C.muted;
  spaced(ctx, 3, () => ctx.fillText(label ? `LECTURE / CONTENT  ·  ${label}` : 'LECTURE / CONTENT', x, y));
  ctx.font = font(700, 61, F.sans);
  ctx.fillStyle = C.ink;
  let tl = wrapText(ctx, model.title, w).filter(Boolean);
  if (tl.length > 3) tl = [tl[0], tl[1], ellipsize(ctx, tl.slice(2).join(' '), w)];
  y += 8;
  for (const l of tl) { y += 76; ctx.fillText(l, x, y); }

  const pad = 40, innerW = w - 2 * pad;
  const fields = model.fields;
  const cols = fields.length > 6 ? 3 : 2;
  const colW = innerW / cols;
  const rowH = 104;
  const rows = Math.ceil(fields.length / cols);
  ctx.font = font(400, 26, F.mono);
  const pathLines = wrapText(ctx, model.path || '—', innerW).slice(0, 3);
  const boxY = y + 52;
  const boxH = pad + (rows ? rows * rowH + 22 : 0) + 66 + (pathLines.length - 1) * 36 + 40 + 66 + pad - 6;

  ctx.fillStyle = C.paper;
  ctx.beginPath();
  ctx.roundRect(x, boxY, w, boxH, 14);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  const label2 = (s, lx, ly, maxW) => {
    ctx.font = font(600, 21, F.cond);
    ctx.fillStyle = C.muted;
    spaced(ctx, 2, () => ctx.fillText(ellipsize(ctx, s.toUpperCase(), maxW), lx, ly));
  };
  let cy = boxY + pad;
  fields.forEach((f, i) => {
    const fx = x + pad + (i % cols) * colW;
    const fy = cy + Math.floor(i / cols) * rowH;
    label2(f.label, fx, fy + 24, colW - 30);
    ctx.font = font(600, 32, F.mono);
    ctx.fillStyle = C.ink;
    ctx.fillText(ellipsize(ctx, f.value || '—', colW - 30), fx, fy + 68);
  });
  if (rows) {
    cy += rows * rowH;
    ctx.fillStyle = C.line;
    ctx.fillRect(x + pad, cy - 14, innerW, 2);
    cy += 22;
  }
  label2('Upload page', x + pad, cy + 24, innerW);
  ctx.font = font(400, 26, F.mono);
  ctx.fillStyle = C.ink;
  pathLines.forEach((l, i) => ctx.fillText(l, x + pad, cy + 64 + i * 36));
  cy += 66 + (pathLines.length - 1) * 36 + 40;
  label2('Made', x + pad, cy + 24, innerW / 2 - 30);
  label2('Run ID', x + pad + innerW / 2, cy + 24, innerW / 2 - 30);
  ctx.font = font(400, 26, F.mono);
  ctx.fillStyle = C.ink;
  ctx.fillText(fmtDate(model.at), x + pad, cy + 64);
  ctx.font = font(600, 26, F.mono);
  ctx.fillText(label ? `${model.runId}  ·  ${label}` : model.runId, x + pad + innerW / 2, cy + 64);

  y = boxY + boxH + 92;
  if (withNote && model.text.trim()) {
    ctx.font = font(600, 22, F.cond);
    ctx.fillStyle = C.muted;
    spaced(ctx, 3, () => ctx.fillText('NOTE', x, y));
    y += 68;
  }
  return y;
}

function planPdf(model, withNote, label) {
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  const bodyStart1 = drawPdfFirstTop(mctx, model, withNote, label);
  mctx.font = font(400, P.bodyPx, F.sans);
  const lines = withNote ? wrapText(mctx, model.text, P.W - 2 * P.mx) : [];
  const cap1 = Math.max(0, Math.floor((P.bodyEnd - bodyStart1) / P.lh) + 1);
  const capN = Math.floor((P.bodyEnd - P.bodyStartN) / P.lh) + 1;
  const pages = paginate(lines, cap1, capN);
  if (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();
  return { pages, withNote, label };
}

function drawPdfPage(ctx, W, model, plan, i) {
  ctx.setTransform(W / P.W, 0, 0, W / P.W, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
  ctx.fillStyle = C.white;
  ctx.fillRect(0, 0, P.W, P.H);
  drawPdfHeader(ctx, model);
  let y;
  if (i === 0) {
    y = drawPdfFirstTop(ctx, model, plan.withNote, plan.label);
  } else {
    ctx.font = font(600, 28, F.sans);
    ctx.fillStyle = C.ink;
    ctx.fillText(ellipsize(ctx, model.title, P.W - 2 * P.mx), P.mx, 214);
    y = P.bodyStartN;
  }
  ctx.font = font(400, P.bodyPx, F.sans);
  ctx.fillStyle = C.ink;
  for (const l of plan.pages[i] || []) { ctx.fillText(l, P.mx, y); y += P.lh; }

  const w = P.W - 2 * P.mx;
  ctx.fillStyle = C.line;
  ctx.fillRect(P.mx, P.footRule, w, 2);
  ctx.font = font(400, 22, F.sans);
  const pg = `${plan.label ? `${plan.label}  ·  ` : ''}Page ${i + 1} / ${plan.pages.length}`;
  const pw = ctx.measureText(pg).width;
  ctx.fillStyle = C.muted;
  ctx.fillText(pg, P.W - P.mx - pw, P.footRule + 48);
  ctx.font = font(400, 22, F.mono);
  ctx.fillText(ellipsize(ctx, `${keyLine(model) || model.title}  ·  ${model.runId}`, w - pw - 40), P.mx, P.footRule + 48);
}

/* ======================= file makers ======================= */

async function makePdf(model, withNote, k, n) {
  if (!window.jspdf) throw new Error('The PDF library did not load. Check that vendor/jspdf.umd.min.js is next to index.html.');
  const label = n > 1 ? `PDF ${k} / ${n}` : '';
  const plan = planPdf(model, withNote, label);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const canvas = document.createElement('canvas');
  canvas.width = P.W;
  canvas.height = P.H;
  const ctx = canvas.getContext('2d', { alpha: false });
  // Invisible text layer so the Run ID and IDs can be found with Ctrl+F in a PDF viewer.
  const searchable = [`Run ID ${model.runId}`, label, isAscii(model.title) ? model.title : '',
    ...model.fields.filter((f) => isAscii(`${f.label} ${f.value}`)).map((f) => `${f.label}: ${f.value}`),
    isAscii(model.path) ? model.path : ''].filter(Boolean).join(' | ');
  for (let i = 0; i < plan.pages.length; i++) {
    if (i > 0) doc.addPage('a4', 'portrait');
    drawPdfPage(ctx, P.W, model, plan, i);
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    doc.setFontSize(6);
    doc.text(searchable, 4, 5, { renderingMode: 'invisible', maxWidth: 200 });
    await yieldUI();
  }
  doc.setProperties({
    title: isAscii(model.title) ? model.title : model.runId,
    subject: `Upload test content - Run ${model.runId}${label ? ` - ${label}` : ''}`,
    keywords: searchable,
    creator: 'UMS Upload Content Maker',
  });
  const pages = plan.pages.length;
  return { blob: doc.output('blob'), meta: `${pages} page${pages > 1 ? 's' : ''} · A4${withNote ? '' : ' · info only'}` };
}

async function makeImage(model, size, fmt, withNote, k, n) {
  const [W, H] = size;
  const type = IMG_TYPES[fmt] || IMG_TYPES.png;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error(`The browser could not make a ${W}×${H} image. Try a smaller size.`);
  const { truncated } = drawImageCard(ctx, W, H, model, { note: withNote, label: n > 1 ? `IMAGE ${k} / ${n}` : 'IMAGE' });
  const blob = await new Promise((res) => canvas.toBlob(res, type.mime, 0.92));
  if (!blob) throw new Error(`The browser could not make a ${W}×${H} image. Try a smaller size.`);
  if (blob.type !== type.mime) throw new Error(`This browser cannot save ${type.label} images. Pick PNG or JPG.`);
  return { blob, meta: `${W}×${H} · ${type.label}${truncated ? ' · note cut to fit' : ''}` };
}

const SAMPLE_RATE = 48000;
function audioChunk(start, length, total, mode) {
  const buf = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: SAMPLE_RATE });
  if (mode !== 'tone') return buf;
  const d = new Float32Array(length);
  const totalSec = total / SAMPLE_RATE;
  for (let i = 0; i < length; i++) {
    const t = (start + i) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.6, (totalSec - t) / 0.6);
    const swell = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.2 * t);
    d[i] = env * swell * (0.035 * Math.sin(2 * Math.PI * 196 * t)
      + 0.025 * Math.sin(2 * Math.PI * 293.66 * t)
      + 0.012 * Math.sin(2 * Math.PI * 392 * t));
  }
  buf.copyToChannel(d, 0);
  buf.copyToChannel(d, 1);
  return buf;
}

async function encodeVideoOnce(model, size, duration, audioMode, onProgress, hw, audioCodecs) {
  const MB = window.Mediabunny;
  const [W, H] = size;
  const format = new MB.Mp4OutputFormat({ fastStart: 'in-memory' });
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const output = new MB.Output({ format, target: new MB.BufferTarget() });
  const vsrc = new MB.CanvasSource(canvas, { codec: 'avc', bitrate: MB.QUALITY_HIGH, keyFrameInterval: 2, hardwareAcceleration: hw });
  output.addVideoTrack(vsrc, { frameRate: FPS });

  let asrc = null, acodec = null;
  if (audioMode !== 'none' && audioCodecs.length) {
    const wanted = audioCodecs.filter((c) => format.getSupportedAudioCodecs().includes(c));
    acodec = await MB.getFirstEncodableAudioCodec(wanted, { numberOfChannels: 2, sampleRate: SAMPLE_RATE });
    if (acodec) {
      asrc = new MB.AudioBufferSource({ codec: acodec, bitrate: MB.QUALITY_MEDIUM });
      output.addAudioTrack(asrc);
    }
  }
  output.setMetadataTags({
    title: `${model.title} [${model.runId}]`,
    comment: [`Run ID: ${model.runId}`, `Upload page: ${model.path || '-'}`,
      ...model.fields.map((f) => `${f.label}: ${f.value || '-'}`)].join('\n'),
    date: model.at,
  });

  try {
    await output.start();
    const plan = planVideo(model, duration);
    const frames = Math.round(duration * FPS);
    const totalSamples = Math.round(duration * SAMPLE_RATE);
    for (let f = 0; f < frames; f++) {
      if (asrc && f % FPS === 0) {
        const start = (f / FPS) * SAMPLE_RATE;
        const len = Math.min(SAMPLE_RATE, totalSamples - start);
        if (len > 0) await asrc.add(audioChunk(start, len, totalSamples, audioMode));
      }
      const t = f / FPS;
      drawVideoFrame(ctx, W, model, plan, t);
      await vsrc.add(t, 1 / FPS);
      if (f % 10 === 0) { onProgress(f / frames); await yieldUI(); }
    }
    vsrc.close();
    if (asrc) asrc.close();
    await output.finalize();
  } catch (err) {
    try { await output.cancel(); } catch { /* already failed */ }
    throw err;
  }
  onProgress(1);
  return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), acodec: asrc ? acodec : null };
}

// The GPU encoder can fail on some machines (driver limits, another app recording or streaming),
// so fall back to the software encoder, then to other audio settings.
async function makeVideo(model, size, duration, audioMode, onProgress, onNote) {
  const MB = window.Mediabunny;
  if (!MB) throw new Error('The video library did not load. Check that vendor/mediabunny.min.js is next to index.html.');
  if (!('VideoEncoder' in window)) throw new Error('This browser cannot encode video. Open the page in Chrome or Edge.');
  const [W, H] = size;
  const vcodec = await MB.getFirstEncodableVideoCodec(['avc'], { width: W, height: H });
  if (!vcodec) throw new Error(`This browser cannot encode H.264 at ${W}×${H}. Try a lower resolution or open the page in Chrome or Edge.`);

  let attempts = [
    { hw: 'no-preference', audio: ['aac', 'opus'], note: '' },
    { hw: 'prefer-software', audio: ['aac', 'opus'], note: 'software encoder' },
  ];
  if (audioMode !== 'none') {
    attempts.push({ hw: 'prefer-software', audio: ['opus'], note: 'software encoder, Opus audio' });
    attempts.push({ hw: 'prefer-software', audio: [], note: 'software encoder, audio left out because the audio encoder failed' });
  }
  // Once the GPU encoder has failed in this browser, start with the software encoder.
  const gpuFailedBefore = load(STORE_GPU_FAILED, false) === true;
  if (gpuFailedBefore) attempts = attempts.slice(1);
  const errors = [];
  for (const [i, a] of attempts.entries()) {
    if (i > 0) onNote(`Try ${i} failed (${errors[errors.length - 1]}). Trying again with ${a.note}.`);
    try {
      const { blob, acodec } = await encodeVideoOnce(model, size, duration, audioMode, onProgress, a.hw, a.audio);
      if (!gpuFailedBefore && i > 0) store(STORE_GPU_FAILED, true);
      const audioTxt = acodec ? ` + ${acodec === 'aac' ? 'AAC' : 'Opus'}${audioMode === 'silent' ? ' (silent)' : ''}` : ', no audio';
      return { blob, meta: `${mmss(duration)} · ${W}×${H} · H.264${audioTxt}${a.note ? ` · ${a.note}` : ''}` };
    } catch (err) {
      const msg = err && err.message ? `${err.name ? `${err.name}: ` : ''}${err.message}` : String(err);
      console.error(`Video try ${i + 1} (${a.hw}, audio ${a.audio.join('/') || 'none'}) failed: ${msg}`);
      errors.push(msg);
    }
  }
  throw new Error(`every encoder setting failed (${errors.map((e, i) => `try ${i + 1}: ${e}`).join('; ')}). `
    + 'Close apps that record or stream video (OBS, Teams, screen recorders), then try again or pick a lower resolution.');
}

/* ======================= page rules ======================= */

const acceptLabel = (p) => (p.key === 'custom' ? 'any upload page' : p.accepts.map((a) => a
  .replace('video/*', 'video').replace('image/*', 'image').replace(/^\.pdf/, 'pdf').replace('.jpg/.jpeg/.png', 'jpg/png')).join(' · '));
const accepts = (p, kind) => {
  const a = p.accepts.join(' ').toLowerCase();
  if (a.includes('any')) return true;
  if (kind === 'video') return a.includes('video');
  if (kind === 'pdf') return a.includes('.pdf');
  return a.includes('image') || a.includes('.jpg') || a.includes('.png');
};
function pageSections(p = presetByKey(state.preset)) {
  return p.sections && p.sections.length ? p.sections : (state.sections || []);
}
function pdfInputsOf(p) {
  const m = p.accepts.join(' ').match(/\.pdf\s*×\s*(\d+)/);
  if (m) return Number(m[1]);
  return pageSections(p).filter((s) => s.kind === 'pdf').length;
}
// Image formats the page takes, or null when it takes any image.
function imageExtsOf(p) {
  const exts = pageSections(p).filter((s) => s.kind === 'image' && s.exts).flatMap((s) => s.exts);
  if (exts.length) return exts;
  return p.accepts.some((a) => a.includes('.jpg')) ? ['png', 'jpeg'] : null;
}

// One note per file row: what this page takes, and how many inputs it has.
function pageRules() {
  const p = presetByKey(state.preset);
  const list = acceptLabel(p);
  const out = { video: null, pdf: null, image: null };
  if (!accepts(p, 'video')) out.video = { warn: true, text: `This page takes ${list}, not video.` };
  const inputs = pdfInputsOf(p);
  const n = state.pdf.count;
  if (!accepts(p, 'pdf')) out.pdf = { warn: true, text: `This page takes ${list}, not PDF.` };
  else if (inputs > 1 && n < inputs) out.pdf = { warn: true, text: `This page has ${inputs} PDF inputs. Make ${inputs} to fill them all.` };
  else if (inputs > 1) out.pdf = { warn: false, text: n === inputs ? `This page has ${inputs} PDF inputs, so ${inputs} PDFs are made.` : `This page has ${inputs} PDF inputs. The extra PDFs go in as more rows.` };
  const exts = imageExtsOf(p);
  if (!accepts(p, 'image')) out.image = { warn: true, text: `This page takes ${list}, not images.` };
  else if (exts && !exts.includes(state.image.format)) out.image = { warn: true, text: "This page's image input takes .png and .jpg only. Pick PNG or JPG." };
  return out;
}

// What a page normally gets: its file types on, one PDF per PDF input, an image format it takes.
function applyPageDefaults(p) {
  state.outputs.video = accepts(p, 'video');
  state.outputs.pdf = accepts(p, 'pdf');
  state.outputs.image = state.outputs.image && accepts(p, 'image');
  const inputs = pdfInputsOf(p);
  state.pdf.count = inputs > 1 ? inputs : 1;
  const exts = imageExtsOf(p);
  if (exts && !exts.includes(state.image.format)) state.image.format = 'png';
}

/* ======================= small formatters ======================= */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function whenLabel(d) {
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return `Today ${hm}`;
  if (diff === 1) return `Yesterday ${hm}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : ''} ${hm}`;
}
function fileSummary(files) {
  const order = [];
  const n = {};
  for (const f of files) {
    const ext = ({ jpeg: 'JPG', jpg: 'JPG', webp: 'WebP' })[(f.name.split('.').pop() || '').toLowerCase()] || (f.name.split('.').pop() || f.kind).toUpperCase();
    if (!(ext in n)) { n[ext] = 0; order.push(ext); }
    n[ext]++;
  }
  return order.map((e) => (n[e] > 1 ? `${e} ×${n[e]}` : e));
}
const shortCrumb = (crumb) => (crumb || '').split('›').pop().trim();
function pageLabel(h) {
  const p = PRESETS.find((x) => x.key === h.presetKey);
  return p && p.key !== 'custom' ? p.short : shortCrumb(h.crumb) || 'Other page';
}
function runSub(h) {
  const id = (h.fields || []).find((f) => f.value && isIdLabel(f.label));
  return [pageLabel(h), id ? `${id.label.replace(/\s*ID$/i, '')} ${id.value}` : ''].filter(Boolean).join(' · ');
}
const testerOf = (h) => h.tester || ((h.fields || []).find((f) => /^tester$/i.test(f.label)) || {}).value || '';
function initials(name) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
}
const codeHint = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const lenLabel = (d) => (d < 60 ? `${d} s` : d % 60 === 0 ? `${d / 60} min` : mmss(d));
const RES_LABEL = { '854x480': '480p', '1280x720': '720p', '1920x1080': '1080p' };
const AUDIO_LABEL = { tone: 'soft tone', silent: 'silent audio', none: 'no audio' };

/* ======================= UI: elements ======================= */

const els = Object.fromEntries([
  'navMake', 'navFind', 'updateBtn', 'updateBtnText', 'testerBtn', 'testerInit', 'testerName', 'toast',
  'viewMake', 'viewFind', 'steps', 'readPill', 'stepPage', 'stepReview', 'stepFiles',
  'linkForm', 'srcUrl', 'getInfoBtn', 'urlStatus', 'autoMake', 'pageBtns', 'allRunsBtn', 'recentRuns', 'recentEmpty',
  'tagSource', 'tagHost', 'tagView', 'tagCrumb', 'tagTitle', 'tagKv', 'tagPath', 'tagEdit', 'preset', 'title', 'fields',
  'addField', 'editDone', 'runStamp', 'editBtn', 'noteSummary', 'noteBtn', 'noteEdit', 'text', 'textCount', 'noteReset',
  'accepts', 'videoRow', 'pdfRow', 'imageRow', 'sumVideo', 'sumPdf', 'sumImage', 'outVideo', 'outPdf', 'outImage',
  'videoSet', 'pdfSet', 'imageSet', 'durationWrap', 'duration', 'imgSize', 'customSize', 'imgW', 'imgH', 'pdfCount', 'imgCount',
  'videoNote', 'pdfNote', 'imageNote', 'pvVideo', 'pvPdf', 'pvImage', 'pvVideoCap', 'pvPdfCap', 'pvImageCap',
  'pvVideoBtn', 'pvPdfBtn', 'pvImageBtn', 'sumCount', 'sumTime', 'runStamp2', 'genHint', 'backBtn', 'generate', 'generateText',
  'doneHead', 'doneTitle', 'doneName', 'doneRun', 'copyRun', 'openPage', 'downloadAll', 'downloadAllText',
  'fileGrid', 'checklist', 'checkTitle', 'tipText', 'againBtn', 'editAgainBtn', 'newPageBtn',
  'findForm', 'findInput', 'matchCard', 'matchLabel', 'matchWhen', 'matchCrumb', 'matchTitle', 'matchKv', 'matchRun',
  'matchCopy', 'matchOpen', 'matchReuse', 'matchEmpty', 'matchEmptyText', 'fPage', 'fTester', 'fPeriod',
  'histCsv', 'histImport', 'histClear', 'histBody', 'histEmpty', 'versionText', 'checkUpdates',
  'previewDlg', 'tabVideo', 'tabPdf', 'tabImage', 'runIdOut', 'stage', 'previewCanvas', 'scrubVideo', 'scrub', 'scrubTime',
  'pager', 'pagePrev', 'pageInfo', 'pageNext', 'previewHint',
  'updateDlg', 'updTitle', 'updSub', 'updNotes', 'updSetup', 'updStatus', 'updNow', 'testerDlg', 'testerForm', 'testerInput',
].map((id) => [id, $(id)]));

const ROWS = {
  video: { row: els.videoRow, sw: els.outVideo, note: els.videoNote, sum: els.sumVideo },
  pdf: { row: els.pdfRow, sw: els.outPdf, note: els.pdfNote, sum: els.sumPdf },
  image: { row: els.imageRow, sw: els.outImage, note: els.imageNote, sum: els.sumImage },
};
const radios = (name) => [...document.querySelectorAll(`input[type="radio"][name="${name}"]`)];
function setRadio(name, value) { for (const r of radios(name)) r.checked = r.value === String(value); }

let toastTimer = 0;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3600);
}
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = s;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
const inExt = () => !!(window.chrome && chrome.runtime && chrome.runtime.id);

function saveState() { store(STORE_FORM, state); }

/* ======================= UI: views and steps ======================= */

let view = 'make';
let step = 'page';
let editing = false;
let pillInfo = null;
let lastRun = null;
let busy = false;

const hasDraft = () => !!(state.source || state.title.trim());
const STEP_ORDER = ['page', 'review', 'files'];

function setView(v) {
  view = v;
  els.viewMake.hidden = v !== 'make';
  els.viewFind.hidden = v !== 'find';
  for (const [btn, key] of [[els.navMake, 'make'], [els.navFind, 'find']]) {
    if (key === v) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  }
  if (v === 'find') renderFind();
  window.scrollTo(0, 0);
}

function setStep(s) {
  step = s;
  els.stepPage.hidden = s !== 'page';
  els.stepReview.hidden = s !== 'review';
  els.stepFiles.hidden = s !== 'files';
  if (s === 'page') renderRecent();
  if (s === 'review') { renderReviewNow(); }
  renderSteps();
  window.scrollTo(0, 0);
}

function renderSteps() {
  const i = STEP_ORDER.indexOf(step);
  for (const b of els.steps.querySelectorAll('button')) {
    const k = STEP_ORDER.indexOf(b.dataset.step);
    b.classList.toggle('cur', k === i);
    b.classList.toggle('done', k < i);
    b.disabled = k === i || (b.dataset.step === 'review' && !hasDraft()) || (b.dataset.step === 'files' && !lastRun);
    if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  }
  const showPill = step === 'review' && pillInfo;
  els.readPill.hidden = !showPill;
  if (showPill) {
    const icon = pillInfo.kind === 'ok' ? 'i-check' : pillInfo.kind === 'warn' ? 'i-alert' : 'i-info';
    els.readPill.className = `pill ${pillInfo.kind}`;
    els.readPill.innerHTML = `<svg class="ic"><use href="#${icon}"/></svg>${esc(pillInfo.text)}`;
  }
}

els.navMake.addEventListener('click', () => setView('make'));
els.navFind.addEventListener('click', () => setView('find'));
els.steps.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-step]');
  if (b && !b.disabled) setStep(b.dataset.step);
});

/* ======================= step 1: page ======================= */

function setUrlStatus(msg, kind = '') {
  els.urlStatus.textContent = msg;
  els.urlStatus.className = `status ${kind}`.trim();
  els.urlStatus.hidden = !msg;
}

function renderPageButtons() {
  els.pageBtns.innerHTML = PRESETS.map((p) => `<button type="button" class="page-btn${p.key === 'custom' ? ' other' : ''}" data-preset="${p.key}">
    <b>${esc(p.short)}</b><span>${esc(acceptLabel(p))}</span></button>`).join('');
}

function renderRecent() {
  const rows = history.slice(0, 3);
  els.recentRuns.innerHTML = rows.map((h) => `<button type="button" class="run-row" data-reuse="${esc(h.runId)}">
    <span class="mono">${esc(h.runId)}</span><span class="t">${esc(h.title)}</span>
    <span class="files">${fileSummary(h.files).map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</span>
    <span class="when">${esc(whenLabel(new Date(h.at)))}</span><span class="sub">${esc(runSub(h))}</span><span class="again">Use again</span>
  </button>`).join('');
  els.recentEmpty.hidden = rows.length > 0;
  els.allRunsBtn.hidden = history.length <= rows.length;
}

function envValue() {
  const f = state.fields.find((x) => /^environment$/i.test(x.label || ''));
  return (f && f.value) || '';
}

function pickPreset(key) {
  const p = presetByKey(key);
  const env = envValue() || 'ums-5.osl.team';
  Object.assign(state, { preset: key, pageCrumb: '', sourceUrl: '', title: '', source: 'manual', sourceRun: '', sections: [], noteAuto: true });
  state.fields = [...p.fields.map((label) => ({ label, value: '' })), { label: 'Environment', value: env }, { label: 'Tester', value: state.tester }];
  applyPageDefaults(p);
  pillInfo = { kind: 'info', text: 'Fill in the details from the UMS page' };
  editing = true;
  saveState();
  setStep('review');
  els.title.focus();
}

els.pageBtns.addEventListener('click', (e) => {
  const b = e.target.closest('[data-preset]');
  if (b) pickPreset(b.dataset.preset);
});
els.recentRuns.addEventListener('click', (e) => {
  const b = e.target.closest('[data-reuse]');
  const h = b && history.find((x) => x.runId === b.dataset.reuse);
  if (h) reuseRun(h);
});
els.allRunsBtn.addEventListener('click', () => setView('find'));
els.autoMake.addEventListener('change', () => { state.autoMake = els.autoMake.checked; saveState(); });

/* ---------- reading a UMS link ---------- */

let reading = false;

function applyInfo(info, link) {
  Object.assign(state, {
    preset: info.preset, pageCrumb: info.crumb, sourceUrl: link, title: info.title,
    source: info.source, sourceRun: '', sections: info.sections || [], noteAuto: true,
  });
  state.fields = [...info.fields, { label: 'Environment', value: info.host }, { label: 'Tester', value: state.tester }];
  applyPageDefaults(presetByKey(info.preset));
  editing = false;
  saveState();
}

async function readLink(tabId) {
  const link = els.srcUrl.value.trim();
  if (!link || reading) return;
  if (!window.UmsInfo) { setUrlStatus('The link reader (ums.js) did not load. Check that it is next to index.html.', 'err'); return; }
  reading = true;
  els.getInfoBtn.disabled = true;
  els.getInfoBtn.textContent = 'Reading…';
  setUrlStatus('Reading the page with your UMS login…', 'info');
  const t0 = performance.now();
  try {
    const info = await window.UmsInfo.getInfo(link, { tabId });
    const secs = (performance.now() - t0) / 1000;
    applyInfo(info, link);
    const n = info.fields.length;
    pillInfo = info.notes.length
      ? { kind: 'warn', text: info.notes.join(' ') }
      : { kind: 'ok', text: `Got ${n} detail${n === 1 ? '' : 's'} in ${Math.max(0.1, secs).toFixed(1)} s` };
    setUrlStatus('');
    if (state.autoMake && !info.notes.length) generate();
    else setStep('review');
  } catch (err) {
    console.error(err);
    setUrlStatus((err && err.message) || String(err), 'err');
  } finally {
    reading = false;
    els.getInfoBtn.disabled = false;
    els.getInfoBtn.textContent = 'Read page';
  }
}

els.linkForm.addEventListener('submit', (e) => { e.preventDefault(); readLink(); });
els.srcUrl.addEventListener('paste', () => setTimeout(() => readLink(), 0));

/* ======================= step 2: review ======================= */

// Detail values longer than this take a full row in the tag.
const WIDE_VALUE = 34;
const SOURCES = {
  'open tab': { text: 'READ FROM THE OPEN UMS TAB', live: true },
  'page load': { text: 'READ FROM THE PAGE LINK', live: true },
  manual: { text: 'TYPED IN BY HAND' },
  history: { text: 'COPIED FROM AN EARLIER RUN' },
};

function currentModel() {
  const now = new Date();
  return buildModel(runIdFor(now, runTail), now);
}

function renderTag(model) {
  const src = SOURCES[state.source] || SOURCES.manual;
  els.tagSource.textContent = state.source === 'history' && state.sourceRun ? `COPIED FROM RUN ${state.sourceRun}` : src.text;
  els.tagSource.className = `src${src.live ? ' live' : ''}`;
  let host = envValue();
  if (!host && state.sourceUrl) { try { host = new URL(state.sourceUrl).host; } catch { /* not a full link */ } }
  els.tagHost.textContent = host;
  els.tagCrumb.textContent = model.preset.crumb;
  const named = !!state.title.trim();
  els.tagTitle.textContent = named ? state.title.trim() : 'Add the lecture or content name';
  els.tagTitle.classList.toggle('placeholder', !named);
  const shown = cleanFields(state.fields).filter((f) => !/^environment$/i.test(f.label));
  els.tagKv.innerHTML = shown.map((f) => `<div class="${f.value.length > WIDE_VALUE ? 'wide' : ''}${f.value ? '' : ' missing'}">
    <dt>${esc(f.label)}</dt><dd>${esc(f.value || 'not filled in')}</dd></div>`).join('');
  els.tagPath.textContent = model.path ? `Upload page  ${model.path}` : '';
  els.tagView.hidden = editing;
  els.tagEdit.hidden = !editing;
  els.editBtn.hidden = editing;
  els.runStamp.textContent = model.runId;
}

function renderFields() {
  els.fields.innerHTML = state.fields.map((f, i) => `
    <div class="kv-row" data-i="${i}">
      <input type="text" class="kv-label" id="fl-${i}" value="${esc(f.label)}" aria-label="Field name ${i + 1}" autocomplete="off">
      <input type="text" class="kv-value" id="fv-${i}" value="${esc(f.value)}" aria-label="${esc(f.label || 'Field')} value" autocomplete="off">
      <button type="button" class="icon-btn" data-remove="${i}" aria-label="Remove ${esc(f.label || 'field')}"><svg class="ic"><use href="#i-x"/></svg></button>
    </div>`).join('');
}

function openEdit() {
  editing = true;
  els.preset.value = state.preset;
  els.title.value = state.title;
  renderFields();
  renderReviewNow();
}

function renderNote(model) {
  const open = !els.noteEdit.hidden;
  if (state.noteAuto) {
    els.noteSummary.innerHTML = '<b>Note text</b> is written from these details.';
  } else {
    const t = state.text.trim();
    const words = t ? t.split(/\s+/).length : 0;
    els.noteSummary.innerHTML = `<b>Your own note text</b> · ${words} word${words === 1 ? '' : 's'}`;
  }
  els.noteBtn.textContent = open ? 'Hide note' : state.noteAuto ? 'Write my own' : 'Edit note';
  els.noteBtn.setAttribute('aria-expanded', String(open));
  els.noteReset.hidden = state.noteAuto;
  if (open && document.activeElement !== els.text) els.text.value = model.text;
  els.textCount.textContent = `${model.text.trim() ? model.text.trim().split(/\s+/).length : 0} words · ${model.text.length} characters`;
}

function syncSettings() {
  const presetLen = [15, 30, 60, 300].includes(state.duration);
  setRadio('vLen', customLen || !presetLen ? 'custom' : state.duration);
  els.durationWrap.hidden = !(customLen || !presetLen);
  if (document.activeElement !== els.duration) els.duration.value = state.duration;
  setRadio('vRes', state.resolution);
  setRadio('vAudio', state.audio);
  setRadio('pShows', state.pdf.content);
  setRadio('iShows', state.image.content);
  setRadio('iFmt', state.image.format);
  els.imgSize.value = state.image.size;
  els.customSize.hidden = state.image.size !== 'custom';
  for (const [el, v] of [[els.pdfCount, state.pdf.count], [els.imgCount, state.image.count], [els.imgW, state.image.w], [els.imgH, state.image.h]]) {
    if (document.activeElement !== el) el.value = v;
  }
  for (const b of document.querySelectorAll('[data-step-for]')) {
    const input = $(b.dataset.stepFor);
    const v = Number(input.value);
    b.disabled = Number(b.dataset.d) < 0 ? v <= Number(input.min) : v >= Number(input.max);
  }
}

function renderOutputs() {
  const p = presetByKey(state.preset);
  els.accepts.innerHTML = p.key === 'custom' ? '' : `This page takes ${p.accepts.map((a) => `<span class="chip">${esc(a)}</span>`).join('')}`;
  const rules = pageRules();
  const [iw, ih] = imageSize();
  const sums = {
    video: `${lenLabel(state.duration)} · ${RES_LABEL[state.resolution] || state.resolution} · ${AUDIO_LABEL[state.audio]} · MP4`,
    pdf: `${state.pdf.count} PDF${state.pdf.count > 1 ? 's' : ''} · ${state.pdf.content === 'info' ? 'info box only' : 'info box + note text'} · A4`,
    image: `${state.image.count > 1 ? `${state.image.count} images · ` : ''}${iw} × ${ih} · ${IMG_TYPES[state.image.format].label}${state.image.content === 'info-note' ? ' · with note' : ''}`,
  };
  for (const [k, r] of Object.entries(ROWS)) {
    const on = !!state.outputs[k];
    r.row.classList.toggle('on', on);
    r.sw.checked = on;
    r.sum.textContent = on ? sums[k] : `Off · ${sums[k]} when on`;
    const rule = on ? rules[k] : null;
    r.note.hidden = !rule;
    if (rule) {
      r.note.className = `out-note${rule.warn ? ' warn' : ''}`;
      r.note.innerHTML = `<svg class="ic"><use href="#${rule.warn ? 'i-alert' : 'i-info'}"/></svg><span>${esc(rule.text)}</span>`;
    }
  }
  syncSettings();
}

function fileCount() {
  return (state.outputs.video ? 1 : 0) + (state.outputs.pdf ? state.pdf.count : 0) + (state.outputs.image ? state.image.count : 0);
}
const DEFAULT_SPEED = { '854x480': 0.12, '1280x720': 0.25, '1920x1080': 0.55 };
function estimateSeconds() {
  let s = 0;
  if (state.outputs.pdf) s += 0.6 * state.pdf.count;
  if (state.outputs.image) { const [w, h] = imageSize(); s += state.image.count * (0.15 + (w * h) / 8e6); }
  if (state.outputs.video) s += 1 + state.duration * (speed[state.resolution] || DEFAULT_SPEED[state.resolution] || 0.3);
  return s;
}
function estimateText(s) {
  if (s < 8) return 'a few seconds';
  if (s < 55) return `about ${Math.max(10, Math.round(s / 5) * 5)} seconds`;
  const m = Math.round(s / 60);
  return `about ${m} minute${m > 1 ? 's' : ''}`;
}

function renderActionbar(model) {
  const n = fileCount();
  els.sumCount.textContent = `${n} file${n === 1 ? '' : 's'}`;
  els.sumTime.textContent = n ? ` · ${estimateText(estimateSeconds())}` : '';
  els.generateText.textContent = busy ? 'Making files…' : n ? `Make ${n} file${n === 1 ? '' : 's'}` : 'Make files';
  els.generate.disabled = busy || !n;
  els.runStamp2.textContent = model.runId;
}

// Small live previews under the file rows; click one for the full-size preview.
function drawSmall(canvas, aw, ah, draw) {
  const cssW = canvas.parentElement.clientWidth;
  if (!cssW) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.max(1, Math.round(canvas.width * ah / aw));
  draw(canvas.getContext('2d', { alpha: false }), canvas.width, canvas.height);
}
function renderSmallPreviews(model) {
  const t = Math.min(3, state.duration / 2);
  drawSmall(els.pvVideo, 16, 9, (ctx, W) => drawVideoFrame(ctx, W, model, planVideo(model, state.duration), t));
  const n = state.pdf.count;
  const label = n > 1 ? `PDF 1 / ${n}` : '';
  drawSmall(els.pvPdf, P.W, P.H, (ctx, W) => drawPdfPage(ctx, W, model, planPdf(model, state.pdf.content !== 'info', label), 0));
  const [iw, ih] = imageSize();
  const m = state.image.count;
  drawSmall(els.pvImage, iw, ih, (ctx, W, H) => drawImageCard(ctx, W, H, model,
    { note: state.image.content === 'info-note', label: m > 1 ? `IMAGE 1 / ${m}` : 'IMAGE' }));
  const off = (k) => (state.outputs[k] ? '' : ' · off');
  els.pvVideoCap.textContent = `Video · frame ${mmss(t)}${off('video')}`;
  els.pvPdfCap.textContent = `${label || 'PDF'}${off('pdf')}`;
  els.pvImageCap.textContent = `${m > 1 ? `Image 1 / ${m}` : 'Image'}${off('image')}`;
  els.pvVideoBtn.classList.toggle('off', !state.outputs.video);
  els.pvPdfBtn.classList.toggle('off', !state.outputs.pdf);
  els.pvImageBtn.classList.toggle('off', !state.outputs.image);
}

function renderReviewNow() {
  const model = currentModel();
  renderTag(model);
  renderNote(model);
  renderOutputs();
  renderActionbar(model);
  if (step === 'review') renderSmallPreviews(model);
  renderPreview();
}
let reviewTimer = 0;
function scheduleReview() {
  clearTimeout(reviewTimer);
  reviewTimer = setTimeout(renderReviewNow, 120);
}
function changed() {
  saveState();
  scheduleReview();
}

/* ---------- details ---------- */

function mergeFieldsForPreset(preset) {
  const old = cleanFields(state.fields);
  const find = (label) => old.find((f) => f.label.toLowerCase() === label.toLowerCase());
  const wanted = [...preset.fields, ...COMMON_FIELDS];
  const next = wanted.map((label) => ({ label, value: find(label)?.value || (/^tester$/i.test(label) ? state.tester : '') }));
  for (const f of old) {
    if (f.value && !next.some((n) => n.label.toLowerCase() === f.label.toLowerCase())) next.push(f);
  }
  return next;
}

els.editBtn.addEventListener('click', () => { openEdit(); els.title.focus(); });
els.editDone.addEventListener('click', () => { editing = false; renderReviewNow(); els.editBtn.focus(); });
els.preset.addEventListener('change', () => {
  const p = presetByKey(els.preset.value);
  Object.assign(state, { preset: p.key, sourceUrl: '', pageCrumb: '', sections: [] });
  if (state.source !== 'manual') { state.source = 'manual'; pillInfo = null; }
  state.fields = mergeFieldsForPreset(p);
  applyPageDefaults(p);
  renderFields();
  changed();
  renderSteps();
});
els.title.addEventListener('input', () => { state.title = els.title.value; changed(); });
els.fields.addEventListener('input', (e) => {
  const row = e.target.closest('.kv-row');
  if (!row) return;
  const f = state.fields[Number(row.dataset.i)];
  if (e.target.classList.contains('kv-label')) {
    f.label = e.target.value;
    row.querySelector('.kv-value').setAttribute('aria-label', `${f.label || 'Field'} value`);
  } else {
    f.value = e.target.value;
  }
  changed();
});
els.fields.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove]');
  if (!btn) return;
  state.fields.splice(Number(btn.dataset.remove), 1);
  renderFields();
  changed();
});
els.addField.addEventListener('click', () => {
  state.fields.push({ label: '', value: '' });
  renderFields();
  $(`fl-${state.fields.length - 1}`).focus();
  saveState();
});

/* ---------- note ---------- */

els.noteBtn.addEventListener('click', () => {
  const open = els.noteEdit.hidden;
  els.noteEdit.hidden = !open;
  renderNote(currentModel());
  if (open) els.text.focus();
});
els.text.addEventListener('input', () => { state.text = els.text.value; state.noteAuto = false; changed(); });
els.noteReset.addEventListener('click', () => { state.noteAuto = true; state.text = ''; changed(); renderNote(currentModel()); });

/* ---------- file settings ---------- */

let customLen = false;

for (const [k, r] of Object.entries(ROWS)) {
  r.sw.addEventListener('change', () => { state.outputs[k] = r.sw.checked; changed(); });
}
for (const b of document.querySelectorAll('.chev[data-toggle]')) {
  b.addEventListener('click', () => {
    const body = $(b.dataset.toggle);
    body.hidden = !body.hidden;
    b.setAttribute('aria-expanded', String(!body.hidden));
  });
}

// Number inputs: keep the typed value while editing, show the clamped value on blur.
function bindNumber(el, lo, hi, get, set) {
  el.addEventListener('input', () => {
    const v = Number(el.value);
    if (el.value !== '' && Number.isFinite(v)) { set(clamp(Math.round(v), lo, hi)); changed(); }
  });
  el.addEventListener('change', () => { el.value = get(); syncSettings(); });
}
bindNumber(els.duration, 3, 600, () => state.duration, (v) => { state.duration = v; });
bindNumber(els.pdfCount, 1, 10, () => state.pdf.count, (v) => { state.pdf.count = v; });
bindNumber(els.imgCount, 1, 20, () => state.image.count, (v) => { state.image.count = v; });
bindNumber(els.imgW, 64, 8000, () => state.image.w, (v) => { state.image.w = v; });
bindNumber(els.imgH, 64, 8000, () => state.image.h, (v) => { state.image.h = v; });
for (const b of document.querySelectorAll('[data-step-for]')) {
  b.addEventListener('click', () => {
    const input = $(b.dataset.stepFor);
    input.value = clamp(Number(input.value) + Number(b.dataset.d), Number(input.min), Number(input.max));
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
  });
}

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.type !== 'radio') return;
  if (t.name === 'vLen') {
    customLen = t.value === 'custom';
    if (customLen) { els.durationWrap.hidden = false; els.duration.focus(); } else state.duration = Number(t.value);
  } else if (t.name === 'vRes') state.resolution = t.value;
  else if (t.name === 'vAudio') state.audio = t.value;
  else if (t.name === 'pShows') state.pdf.content = t.value;
  else if (t.name === 'iShows') state.image.content = t.value;
  else if (t.name === 'iFmt') state.image.format = t.value;
  else return;
  changed();
});
els.imgSize.addEventListener('change', () => {
  state.image.size = els.imgSize.value;
  if (state.image.size !== 'custom') [state.image.w, state.image.h] = imageSize();
  changed();
  syncSettings();
});

els.backBtn.addEventListener('click', () => setStep('page'));
els.generate.addEventListener('click', () => generate());

/* ======================= preview dialog ======================= */

let previewTab = 'video';
let pdfPage = 0;
let imgIndex = 1;

function renderPreview() {
  if (!els.previewDlg.open) return;
  const model = currentModel();
  els.runIdOut.textContent = model.runId;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const stageW = Math.max(200, els.stage.clientWidth - 24);
  const ctx = els.previewCanvas.getContext('2d', { alpha: false });
  const fit = (aw, ah) => {
    const cssW = Math.max(40, Math.min(stageW, Math.round(window.innerHeight * 0.62 * aw / ah)));
    const W = Math.round(cssW * dpr);
    els.previewCanvas.width = W;
    els.previewCanvas.height = Math.max(1, Math.round(W * ah / aw));
    els.previewCanvas.style.width = `${cssW}px`;
    return [W, els.previewCanvas.height];
  };
  let hint = '';
  if (previewTab === 'video') {
    const [W] = fit(16, 9);
    const plan = planVideo(model, state.duration);
    els.scrub.max = state.duration;
    const t = clamp(Number(els.scrub.value), 0, state.duration);
    drawVideoFrame(ctx, W, model, plan, t);
    els.scrubTime.textContent = `${mmss(t)} / ${mmss(state.duration)}`;
  } else if (previewTab === 'pdf') {
    const n = state.pdf.count;
    const plan = planPdf(model, state.pdf.content !== 'info', n > 1 ? `PDF 1 / ${n}` : '');
    pdfPage = clamp(pdfPage, 0, plan.pages.length - 1);
    const [W] = fit(P.W, P.H);
    drawPdfPage(ctx, W, model, plan, pdfPage);
    els.pageInfo.textContent = `${n > 1 ? `PDF 1 of ${n} · ` : ''}Page ${pdfPage + 1} / ${plan.pages.length}`;
    els.pagePrev.disabled = pdfPage === 0;
    els.pageNext.disabled = pdfPage >= plan.pages.length - 1;
  } else {
    const [iw, ih] = imageSize();
    const n = state.image.count;
    imgIndex = clamp(imgIndex, 1, n);
    const [W, H] = fit(iw, ih);
    const { truncated } = drawImageCard(ctx, W, H, model,
      { note: state.image.content === 'info-note', label: n > 1 ? `IMAGE ${imgIndex} / ${n}` : 'IMAGE' });
    els.pageInfo.textContent = `Image ${imgIndex} / ${n} · ${iw}×${ih} · ${IMG_TYPES[state.image.format].label}`;
    els.pagePrev.disabled = imgIndex <= 1;
    els.pageNext.disabled = imgIndex >= n;
    if (truncated) hint = 'The note is cut to fit this image. Pick a taller size or shorten the note.';
  }
  els.previewHint.textContent = hint;
  els.previewHint.hidden = !hint;
}

const TABS = { video: els.tabVideo, pdf: els.tabPdf, image: els.tabImage };
function setTab(tab) {
  previewTab = tab;
  for (const [k, btn] of Object.entries(TABS)) btn.setAttribute('aria-selected', String(k === tab));
  els.scrubVideo.hidden = tab !== 'video';
  els.pager.hidden = tab === 'video';
  renderPreview();
}
for (const [k, btn] of Object.entries(TABS)) btn.addEventListener('click', () => setTab(k));
for (const b of document.querySelectorAll('.pv[data-preview]')) {
  b.addEventListener('click', () => {
    els.scrub.value = Math.min(3, state.duration / 2);
    els.previewDlg.showModal();
    setTab(b.dataset.preview);
  });
}
els.scrub.addEventListener('input', renderPreview);
els.pagePrev.addEventListener('click', () => { if (previewTab === 'pdf') pdfPage--; else imgIndex--; renderPreview(); });
els.pageNext.addEventListener('click', () => { if (previewTab === 'pdf') pdfPage++; else imgIndex++; renderPreview(); });
window.addEventListener('resize', scheduleReview);
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]');
  if (c) c.closest('dialog').close();
});
setInterval(() => {
  if (step === 'review' && els.runStamp.textContent !== runIdFor(new Date(), runTail)) renderReviewNow();
}, 15000);

/* ======================= step 3: files ======================= */

let objectUrls = [];

function pageUrlOf(sourceUrl, model) {
  if (sourceUrl) return sourceUrl;
  const env = model.fields.find((f) => /^environment$/i.test(f.label));
  const host = env && env.value.trim();
  if (host && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) && model.path && !model.path.includes('{')) return `https://${host}${model.path}`;
  return '';
}

async function openUrl(url) {
  if (inExt() && chrome.tabs) {
    try {
      const u = new URL(url);
      const tabs = await chrome.tabs.query({ url: `${u.origin}/*` });
      const same = tabs.find((t) => {
        try { const x = new URL(t.url); return x.pathname.toLowerCase() === u.pathname.toLowerCase() && x.search === u.search; } catch { return false; }
      });
      if (same) {
        await chrome.tabs.update(same.id, { active: true });
        if (chrome.windows) await chrome.windows.update(same.windowId, { focused: true });
        return;
      }
      await chrome.tabs.create({ url });
      return;
    } catch (err) { console.warn(err); }
  }
  window.open(url, '_blank', 'noopener');
}

function thumbFor(t, model) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const ctx = (w, h) => { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = `${w}px`; return c.getContext('2d', { alpha: false }); };
  if (t.kind === 'video') {
    drawVideoFrame(ctx(76, 43), c.width, model, planVideo(model, t.duration), Math.min(3, t.duration / 2));
  } else if (t.kind === 'pdf') {
    drawPdfPage(ctx(52, 74), c.width, model, planPdf(model, t.withNote, t.n > 1 ? `PDF ${t.k} / ${t.n}` : ''), 0);
  } else {
    const [w, h] = t.size;
    const s = Math.min(76 / w, 72 / h);
    const cx = ctx(Math.max(8, Math.round(w * s)), Math.max(8, Math.round(h * s)));
    drawImageCard(cx, c.width, c.height, model, { note: t.withNote, label: t.n > 1 ? `IMAGE ${t.k} / ${t.n}` : 'IMAGE' });
  }
  return c;
}

function renderFileGrid() {
  const run = lastRun;
  els.fileGrid.innerHTML = '';
  for (const t of run.tasks) {
    const card = document.createElement('div');
    card.className = 'fcard';
    card.innerHTML = `<div class="thumb"></div><div class="min0"><div class="k">${esc(t.label)}</div><div class="n">${esc(t.name)}</div>
      <div class="m">Waiting…</div><div class="bar-track"><i></i></div></div>`;
    card.querySelector('.thumb').append(thumbFor(t, run.model));
    t.card = card;
    els.fileGrid.append(card);
    updateCard(t);
  }
}

function updateCard(t) {
  const c = t.card;
  if (!c) return;
  const m = c.querySelector('.m');
  const bar = c.querySelector('.bar-track');
  if (t.status === 'making') {
    m.textContent = `${t.note ? `${t.note} ` : ''}Making… ${Math.round(t.progress * 100)}%`;
    bar.firstElementChild.style.width = `${Math.round(t.progress * 100)}%`;
  } else if (t.status === 'done') {
    m.textContent = `${t.meta} · ${fmtSize(t.blob.size)}`;
    if (bar) bar.remove();
    if (!c.querySelector('a')) {
      const a = document.createElement('a');
      a.className = 'btn sm';
      a.href = t.url;
      a.download = t.name;
      a.innerHTML = '<svg class="ic"><use href="#i-down"/></svg>Download';
      c.querySelector('.min0').append(a);
    }
  } else if (t.status === 'error') {
    c.classList.add('err');
    m.textContent = `Could not make this file: ${t.error}`;
    m.classList.add('err');
    if (bar) bar.remove();
  }
}

function renderChecklist() {
  const run = lastRun;
  const secs = run.sections;
  const vids = secs.filter((s) => s.kind === 'video');
  const pdfs = secs.filter((s) => s.kind === 'pdf');
  const imgs = secs.filter((s) => s.kind === 'image');
  els.checkTitle.textContent = secs.length ? 'Where each file goes on this page' : 'Upload checklist';
  els.checklist.innerHTML = run.tasks.map((t, i) => {
    let sec;
    if (t.kind === 'video') sec = vids[0] || { name: 'The page’s video input' };
    else if (t.kind === 'pdf') sec = pdfs[t.k - 1] || (pdfs.length ? { name: pdfs[pdfs.length - 1].name, hint: 'Add one more row' } : { name: 'The page’s PDF input' });
    else sec = imgs[t.k - 1] || imgs[0] || { name: 'The page’s image input' };
    const on = run.checks.has(i);
    return `<li class="${t.status === 'error' ? 'off' : ''}"><button type="button" class="box" data-check="${i}" aria-pressed="${on}" aria-label="${esc(t.label)} uploaded"></button>
      <div><b>${esc(t.label)}</b><span>${esc(sec.name)}${sec.hint ? ` · ${codeHint(sec.hint)}` : ''}</span></div></li>`;
  }).join('');
  els.tipText.innerHTML = `After uploading, open each file from UMS and check that the Run ID on it is <b class="mono">${esc(run.model.runId)}</b>.`;
}

function renderFilesHead() {
  const run = lastRun;
  const total = run.tasks.length;
  const ok = run.tasks.filter((t) => t.status === 'done').length;
  const failed = run.tasks.filter((t) => t.status === 'error').length;
  const finished = ok + failed === total;
  els.doneHead.classList.toggle('busy', !finished);
  els.doneHead.classList.toggle('part', finished && ok > 0 && failed > 0);
  els.doneHead.classList.toggle('fail', finished && ok === 0);
  els.doneTitle.textContent = !finished ? `Making files · ${ok} of ${total} ready`
    : !failed ? `${total} file${total === 1 ? ' is' : 's are'} ready`
    : ok ? `${ok} of ${total} files are ready` : 'No file was made';
  els.doneName.textContent = run.model.title;
  els.doneRun.textContent = run.model.runId;
  els.downloadAll.disabled = !finished || !ok;
  els.downloadAllText.textContent = ok ? `Download all (${ok})` : 'Download all';
  els.openPage.hidden = !pageUrlOf(run.sourceUrl, run.model);
  els.againBtn.disabled = !finished;
}

async function generate() {
  if (busy) return;
  els.genHint.textContent = '';
  const want = { ...state.outputs };
  if (!want.pdf && !want.video && !want.image) {
    els.genHint.textContent = 'Turn on at least one of Video, PDF note or Image.';
    if (step !== 'review') setStep('review');
    return;
  }
  if (!state.title.trim()) {
    els.genHint.textContent = 'Add the lecture or content name first. It is printed on every file.';
    openEdit();
    if (step !== 'review') setStep('review');
    els.title.focus();
    return;
  }
  busy = true;
  objectUrls.forEach((u) => URL.revokeObjectURL(u));
  objectUrls = [];

  // Snapshot the settings so edits made while files are being made don't mix into this run.
  const at = new Date();
  const model = buildModel(runIdFor(at, runTail), at);
  const base = baseName(model);
  const vsize = state.resolution.split('x').map(Number);
  const duration = state.duration, audio = state.audio, res = state.resolution;
  const pdfOpts = { ...state.pdf };
  const img = { ...state.image };
  const isize = imageSize(img);
  const ext = IMG_TYPES[img.format].ext;
  const settings = {
    outputs: want, duration, resolution: res, audio, pdf: pdfOpts, image: img,
    noteAuto: state.noteAuto, text: state.noteAuto ? '' : state.text,
  };

  // Section order (Video, PDF, Image); the slow video is made last.
  const tasks = [];
  if (want.video) {
    tasks.push({ kind: 'video', label: 'Video', name: `${base}.mp4`, duration,
      run: (t) => makeVideo(model, vsize, duration, audio, (p) => { t.progress = p; updateCard(t); }, (m) => { t.note = m; updateCard(t); }) });
  }
  if (want.pdf) {
    const n = pdfOpts.count;
    for (let k = 1; k <= n; k++) {
      tasks.push({ kind: 'pdf', k, n, label: n > 1 ? `PDF ${k} / ${n}` : 'PDF note', withNote: pdfOpts.content !== 'info',
        name: n > 1 ? `${base}_pdf-${pad2(k)}.pdf` : `${base}.pdf`,
        run: () => makePdf(model, pdfOpts.content !== 'info', k, n) });
    }
  }
  if (want.image) {
    const n = img.count;
    for (let k = 1; k <= n; k++) {
      tasks.push({ kind: 'image', k, n, label: n > 1 ? `Image ${k} / ${n}` : 'Image', withNote: img.content === 'info-note', size: isize,
        name: n > 1 ? `${base}_img-${pad2(k)}.${ext}` : `${base}.${ext}`,
        run: () => makeImage(model, isize, img.format, img.content === 'info-note', k, n) });
    }
  }
  for (const t of tasks) Object.assign(t, { status: 'wait', progress: 0, note: '' });
  lastRun = { model, tasks, sourceUrl: state.sourceUrl, sections: pageSections(), checks: new Set() };
  renderActionbar(model);
  setStep('files');
  renderFilesHead();
  renderFileGrid();
  renderChecklist();

  const order = [...tasks.filter((t) => t.kind !== 'video'), ...tasks.filter((t) => t.kind === 'video')];
  const files = [];
  for (const t of order) {
    t.status = 'making';
    updateCard(t);
    const t0 = performance.now();
    try {
      const { blob, meta } = await t.run(t);
      t.blob = blob;
      t.meta = meta;
      t.url = URL.createObjectURL(blob);
      objectUrls.push(t.url);
      t.status = 'done';
      if (t.kind === 'video') {
        const per = (performance.now() - t0) / 1000 / duration;
        speed[res] = speed[res] ? (speed[res] + per) / 2 : per;
        store(STORE_SPEED, speed);
      }
    } catch (err) {
      console.error(err);
      t.status = 'error';
      t.error = err && err.message ? err.message : String(err);
    }
    updateCard(t);
    renderFilesHead();
    renderChecklist();
    await yieldUI();
  }
  for (const t of tasks) if (t.status === 'done') files.push({ kind: t.kind, name: t.name, size: t.blob.size, meta: t.meta });

  if (files.length) {
    history.unshift({
      runId: model.runId, at: at.toISOString(), crumb: model.preset.crumb, presetKey: model.preset.key,
      path: model.path, sourceUrl: state.sourceUrl, title: model.title, fields: model.fields, files,
      tester: (model.fields.find((f) => /^tester$/i.test(f.label)) || {}).value || state.tester,
      sections: state.sections && state.sections.length ? state.sections : undefined, settings,
    });
    history = history.slice(0, HISTORY_MAX);
    store(STORE_HIST, history);
  }
  runTail = randomTail();
  busy = false;
  renderFilesHead();
  renderReviewNow();
  renderSteps();
}

els.copyRun.addEventListener('click', async () => {
  if (lastRun && await copyText(lastRun.model.runId)) toast(`Copied ${lastRun.model.runId}`);
});
els.openPage.addEventListener('click', () => {
  const url = lastRun && pageUrlOf(lastRun.sourceUrl, lastRun.model);
  if (url) openUrl(url);
});
els.downloadAll.addEventListener('click', async () => {
  const done = lastRun ? lastRun.tasks.filter((t) => t.status === 'done') : [];
  if (!done.length) return;
  if (inExt() && chrome.downloads) {
    for (const t of done) await chrome.downloads.download({ url: t.url, filename: t.name, conflictAction: 'uniquify' });
  } else {
    for (const t of done) {
      const a = document.createElement('a');
      a.href = t.url;
      a.download = t.name;
      document.body.append(a);
      a.click();
      a.remove();
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  toast(`${done.length} file${done.length === 1 ? '' : 's'} saved to your Downloads folder`);
});
els.checklist.addEventListener('click', (e) => {
  const b = e.target.closest('[data-check]');
  if (!b) return;
  const i = Number(b.dataset.check);
  if (lastRun.checks.has(i)) lastRun.checks.delete(i); else lastRun.checks.add(i);
  b.setAttribute('aria-pressed', String(lastRun.checks.has(i)));
});
els.againBtn.addEventListener('click', () => generate());
els.editAgainBtn.addEventListener('click', () => setStep('review'));
els.newPageBtn.addEventListener('click', () => { els.srcUrl.value = ''; setStep('page'); els.srcUrl.focus(); });

/* ======================= reuse a run ======================= */

function reuseRun(h) {
  Object.assign(state, {
    preset: h.presetKey || 'custom', sourceUrl: h.sourceUrl || '', pageCrumb: h.presetKey === 'custom' ? h.crumb : '',
    title: h.title, fields: h.fields.map((f) => ({ ...f })), source: 'history', sourceRun: h.runId, sections: h.sections || [],
    noteAuto: true, text: '',
  });
  const s = h.settings;
  if (s) {
    Object.assign(state, { duration: s.duration, resolution: s.resolution, audio: s.audio, noteAuto: s.noteAuto !== false, text: s.text || '' });
    state.outputs = { ...s.outputs };
    state.pdf = { ...state.pdf, ...s.pdf };
    state.image = { ...state.image, ...s.image };
  } else {
    // Runs from version 1 only list their files.
    const count = (k) => h.files.filter((f) => f.kind === k).length;
    state.outputs = { video: count('video') > 0, pdf: count('pdf') > 0, image: count('image') > 0 };
    if (count('pdf')) state.pdf.count = count('pdf');
    if (count('image')) {
      state.image.count = count('image');
      const ext = h.files.find((f) => f.kind === 'image').name.split('.').pop().toLowerCase();
      state.image.format = ext === 'jpg' ? 'jpeg' : IMG_TYPES[ext] ? ext : state.image.format;
    }
  }
  customLen = false;
  pillInfo = { kind: 'info', text: `Same details and files as run ${h.runId}` };
  editing = false;
  saveState();
  setView('make');
  setStep('review');
}

/* ======================= find a run ======================= */

let selectedRun = '';

function histMatches(h, q) {
  if (!q) return true;
  const hay = [h.runId, h.title, h.path, h.crumb, testerOf(h), ...h.fields.map((f) => `${f.label} ${f.value}`), ...h.files.map((f) => f.name)].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((part) => hay.includes(part));
}

function fillSelect(sel, first, values) {
  const keep = sel.value;
  sel.innerHTML = `<option value="">${esc(first)}</option>` + values.map((v) => `<option>${esc(v)}</option>`).join('');
  sel.value = values.includes(keep) ? keep : '';
}

function filteredRuns() {
  const page = els.fPage.value, tester = els.fTester.value, period = els.fPeriod.value;
  let since = 0;
  if (period !== 'all') {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (Number(period) - 1));
    since = d.getTime();
  }
  const q = els.findInput.value.trim();
  return history.filter((h) => (!page || pageLabel(h) === page) && (!tester || testerOf(h) === tester)
    && (!since || new Date(h.at).getTime() >= since) && histMatches(h, q));
}

function renderFind() {
  fillSelect(els.fPage, 'All pages', [...new Set(history.map(pageLabel))]);
  fillSelect(els.fTester, 'Tester: everyone', [...new Set(history.map(testerOf).filter(Boolean))]);
  const q = els.findInput.value.trim();
  const rows = filteredRuns();
  const exact = q ? history.find((h) => h.runId.toLowerCase() === q.toLowerCase()) : null;
  const sel = exact || rows.find((h) => h.runId === selectedRun) || (q && rows.length === 1 ? rows[0] : null);

  els.histBody.innerHTML = rows.map((h) => {
    const who = testerOf(h);
    return `<tr data-run="${esc(h.runId)}" tabindex="0" class="${sel && sel.runId === h.runId ? 'hit' : ''}">
      <td class="mono">${esc(whenLabel(new Date(h.at)))}</td>
      <td class="mono">${esc(h.runId)}</td>
      <td><div class="t">${esc(h.title)}</div><div class="p">${esc(runSub(h))}</div></td>
      <td>${who ? `<span class="who"><i>${esc(initials(who))}</i>${esc(who)}</span>` : '<span class="p">—</span>'}</td>
      <td>${esc(fileSummary(h.files).join(' · '))}</td>
    </tr>`;
  }).join('');
  els.histEmpty.hidden = rows.length > 0;
  els.histEmpty.textContent = history.length ? 'No run matches these filters.' : 'No runs yet. Each time you make files, the run is listed here with its IDs.';

  els.matchCard.hidden = !sel;
  els.matchEmpty.hidden = !!sel;
  if (sel) {
    els.matchCard.classList.toggle('plain', !exact);
    els.matchLabel.textContent = exact ? 'MATCH FOUND' : 'RUN';
    const d = new Date(sel.at);
    els.matchWhen.textContent = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    els.matchCrumb.textContent = sel.crumb;
    els.matchTitle.textContent = sel.title;
    const kv = sel.fields.filter((f) => f.value).map((f) => [f.label, f.value]);
    kv.push(['Files', fileSummary(sel.files).join(' · ')]);
    els.matchKv.innerHTML = kv.map(([k, v]) => `<div class="${v.length > WIDE_VALUE || k === 'Files' ? 'wide' : ''}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    els.matchRun.textContent = sel.runId;
    els.matchOpen.hidden = !sel.sourceUrl;
    els.matchCard.dataset.run = sel.runId;
  } else {
    els.matchEmptyText.textContent = !history.length ? 'No runs yet. Make some files first; each run gets a Run ID that you can look up here.'
      : q && !rows.length ? `No run matches “${q}”. Runs made on another computer show up after you import that person’s CSV.`
      : 'Paste a Run ID, or pick a run from the list, to see what its files were made for.';
  }
}

const selected = () => history.find((h) => h.runId === els.matchCard.dataset.run);
els.findForm.addEventListener('submit', (e) => { e.preventDefault(); selectedRun = ''; renderFind(); });
els.findInput.addEventListener('input', () => { selectedRun = ''; renderFind(); });
for (const s of [els.fPage, els.fTester, els.fPeriod]) s.addEventListener('change', renderFind);
els.histBody.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-run]');
  if (!tr) return;
  selectedRun = tr.dataset.run;
  if (els.findInput.value.trim().toLowerCase() !== selectedRun.toLowerCase()) els.findInput.value = '';
  renderFind();
});
els.histBody.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('tr[data-run]')) e.target.click();
});
els.matchReuse.addEventListener('click', () => { const h = selected(); if (h) reuseRun(h); });
els.matchOpen.addEventListener('click', () => { const h = selected(); if (h && h.sourceUrl) openUrl(h.sourceUrl); });
els.matchCopy.addEventListener('click', async () => {
  const h = selected();
  if (!h) return;
  const lines = [`Run ${h.runId} · ${fmtDate(new Date(h.at))}`, h.title, `Upload page: ${h.crumb}`, h.sourceUrl || h.path,
    ...h.fields.filter((f) => f.value).map((f) => `${f.label}: ${f.value}`), `Files: ${h.files.map((f) => f.name).join(', ')}`];
  if (await copyText(lines.filter(Boolean).join('\n'))) toast('Run details copied');
});

/* ---------- CSV export and import ---------- */

const csvCell = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
els.histCsv.addEventListener('click', () => {
  const rows = filteredRuns();
  const lines = [['Made', 'Run ID', 'Name', 'Tester', 'Upload page', 'Page link', 'Details', 'Files', 'Data (for Import CSV)'].map(csvCell).join(',')];
  for (const h of rows) {
    lines.push([fmtDate(new Date(h.at)), h.runId, h.title, testerOf(h), h.crumb, h.sourceUrl || h.path,
      h.fields.map((f) => `${f.label}=${f.value}`).join('; '), h.files.map((f) => f.name).join('; '), JSON.stringify(h)].map(csvCell).join(','));
  }
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `upload-content-runs-${fmtDate(new Date()).slice(0, 10)}${state.tester ? `-${slug(state.tester, 20)}` : ''}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`Exported ${rows.length} run${rows.length === 1 ? '' : 's'}`);
});

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

els.histImport.addEventListener('change', async () => {
  const file = els.histImport.files[0];
  els.histImport.value = '';
  if (!file) return;
  const rows = parseCsv((await file.text()).replace(/^﻿/, ''));
  const col = rows.length ? rows[0].findIndex((h) => /^data\b/i.test(h)) : -1;
  if (col < 0) { toast('This CSV has no Data column. Export it again with this version of the app, then import it.'); return; }
  const known = new Set(history.map((h) => h.runId));
  let added = 0, same = 0;
  for (const r of rows.slice(1)) {
    let h;
    try { h = JSON.parse(r[col]); } catch { continue; }
    if (!h || typeof h.runId !== 'string' || !h.at || !Array.isArray(h.fields) || !Array.isArray(h.files)) continue;
    if (known.has(h.runId)) { same++; continue; }
    known.add(h.runId);
    history.push(h);
    added++;
  }
  history.sort((a, b) => new Date(b.at) - new Date(a.at));
  history = history.slice(0, HISTORY_MAX);
  store(STORE_HIST, history);
  renderFind();
  renderRecent();
  toast(`Added ${added} run${added === 1 ? '' : 's'}${same ? ` (${same} already here)` : ''}`);
});

let clearArmed = 0;
els.histClear.addEventListener('click', () => {
  if (!history.length) return;
  if (!clearArmed) {
    els.histClear.textContent = 'Click again to clear all';
    clearArmed = setTimeout(() => { clearArmed = 0; els.histClear.textContent = 'Clear'; }, 4000);
    return;
  }
  clearTimeout(clearArmed);
  clearArmed = 0;
  els.histClear.textContent = 'Clear';
  history = [];
  store(STORE_HIST, history);
  renderFind();
  renderRecent();
});

/* ======================= tester ======================= */

function renderTester() {
  const name = state.tester.trim();
  els.testerName.textContent = name || 'Set your name';
  els.testerInit.textContent = name ? initials(name) : '?';
  els.testerBtn.classList.toggle('unset', !name);
}
els.testerBtn.addEventListener('click', () => {
  els.testerInput.value = state.tester;
  els.testerDlg.showModal();
  els.testerInput.select();
});
els.testerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const old = state.tester;
  state.tester = els.testerInput.value.trim();
  const f = state.fields.find((x) => /^tester$/i.test(x.label || ''));
  if (f && (!f.value || f.value === old)) f.value = state.tester;
  saveState();
  renderTester();
  if (editing) renderFields();
  renderReviewNow();
  els.testerDlg.close();
});

/* ======================= updates ======================= */

let updateInfo = null;

function setUpdStatus(msg, kind = '') {
  els.updStatus.textContent = msg;
  els.updStatus.className = `status ${kind}`.trim();
  els.updStatus.hidden = !msg;
}

function showUpdate(u) {
  const ready = !!(u && window.Updater.newer(u.latest, window.Updater.currentVersion()));
  updateInfo = ready ? u : null;
  els.updateBtn.hidden = !ready;
  if (ready) els.updateBtnText.textContent = `Update to ${u.latest}`;
}

async function checkUpdates(manual) {
  if (manual) { els.checkUpdates.disabled = true; els.checkUpdates.textContent = 'Checking…'; }
  try {
    const u = await window.Updater.check();
    await chrome.storage.local.set({ update: u });
    showUpdate(u);
    if (manual && !u.available) toast(`You have the latest version (${u.current})`);
    if (manual && u.available) openUpdateDialog();
  } catch (err) {
    console.warn('Update check failed:', err);
    if (manual) toast(`Could not reach GitHub: ${err.message}`);
  } finally {
    if (manual) { els.checkUpdates.disabled = false; els.checkUpdates.textContent = 'Check for updates'; }
  }
}

function openUpdateDialog() {
  const u = updateInfo;
  if (!u) return;
  els.updTitle.textContent = `Version ${u.latest} is ready`;
  els.updSub.textContent = `You have version ${window.Updater.currentVersion()}. Your runs and settings stay as they are.`;
  els.updNotes.innerHTML = (u.changes || []).map((c) => `<section><h3>What's new in ${esc(c.version)}</h3>
    <ul>${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>`).join('');
  els.updSetup.hidden = true;
  setUpdStatus('');
  els.updNow.disabled = false;
  els.updateDlg.showModal();
}

async function runUpdate() {
  const U = window.Updater;
  els.updNow.disabled = true;
  setUpdStatus('Looking for the updater on this computer…', 'info');
  const helper = await U.helper();
  if (!helper) {
    els.updSetup.hidden = false;
    setUpdStatus('The updater is not set up on this computer yet. It takes one double-click.', 'warn');
    els.updNow.disabled = false;
    return;
  }
  els.updSetup.hidden = true;
  setUpdStatus(helper.mode === 'git' ? 'Getting the update with git pull…' : 'Downloading the update from GitHub…', 'info');
  try {
    const r = await U.install();
    if (!U.newer(r.after, U.currentVersion())) {
      setUpdStatus(`The app folder is already at version ${r.after}. GitHub can take up to 5 minutes to show a new version, so try again shortly.`, 'warn');
      els.updNow.disabled = false;
      return;
    }
    setUpdStatus(`Updated to version ${r.after}. Restarting the app…`, 'ok');
    await new Promise((res) => setTimeout(res, 900));
    await U.restart(U.currentVersion(), r.after);
  } catch (err) {
    setUpdStatus(err.message, 'err');
    els.updNow.disabled = false;
  }
}

els.updateBtn.addEventListener('click', openUpdateDialog);
els.updNow.addEventListener('click', runUpdate);
els.checkUpdates.addEventListener('click', () => checkUpdates(true));

async function initUpdates(params) {
  if (!window.Updater || !inExt()) {
    els.versionText.textContent = 'Opened as a file. Updates and link reading need the Chrome extension.';
    return;
  }
  const cur = window.Updater.currentVersion();
  els.versionText.textContent = `Version ${cur}`;
  els.checkUpdates.hidden = false;
  const from = params.get('updated');
  if (from) toast(`Updated from version ${from} to ${cur}`);
  try { const { update } = await chrome.storage.local.get('update'); showUpdate(update); } catch { /* no stored check yet */ }
  checkUpdates(false);
  setInterval(() => checkUpdates(false), 30 * 60 * 1000);
}

/* ======================= start ======================= */

function renderPresetOptions() {
  els.preset.innerHTML = PRESETS.map((p) => `<option value="${p.key}">${esc(p.crumb)}</option>`).join('');
}

renderPresetOptions();
renderPageButtons();
renderTester();
els.autoMake.checked = !!state.autoMake;
setView('make');
setStep('page');
renderReviewNow();
Promise.all([
  '400 20px "IBM Plex Sans"', '500 20px "IBM Plex Sans"', '600 20px "IBM Plex Sans"', '700 20px "IBM Plex Sans"',
  '600 20px "IBM Plex Sans Condensed"', '400 20px "IBM Plex Mono"', '600 20px "IBM Plex Mono"',
].map((f) => document.fonts.load(f))).catch(() => {}).then(renderReviewNow);

const startParams = new URLSearchParams(location.search);
if (startParams.toString()) window.history.replaceState(null, '', location.pathname);
// Opened from the extension icon on a UMS tab: read that page straight away.
const startLink = startParams.get('url');
if (startLink) {
  els.srcUrl.value = startLink;
  readLink(Number(startParams.get('tab')) || undefined);
} else if (window.UmsInfo && !window.UmsInfo.inExtension()) {
  setUrlStatus('Reading a link needs the app to be opened from its Chrome extension. The one-time setup is in README.md in the app folder. You can still start from an upload page below.', 'warn');
}
initUpdates(startParams);

})();
