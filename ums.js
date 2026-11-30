// Reads lecture, routine and content details from a UMS page link, using the browser's own UMS login.
// Works when the app is opened from its Chrome extension (host permission for *.osl.team).
(() => {
'use strict';

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
const isPlaceholder = (v) => !v || /^select\b/i.test(v) || /^[-—]+$/.test(v) || /^(data not found|no data)$/i.test(v);
const inExtension = () => !!(window.chrome && chrome.runtime && chrome.runtime.id && chrome.scripting);

class LoginNeeded extends Error {}

/* ---------- reading pages ---------- */

// Scripts and inline handlers are dropped first: the extension's CSP would log a warning for each one while parsing.
const parse = (html) => new DOMParser().parseFromString(
  html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ''),
  'text/html');
const looksLikeLogin = (finalUrl, doc) =>
  /\/Account\/Log(in|On)\b/i.test(finalUrl) || !!doc.querySelector('form[action*="/Account/Login" i] input[type="password"]');

async function fetchDirect(url) {
  const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
  const doc = parse(await res.text());
  if (looksLikeLogin(res.url, doc)) throw new LoginNeeded();
  if (!res.ok) throw new Error(`UMS answered ${res.status} for ${new URL(url).pathname}`);
  return doc;
}

async function openTabsOf(origin) {
  const tabs = await chrome.tabs.query({ url: `${origin}/*` });
  return tabs.filter((t) => t.url && !/\/Account\/Log(in|On)\b/i.test(t.url));
}

// Same request, made from inside an open UMS tab, for browsers that keep the login cookie from the extension.
async function fetchViaTab(url) {
  const [tab] = await openTabsOf(new URL(url).origin);
  if (!tab) throw new LoginNeeded();
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: async (u) => {
      const r = await fetch(u, { credentials: 'include', cache: 'no-store' });
      return { url: r.url, status: r.status, html: await r.text() };
    },
    args: [url],
  });
  const doc = parse(result.html);
  if (looksLikeLogin(result.url, doc)) throw new LoginNeeded();
  if (result.status >= 400) throw new Error(`UMS answered ${result.status} for ${new URL(url).pathname}`);
  return doc;
}

const addressKey = (x) => `${x.origin}${x.pathname}`.toLowerCase().replace(/\/+$/, '') + x.search;

// `live` is the open tab's own copy of the linked page; every other page is loaded.
function makeGetter(base, live) {
  let viaTab = false;
  return async (path) => {
    const url = new URL(path, base).href;
    if (live && addressKey(new URL(url)) === addressKey(new URL(live.url))) return live.doc;
    if (!viaTab) {
      try { return await fetchDirect(url); } catch (err) {
        if (!(err instanceof LoginNeeded) && !(err instanceof TypeError)) throw err;
        viaTab = true;
      }
    }
    return fetchViaTab(url);
  };
}

// Runs inside the UMS tab. Returns the page as HTML with what the user has typed or picked written into the
// markup, so a form filled in by hand reads the same as a saved one. Must stay self-contained (no outer names).
function snapshotPage() {
  const live = [...document.querySelectorAll('input, select, textarea')];
  const copy = document.documentElement.cloneNode(true);
  const twins = [...copy.querySelectorAll('input, select, textarea')];
  live.forEach((el, i) => {
    const t = twins[i];
    if (!t || el.type === 'password') return;
    if (el.tagName === 'SELECT') {
      [...el.options].forEach((o, j) => { if (t.options[j]) t.options[j].toggleAttribute('selected', o.selected); });
    } else if (el.tagName === 'TEXTAREA') {
      t.textContent = el.value;
    } else if (el.type === 'checkbox' || el.type === 'radio') {
      t.toggleAttribute('checked', el.checked);
    } else if (el.type !== 'file') {
      t.setAttribute('value', el.value);
    }
  });
  return { url: location.href, html: `<!doctype html>${copy.outerHTML}` };
}

// The open tab showing this exact link: the one the icon was clicked on, else the most recently used.
async function findLiveTab(u, tabId) {
  const want = addressKey(u);
  const same = (await openTabsOf(u.origin)).filter((t) => {
    try { return addressKey(new URL(t.url)) === want; } catch { return false; }
  });
  return same.find((t) => t.id === tabId) || same.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
}

