# Sleeping Gods tracker: notes for Claude Code sessions

This is a campaign tracker for the board game Sleeping Gods, covering the Dungeons expansion and the R-numbered locations.
- **Editing and viewing:** the owner is the only editor; the rest of the group views.
- **Hosting:** a static site on GitHub Pages, with no build step and no backend. The page saves by committing `data.json` through the GitHub contents API.
- **Live site:** https://verhelstyentl.github.io/sleeping-gods-tracker/
- **Repository:** `verhelstyentl/sleeping-gods-tracker`, which is **public**. Pages serves the root of `main`.
- **[`README.md`](README.md)** describes every feature for users. Keep it in step whenever behaviour changes.

## Ground rules

- **`data.json` is the live campaign.** The owner edits it from the site during play, and every save is a commit on `main`, for example `Add location #55`, `Edit keyword CHAINS` or `Update campaign tracker`.
  - Run `git pull --rebase` before you start, and again right before every push.
  - Never overwrite `data.json` from an old local copy. Never rewrite history that touches it.
  - Change campaign data only when the owner asks, and use the recipe under "Editing campaign data by hand".
  - After pushing a change to `data.json`, tell the owner to reload the site before editing. An open page still has the old file's sha, so its next save is refused with a 409.
- **Commits.**
  - Never add a `Co-Authored-By` line or any other Claude attribution. The owner had these removed from the whole history.
  - Write short, imperative messages and commit straight on `main`, one commit per change.
  - Once a change is checked, push it. The owner expects it to go live, then gets a short report.
- **Public repository.**
  - Reference PDFs stay local; `*.pdf` is gitignored.
  - The owner supplied the Scribd guide. Don't scrape Scribd.
- **`atlas.json` facts** come from the map sources or from the owner, never from guesses. See "Atlas data".

## How it works

The app is two files:
- **`index.html`** holds:
  - all the CSS: tokens on `:root`, with dark mode under `prefers-color-scheme`;
  - the page shell;
  - three `<dialog>`s: location, keyword and editor login.

  Its Content-Security-Policy allows:
  - scripts only from `app.js` (no inline `<script>` or `on…=` handlers);
  - inline styles and Google Fonts;
  - network requests only to the site itself and `https://api.github.com`.

  Update the CSP if you add an external script or service.
- **`app.js`** holds everything else, in this order:
  1. config and state;
  2. `migrate()`;
  3. derived state (status, wanted keywords, search);
  4. rendering helpers;
  5. the three views (Overview, Locations, Keywords);
  6. `render()`;
  7. mutations (`commit()`);
  8. the location and keyword dialogs;
  9. loading and saving through the GitHub API;
  10. event wiring.

Patterns to follow:
- **Views:** each view is a function that returns a template string, and `render()` rebuilds `#view`. Pass every piece of user data through `esc()`.
- **Events** are delegated:
  - `data-action="x"` calls `actions.x(el)`.
  - `data-input` handles typing. The search box re-renders only `#locList`, so it keeps focus.
  - Forms go through the single `submit` listener, which picks the form by its `id` or `data-form`.
- **View state:** `ui = { q, status, sort }` holds the search text, status filter and sort. It isn't saved.
  - The default sort is `visited`, most recent visit first.
  - Visited, Number and Status are buttons. Added, Modified and Atlas sit in the "More…" select.
- **Modes:**
  - `view`: anyone.
  - `github`: editor login with a token.
  - `local`: edit, then download `data.json`.

### Data model (`data.json`, version 4)

```js
{ version: 4, updatedAt: ISO,
  keywords: [{ name: 'FALCON', quest: '6', done: true, gainedAt: '34', note: '' }],
  locations: [{ id: 'pmc8m46k', number: '34', name: '', atlasPage: '2',
    options: [{ keywords: ['RAID'], done: true, note: '' }],  // keywords: [] is the "none" option
    adventures: [{ card: '30', name: "Ratolde's Spear" }],     // no done flag, by request
    notes: 'Port: Zikura Trading Post', dungeonDone: false,
    visits: [ISO, …],                                          // sorted, oldest first
    created: ISO, updated: ISO }] }
```

