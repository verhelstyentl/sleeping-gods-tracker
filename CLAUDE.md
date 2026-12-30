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
  - the page shell, with the campaign menu (`#campaignBar`) on the right of the tab bar;
  - five `<dialog>`s: location, keyword, campaign, editor login and unsaved changes (`#draftDialog`).

  Its Content-Security-Policy allows:
  - scripts only from `app.js` (no inline `<script>` or `on…=` handlers);
  - inline styles and Google Fonts;
  - network requests only to the site itself and `https://api.github.com`.

  Update the CSP if you add an external script or service.
- **`app.js`** holds everything else, in this order:
  1. config and state;
  2. `migrate()`;
  3. derived state (the selected campaign, status, wanted keywords, totems, search);
  4. rendering helpers;
  5. the four views (Overview, Locations, Keywords, Totems);
  6. `render()`;
  7. mutations (`commit()`);
  8. the location, keyword and campaign dialogs;
  9. loading and saving through the GitHub API;
  10. event wiring.

Patterns to follow:
- **Views:** each view is a function that returns a template string, and `render()` rebuilds `#view`. Pass every piece of user data through `esc()`.
- **Events** are delegated:
  - `data-action="x"` calls `actions.x(el)`.
  - `data-input` handles typing. The search box re-renders only `#locList`, so it keeps focus.
  - Forms go through the single `submit` listener, which picks the form by its `id` or `data-form`.
- **View state:** `ui = { q, status, sort, campaign }` holds the search text, status filter, sort and the campaign picked in the menu (`''` means the newest). It isn't saved, so the page always opens on the newest campaign. Picking a campaign clears the search.
  - The default sort is `visited`, most recent visit first.
  - Visited, Number and Status are buttons. Added, Modified and Atlas sit in the "More…" select.
- **Messages:** `toast()` shows them, also above an open dialog: the toast is a popover that is opened again for each message.
- **Modes:**
  - `view`: anyone.
  - `github`: editor login with a token.
  - `local`: edit, then download `data.json`.

### Data model (`data.json`, version 5)

```js
{ version: 5, updatedAt: ISO,
  campaigns: [{ id: 'k3j9x0aa', number: 2, players: ['…'], mode: 'normal', defeats: 0, started: ISO,
                ended: ISO, ending: '4', score: 87, readonly: false,   // ended, ending and score are '' until it ends
                keywords: [ … ], locations: [ … ] }] }   // one entry per campaign, oldest first

// Inside each campaign:
{ keywords: [{ name: 'FALCON', quest: '6', done: true, gainedAt: '34', note: '' }],
  locations: [{ id: 'pmc8m46k', number: '34', name: '', atlasPage: '2',
    options: [{ keywords: ['RAID'], done: true, note: '' }],  // keywords: [] is the "none" option
    adventures: [{ card: '30', name: "Ratolde's Spear" }],     // no done flag, by request
    notes: 'Port: Zikura Trading Post', dungeonDone: false,
    visits: [ISO, …],                                          // sorted, oldest first
    created: ISO, updated: ISO }] }
```

- **Campaigns.** Each campaign is a run of the game from the start, with its own keywords and locations. Everything below applies within one campaign: location numbers and keyword names are unique per campaign, and `gainedAt` points at a location in the same campaign.
  - In code, `camp()` is the campaign on screen and `newest()` the one with the highest `number`. Views and mutations use `camp().keywords` and `camp().locations`, never a campaign by position.
  - `mode` is `normal`, `easy` (from the errata) or `brutal`, or `''` for "not set". `defeats` counts the defeat boxes on the campaign sheet.
  - **Endings.** A campaign is complete once it has an `ending` (`'1'`…`'13'`, `ENDINGS`); `ended` is when it was ended in the dialog. "End campaign" needs an ending picked; choosing "Not ended" reopens it and clears both. Campaign #1 ended at ending #4 (owner), with `ended` set to its last visit (location 30).
  - `score` is the total the owner types in from the journey log: a whole number (defeats can make it negative), or `''` when not filled in. It belongs to the ending: `migrate()` drops it without one, and reopening clears it. The overview shows it as the gold Points tile. It isn't calculated, because it also counts quest cards, level cards, coins and artifacts, which aren't tracked.
  - **Read-only** (`readonly`) is allowed only on a complete campaign (`migrate()` clears it otherwise). `canEdit()` is `editing()` minus read-only: views use `canEdit()` for ticks, Edit, Log visit, + Location, the add-keyword form and "We got it". The campaign bar and the save chrome use `editing()`, so the pencil still works on a read-only campaign.
  - The menu shows `Campaign #2 18/12/2026 —`: the start date (`started`), then `ended`, or the last visit for an older campaign without an ending (`campEnd`). Days use `fmtDay` (dd/mm/yyyy).
  - A campaign can be deleted only while it has no locations, and never the last one (`canDeleteCamp`).