async function readLiveTab(u, tabId) {
  try {
    const tab = await findLiveTab(u, tabId);
    if (!tab) return null;
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: snapshotPage });
    const doc = parse(result.html);
    return looksLikeLogin(result.url, doc) ? null : { url: result.url, doc };
  } catch (err) {
    console.warn('Could not read the open UMS tab; loading the page instead.', err);
    return null;
  }
}

/* ---------- picking details out of a page ---------- */

const mainOf = (doc) => doc.querySelector('#main-body-content') || doc.querySelector('#bodyContent') || doc.body;

// Header lines such as "UDVASH Academic & Admission Care / ... / Regular Offline Class Physics - 01".
function headerLines(doc) {
  return [...mainOf(doc).querySelectorAll('.card-body .text-center h4, .card-body > h4')]
    .filter((h) => !h.closest('.modal') && !h.classList.contains('card-title'))
    .map((h) => clean(h.textContent)).filter(Boolean);
}

// Two-cell rows: "Course :" | "Engineering Full Course 2026 [Offline]".
function keyValueRows(doc) {
  const out = {};
  for (const tr of mainOf(doc).querySelectorAll('tr')) {
    if (tr.closest('.modal') || tr.children.length !== 2) continue;
    const k = clean(tr.children[0].textContent).replace(/\s*:\s*$/, '');
    const v = clean(tr.children[1].textContent);
    if (k && k.length <= 40 && !isPlaceholder(v) && !(k in out)) out[k] = v;
  }
  return out;
}

// First data row of the table whose header includes `header`, as {header: cell}.
function tableRow(doc, header) {
  for (const t of mainOf(doc).querySelectorAll('table')) {
    if (t.closest('.modal')) continue;
    const head = [...t.querySelectorAll('thead th')].map((th) => clean(th.textContent));
    if (!head.includes(header)) continue;
    const row = t.querySelector('tbody tr');
    if (!row || row.children.length < head.length) continue;
    const cells = [...row.children].map((td) => clean(td.textContent));
    return Object.fromEntries(head.map((h, i) => [h, cells[i]]).filter(([h, v]) => h && !isPlaceholder(v)));
  }
  return {};
}

// <label>Date</label> next to an input or select in the same row.
function labelledValues(doc) {
  const out = {};
  for (const label of mainOf(doc).querySelectorAll('label')) {
    if (label.closest('.modal')) continue;
    const row = label.closest('.row, .form-group, tr') || label.parentElement;
    const ctl = row && row.querySelector('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="file"]), select, textarea');
    if (!ctl) continue;
    const v = clean(ctl.tagName === 'SELECT' ? (ctl.selectedOptions[0] ? ctl.selectedOptions[0].text : '') : ctl.value);
    const k = clean(label.textContent).replace(/\s*:\s*$/, '');
    if (k && !isPlaceholder(v) && !(k in out)) out[k] = v;
  }
  return out;
}

// Upload areas named on the page, such as "Video", "Notes" or "Teachers Content", in page order.
function uploadSections(doc) {
  const out = [];
  for (const h of mainOf(doc).querySelectorAll('h5, h6')) {
    if (h.closest('.modal')) continue;
    const name = clean(h.textContent);
    if (!name || name.length > 40) continue;
    const kind = /video/i.test(name) ? 'video'
      : /image|thumbnail|photo|banner/i.test(name) ? 'image'
      : /note|content|file|pdf|material|document|sheet|solution/i.test(name) ? 'pdf' : '';
    if (kind && !out.some((s) => s.name === name)) out.push({ kind, name });
  }
  return out;
}

// "UMS DEV - Lecture File Upload [16:31:26] - Tareq Hasan" -> "Lecture File Upload"
function pageName(doc) {
  return clean(doc.title).replace(/^UMS[^-]*-\s*/i, '').replace(/\s*\[\d{1,2}:\d{2}(:\d{2})?\].*$/, '').trim();
}