- **Quests.** A quest is a keyword plus its quest card number in `quest`, which may be `''`. Quests have no name.
- **Quests gained here.** These are the keywords whose `gainedAt` is the location's number.
- **Completed keywords.** `done` on a keyword means its quest is complete. The keyword still counts as one we have.
- **Location status:**
  - **Ready:** an unticked option needs only keywords we have (or none), or the location's dungeon isn't done.
  - **Needs keyword:** every remaining option needs a keyword we don't have.
  - **Done:** every option is ticked off.
- **Location numbers** are strings, uppercased, without `#`, for example `R20`.
- **Ids** are 8 characters of `[a-z0-9]`. They end up in HTML attributes, so `migrate()` replaces anything else.
- **Times** are UTC ISO strings with milliseconds, for example `2026-11-13T19:30:00.000Z`. The owner plays in Belgium, so convert times they give from Europe/Brussels.
- **Display.** Dates are shown in 24-hour format (`fmtDate`).

**`migrate()` runs on every load, and on restored drafts, and it whitelists fields.** A field it doesn't copy is dropped on the next save. To add a field or change the shape:
1. Add the field to `migrate()` with a default.
2. If old data needs a one-off fix, bump `version` in both `migrate()` and `emptyData()` and gate the fix on the old version, as the v4 map notes are.
3. Keep older shapes loading.

