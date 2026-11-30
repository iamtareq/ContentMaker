// Checks GitHub for a newer version and, when the updater helper is installed on this PC, pulls it in.
// Loaded by the app page and by background.js (importScripts), so it must not touch the DOM.
(() => {
'use strict';

const REPO = 'iamtareq/ContentMaker';
const BRANCH = 'main';
const HOST = 'com.iamtareq.contentmaker';
const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;

const inExtension = () => !!(globalThis.chrome && chrome.runtime && chrome.runtime.id);
const currentVersion = () => (inExtension() ? chrome.runtime.getManifest().version : '');

const parts = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
// true when version a is later than version b
function newer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

// CHANGELOG.md sections start with "## 2.0.1 · 2026-12-02" and list changes as "- ..." lines.
function notesSince(md, from) {
  const out = [];
  let cur = null;
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^##\s+v?(\d+(?:\.\d+)*)/);
    if (h) {
      cur = newer(h[1], from) ? { version: h[1], notes: [] } : null;
      if (cur) out.push(cur);
      continue;
    }
    const b = line.match(/^\s*[-*]\s+(.*)/);
    if (cur && b) cur.notes.push(b[1].trim());
  }
  return out;
}

async function getText(name) {
  const res = await fetch(`${RAW}${name}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${name}`);
  return res.text();
}

async function check() {
  const current = currentVersion();
  const latest = JSON.parse(await getText('manifest.json')).version;
  const available = newer(latest, current);
  let changes = [];
  if (available) {
    try { changes = notesSince(await getText('CHANGELOG.md'), current); } catch { /* the notes are optional */ }
  }
  return { current, latest, available, changes, checkedAt: Date.now() };
}

function sendNative(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(HOST, msg, (reply) => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message));
      else resolve(reply);
    });
  });
}

// The helper's answer ({ok, mode, version, dir}), or null when it is not set up on this PC.
async function helper() {
  try {
    const reply = await sendNative({ action: 'ping' });
    return reply && reply.ok ? reply : null;
  } catch (err) {
    console.warn('Updater helper not reachable:', err.message);
    return null;
  }
}

// Asks the helper to pull the latest files into the extension folder. Resolves with {mode, before, after, log}.
async function install() {
  let reply;
  try { reply = await sendNative({ action: 'update' }); } catch (err) {
    throw new Error(`The updater stopped before it answered (${err.message}).`);
  }
  if (!reply || !reply.ok) throw new Error((reply && reply.error) || 'The updater did not answer.');
  return reply;
}

// Reloads the extension so Chrome runs the new files; background.js opens the app again.
async function restart(from, to) {
  await chrome.storage.local.set({ reopenAfterUpdate: { from, to, at: Date.now() } });
  chrome.runtime.reload();
}

globalThis.Updater = {
  REPO, BRANCH, HOST, repoUrl: `https://github.com/${REPO}`,
  inExtension, currentVersion, newer, notesSince, check, helper, install, restart,
};
})();