/* ---------- one recipe per upload page ---------- */

const idParam = (u, ...names) => {
  for (const n of names) for (const [k, v] of u.searchParams) if (k.toLowerCase() === n.toLowerCase() && v) return v;
  return '';
};

const RECIPES = [
  {
    preset: 'individual-lecture',
    path: '/administration/lecture/individuallecturefileupload',
    async read(u, get) {
      const id = idParam(u, 'lectureId', 'id');
      const lines = headerLines(await get(u.href));
      const fields = [['Lecture ID', id]];
      let title = lines[lines.length - 1] || '';
      let details = {};
      try { details = keyValueRows(await get(`/Administration/Lecture/IndividualLectureDetails?id=${encodeURIComponent(id)}`)); } catch { /* fall back to the header lines */ }
      if (Object.keys(details).length) {
        for (const k of ['Organization', 'Program', 'Session', 'Course', 'Subject']) if (details[k]) fields.push([k, details[k]]);
        if (details['Lecture Name']) title = details['Lecture Name'];
      } else {
        ['Organization', 'Program', 'Course'].forEach((k, i) => { if (i < lines.length - 1) fields.push([k, lines[i]]); });
      }
      return { title: title || `Lecture ${id}`, fields };
    },
  },
  {
    preset: 'class-routine',
    path: '/administration/classroutine/classroutinefileupload',
    async read(u, get) {
      const id = idParam(u, 'Id');
      const page = await get(u.href);
      const vals = labelledValues(page);
      const room = tableRow(page, 'Teacher');
      const fields = [['Routine ID', id]];
      let title = '';
      try {
        const view = tableRow(await get(`/Administration/ClassRoutine/ViewClassRoutineWithRoomInfo?Id=${encodeURIComponent(id)}`), 'Course');
        if (view['Program-Session']) fields.push(['Program-Session', view['Program-Session']]);
        if (view.Course) fields.push(['Course', view.Course]);
        title = view.Lecture || '';
      } catch { /* the view page only adds course and lecture name */ }
      if (vals.Date) fields.push(['Class Date', vals.Date]);
      if (vals['Lecture Start']) fields.push(['Time', vals['Lecture End'] ? `${vals['Lecture Start']} – ${vals['Lecture End']}` : vals['Lecture Start']]);
      if (vals['Lecture Type']) fields.push(['Lecture Type', vals['Lecture Type']]);
      if (room.Teacher) fields.push(['Teacher', room.Teacher]);
      if (room['Class Type']) fields.push(['Class Type', room['Class Type']]);
      return { title: title || `Class routine ${id}`, fields };
    },
  },
  {
    preset: 'manage-content',
    path: '/administration/mastercontentupload/contentupload',
    async read(u, get) {
      const id = idParam(u, 'Id');
      const lines = headerLines(await get(u.href));
      const fields = [['Content ID', id]];
      if (lines.length >= 3) {
        // Course type, course, [subject], [chapter], [course type again], content name
        const middle = lines.slice(2, -1).filter((l) => l !== lines[0]);
        const chapter = middle.find((l) => /^chapter\b/i.test(l));
        const subject = middle.find((l) => l !== chapter);
        fields.push(['Course Type', lines[0]], ['Course', lines[1]]);
        if (subject) fields.push(['Subject', subject]);
        if (chapter) fields.push(['Chapter', chapter]);
      } else {
        lines.slice(0, -1).forEach((l, i) => fields.push([`Info ${i + 1}`, l]));
      }
      return { title: lines[lines.length - 1] || `Content ${id}`, fields };
    },
  },
  {
    preset: 'coursewise',
    path: '/administration/mastercontentupload/coursewisecontentfileupload',
    read: (u, get) => readCreatePage(u, get, false),
  },
  {
    preset: 'subjectwise',
    path: '/administration/mastercontentupload/subjectwisecontentfileupload',
    read: (u, get) => readCreatePage(u, get, true),
  },
];

