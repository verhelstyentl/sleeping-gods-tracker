'use strict';

// Repo settings for saving. On <owner>.github.io/<repo>/ owner and repo are detected automatically.
const CONFIG = { owner: '', repo: '', branch: 'main', path: 'data.json', atlas: 'atlas.json' };

const LS = { token: 'sgt-token', repo: 'sgt-repo', draft: 'sgt-draft' };
const TABS = ['overview', 'locations', 'keywords', 'totems'];
const STATUS = { ready: 'Ready', locked: 'Needs keyword', cleared: 'Done' };
const STATUS_ORDER = { ready: 0, locked: 1, cleared: 2 };
// Game modes on the campaign sheet: Normal and Brutal from the rulebook, Easy from the errata.
const MODES = { normal: 'Normal', easy: 'Easy', brutal: 'Brutal' };
// The endings a campaign can reach, #1 to #13.
const ENDINGS = Array.from({ length: 13 }, (_, i) => String(i + 1));
// The totems on the game's achievement sheet, in its order: name, expansion, adventure card number.
// Four numbers aren't known yet; those totems are ticked by hand.
const TOTEMS = [
  ['Axe of the Cinderlands', '', '28'],
  ['Blade of Thrack', '', '29'],
  ['Book of Fame and Infame', '', '84'],
  ['Centipede Crown', 'Ruin', '118'],
  ['Clockwork Owl', '', '87'],
  ['Cursed Ruby', 'Ruin', ''],
  ['Ethereal Mask', 'Dungeons', '136'],
  ['Fish Bone Spear', 'Dungeons', '137'],
  ['Gate Stone', '', '38'],
  ['God Stone', '', '66'],
  ["Hunter's Pebble", 'Ruin', '91'],
  ['Key Stone', '', '82'],
  ['Lava Sword', 'Ruin', ''],
  ['Life Seed', '', '32'],
  ["Meecra's Guitar", '', '86'],
  ["Meecra's Salt", '', '3'],
  ["Mystic's Idol", 'Ruin', '119'],
  ['Nautilus Stone', 'Dungeons', '138'],
  ['Nightmare Stone', 'Ruin', '120'],
  ['Obsidian Greaves', 'Dungeons', '139'],
  ['Obsidian Heart', '', '10'],
  ["Ohmlude's Crystal", '', '69'],
  ['Pigment Stone', 'Ruin', '121'],
  ['Puzzle Box', '', '89'],
  ["Raltolde's Shield", '', '22'],
  ["Raltolde's Spear", '', '30'],
  ['Shadow Lantern', 'Ruin', '122'],
  ["Shorme's Hammer", '', '27'],
  ['Snake Bangle', '', '31'],
  ['Stone of Absence', 'Ruin', '123'],
  ['Stone of Bargaining', '', '11'],
  ['Stone of Blood', '', '45'],
  ['Stone of Cats', '', '77'],
  ['Stone of Chains', '', '55'],
  ['Stone of Changing', 'Dungeons', '140'],
  ['Stone of Deceit', '', '43'],
  ['Stone of Earthquakes', '', '76'],
  ['Stone of Fitness', '', '48'],
  ['Stone of Freezing', '', '16'],
  ['Stone of Gluttony', '', '59'],
  ['Stone of Healing', '', '58'],
  ['Stone of the Lost', 'Ruin', '115'],
  ['Stone of Madness', '', '80'],
  ['Stone of Many Eyes', '', '56'],
  ['Stone of Mending', '', '68'],
  ['Stone of Mirrors', 'Ruin', '116'],
  ['Stone of Muscle', '', '61'],
  ['Stone of Music', '', '41'],
  ['Stone of Mist', 'Ruin', '124'],
  ['Stone of Riddles', '', '40'],
  ['Stone of Roaming', '', '81'],
  ['Stone of Sacrifice', '', '64'],
  ['Stone of Screaming', 'Ruin', '125'],
  ['Stone of Shanties', '', '37'],
  ['Stone of Spirits', 'Ruin', ''],
  ['Stone of Squids', '', '78'],
  ['Stone of Storms', '', '52'],
  ['Stone of the Deep', '', '79'],
  ['Stone of the Hunt', '', '62'],
  ['Stone of the Mind', '', '47'],
  ['Stone of the Wind', '', '75'],
  ['Stone of the Wind & Waves', '', '90'],
  ['Stone of Teeth', 'Ruin', ''],
  ['Stone of Time', '', '74'],
  ['Stone of Undeath', '', '73'],
  ['Stone of Vengeance', 'Ruin', '114'],
  ['Stone of Vim', 'Dungeons', '141'],
  ['Stone of Weakness', '', '42'],
  ['Stone of Worldly Sorrows', 'Ruin', '117'],
  ['Sword of the Duelist', '', '83'],
  ['The Perpetual Flame', '', '50'],
  ["Thrack's Charm", '', '23'],
  ["Valard's Prism", 'Ruin', '100'],
  ["Zacra's Mask", '', '18'],
  ['Zrell Stone', 'Ruin', '108'],
].map(([name, set, card]) => ({ name, set, card }));
// Quest cards unlocked for later campaigns by this many different totems and endings.
const UNLOCKS = [[4, '171–172'], [7, '169–170'], [9, '168'], [11, '174'], [13, '175'], [15, '176–177'], [18, '178–180'], [22, '173']];