- **Totems.** Every totem is an adventure card, so the card number identifies it; names are never matched (owner's choice). `TOTEMS` in `app.js` is the game's achievement sheet: name, expansion, card number and `gone`, the reason a totem can't be earned.
  - `earnedTotems(c)` works them out from the campaign's `adventures` on every render. Don't store them.
  - Five totems can't be earned (owner, 26 Dec 2026): Cursed Ruby, Lava Sword, Stone of Spirits and Stone of Teeth were never printed, so they have no number, and Stone of Music (card 41) is printed but unobtainable. The tab gives the reason instead of a tick box and counts out of the other 70.
  - `achieved(n)` counts the different totems and endings of campaigns up to #n. `UNLOCKS` lists the quest cards that count unlocks. They're usable from the start of the next campaign, so the tab compares with `achieved(number - 1)`.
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
- `score` came after v5, also without a bump; it defaults to `''`. For a day campaigns also had `totems`, for totems ticked by hand; it was never used, and `migrate()` drops it.
- v5 added campaigns. `migrate()` wraps older data into one campaign (#1, mode not set, started at its first visit).
  - On 21 Dec 2026 the owner's data was split by hand. Campaign #1 runs from 13/11/2026 to location 30 on 18/12/2026; campaign #2 starts with location 2 on 18/12/2026, together with the keywords gained at its locations.
  - `offerDraft()` drops a draft older than v5, because restoring it would merge the campaigns again.

### Saving

- **`commit(message)`** marks the data dirty, keeps a draft in `localStorage` (`sgt-draft`) and re-renders.
  - With a message and an editor login, it also saves straight away and uses the message as the commit message.
  - Actions that save this way: adding, editing or deleting a campaign, location or keyword, and "Log visit".
- **Ticks** (options, quests, dungeon) call `commit()` without a message, so they wait for the **Save** button, which commits as `Update campaign tracker`.
  - Ticking a location's option or dungeon also sets the location's `updated` (`touch()`).
- **`save()`** sends one PUT at a time; a save requested meanwhile is queued.
  - `commit()` counts changes in `edits`. A save clears `dirty` and the draft only if nothing changed while it was running.
  - A 409 means `data.json` changed on GitHub since the page loaded. The page then asks the editor to log out and back in.
- **`load()`** fetches `atlas.json` and `data.json` together, because the atlas must be loaded before `migrate()` adds map notes.
  - A file that fails to load goes in `missing`, and `render()` says so above every view. Local editing needs `loaded`.
  - It then reconnects if a token is stored (`sgt-token`, `sgt-repo`).
  - Connecting re-reads the data through the API and calls `offerDraft()` if a draft is left over.
- **Drafts** hold the data plus the version they were based on: `sha` (from the API) and `from` (its `updatedAt`, for local editing). `sent` is the `updatedAt` of the last save sent, so our own save isn't taken for someone else's when its answer got lost.
  - `#draftDialog` asks to restore or discard, and warns if that version is no longer the saved one. It can't be dismissed, because the next change would overwrite the draft.
  - Don't use `confirm()` for this: Chrome answers it with "no" by itself in a background tab.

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

### Totem data (`TOTEMS` in `app.js`)

- **Names and expansions** are copied from the owner's photo of the achievement sheet, in its order (three columns of 25), with its spelling.
- **Card numbers** come from `ADV_CARD_DATA` in `app.js` of https://github.com/Tziera/SleepingGods. All 17 cards the owner had logged by 25 Dec 2026 matched it. It has a card for every number from 1 to 147 (base game 1–90, Tides of Ruin 91–135, Dungeons 136–147), and none of them is one of the four unprinted totems.
- **Rules** (all totems are adventure cards; when unlocks count) come from https://sleeping-gods.rulepop.com/. They match the owner's sheet: campaign #2 started with 6 totems and endings, so only the "4" box was ticked.

### Styling

- **Colours** are tokens with dark-mode values, such as `--ready`, `--locked`, `--cleared`, `--have-bg`, `--adv-*`, `--totem-*`, `--end-*` and `--dgn-*`. Use the tokens, not literal colours.
- **Reusable pieces:**
  - `.seg`: segmented buttons.
  - `.toolbar.fill`: every row of the Locations toolbar spans the width of the card grid.
  - `.kw.have`, `.kw.miss`, `.kw.none`: keyword chips.
  - `.tick`: the tick boxes.
  - `.locref`: a button that jumps to a location.
  - `.status`: the status badge.
  - `.dgn`: red dungeon accents, also used for the dungeon section of the location dialog.
  - `.adv`: adventure card chips, yellow. `.adv.totem` is a totem's card: purple in light mode and indigo in dark mode (owner's choice). `advChip()` picks it by card number.
  - `.ending`: the ending badge, rose in both modes (owner's choice).
- **Breakpoints:** 860px (the overview drops to one column) and 640px (phones). Check layouts at 360, 390, 900 and 1280px.
- **Campaign bar:** in the tab bar, `.tablist` holds the tabs and `.campaign` holds the + button, the pencil and then the menu (the buttons only for the editor). When they don't fit on one row, the campaign bar wraps; on phones it takes the top row at full width.
- **Overview:** `.campline` at the top names the campaign, with an `.ending` badge once it has ended and a `.ro` badge for the editor when it's read-only, then its dates, players, mode and defeats. A gold `.stat.score` tile comes first once the score is filled in. The left column has Ready to visit, then Totems & endings (this campaign's, then a row per earlier campaign with its totems under each other), then Adventure cards. The right column has Open quests, then Keywords we need.
- **Keywords tab:** an aligned table (tick, keyword, card, gained at, used at, note, edit), with completed keywords grouped below. On phones it becomes stacked rows.
- **Totems tab:** `.sheet` lists the 75 totems in three CSS columns (two under 860px, one on phones), read down like the paper sheet. Its ticks only show a state (`mark()`), so they're fainter and can't be clicked. A totem that can't be earned (`.gone`) has no box. The four tabs just fit at 360px, so check that width when a tab changes.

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
c = next(c for c in d['campaigns'] if c['number'] == 2)   # the campaign to change
# … change c['locations'], c['keywords'] …
open('data.json', 'w').write(json.dumps(d, indent=2, ensure_ascii=False) + '\n')  # same bytes as the site's JSON.stringify(data, null, 2) + '\n'
```

1. Set `updatedAt` to now.
2. Give each new location or campaign an 8-character id and every field that `migrate()` produces, in the same order.
3. Leave `version` alone.
4. Open the page locally to check the result.
5. Commit with a message like the site's, for example `Add location 94` or `Set when location 36 was added`, then pull and push.

## Open items (as of 2026-12-21)

- **Offered but not taken up:** debounced autosave for ticks, and remembering the chosen sort in each browser.
- **Campaign backup:** before the split into campaigns (21 Dec 2026), `data.json` was copied to `../sleeping-gods-tracker-backups/data-2026-12-21-before-campaigns.json`, and the local tag `backup-before-campaigns` (not pushed) marks the last v4 commit.
- **Backup branch:** the local branch `backup-before-rewrite`, never pushed, holds the history from before the attribution lines were removed on 20 Nov 2026. Delete it once the owner agrees.