// Create pages start empty, so their details are whatever the user has filled in on the open tab.
async function readCreatePage(u, get, withSubject) {
  const vals = labelledValues(await get(u.href));
  const fields = [];
  for (const k of withSubject ? ['Course Type', 'Course', 'Subject'] : ['Course Type', 'Course']) {
    if (vals[k]) fields.push([k, vals[k]]);
  }
  const nameEn = vals['Content Name En'] || '';
  const nameBn = vals['Content Name Bn'] || '';
  if (nameBn && nameBn !== nameEn) fields.push(['Content Name Bn', nameBn]);
  const notes = [];
  if (!fields.length && !nameEn && !nameBn) {
    notes.push(`This page creates new content, so its details come from the form. Fill in Course Type, Course${withSubject ? ', Subject' : ''} and Content Name on the UMS tab, keep it open, then press Get info again.`);
  }
  return { title: nameEn || nameBn || `${withSubject ? 'Subjectwise' : 'Coursewise'} content upload test`, fields, notes };
}

async function readGeneric(u, get) {
  const doc = await get(u.href);
  const fields = [];
  for (const [k, v] of u.searchParams) {
    if (/id$/i.test(k) && v) fields.push([`${clean(k.replace(/id$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2')) || 'Page'} ID`.replace(/^\w/, (c) => c.toUpperCase()), v]);
  }
  const lines = headerLines(doc);
  const rows = keyValueRows(doc);
  const nameKey = Object.keys(rows).find((k) => /^(lecture|content|class)?\s*(name|title)$/i.test(k));
  Object.entries(rows).filter(([k]) => k !== nameKey).slice(0, 8).forEach((kv) => fields.push(kv));
  Object.entries(labelledValues(doc)).slice(0, 8).forEach((kv) => fields.push(kv));
  lines.slice(0, -1).forEach((l, i) => fields.push([`Info ${i + 1}`, l]));
  const title = (nameKey && rows[nameKey]) || lines[lines.length - 1] || pageName(doc) || u.pathname;
  return { title, fields: fields.slice(0, 12), crumb: pageName(doc) };
}

function dedupe(fields) {
  const seen = new Set();
  return fields.filter(([k, v]) => {
    const key = k.toLowerCase();
    if (!v || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Shared by the extension and the tests: `get(pathOrUrl)` returns a parsed Document.
async function readWith(u, get, source = 'page load') {
  const recipe = RECIPES.find((r) => u.pathname.toLowerCase().replace(/\/+$/, '') === r.path);
  const cache = new Map();
  const once = (p) => {
    const k = new URL(p, u.href).href;
    if (!cache.has(k)) cache.set(k, get(p));
    return cache.get(k);
  };
  const out = recipe ? await recipe.read(u, once) : await readGeneric(u, once);
  let sections = [];
  try { sections = uploadSections(await once(u.href)); } catch { /* the checklist falls back to the page's known sections */ }
  return {
    sections,
    preset: recipe ? recipe.preset : 'custom',
    crumb: out.crumb || '',
    title: clean(out.title),
    fields: dedupe(out.fields.map(([k, v]) => [clean(k), clean(v)])).map(([label, value]) => ({ label, value })),
    notes: out.notes || [],
    host: u.host,
    path: u.pathname + u.search,
    source,
  };
}

// `tabId`: the tab the extension icon was clicked on, if any.
async function getInfo(link, { tabId } = {}) {
  let u;
  try { u = new URL(String(link).trim()); } catch {
    throw new Error('That is not a full link. Copy the address from the UMS tab; it starts with https://');
  }
  if (!/(^|\.)osl\.team$/i.test(u.hostname)) throw new Error('The app can read osl.team pages only.');
  if (!inExtension()) {
    throw new Error('Reading a link works only when the app is opened from its Chrome extension. See README.md in the app folder for the one-time setup.');
  }
  try {
    const live = await readLiveTab(u, tabId);
    return await readWith(u, makeGetter(u.origin, live), live ? 'open tab' : 'page load');
  } catch (err) {
    if (err instanceof LoginNeeded) throw new Error(`UMS asked for a login. Log in to ${u.host} in this Chrome, keep that tab open, then try again.`);
    throw err;
  }
}

window.UmsInfo = { getInfo, readWith, parse, snapshotPage, inExtension };
})();