let data = emptyData();
let atlas = {}; // location number -> { page, name } from atlas.json
let loaded = false; // whether data.json has been read; until then, data is only an empty campaign
const missing = new Set(); // files that couldn't be loaded
let mode = 'view'; // 'view' | 'local' | 'github'
let conn = null;
let remoteSha = null;
let savedAt = null; // updatedAt of the version of data.json we last loaded or saved
let sentAt = null; // updatedAt of the last save we sent, which may have arrived even if the answer didn't
let dirty = false;
let edits = 0; // counts changes, so a save can tell whether more came in while it was running
let saving = false;
let queuedSave = null; // commit message of a save requested while another was running
let draft = null; // unsaved changes from an earlier visit, while #draftDialog asks about them
let tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
// campaign is the id picked in the campaign menu; '' means the newest campaign.
const ui = { q: '', status: 'all', sort: 'visited', campaign: '' };

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = k => String(k ?? '').trim().toUpperCase();
const splitKw = s => s.split(/[,+]/).map(norm).filter(Boolean);
// One keyword: '' when nothing is filled in, null when it's several.
const oneKw = s => { const names = splitKw(s); return names.length > 1 ? null : names[0] ?? ''; };
// A function declaration, so emptyData() can use it before the rest of this file has run.
function uid() { return Math.random().toString(36).slice(2, 10); }
const validId = id => typeof id === 'string' && /^[a-z0-9]+$/i.test(id);
const num = v => (v === '' || v == null || isNaN(v)) ? Infinity : Number(v);
const byNumber = (a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true });
const fmtDate = d => new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' });
const fmtDay = d => d ? new Date(d).toLocaleDateString('en-GB') : ''; // 18/12/2026
// A datetime-local input wants local time without a zone, e.g. 2026-11-20T21:30.
const localInput = d => { const t = new Date(d); return new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
// A whole number, which can be negative, or '' for anything else.
function wholeNumber(v) { return /^-?\d+$/.test(String(v ?? '').trim()) ? Number(v) : ''; }
const editing = () => mode !== 'view';
// A completed campaign can be made read-only: then even the editor sees it as viewers do.
const canEdit = () => editing() && !camp().readonly;

function emptyData() {
  return { version: 5, updatedAt: null, campaigns: [newCampaign(1)] };
}

// Each campaign is a run of the game from the start: its own keywords and locations.
function newCampaign(number) {
  return { id: uid(), number, players: [], mode: 'normal', defeats: 0, started: new Date().toISOString(), ended: '', ending: '', score: '', readonly: false, totems: [], keywords: [], locations: [] };
}

function migrate(d) {
  const version = d.version ?? 1;
  // Version 5 keeps a list of campaigns; older data is one campaign.
  const list = version < 5 ? [{ number: 1, keywords: d.keywords, locations: d.locations }] : d.campaigns ?? [];
  const campaigns = list.map((c, i) => migrateCampaign(c, version, i + 1));
  return { version: 5, updatedAt: d.updatedAt ?? null, campaigns: campaigns.length ? campaigns : [newCampaign(1)] };
}

// A quest is a keyword plus its quest card number; gainedAt links it to the location that gave it.
function migrateCampaign(c, version, fallbackNumber) {
  const keywords = (c.keywords ?? []).map(k => ({ name: norm(k.name), quest: String(k.quest ?? ''), done: !!k.done, gainedAt: locNumber(k.gainedAt ?? ''), note: k.note ?? '' })).filter(k => k.name);
  const locations = (c.locations ?? []).map(l => {
    const number = locNumber(l.number ?? '');
    let notes = l.notes ?? '';
    // Version 4 notes ports and other map notes; add them once to locations logged before that.
    if (version < 4) notes = [...mapNotes(number).filter(m => !notes.toLowerCase().includes(m.toLowerCase())), notes].filter(Boolean).join('\n');
    // Version 1 stored quests on the location; fold them into the keyword list.
    for (const q of l.quests ?? []) {
      const name = norm(q.keyword);
      if (!name) { notes = [notes, `Quest: ${q.name}`].filter(Boolean).join('\n'); continue; }
      let k = keywords.find(x => x.name === name);
      if (!k) keywords.push(k = { name, quest: '', done: false, gainedAt: '', note: '' });
      k.quest ||= /^#?\d+$/.test(String(q.name ?? '').trim()) ? String(q.name).trim().replace(/^#/, '') : '';
      k.gainedAt ||= number;
      k.done ||= !!q.done;
    }
    return {
      // The id ends up in HTML attributes; anything but a plain uid() gets a new one.
      id: validId(l.id) ? l.id : uid(),
      number,
      name: l.name ?? '',
      atlasPage: String(l.atlasPage ?? ''),
      options: (l.options ?? []).map(o => ({ keywords: (o.keywords ?? []).map(norm).filter(Boolean), done: !!o.done, note: o.note ?? '' })),
      adventures: (l.adventures ?? []).map(a => ({ card: cardNumber(a.card ?? ''), name: a.name ?? a.note ?? '' })).filter(a => a.card),
      notes,
      dungeonDone: !!l.dungeonDone,
      // Visits came after locations; until then, adding a location meant we had just been there.
      visits: (l.visits ?? [l.created]).filter(Boolean).sort(),
      created: l.created ?? '',
      updated: l.updated ?? '',
    };
  });
  // A campaign is complete once it reaches an ending; only then can it be read-only.
  const ending = ENDINGS.includes(String(c.ending ?? '')) ? String(c.ending) : '';
  return {
    id: validId(c.id) ? c.id : uid(),
    number: Number.isInteger(c.number) && c.number > 0 ? c.number : fallbackNumber,
    players: (c.players ?? []).map(p => String(p).trim()).filter(Boolean),
    // '' is "not set": campaigns from before version 5 didn't record a mode.
    mode: MODES[c.mode] ? c.mode : '',
    defeats: Math.max(0, parseInt(c.defeats, 10) || 0),
    started: c.started || firstVisit(locations),
    ended: ending ? c.ended ?? '' : '',
    ending,
    score: ending ? wholeNumber(c.score) : '',
    readonly: !!ending && !!c.readonly,
    // Only the totems ticked by hand; the others come from the adventure cards, see earnedTotems().
    totems: TOTEMS.map(t => t.name).filter(name => (c.totems ?? []).includes(name)),
    keywords,
    locations,
  };
}

// ---------- Derived state ----------

// The newest campaign is the one in play; the menu shows it unless another one is picked.
const newest = () => data.campaigns.reduce((a, b) => (b.number > a.number ? b : a));
const camp = () => data.campaigns.find(c => c.id === ui.campaign) ?? newest();
const allVisits = locs => locs.flatMap(l => l.visits).sort();
const firstVisit = locs => allVisits(locs)[0] ?? '';
// A campaign ends when it reaches an ending. An older one without an ending ends at its last visit;
// the newest one without an ending is still going.
const campEnd = c => c.ended || (c === newest() ? '' : allVisits(c.locations).at(-1) ?? '');
const campDates = c => `${fmtDay(c.started)} — ${fmtDay(campEnd(c))}`.trim();
const campLabel = c => `Campaign #${c.number} ${campDates(c)}`;
// Only a campaign without locations can go, and never the last one.
const canDeleteCamp = c => !c.locations.length && data.campaigns.length > 1;

const owned = () => new Map(camp().keywords.map(k => [k.name, k]));
const locNumber = s => String(s).trim().replace(/^#/, '').toUpperCase();
const cardNumber = s => String(s).trim().replace(/^#/, '');
const mapEntry = n => atlas[locNumber(n)] ?? {};
const atlasOf = loc => loc.atlasPage || mapEntry(loc.number).page || '';
const hasDungeon = loc => !!mapEntry(loc.number).dungeon;
const lastVisit = loc => loc.visits.at(-1) ?? '';
// Notes a location starts with, from the map: its port and any extra note (e.g. 188's zoo).
const mapNotes = n => [mapEntry(n).port && `Port: ${mapEntry(n).name}`, mapEntry(n).note].filter(Boolean);

function optionState(o, have) {
  if (o.done) return 'done';
  return o.keywords.every(k => have.has(k)) ? 'open' : 'locked';
}

function locationStatus(loc, have) {
  const states = loc.options.map(o => optionState(o, have));
  if (states.includes('open') || (hasDungeon(loc) && !loc.dungeonDone)) return 'ready';
  if (states.includes('locked')) return 'locked';
  return 'cleared';
}

const questsAt = loc => camp().keywords.filter(k => k.gainedAt === loc.number);
const byQuest = (a, b) => (a.done - b.done) || (num(a.quest) - num(b.quest)) || a.name.localeCompare(b.name);

// Keywords that unticked options need but we don't have yet.
function wantedKeywords(have) {
  const map = new Map();
  for (const loc of camp().locations) {
    for (const o of loc.options) {
      if (o.done) continue;
      for (const k of o.keywords) {
        if (have.has(k)) continue;
        if (!map.has(k)) map.set(k, { name: k, locs: new Map() });
        map.get(k).locs.set(loc.id, loc);
      }
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Every totem is an adventure card, so its number says which one it is.
const totemByCard = card => cardNumber(card) ? TOTEMS.find(t => t.card === cardNumber(card)) : undefined;

// The totems a campaign earned: name -> the locations that gave its card (none when ticked by hand).
function earnedTotems(c) {
  const map = new Map(c.totems.map(name => [name, []]));
  for (const loc of c.locations) {
    for (const a of loc.adventures) {
      const t = totemByCard(a.card);
      if (!t) continue;
      if (!map.has(t.name)) map.set(t.name, []);
      if (!map.get(t.name).includes(loc)) map.get(t.name).push(loc);
    }
  }
  return map;
}

// How many different totems and endings the campaigns up to this number reached together.
function achieved(upTo) {
  const list = data.campaigns.filter(c => c.number <= upTo);
  return new Set(list.flatMap(c => [...earnedTotems(c).keys()])).size
    + new Set(list.map(c => c.ending).filter(Boolean)).size;
}

const usages = name => camp().locations.flatMap(loc => loc.options.filter(o => o.keywords.includes(name)).map(o => ({ loc, o })));

function matches(loc, q) {
  if (!q) return true;
  if (q.startsWith('#')) return loc.number === locNumber(q);
  const hay = [
    loc.number, loc.name || mapEntry(loc.number).name, loc.notes, atlasOf(loc) && 'p' + atlasOf(loc),
    ...loc.options.flatMap(o => [...o.keywords, o.note]),
    ...loc.adventures.flatMap(a => ['adventure ' + a.card, a.name]),
    hasDungeon(loc) ? 'dungeon' : '',
    ...questsAt(loc).flatMap(k => [k.name, k.quest && 'card' + k.quest]),
  ].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase());
}

// ---------- Rendering helpers ----------

function kwChip(k, have) {
  const h = have.get(k);
  const title = h ? `We have this keyword · ${h.quest ? `quest card #${h.quest}` : 'card # unknown'}` : 'We don’t have this keyword yet';
  return `<span class="kw ${h ? 'have' : 'miss'}" title="${esc(title)}">${esc(k)}</span>`;
}

const optChips = (o, have) => o.keywords.length
  ? `<span class="chips">${o.keywords.map(k => kwChip(k, have)).join('<span class="plus">+</span>')}</span>`
  : `<span class="chips"><span class="kw none" title="No keyword needed">none</span></span>`;

// A tick that only shows a state.
const mark = (on, yes = 'Done', no = 'Not done') => `<span class="tick ${on ? 'on' : ''}" role="img" aria-label="${on ? yes : no}"></span>`;

function tick(on, action, attrs, label) {
  if (!canEdit()) return mark(on);
  return `<button class="tick ${on ? 'on' : ''}" data-action="${action}" ${attrs} aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
}

const locRef = (loc, done = false) =>
  `<button class="locref ${done ? 'done' : ''}" data-action="goto-loc" data-loc="${esc(loc.id)}" title="${esc(loc.name)}">#${esc(loc.number)}</button>`;

function locRefByNumber(n) {
  const loc = camp().locations.find(l => l.number === locNumber(n));
  return loc ? locRef(loc) : `#${esc(n)}`;
}

const locTitle = loc => esc(loc.name || mapEntry(loc.number).name || `Location ${loc.number}`);
const empty = msg => `<p class="empty">${msg}</p>`;

const advChip = a => `<span class="adv" title="Adventure card ${esc(a.card)}">#${esc(a.card)}</span>`;
const endingBadge = n => `<span class="ending">Ending #${esc(n)}</span>`;
const cardLabel = k => `<span class="meta">${k.quest ? `card #${esc(k.quest)}` : '<span class="hint">card # unknown</span>'}</span>`;
const kwTick = k => tick(k.done, 'toggle-kw', `data-kw="${esc(k.name)}"`, k.done ? 'Mark quest open' : 'Mark quest complete');

function questItem(k, have) {
  return `<li class="${k.done ? 'done' : ''}">
    ${kwTick(k)}
    ${kwChip(k.name, have)}
    ${cardLabel(k)}
    ${k.gainedAt ? `<span class="meta push">from ${locRefByNumber(k.gainedAt)}</span>` : ''}
  </li>`;
}

function wantedList(wanted, have) {
  if (!wanted.length) return empty('Nothing — no location is waiting on a keyword we lack.');
  return `<ul class="list">${wanted.map(w => `<li>
    ${kwChip(w.name, have)}
    <span class="meta">needed at ${[...w.locs.values()].sort(byNumber).map(l => locRef(l)).join(' ')}</span>
    ${canEdit() ? `<button class="btn sm push" data-action="got-kw" data-kw="${esc(w.name)}">We got it</button>` : ''}
  </li>`).join('')}</ul>`;
}

// ---------- Views ----------

// Who played, how, and how often we lost, from the campaign sheet.
function campaignLine(c) {
  const d = c.defeats;
  const bits = [
    campEnd(c) ? campDates(c) : c.started && `started ${fmtDay(c.started)}`,
    c.players.length && `Players: ${c.players.map(esc).join(', ')}`,
    c.mode && `${MODES[c.mode]} mode`,
    `${d || 'no'} defeat${d === 1 ? '' : 's'}`,
  ].filter(Boolean);
  // Each dot sticks to the item before it, so a wrapped line never starts with one.
  const badges = [
    c.ending && endingBadge(c.ending),
    editing() && c.readonly && '<span class="ro" title="Untick read-only with the pencil to change this campaign">Read-only</span>',
  ].filter(Boolean).join(' ');
  return `<p class="campline"><b>Campaign #${c.number}</b> ${badges} ${bits.map(b => `<span>${b}</span>`).join('&nbsp;· ')}</p>`;
}

// This campaign's ending and totems, then a row for each earlier campaign.
function achievementList(c) {
  const totems = x => { const earned = earnedTotems(x); return TOTEMS.filter(t => earned.has(t.name)).map(t => ({ ...t, locs: earned.get(t.name) })); };
  const own = totems(c);
  const earlier = data.campaigns.filter(x => x.number < c.number).sort((a, b) => b.number - a.number)
    .map(x => ({ x, list: totems(x) })).filter(({ x, list }) => x.ending || list.length);
  if (!c.ending && !own.length && !earlier.length) return empty('No totems yet. They show up here once their adventure card is added to a location.');
  return `<ul class="list">
    ${c.ending ? `<li>${endingBadge(c.ending)}</li>` : ''}
    ${own.map(t => `<li>
      ${t.card ? advChip(t) : ''}<span>${esc(t.name)}</span>
      ${t.locs.length ? `<span class="meta push">from ${t.locs.map(l => locRef(l)).join(' ')}</span>` : ''}
    </li>`).join('') || '<li class="hint">No totems in this campaign yet.</li>'}
    ${earlier.map(({ x, list }) => `<li class="earlier">
      <b>Campaign #${x.number}</b>
      ${x.ending ? endingBadge(x.ending) : ''}
      ${x.score !== '' ? `<span class="meta">${x.score} points</span>` : ''}
      ${list.length ? `<span class="chips">${list.map(t => `<span class="adv">${esc(t.name)}</span>`).join('')}</span>` : ''}
    </li>`).join('')}
  </ul>`;
}

function viewOverview(have) {
  const c = camp();
  const ready = c.locations.filter(l => locationStatus(l, have) === 'ready').sort(byNumber);
  const open = c.keywords.filter(k => !k.done).sort(byQuest);
  const stats = [
    c.score !== '' && [c.score, 'Points', 'score'],
    [c.keywords.length, 'Keywords'],
    [c.locations.length, 'Locations'],
    [ready.length, 'Ready to visit'],
    [open.length, 'Open quests'],
  ].filter(Boolean).map(([n, label, cls = '']) => `<div class="stat ${cls}"><b>${n}</b><span>${label}</span></div>`).join('');

  const readyHtml = ready.length ? `<ul class="list">${ready.map(loc => `<li>
      <button class="locrow" data-action="goto-loc" data-loc="${esc(loc.id)}">
        <span class="locnum sm">${esc(loc.number)}</span>
        <span><b>${locTitle(loc)}</b>${atlasOf(loc) ? `<small>Atlas p. ${esc(atlasOf(loc))}</small>` : ''}</span>
      </button>
      <span class="chips push">
        ${loc.options.filter(o => optionState(o, have) === 'open').map(o => optChips(o, have)).join('<span class="sep">or</span>')}
        ${hasDungeon(loc) && !loc.dungeonDone ? '<span class="dgn">Dungeon</span>' : ''}
      </span>
    </li>`).join('')}</ul>` : empty('Nothing waiting right now. New keywords will unlock more options.');

  const advs = c.locations.flatMap(loc => loc.adventures.map(a => ({ loc, a })))
    .sort((x, y) => (num(x.a.card) - num(y.a.card)) || byNumber(x.loc, y.loc));
  const advHtml = advs.length ? `<ul class="list">${advs.map(({ loc, a }) => `<li>
      ${advChip(a)}<span>${esc(a.name)}</span><span class="meta push">from ${locRef(loc)}</span>
    </li>`).join('')}</ul>` : empty('No adventure cards yet.');

  return `${campaignLine(c)}
    <div class="stats">${stats}</div>
    <div class="cols">
      <div>
        <section class="section"><h2>Ready to visit <small>options we can do now</small></h2>${readyHtml}</section>
        <section class="section"><h2>Totems &amp; endings</h2>${achievementList(c)}</section>
        <section class="section"><h2>Adventure cards <small>${advs.length}</small></h2>${advHtml}</section>
      </div>
      <div>
        <section class="section"><h2>Open quests</h2>${open.length ? `<ul class="list">${open.map(k => questItem(k, have)).join('')}</ul>` : empty('No open quests.')}</section>
        <section class="section"><h2>Keywords we need</h2>${wantedList(wantedKeywords(have), have)}</section>
      </div>
    </div>`;
}

function locCard(loc, have) {
  const st = locationStatus(loc, have);
  const n = loc.visits.length;
  const edited = loc.updated || loc.created;
  const when = {
    visited: n && `${n > 1 ? `${n} visits, last` : 'visited'} ${fmtDate(lastVisit(loc))}`,
    added: loc.created && `added ${fmtDate(loc.created)}`,
    modified: edited && `edited ${fmtDate(edited)}`,
  }[ui.sort];
  const sub = [atlasOf(loc) && `Atlas p. ${esc(atlasOf(loc))}`, when].filter(Boolean).join(' · ');
  const opts = loc.options.map((o, i) => {
    const s = optionState(o, have);
    return `<li class="${s}">
      ${tick(o.done, 'toggle-opt', `data-loc="${esc(loc.id)}" data-i="${i}"`, o.done ? 'Mark option not done' : 'Tick off option')}
      ${optChips(o, have)}
      ${s === 'open' && o.keywords.length ? '<span class="avail">can do now</span>' : ''}
      ${o.note ? `<span class="note">${esc(o.note)}</span>` : ''}
    </li>`;
  }).join('');
  const advs = loc.adventures.map(a => `<li>${advChip(a)}${a.name ? `<span>${esc(a.name)}</span>` : ''}</li>`).join('');
  const quests = questsAt(loc).sort(byQuest).map(k => `<li class="${k.done ? 'done' : ''}">
      ${kwTick(k)}
      ${kwChip(k.name, have)}
      ${cardLabel(k)}
    </li>`).join('');
  return `<article class="card">
    <header>
      <span class="locnum">${esc(loc.number)}</span>
      <div class="title"><h3>${locTitle(loc)}${hasDungeon(loc) ? '<span class="dgn">Dungeon</span>' : ''}</h3>${sub ? `<span class="atlas">${sub}</span>` : ''}</div>
      <span class="status ${st}">${STATUS[st]}</span>
    </header>
    ${opts ? `<h4>Options</h4><ul>${opts}</ul>` : ''}
    ${quests ? `<h4>Quests</h4><ul>${quests}</ul>` : ''}
    ${advs ? `<h4>Adventure cards</h4><ul>${advs}</ul>` : ''}
    ${hasDungeon(loc) ? `<h4>Dungeon</h4><ul><li class="${loc.dungeonDone ? 'done' : ''}">
      ${tick(loc.dungeonDone, 'toggle-dungeon', `data-loc="${esc(loc.id)}"`, loc.dungeonDone ? 'Mark dungeon not done' : 'Tick off dungeon')}
      <span class="dgn">Dungeon</span>${loc.dungeonDone ? '' : '<span class="avail">can be done</span>'}
    </li></ul>` : ''}
    ${loc.notes ? `<p class="notes">${esc(loc.notes)}</p>` : ''}
    ${canEdit() ? `<div class="actions">
      <button class="link" data-action="edit-loc" data-loc="${esc(loc.id)}">Edit</button>
      <button class="link" data-action="visit" data-loc="${esc(loc.id)}" title="We were here again: log a visit now">Log visit</button>
    </div>` : ''}
  </article>`;
}

function locList(have) {
  const locs = camp().locations;
  if (!locs.length) return empty(canEdit() ? 'No locations yet — add the first one you visited.' : 'No locations logged yet.');
  const status = l => locationStatus(l, have);
  // Locations without timestamps predate them; array order is the order they were added.
  const index = new Map(locs.map((l, i) => [l, i]));
  const recent = time => (a, b) => (time(b) || '').localeCompare(time(a) || '') || index.get(b) - index.get(a);
  const sorters = {
    number: byNumber,
    visited: recent(lastVisit),
    added: recent(l => l.created),
    modified: recent(l => l.updated || l.created),
    atlas: (a, b) => (num(atlasOf(a)) - num(atlasOf(b))) || byNumber(a, b),
    status: (a, b) => (STATUS_ORDER[status(a)] - STATUS_ORDER[status(b)]) || byNumber(a, b),
  };
  const list = locs
    .filter(l => (ui.status === 'all' || status(l) === ui.status) && matches(l, ui.q.trim()))
    .sort(sorters[ui.sort]);
  return list.length ? `<div class="grid">${list.map(l => locCard(l, have)).join('')}</div>` : empty('No locations match.');
}

function viewLocations(have) {
  const locs = camp().locations;
  const counts = { all: locs.length, ready: 0, locked: 0, cleared: 0 };
  locs.forEach(l => counts[locationStatus(l, have)]++);
  const seg = ['all', 'ready', 'locked', 'cleared'].map(s =>
    `<button data-action="status" data-v="${s}" class="${ui.status === s ? 'active' : ''}">${s === 'all' ? 'All' : STATUS[s]} <span class="n">${counts[s]}</span></button>`).join('');
  const sorts = [['visited', 'Visited'], ['number', 'Number'], ['status', 'Status']]
    .map(([v, l]) => `<button data-action="sort" data-v="${v}" class="${ui.sort === v ? 'active' : ''}">${l}</button>`).join('');
  // Less used sorts sit in a menu, which shows "More…" until one of them is picked.
  const more = [['added', 'Added'], ['modified', 'Modified'], ['atlas', 'Atlas']];
  const inMore = more.some(([v]) => v === ui.sort);
  const moreSel = `<select data-input="sort" class="${inMore ? 'active' : ''}" aria-label="More sort options">
      <option value="" disabled hidden ${inMore ? '' : 'selected'}>More…</option>
      ${more.map(([v, l]) => `<option value="${v}" ${ui.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select>`;
  return `<div class="toolbar fill">
      <input class="search" type="search" data-input="q" value="${esc(ui.q)}" placeholder="Search… (#12 = exact)" title="Search number, name, keyword… (#12 = exact)" aria-label="Search locations">
      <div class="seg" role="group" aria-label="Filter by status">${seg}</div>
      <div class="seg" role="group" aria-label="Sort"><span class="lbl" aria-hidden="true">Sort</span>${sorts}${moreSel}</div>
      ${canEdit() ? '<button class="btn primary" data-action="new-loc">+ Location</button>' : ''}
    </div>
    <div id="locList">${locList(have)}</div>`;
}

function keywordTable(kws, have) {
  const withNotes = kws.some(k => k.note);
  const cell = (cls, label, html) => `<td class="${cls}${html ? '' : ' blank'}" data-label="${label}">${html || '—'}</td>`;
  const row = k => `<tr class="${k.done ? 'done' : ''}">
      <td class="c-tick">${kwTick(k)}</td>
      <td class="c-kw">${kwChip(k.name, have)}</td>
      <td class="c-card" data-label="Card">${k.quest ? `#${esc(k.quest)}` : '<span class="hint">?</span>'}</td>
      ${cell('c-gained', 'Gained at', k.gainedAt && locRefByNumber(k.gainedAt))}
      ${cell('c-used', 'Used at', usages(k.name).map(({ loc, o }) => locRef(loc, o.done)).join(''))}
      ${withNotes ? cell('c-note', 'Note', esc(k.note)) : ''}
      ${canEdit() ? `<td class="c-edit"><button class="link" data-action="edit-kw" data-kw="${esc(k.name)}">Edit</button></td>` : ''}
    </tr>`;
  const open = kws.filter(k => !k.done);
  const done = kws.filter(k => k.done);
  const cols = 5 + withNotes + canEdit();
  return `<table class="kwtable">
    <thead><tr>
      <th class="c-tick"><span class="sr-only">Complete</span></th><th>Keyword</th><th>Card</th><th>Gained at</th><th>Used at</th>
      ${withNotes ? '<th>Note</th>' : ''}${canEdit() ? '<th class="c-edit"><span class="sr-only">Edit</span></th>' : ''}
    </tr></thead>
    <tbody>${open.map(row).join('')}</tbody>
    ${done.length ? `<tbody><tr class="group"><th colspan="${cols}">Complete · ${done.length}</th></tr>${done.map(row).join('')}</tbody>` : ''}
  </table>`;
}

function viewKeywords(have) {
  const kws = [...camp().keywords].sort(byQuest);
  const complete = kws.filter(k => k.done).length;
  const add = canEdit() ? `<form class="toolbar" data-form="add-kw">
      <input class="search" name="kw" list="kwAll" required autocomplete="off" placeholder="New keyword" aria-label="New keyword">
      <input class="search short" name="quest" autocomplete="off" placeholder="Card #" aria-label="Quest card number (if known)">
      <input class="search short" name="gainedAt" autocomplete="off" placeholder="Gained at #" aria-label="Gained at location number">
      <button class="btn primary">Add keyword</button>
    </form>` : '';
  return `${add}
    <section class="section"><h2>Keywords &amp; quests <small>${kws.length}${complete ? ` · ${complete} complete` : ''}</small></h2>${kws.length ? keywordTable(kws, have) : empty('No keywords yet.')}</section>
    <section class="section"><h2>Still looking for <small>needed by location options</small></h2>${wantedList(wantedKeywords(have), have)}</section>`;
}

// The achievement sheet of the game, for the campaign on screen, with what other campaigns reached next to it.
function viewTotems() {
  const c = camp();
  const others = data.campaigns.filter(x => x !== c).sort((a, b) => a.number - b.number);
  const inOthers = found => {
    const list = others.filter(found).map(x => `#${x.number}`);
    return list.length ? `campaign&nbsp;${list.join(', ')}` : '';
  };
  const earned = earnedTotems(c);
  const earnedBy = new Map(others.map(x => [x, earnedTotems(x)]));
  const all = new Set([...earned.keys(), ...others.flatMap(x => [...earnedBy.get(x).keys()])]);

  const totems = TOTEMS.map(t => {
    const on = earned.has(t.name);
    const locs = earned.get(t.name) ?? [];
    const elsewhere = inOthers(x => earnedBy.get(x).has(t.name));
    // A logged card ticks its totem, so only one without a known number needs a tick by hand.
    const byHand = !locs.length && (!t.card || on);
    const where = [locs.length && `from ${locs.map(l => locRef(l)).join(' ')}`, elsewhere].filter(Boolean).join(' · ');
    return `<li class="${on ? 'on' : elsewhere ? 'before' : ''}">
      ${byHand ? tick(on, 'toggle-totem', `data-totem="${esc(t.name)}"`, on ? `Remove ${t.name}` : `Tick off ${t.name}`) : mark(on, 'Earned', 'Not earned')}
      <span class="name">${esc(t.name)}${t.set ? ` <small>${esc(t.set)}</small>` : ''}</span>
      ${where ? `<span class="meta push">${where}</span>` : ''}
    </li>`;
  }).join('');

  const endings = ENDINGS.map(e => {
    const elsewhere = inOthers(x => x.ending === e);
    return `<li>${c.ending === e ? endingBadge(e) : `<span class="${elsewhere ? 'before' : ''}">#${e}</span>`}${elsewhere ? `<span class="meta">${elsewhere}</span>` : ''}</li>`;
  }).join('');

  // Cards unlocked during a campaign can only be used from the start of the next one.
  const before = achieved(c.number - 1);
  const now = achieved(c.number);
  const unlocks = UNLOCKS.map(([n, quests]) => `<li>
      ${mark(before >= n, 'Unlocked', 'Not unlocked')}
      <span><b>${n}</b> <span class="meta">Quest${quests.includes('–') ? 's' : ''} ${quests}</span></span>
      <span class="meta push">${before >= n ? 'unlocked' : now >= n ? `<span class="avail">from campaign #${c.number + 1}</span>` : `${n - now} more to go`}</span>
    </li>`).join('');

  const byHand = TOTEMS.filter(t => !t.card).map(t => esc(t.name));
  return `<section class="section"><h2>Totems <small>${earned.size} of ${TOTEMS.length}${others.length ? ` · ${all.size} over all campaigns` : ''}</small></h2>
      ${canEdit() ? `<p class="hint">A totem is ticked once its adventure card is added to a location. The card numbers of ${byHand.slice(0, -1).join(', ')} and ${byHand.at(-1)} aren’t known yet, so tick those here.</p>` : ''}
      <ul class="list sheet">${totems}</ul>
    </section>
    <div class="cols">
      <section class="section"><h2>Unlocked cards <small>${now} different totems and endings so far</small></h2><ul class="list">${unlocks}</ul></section>
      <section class="section"><h2>Endings</h2><ul class="list endings">${endings}</ul></section>
    </div>`;
}

// Files that didn't load, so an empty or incomplete page isn't taken for the real campaign.
const notices = () => [
  missing.has(CONFIG.path) && `Couldn’t load <code>${CONFIG.path}</code>. If you opened the file directly, serve the folder instead (e.g. <code>python3 -m http.server</code>).`,
  missing.has(CONFIG.atlas) && `Couldn’t load <code>${CONFIG.atlas}</code>, so names, atlas pages, ports and dungeons from the map are missing. Reload the page to try again.`,
].filter(Boolean).map(empty).join('');

const VIEWS = { overview: viewOverview, locations: viewLocations, keywords: viewKeywords, totems: viewTotems };

function render() {
  const have = owned();
  document.querySelectorAll('.tablist button').forEach(b => b.classList.toggle('active', b.dataset.v === tab));
  const c = camp();
  const counts = { locations: c.locations.length, keywords: c.keywords.filter(k => !k.done).length, totems: earnedTotems(c).size };
  document.querySelectorAll('[data-count]').forEach(el => { el.textContent = counts[el.dataset.count]; });
  $('#view').innerHTML = notices() + VIEWS[tab](have);
  $('#kwAll').innerHTML = [...new Set([...have.keys(), ...wantedKeywords(have).map(w => w.name)])].sort()
    .map(k => `<option value="${esc(k)}">`).join('');
  renderCampaignBar();
  renderChrome();
}

// The new (+) and edit (pencil) buttons, then the campaign menu, newest first.
const ICONS = {
  plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pencil: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 2.5l2.5 2.5L6 12.5l-3.5 1 1-3.5zM9.5 4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
};

function renderCampaignBar() {
  const c = camp();
  const options = [...data.campaigns].sort((a, b) => b.number - a.number)
    .map(x => `<option value="${esc(x.id)}" ${x === c ? 'selected' : ''}>${esc(campLabel(x))}</option>`).join('');
  $('#campaignBar').innerHTML = `
    ${editing() ? `<button class="icon" data-action="new-campaign" title="Start a new campaign" aria-label="New campaign">${ICONS.plus}</button>
      <button class="icon" data-action="edit-campaign" title="Edit campaign #${c.number}" aria-label="Edit campaign #${c.number}">${ICONS.pencil}</button>` : ''}
    <select data-input="campaign" aria-label="Campaign">${options}</select>`;
}

function renderChrome() {
  $('#updated').textContent = data.updatedAt ? `Last saved ${fmtDate(data.updatedAt)}` : '';
  if (!editing()) {
    $('#topActions').innerHTML = '';
    $('#footActions').innerHTML = '<button class="link" data-action="editor">Editor login</button>';
    return;
  }
  const state = saving ? 'Saving…' : dirty ? 'Unsaved changes' : mode === 'github' ? 'All changes saved' : 'Editing locally';
  const label = mode === 'github' ? 'Save' : 'Download data.json';
  const disabled = saving || (mode === 'github' && !dirty);
  $('#topActions').innerHTML = `<span class="save-state ${dirty ? 'dirty' : ''}">${state}</span>
    <button class="btn ${dirty ? 'primary' : ''}" data-action="save" ${disabled ? 'disabled' : ''}>${label}</button>`;
  $('#footActions').innerHTML = `<button class="link" data-action="disconnect">${mode === 'github' ? `Log out (${esc(conn.owner)}/${esc(conn.repo)})` : 'Stop editing'}</button>`;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  // An open dialog covers everything except what was opened after it, so open the toast again each time.
  if (t.showPopover) {
    if (t.matches(':popover-open')) t.hidePopover();
    t.showPopover();
  }
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}

// ---------- Mutations ----------

// The draft remembers which version of data.json it was based on.
const storeDraft = () => store.set(LS.draft, JSON.stringify({ data, at: Date.now(), sha: remoteSha, from: savedAt, sent: sentAt }));

// Passing a message saves to GitHub right away, with that message as the commit message.
function commit(message) {
  dirty = true;
  edits++;
  storeDraft();
  render();
  if (message && mode === 'github') save(message);
}

const findLoc = id => camp().locations.find(l => l.id === id);
const touch = loc => { loc.updated = new Date().toISOString(); commit(); };

// Takes one keyword or several, written as in a location's options.
function addKeyword(text, gainedAt = '', quest = '') {
  const names = [...new Set(splitKw(text))];
  if (!names.length) return false;
  if (names.length > 1 && cardNumber(quest)) { toast('A card # belongs to one keyword, so add these one at a time'); return false; }
  const { keywords } = camp();
  const added = names.filter(n => !keywords.some(k => k.name === n));
  if (!added.length) { toast(`${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} already in the list`); return false; }
  keywords.push(...added.map(name => ({ name, quest: cardNumber(quest), done: false, gainedAt: locNumber(gainedAt), note: '' })));
  commit(`Add keyword${added.length > 1 ? 's' : ''} ${added.join(', ')}`);
  toast(`Added ${added.join(', ')}`);
  return true;
}

function renameKeyword(from, to) {
  for (const loc of camp().locations) {
    loc.options.forEach(o => { o.keywords = o.keywords.map(k => k === from ? to : k); });
  }
}

// ---------- Location dialog ----------

const optRowHtml = (o, kind) => `<li data-kind="${kind}">
  <label class="c-chk"><input type="checkbox" name="done" ${o.done ? 'checked' : ''}>Done</label>
  <span class="c-main">${kind === 'none'
    ? '<span class="kw none">none</span><span class="hint">no keyword needed</span>'
    : `<input name="keywords" list="kwAll" autocomplete="off" value="${esc(o.keywords.join(', '))}" placeholder="KEYWORD (comma for several)" aria-label="Keywords">`}</span>
  <input class="c-extra" name="note" autocomplete="off" value="${esc(o.note)}" placeholder="Note" aria-label="Note">
  <button type="button" class="c-x" data-action="remove-row" aria-label="Remove">✕</button>
</li>`;

const totemHint = card => { const t = totemByCard(card); return t ? `Totem: ${esc(t.name)}` : ''; };

const advRowHtml = a => `<li data-kind="adv">
  <span class="c-main"><input name="card" autocomplete="off" inputmode="numeric" value="${esc(a.card)}" placeholder="Adventure card #" aria-label="Adventure card number"></span>
  <input class="c-extra" name="advname" autocomplete="off" value="${esc(a.name)}" placeholder="Name" aria-label="Adventure card name">
  <button type="button" class="c-x" data-action="remove-row" aria-label="Remove">✕</button>
  <span class="c-hint hint">${totemHint(a.card)}</span>
</li>`;

// The row keeps the exact timestamp, so saving doesn't round untouched visits to the minute.
const visitRowHtml = iso => `<li data-kind="visit" data-iso="${esc(iso)}">
  <span class="c-main"><input type="datetime-local" name="visit" value="${localInput(iso)}" aria-label="Visited at"></span>
  <button type="button" class="c-x" data-action="remove-row" aria-label="Remove">✕</button>
</li>`;

// The row remembers its keyword, so another spelling renames it instead of adding a second one.
const questRowHtml = k => `<li data-kind="quest" data-name="${esc(k.name)}">
  <label class="c-chk"><input type="checkbox" name="done" ${k.done ? 'checked' : ''}>Done</label>
  <span class="c-main"><input name="qkw" list="kwAll" autocomplete="off" value="${esc(k.name)}" placeholder="KEYWORD" aria-label="Keyword"></span>
  <input class="c-extra" name="qcard" autocomplete="off" value="${esc(k.quest)}" placeholder="Card # (if known)" aria-label="Quest card number">
  <button type="button" class="c-x" data-action="remove-row" aria-label="Remove">✕</button>
  <span class="c-hint hint"></span>
</li>`;

function appendRow(list, html) {
  list.insertAdjacentHTML('beforeend', html);
  list.lastElementChild.querySelector('input:not([type=checkbox])')?.focus();
}

function openLocDialog(id) {
  const loc = id ? findLoc(id) : null;
  const f = $('#locForm');
  const el = f.elements;
  f.dataset.id = loc?.id ?? '';
  $('#locTitle').textContent = loc ? `Location #${loc.number}` : 'New location';
  el.number.value = loc?.number ?? '';
  // The map's own page and name are only placeholders, so they follow the number when it's corrected.
  const m = mapEntry(loc?.number ?? '');
  el.atlasPage.value = loc && loc.atlasPage !== m.page ? loc.atlasPage : '';
  el.locName.value = loc && loc.name !== m.name ? loc.name : '';
  el.notes.value = loc?.notes ?? '';
  el.notes.dataset.auto = '1';
  el.dungeonDone.checked = !!loc?.dungeonDone;
  suggestFromMap();
  // A new location is one we're visiting now.
  $('#visitRows').innerHTML = (loc ? loc.visits : [new Date().toISOString()]).map(visitRowHtml).join('');
  $('#optRows').innerHTML = (loc?.options ?? []).map(o => optRowHtml(o, o.keywords.length ? 'kw' : 'none')).join('');
  $('#advRows').innerHTML = (loc?.adventures ?? []).map(advRowHtml).join('');
  $('#questRows').innerHTML = (loc ? questsAt(loc).sort(byQuest) : []).map(questRowHtml).join('');
  $('#locForm [data-action=delete-loc]').hidden = !loc;
  $('#locDialog').showModal();
  if (!loc) el.number.focus();
}

// A quest row takes its card # and tick from the keyword list when the keyword is already known, except what was
// filled in by hand. It also says when saving would move the quest here from another location.
function suggestQuest(li) {
  const field = name => li.querySelector(`[name=${name}]`);
  const known = name => camp().keywords.find(k => k.name === name);
  const name = oneKw(field('qkw').value);
  const k = known(name) ?? known(li.dataset.name);
  if (!field('qcard').dataset.edited) field('qcard').value = k?.quest ?? '';
  if (!field('done').dataset.edited) field('done').checked = !!k?.done;
  const f = $('#locForm');
  const here = [findLoc(f.dataset.id)?.number, locNumber(f.elements.number.value)];
  const moves = k && k.name === name && k.gainedAt && !here.includes(k.gainedAt);
  li.querySelector('.c-hint').textContent = moves ? `Gained at #${k.gainedAt} so far. Saving moves it here.` : '';
}

function suggestFromMap() {
  const el = $('#locForm').elements;
  const m = mapEntry(el.number.value);
  el.atlasPage.placeholder = m.page ? `${m.page} (from map)` : '';
  el.locName.placeholder = m.name ? `${m.name} (from map)` : 'Optional';
  $('#dungeonField').hidden = !m.dungeon;
  // Until the notes are edited here, they follow the number: the map's notes for it, then the location's own.
  const loc = findLoc($('#locForm').dataset.id);
  if (el.notes.dataset.auto || (!loc && !el.notes.value)) {
    const number = locNumber(el.number.value);
    const own = loc ? loc.notes.split('\n').filter(line => !mapNotes(loc.number).includes(line.trim())).join('\n') : '';
    el.notes.value = loc?.number === number ? loc.notes : [...mapNotes(number), own].filter(Boolean).join('\n');
    el.notes.dataset.auto = '1';
  }
}

// Each kind of row can't be saved without this field. A completely empty row is simply left out.
const MAIN_FIELDS = {
  kw: ['keywords', 'This option needs a keyword'],
  quest: ['qkw', 'This quest needs a keyword'],
  adv: ['card', 'This adventure card needs a number'],
};

// The first row that has something filled in, but not its main field.
function incompleteRow() {
  for (const li of $('#locForm').querySelectorAll('.rows li')) {
    if (!MAIN_FIELDS[li.dataset.kind]) continue;
    const [name, message] = MAIN_FIELDS[li.dataset.kind];
    const main = li.querySelector(`[name=${name}]`);
    const filled = [...li.querySelectorAll('input')].some(x => x !== main && (x.type === 'checkbox' ? x.checked : x.value.trim()));
    if (filled && !main.value.replace(/[\s,+#]/g, '')) return { main, message };
  }
  return null;
}

function saveLocDialog() {
  const f = $('#locForm');
  const el = f.elements;
  const id = f.dataset.id;
  const c = camp();
  const number = locNumber(el.number.value);
  if (!number) { toast('A location needs a number'); el.number.focus(); return false; }
  if (c.locations.some(l => l.number === number && l.id !== id)) { toast(`Location #${number} already exists`); el.number.focus(); return false; }
  const gap = incompleteRow();
  if (gap) { toast(gap.message); gap.main.focus(); return false; }
  const several = [...$('#questRows').querySelectorAll('[name=qkw]')].find(x => oneKw(x.value) === null);
  if (several) { toast('A quest has one keyword, so use a row for each'); several.focus(); return false; }
  const field = (li, name) => li.querySelector(`[name=${name}]`);
  const options = [...$('#optRows').children].map(li => {
    const keywords = li.dataset.kind === 'none' ? [] : splitKw(field(li, 'keywords').value);
    if (li.dataset.kind === 'kw' && !keywords.length) return null;
    return { keywords, done: field(li, 'done').checked, note: field(li, 'note').value.trim() };
  }).filter(Boolean);
  const adventures = [...$('#advRows').children]
    .map(li => ({ card: cardNumber(field(li, 'card').value), name: field(li, 'advname').value.trim() }))
    // A totem's name is known from its number, so it can be left empty.
    .map(a => ({ ...a, name: a.name || (totemByCard(a.card)?.name ?? '') }))
    .filter(a => a.card);
  const quests = [...$('#questRows').children]
    .map(li => ({ name: oneKw(field(li, 'qkw').value), quest: cardNumber(field(li, 'qcard').value), done: field(li, 'done').checked, from: li.dataset.name }))
    .filter(q => q.name);
  const visits = [...$('#visitRows').children].map(li => {
    const v = field(li, 'visit').value;
    return !v ? '' : v === localInput(li.dataset.iso) ? li.dataset.iso : new Date(v).toISOString();
  }).filter(Boolean).sort();
  const m = mapEntry(number);
  const old = c.locations.find(l => l.id === id);
  // Without the atlas we can't tell whether there's a dungeon, so its tick stays as it was.
  const dungeonDone = missing.has(CONFIG.atlas) ? !!old?.dungeonDone : !!m.dungeon && el.dungeonDone.checked;
  const loc = { id: id || uid(), number, name: el.locName.value.trim() || m.name || '', atlasPage: el.atlasPage.value.trim() || m.page || '', options, adventures, notes: el.notes.value.trim(), dungeonDone, visits };
  const now = new Date().toISOString();
  Object.assign(loc, { created: old ? old.created : now, updated: now });
  if (old) c.locations[c.locations.indexOf(old)] = loc; else c.locations.push(loc);
  // Quests are keywords linked by gainedAt: unlink the old ones, then add, rename or update each row.
  if (old) c.keywords.forEach(k => { if (k.gainedAt === old.number) k.gainedAt = ''; });
  const known = name => c.keywords.find(k => k.name === name);
  for (const { from, ...q } of quests) {
    let k = known(q.name);
    if (!k && known(from) && !quests.some(x => x.name === from)) {
      k = known(from);
      renameKeyword(from, q.name);
    }
    if (!k) c.keywords.push(k = { name: q.name, quest: '', done: false, gainedAt: '', note: '' });
    Object.assign(k, q, { quest: q.quest || k.quest, gainedAt: number });
  }
  commit(`${old ? 'Edit' : 'Add'} location #${number}`);
  return true;
}

// ---------- Keyword dialog ----------

function openKwDialog(name) {
  const k = camp().keywords.find(x => x.name === name);
  if (!k) return;
  const f = $('#kwForm');
  f.dataset.kw = k.name;
  f.elements.kwName.value = k.name;
  f.elements.quest.value = k.quest;
  f.elements.gainedAt.value = k.gainedAt;
  f.elements.note.value = k.note;
  $('#kwDialog').showModal();
}

function saveKwDialog() {
  const f = $('#kwForm');
  const k = camp().keywords.find(x => x.name === f.dataset.kw);
  const name = oneKw(f.elements.kwName.value);
  if (name === null) { toast('Use one keyword, without commas or plus signs'); return false; }
  if (!name) return false;
  if (name !== k.name) {
    if (camp().keywords.some(x => x.name === name)) { toast(`${name} is already in the list`); return false; }
    renameKeyword(k.name, name);
    k.name = name;
  }
  k.quest = cardNumber(f.elements.quest.value);
  k.gainedAt = locNumber(f.elements.gainedAt.value);
  k.note = f.elements.note.value.trim();
  commit(`Edit keyword ${k.name}`);
  return true;
}

// ---------- Campaign dialog ----------

const playerRowHtml = name => `<li data-kind="player">
  <span class="c-main"><input name="player" autocomplete="off" value="${esc(name)}" placeholder="Player name" aria-label="Player name"></span>
  <button type="button" class="c-x" data-action="remove-row" aria-label="Remove">✕</button>
</li>`;

// With no campaign this starts a new one, which asks who's playing (filled in from the newest campaign).
function openCampDialog(c) {
  const f = $('#campForm');
  f.dataset.id = c?.id ?? '';
  $('#campTitle').textContent = c ? `Campaign #${c.number}` : `New campaign #${newest().number + 1}`;
  $('#campIntro').hidden = !!c;
  const players = (c ?? newest()).players;
  $('#playerRows').innerHTML = (players.length ? players : ['']).map(playerRowHtml).join('');
  f.elements.mode.value = c ? c.mode : 'normal';
  f.elements.defeats.value = c?.defeats ?? 0;
  $('#defeatsField').hidden = !c;
  // Ending a campaign and making it read-only only apply to one that exists.
  $('#endingField').hidden = !c;
  f.elements.ending.innerHTML = `<option value="">Not ended</option>${ENDINGS.map(e => `<option value="${e}">#${e}</option>`).join('')}`;
  f.elements.ending.value = c?.ending ?? '';
  f.elements.score.value = c?.score ?? '';
  f.elements.readonly.checked = !!c?.readonly;
  $('#campForm [data-action=end-campaign]').hidden = !!c?.ending;
  $('#endedHint').textContent = c?.ended ? `Ended ${fmtDay(c.ended)}` : '';
  showEndingFields();
  $('#campForm [data-action=delete-campaign]').hidden = !c || !canDeleteCamp(c);
  $('#campSubmit').textContent = c ? 'Save' : 'Start campaign';
  $('#campDialog').showModal();
  if (!c) $('#playerRows input').focus();
}

// Only a campaign with an ending has a score and can be read-only.
function showEndingFields() {
  const ended = !!$('#campForm').elements.ending.value;
  $('#scoreField').hidden = !ended;
  $('#readonlyField').hidden = !ended;
}

function saveCampDialog() {
  const f = $('#campForm');
  const el = f.elements;
  const players = [...$('#playerRows').querySelectorAll('[name=player]')].map(i => i.value.trim()).filter(Boolean);
  const mode = MODES[el.mode.value] ? el.mode.value : '';
  if (!f.dataset.id) {
    const c = Object.assign(newCampaign(newest().number + 1), { players, mode });
    data.campaigns.push(c);
    ui.campaign = c.id;
    ui.q = '';
    commit(`Add campaign #${c.number}`);
    toast(`Started campaign #${c.number}`);
    return true;
  }
  const c = data.campaigns.find(x => x.id === f.dataset.id);
  const ending = ENDINGS.includes(el.ending.value) ? el.ending.value : '';
  // A number field gives '' for anything that isn't a number, so ask instead of dropping what was typed.
  const score = ending ? wholeNumber(el.score.value) : '';
  if (ending && score === '' && (el.score.value || el.score.validity.badInput)) { toast('Points are a whole number'); el.score.focus(); return false; }
  const ends = ending && !c.ending;
  const reopens = !ending && c.ending;
  Object.assign(c, {
    players, mode, defeats: Math.max(0, parseInt(el.defeats.value, 10) || 0),
    // Picking "Not ended" reopens the campaign, which clears its score too.
    ended: ending ? c.ended || new Date().toISOString() : '',
    ending,
    score,
    readonly: !!ending && el.readonly.checked,
  });
  commit(ends ? `End campaign #${c.number} at ending #${ending}` : `${reopens ? 'Reopen' : 'Edit'} campaign #${c.number}`);
  if (ends) toast(`Campaign #${c.number} ended at ending #${ending}`);
  return true;
}

// ---------- Loading & saving ----------

const b64encode = s => { let bin = ''; new TextEncoder().encode(s).forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
const b64decode = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

async function gh(path, opts = {}) {
  const res = await fetch('https://api.github.com' + path, {
    // GitHub lets browsers reuse an answer for a minute, which would bring back data.json from before a save.
    cache: 'no-store',
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${conn.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    const err = new Error((await res.json().catch(() => ({}))).message || res.statusText);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function repoSettings() {
  try { const saved = JSON.parse(store.get(LS.repo)); if (saved?.owner) return saved; } catch {}
  let { owner, repo, branch } = CONFIG;
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (m) {
    const seg = location.pathname.split('/').filter(Boolean)[0];
    owner ||= m[1];
    repo ||= seg && !seg.includes('.') ? seg : location.hostname;
  }
  return { owner, repo, branch };
}

// Asks what to do with unsaved changes from an earlier visit; they stay in this browser until that's answered.
// The question is on the page because browsers answer confirm() with "no" by themselves in a background tab.
function offerDraft() {
  let d;
  try { d = JSON.parse(store.get(LS.draft)); } catch {}
  if (!d?.data) return;
  // A draft from before campaigns holds every location in one list; restoring it would undo the split.
  if ((d.data.version ?? 1) < 5) {
    store.del(LS.draft);
    toast(`Dropped unsaved changes from ${fmtDate(d.at)}: they were made before campaigns were added`);
    return;
  }
  // updatedAt changes with every save, so a draft that did get saved differs only there.
  const content = x => JSON.stringify({ ...x, updatedAt: null });
  if (content(migrate(d.data)) === content(data)) { store.del(LS.draft); return; }
  draft = d;
  const ours = d.sent && d.sent === savedAt;
  const moved = !ours && (d.sha && remoteSha ? d.sha !== remoteSha : d.from !== savedAt);
  $('#draftText').textContent = `This browser has changes from ${fmtDate(d.at)} that weren’t saved. To decide later, close this page: they stay here.`;
  $('#draftWarning').hidden = !moved;
  $('#draftDialog').showModal();
}

function closeDraft() {
  draft = null;
  $('#draftDialog').close();
}

async function connect(c) {
  conn = c;
  await gh(`/repos/${c.owner}/${c.repo}`);
  try {
    const file = await gh(`/repos/${c.owner}/${c.repo}/contents/${CONFIG.path}?ref=${encodeURIComponent(c.branch)}`);
    data = migrate(JSON.parse(b64decode(file.content)));
    remoteSha = file.sha;
  } catch (e) {
    if (e.status !== 404) throw e;
    data = emptyData();
    remoteSha = null;
  }
  store.set(LS.token, c.token);
  store.set(LS.repo, JSON.stringify({ owner: c.owner, repo: c.repo, branch: c.branch }));
  mode = 'github';
  dirty = false;
  savedAt = data.updatedAt;
  loaded = true;
  missing.delete(CONFIG.path);
  render();
  $('#connectDialog').close();
  offerDraft();
}

async function save(message = 'Update campaign tracker') {
  if (saving) { queuedSave = message; return; }
  data.updatedAt = new Date().toISOString();
  const at = data.updatedAt;
  const json = JSON.stringify(data, null, 2) + '\n';
  if (mode === 'local') {
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([json], { type: 'application/json' })),
      download: 'data.json',
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    dirty = false;
    savedAt = at;
    store.del(LS.draft);
    renderChrome();
    toast('Downloaded data.json — commit it to the repository to publish');
    return;
  }
  const sent = edits;
  sentAt = at;
  storeDraft();
  saving = true;
  renderChrome();
  try {
    const res = await gh(`/repos/${conn.owner}/${conn.repo}/contents/${CONFIG.path}`, {
      method: 'PUT',
      body: JSON.stringify({ message, content: b64encode(json), branch: conn.branch, ...(remoteSha ? { sha: remoteSha } : {}) }),
    });
    remoteSha = res.content.sha;
    savedAt = at;
    // Changes made while this was saving aren't on GitHub yet: they stay unsaved, and in the draft.
    if (edits === sent) {
      dirty = false;
      store.del(LS.draft);
    } else {
      storeDraft();
    }
    toast('Saved — viewers see it within a minute or two');
  } catch (e) {
    toast(e.status === 409 ? 'data.json changed on GitHub since you loaded it. Log out and back in to reload it.' : `Save failed: ${e.message}`);
  } finally {
    saving = false;
    renderChrome();
    if (queuedSave) { const next = queuedSave; queuedSave = null; save(next); }
  }
}

async function load() {
  const get = path => fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' })
    .then(res => { if (!res.ok) throw new Error(res.status); return res.json(); });
  // The atlas has to be in before the data is migrated (port notes come from it).
  const [map, saved] = await Promise.allSettled([get(CONFIG.atlas), get(CONFIG.path)]);
  atlas = map.value ?? {};
  if (map.status === 'rejected') missing.add(CONFIG.atlas);
  try {
    if (saved.status === 'rejected') throw saved.reason;
    data = migrate(saved.value);
    savedAt = data.updatedAt;
    loaded = true;
  } catch {
    missing.add(CONFIG.path);
  }
  render();
  const token = store.get(LS.token);
  if (token) {
    connect({ ...repoSettings(), token }).catch(e => {
      mode = 'view';
      conn = null;
      toast(`Editor login failed: ${e.message}`);
      render();
    });
  }
}

// ---------- Events ----------

const actions = {
  tab(el) { tab = el.dataset.v; history.replaceState(null, '', '#' + tab); render(); window.scrollTo(0, 0); },
  status(el) { ui.status = el.dataset.v; render(); },
  sort(el) { ui.sort = el.dataset.v; render(); },
  'goto-loc'(el) {
    const loc = findLoc(el.dataset.loc);
    $('dialog[open]')?.close();
    tab = 'locations';
    ui.q = '#' + loc.number;
    ui.status = 'all';
    history.replaceState(null, '', '#locations');
    render();
    window.scrollTo(0, 0);
  },
  'toggle-opt'(el) { const loc = findLoc(el.dataset.loc); const o = loc.options[el.dataset.i]; o.done = !o.done; touch(loc); },
  'toggle-kw'(el) { const k = camp().keywords.find(x => x.name === el.dataset.kw); k.done = !k.done; commit(); },
  'toggle-totem'(el) {
    const c = camp();
    const name = el.dataset.totem;
    c.totems = c.totems.includes(name) ? c.totems.filter(n => n !== name) : [...c.totems, name];
    commit();
  },
  'new-loc'() { openLocDialog(null); },
  'edit-loc'(el) { openLocDialog(el.dataset.loc); },
  'add-opt'() { appendRow($('#optRows'), optRowHtml({ keywords: [], done: false, note: '' }, 'kw')); },
  'add-none'() { appendRow($('#optRows'), optRowHtml({ keywords: [], done: false, note: '' }, 'none')); },
  'toggle-dungeon'(el) { const loc = findLoc(el.dataset.loc); loc.dungeonDone = !loc.dungeonDone; touch(loc); },
  visit(el) {
    const loc = findLoc(el.dataset.loc);
    loc.visits.push(new Date().toISOString());
    commit(`Visit location #${loc.number}`);
    toast(`Logged a visit to #${loc.number}`);
  },
  'add-visit'() { appendRow($('#visitRows'), visitRowHtml(new Date().toISOString())); },
  'add-adv'() { appendRow($('#advRows'), advRowHtml({ card: '', name: '' })); },
  'add-quest'() { appendRow($('#questRows'), questRowHtml({ name: '', quest: '', done: false })); },
  'remove-row'(el) { el.closest('li').remove(); },
  'delete-loc'() {
    const loc = findLoc($('#locForm').dataset.id);
    if (!confirm(`Delete location #${loc.number}${loc.name ? ` (${loc.name})` : ''}? Its keywords stay in the list.`)) return;
    const c = camp();
    c.locations = c.locations.filter(l => l !== loc);
    $('#locDialog').close();
    commit(`Delete location #${loc.number}`);
  },
  'edit-kw'(el) { openKwDialog(el.dataset.kw); },
  'delete-kw'() {
    const name = $('#kwForm').dataset.kw;
    if (!confirm(`Remove ${name} from the keywords we have? Locations that need it will show it as missing again.`)) return;
    const c = camp();
    c.keywords = c.keywords.filter(k => k.name !== name);
    $('#kwDialog').close();
    commit(`Remove keyword ${name}`);
  },
  'got-kw'(el) { addKeyword(el.dataset.kw); },
  'new-campaign'() { openCampDialog(null); },
  'edit-campaign'() { openCampDialog(camp()); },
  'add-player'() { appendRow($('#playerRows'), playerRowHtml('')); },
  'end-campaign'() {
    const el = $('#campForm').elements;
    if (!el.ending.value) { toast('Pick the ending the campaign reached first'); el.ending.focus(); return; }
    if (saveCampDialog()) $('#campDialog').close();
  },
  'delete-campaign'() {
    const c = data.campaigns.find(x => x.id === $('#campForm').dataset.id);
    if (!canDeleteCamp(c)) return;
    const n = c.keywords.length;
    if (!confirm(`Delete campaign #${c.number}?${n ? ` Its ${n} keyword${n === 1 ? '' : 's'} go${n === 1 ? 'es' : ''} with it.` : ''}`)) return;
    data.campaigns = data.campaigns.filter(x => x !== c);
    ui.campaign = '';
    $('#campDialog').close();
    commit(`Delete campaign #${c.number}`);
  },
  'close-dialog'(el) { el.closest('dialog').close(); },
  editor() {
    const f = $('#connectForm');
    const s = repoSettings();
    f.elements.owner.value = s.owner;
    f.elements.repo.value = s.repo;
    f.elements.branch.value = s.branch || 'main';
    $('#connectError').hidden = true;
    $('#connectDialog').showModal();
    (s.owner && s.repo ? f.elements.token : f.elements.owner).focus();
  },
  'edit-local'() {
    // Without the real data, the download would replace every campaign with an empty one.
    if (!loaded) {
      $('#connectError').textContent = `${CONFIG.path} hasn’t been loaded, so there’s nothing to edit. Reload the page and try again.`;
      $('#connectError').hidden = false;
      return;
    }
    $('#connectDialog').close();
    mode = 'local';
    render();
    offerDraft();
    toast('Editing locally — use “Download data.json” to export your changes');
  },
  'restore-draft'() {
    data = migrate(draft.data);
    dirty = true;
    edits++;
    closeDraft();
    render();
  },
  'discard-draft'() {
    store.del(LS.draft);
    closeDraft();
  },
  save() { save(); },
  disconnect() {
    if (dirty && !confirm('You have unsaved changes. They stay as a draft in this browser. Leave the editor anyway?')) return;
    store.del(LS.token);
    location.reload();
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el, e);
});

// The question about unsaved changes stays until one of its buttons answers it, so no new change can replace the draft.
$('#draftDialog').addEventListener('cancel', e => e.preventDefault());
$('#draftDialog').addEventListener('close', e => { if (draft) e.target.showModal(); });

// A click next to a dialog closes it, but only if it started there too: selecting text can end outside the dialog.
let pressed = null;
document.addEventListener('mousedown', e => { pressed = e.target; });
document.querySelectorAll('dialog:not(#draftDialog)').forEach(d => d.addEventListener('click', e => { if (e.target === d && pressed === d) d.close(); }));

document.addEventListener('input', e => {
  if (e.target.dataset.input === 'q') { ui.q = e.target.value; $('#locList').innerHTML = locList(owned()); }
  if (e.target.dataset.input === 'sort') { ui.sort = e.target.value; render(); }
  // Another campaign has other locations, so a search for this one's would find nothing there.
  if (e.target.dataset.input === 'campaign') { ui.campaign = e.target.value; ui.q = ''; render(); }
  if (e.target === $('#campForm').elements.ending) showEndingFields();
  if (e.target === $('#locForm').elements.number) suggestFromMap();
  if (e.target.name === 'card') e.target.closest('li').querySelector('.c-hint').innerHTML = totemHint(e.target.value);
  if (e.target.name === 'qkw') suggestQuest(e.target.closest('li'));
  if (e.target.name === 'qcard') e.target.dataset.edited = e.target.value ? '1' : '';
  if (e.target.name === 'done') e.target.dataset.edited = '1';
  if (e.target.name === 'notes') e.target.dataset.auto = '';
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'locForm') {
    if (saveLocDialog()) $('#locDialog').close();
  } else if (f.id === 'kwForm') {
    if (saveKwDialog()) $('#kwDialog').close();
  } else if (f.id === 'campForm') {
    if (saveCampDialog()) $('#campDialog').close();
  } else if (f.dataset.form === 'add-kw') {
    if (addKeyword(f.elements.kw.value, f.elements.gainedAt.value, f.elements.quest.value)) $('[data-form=add-kw] [name=kw]').focus();
  } else if (f.id === 'connectForm') {
    const el = f.elements;
    const c = { owner: el.owner.value.trim(), repo: el.repo.value.trim(), branch: el.branch.value.trim() || 'main', token: el.token.value.trim() };
    if (!c.owner || !c.repo || !c.token) return;
    const btn = f.querySelector('.btn.primary');
    btn.disabled = true;
    try {
      await connect(c);
      el.token.value = '';
      toast('Connected — remember to hit Save after making changes');
    } catch (err) {
      conn = null;
      $('#connectError').textContent = err.status === 401 ? 'GitHub rejected this token.'
        : err.status === 404 ? 'Repository not found, or the token has no access to it.' : `Couldn’t connect: ${err.message}`;
      $('#connectError').hidden = false;
    } finally {
      btn.disabled = false;
    }
  }
});

window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

load();
