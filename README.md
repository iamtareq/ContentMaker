# UMS Upload Content Maker

A Chrome extension that makes test files (MP4 video, PDF notes, PNG/JPG/WebP images) for UMS upload pages. Every file shows the lecture's own details and a Run ID, so anyone can tell later what an uploaded file was made for.

## Install (once per computer)

1. Get the app folder. Keep it somewhere it can stay, for example `C:\Tools\ContentMaker`.
   - **With git:** `git clone https://github.com/iamtareq/ContentMaker.git C:\Tools\ContentMaker`
   - **Without git:** on the GitHub page click **Code › Download ZIP**, then extract it.
2. Open `chrome://extensions` in the Chrome where you are logged in to UMS. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the app folder.
4. Pin **UMS Upload Content Maker** from the puzzle-piece menu so its icon stays in the toolbar.
5. In the app folder, double-click **Install-Updater.cmd**. This lets the app's Update button update the folder. It needs no admin rights.

The extension ID is `hcibfebbcdidonfchhknipmemecpioii` on every computer. It comes from the `key` in `manifest.json`, and the updater only answers that ID, so keep the key.

## Use

1. **Paste a UMS link** (or click the toolbar icon on a UMS upload page). The app reads the lecture or content details with your UMS login. Forms you have filled in on an open UMS tab are read as they are.
2. **Review** what was read. Pick the files: video, PDF notes, images. Each row has its settings and a note about what the page takes, for example the 3 PDF inputs on Manage Individual Lecture. Click a preview to see it full size. **Edit details** changes the name or any field.
3. **Files:** **Download all**, then **Open upload page** and follow the checklist of which file goes in which input. After uploading, open a file from UMS and check its Run ID.

**Find a run** looks up a Run ID printed on an uploaded file and shows what it was made for. **Use again** makes the same files again with a new Run ID.

With **Make files right away** on, step 2 is skipped when the page is read without problems.

Click your name in the top bar to set it. It goes on every file as Tester.

What each page gives:

| Upload page | Details read |
|---|---|
| Lecture Plan › Manage Individual Lecture (`IndividualLectureFileUpload?lectureId=`) | Lecture ID, Organization, Program, Session, Course, Subject, lecture name |
| Routine › Manage Class Routine (`ClassRoutineFileUpload?Id=`) | Routine ID, Program-Session, Course, lecture name, date, time, lecture type, teacher, class type |
| Customized Content › Manage Content (`ContentUpload?Id=`) | Content ID, Course Type, Course, Subject, Chapter, content name |
| Coursewise / Subjectwise Content Upload | What you filled in on the open UMS tab: Course Type, Course, Subject, Content Name |
| Any other osl.team page | IDs in the link, header lines, label/value pairs and the page's upload sections |

You must be logged in to that UMS site in the same Chrome. If the app says UMS asked for a login, log in, keep that tab open and try again.

## Updates

When a newer version is on GitHub, the toolbar icon shows **NEW** and the app shows **Update to x.y.z** in the top bar. Click it, read what's new, then click **Update now**. The app gets the new files and restarts itself. Your runs and settings stay.

- In a git clone the update is a `git pull`. In a ZIP folder it downloads the latest ZIP from GitHub and copies it over the folder.
- The app checks every 3 hours, and when you click **Check for updates** at the bottom of the page.
- If **Update now** says the updater is not set up, run **Install-Updater.cmd** once.
- Without the updater: double-click **Update.cmd**, then press the reload arrow on the extension's card in `chrome://extensions`.
- To remove the updater: **Uninstall-Updater.cmd**.

## Sharing runs with the team

Runs are saved in the browser that made them. On **Find a run**, **Export CSV** saves them; a teammate's **Import CSV** adds them to your list (runs already there are skipped). Then the Tester filter shows who made what.

## Publishing an update (maintainer)

1. Make the change and test it (reload the extension in `chrome://extensions`).
2. Raise `"version"` in `manifest.json`, for example `2.0.0` → `2.0.1`. The team only gets an update when this number goes up.
3. Add a section at the top of `CHANGELOG.md`:
   ```
   ## 2.0.1 · 2026-12-02
   - One line per change, written for the team
   ```
   These lines are shown in the app's update dialog.
4. Commit and push to `main`. GitHub can take up to 5 minutes to serve the new version.

## Files

| Path | What it is |
|---|---|
| `index.html`, `app.css`, `app.js` | The app: steps, previews, file making, Find a run |
| `ums.js` | Reads details from UMS pages |
| `updater.js`, `background.js` | Update check, toolbar badge, restart after an update |
| `updater/` | The helper Chrome starts for **Update now** (PowerShell), and its installer |
| `Install-Updater.cmd`, `Uninstall-Updater.cmd`, `Update.cmd` | Double-click helpers for Windows |
| `vendor/` | jsPDF 4.2.1 and Mediabunny 1.65.0 |

Opening `index.html` directly as a file still works for typing details by hand, but reading links and updates need the extension.
