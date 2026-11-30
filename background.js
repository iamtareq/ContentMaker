importScripts('updater.js');

const APP = chrome.runtime.getURL('index.html');
const DEFAULT_TITLE = 'Make upload test files for this UMS page';
const CHECK_EVERY_MIN = 180;

// Clicking the toolbar icon opens the app. From a UMS tab, the app gets that page's link and reads it at once.
chrome.action.onClicked.addListener((tab) => {
  const fromUms = tab && tab.url && /^https:\/\/([a-z0-9-]+\.)*osl\.team\//i.test(tab.url);
  chrome.tabs.create({
    url: fromUms ? `${APP}?url=${encodeURIComponent(tab.url)}&tab=${tab.id}` : APP,
    index: tab ? tab.index + 1 : undefined,
  });
});

/* ---------- updates ---------- */

// "NEW" on the toolbar icon while a newer version is on GitHub.
function showBadge(u) {
  const ready = !!(u && Updater.newer(u.latest, Updater.currentVersion()));
  chrome.action.setBadgeText({ text: ready ? 'NEW' : '' });
  chrome.action.setTitle({ title: ready ? `Update ready: version ${u.latest}. Open the app and click Update.` : DEFAULT_TITLE });
  if (ready) {
    chrome.action.setBadgeBackgroundColor({ color: '#F2B636' });
    if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ color: '#3A2A00' });
  }
}

async function checkForUpdate() {
  try {
    const u = await Updater.check();
    await chrome.storage.local.set({ update: u });
  } catch (err) {
    console.warn('Update check failed:', err.message);
  }
}

async function ensureAlarm() {
  if (!(await chrome.alarms.get('update-check'))) chrome.alarms.create('update-check', { periodInMinutes: CHECK_EVERY_MIN });
}

chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); checkForUpdate(); });
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); checkForUpdate(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'update-check') checkForUpdate(); });
// The app checks too; either way the badge follows the stored result.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.update) showBadge(changes.update.newValue);
});
chrome.storage.local.get('update').then(({ update }) => showBadge(update));

// After an update the extension reloads. Open the app again, in its old tab if Chrome kept it.
chrome.storage.local.get('reopenAfterUpdate').then(async ({ reopenAfterUpdate: r }) => {
  if (!r) return;
  await chrome.storage.local.remove('reopenAfterUpdate');
  if (Date.now() - r.at > 5 * 60 * 1000) return;
  const url = `${APP}?updated=${encodeURIComponent(r.from)}`;
  const old = (await chrome.tabs.query({})).find((t) => t.url && t.url.startsWith(APP));
  if (old) chrome.tabs.update(old.id, { url, active: true });
  else chrome.tabs.create({ url });
});