History:
- v1 kept quests on the locations; v2 folded them into keywords.
- v3 added port notes; v4 added the other map notes (188's zoo) once.
- `visits` came later without a version bump; it defaults to `[created]`.

### Saving

- **`commit(message)`** marks the data dirty, keeps a draft in `localStorage` (`sgt-draft`) and re-renders.
  - With a message and an editor login, it also saves straight away and uses the message as the commit message.
  - Actions that save this way: adding, editing or deleting a location or keyword, and "Log visit".
- **Ticks** (options, quests, dungeon) call `commit()` without a message, so they wait for the **Save** button, which commits as `Update campaign tracker`.
  - Ticking a location's option or dungeon also sets the location's `updated` (`touch()`).
- **`save()`** sends one PUT at a time; a save requested meanwhile is queued.
  - A 409 means `data.json` changed on GitHub since the page loaded. The page then asks the editor to log out and back in.
- **`load()`** fetches `atlas.json` and `data.json` together, because the atlas must be loaded before `migrate()` adds map notes.
  - It then reconnects if a token is stored (`sgt-token`, `sgt-repo`).
  - Connecting re-reads the data through the API and offers to restore any leftover draft.

### Atlas data (`atlas.json`)

- **Format:** one line per location, for example `"130": {"page": "2", "name": "Zikura Trading Post", "port": true}`. There are 204 locations, including the R-numbers.
- **Dungeons:** `"dungeon": true` is set on 52, 92, 104, 146, 181 and 217 (Dungeons expansion). These locations get a dungeon section and tick.
- **Ports:** there are 20, marked `port: true`, with names taken from the guide's list. A newly added port gets `Port: <name>` in its notes.
- **Notes:** `"note"` adds another note. Only 188 has one: `Zoo (marketplace)`.
- **Locations not on the map,** such as 56 and 94, have no entry, so their atlas page stays empty.
- **Sources:**
  - the fan-made Sleeping Gods map PDF from BoardGameGeek, which isn't kept anywhere, so ask the owner if it's needed;
  - the "Sleeping Gods Complete Map" guide from Scribd, which is kept untracked in this folder as `549669633-Sleeping-Gods-Complete-Map.pdf`.
- **Confirmed by the owner:**
  - Alzarria is 190.
  - Isle of Souls is R59.
  - 188 is the zoo (marketplace).
- **Corrections:** the guide's "27" is a typo for 207, which the map confirms.
- **Extraction** used PyMuPDF: `get_drawings()` for map cells and icons, and `get_text('words')` for numbers. On Python 3.14, install the latest PyMuPDF in a venv.

### Styling

- **Colours** are tokens with dark-mode values, such as `--ready`, `--locked`, `--cleared`, `--have-bg`, `--adv-*` and `--dgn-*`. Use the tokens, not literal colours.
- **Reusable pieces:**
  - `.seg`: segmented buttons.
  - `.toolbar.fill`: every row of the Locations toolbar spans the width of the card grid.
  - `.kw.have`, `.kw.miss`, `.kw.none`: keyword chips.
  - `.tick`: the tick boxes.
  - `.locref`: a button that jumps to a location.
  - `.status`: the status badge.
  - `.dgn`: red dungeon accents, also used for the dungeon section of the location dialog.
  - `.adv`: adventure card chips.
- **Breakpoints:** 860px (the overview drops to one column) and 640px (phones). Check layouts at 360, 390, 900 and 1280px.
- **Overview:** the left column has Ready to visit, then Adventure cards. The right column has Open quests, then Keywords we need.
- **Keywords tab:** an aligned table (tick, keyword, card, gained at, used at, note, edit), with completed keywords grouped below. On phones it becomes stacked rows.

## Checking a change

The repository has no automated tests. Check changes in headless Chrome with `playwright-core` and the installed Google Chrome:

```sh
python3 -m http.server 8790 &   # from the repo folder; stop it afterwards by its pid
cd <scratchpad> && npm init -y && npm i playwright-core@1.48.2
```

```js
// check.js: node check.js <repo>/data.json
const { chromium } = require('playwright-core');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [], commits = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('dialog', d => d.accept());
  // Editor mode without touching GitHub: a fake token and a fake API that records commits.
  const remote = fs.readFileSync(process.argv[2], 'utf8');
  await p.route('https://api.github.com/**', route => {
    const req = route.request();
    if (req.method() === 'PUT') {
      commits.push(JSON.parse(req.postData()).message);
      return route.fulfill({ json: { content: { sha: 'sha' + commits.length } } });
    }
    if (req.url().includes('/contents/')) return route.fulfill({ json: { sha: 'sha0', content: Buffer.from(remote).toString('base64') } });
    return route.fulfill({ json: {} });
  });
  await p.addInitScript(() => {
    localStorage.setItem('sgt-token', 'test-token');
    localStorage.setItem('sgt-repo', JSON.stringify({ owner: 'o', repo: 'r', branch: 'main' }));
  });
  await p.goto('http://localhost:8790/#locations');
  await p.waitForSelector('[data-action=new-loc]');
  // Interact and measure here, e.g. log a visit, which saves straight away:
  await p.click('.card [data-action=visit]');
  await p.waitForTimeout(300);
  await p.screenshot({ path: 'locations.png' });
  console.log({ errors, commits });   // expect { errors: [], commits: ['Visit location #…'] }
  await b.close();
})();
```

To check the read-only view, leave out the route and the init script. Never point a test at the real GitHub API.

Once a change is pushed, GitHub Pages updates within a minute or two. Confirm that it's live with:

```sh
for i in $(seq 1 20); do curl -s "https://verhelstyentl.github.io/sleeping-gods-tracker/app.js?t=$(date +%s)" | grep -q '<a string from the change>' && { echo live; break; }; sleep 15; done
```

Then tell the owner to do a hard reload (Cmd+Shift+R).

## Editing campaign data by hand

Do this only when the owner asks, and only after `git pull --rebase`:

```python
import json
d = json.load(open('data.json'))
# … change d …
open('data.json', 'w').write(json.dumps(d, indent=2, ensure_ascii=False) + '\n')  # same bytes as the site's JSON.stringify(data, null, 2) + '\n'
```

1. Set `updatedAt` to now.
2. Give each new location an 8-character id and every field that `migrate()` produces.
3. Leave `version` alone.
4. Open the page locally to check the result.
5. Commit with a message like the site's, for example `Add location 94` or `Set when location 36 was added`, then pull and push.

## Open items (as of 2026-12-21)

- **Offered but not taken up:** debounced autosave for ticks, and remembering the chosen sort in each browser.
- **Backup branch:** the local branch `backup-before-rewrite`, never pushed, holds the history from before the attribution lines were removed on 20 Nov 2026. Delete it once the owner agrees.
