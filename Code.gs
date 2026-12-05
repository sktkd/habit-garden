/**
 * Habit Garden storage for Google Sheets.
 * Gardens arrive already encrypted by the app. This script cannot read them, and neither can anyone
 * who opens the sheet.
 *
 * 1. Open your sheet, then Extensions > Apps Script, and paste this file in.
 * 2. Change INVITE_CODE below. People need it once, to create an account. Never put it on GitHub.
 * 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 */
const INVITE_CODE = 'CHANGE-ME';

const SHEET = 'Accounts';
const WIDTH = 26;            // account, sign-in check, updated, iv, then the encrypted garden
const CHUNK = 40000;         // a cell holds at most 50,000 characters
const MAX_DATA = CHUNK * (WIDTH - 4);
const MAX_TRIES = 8;         // wrong passwords allowed per account in 10 minutes

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const body = JSON.parse(e.postData.contents);
    if (!hex64(body.id) || !hex64(body.auth)) return fail('Bad request');
    if (body.action === 'register') return register(body);
    if (body.action === 'login') return login(body);
    if (body.action === 'save') return save(body);
    if (/^hood\./.test(body.action)) return hood(body);
    return fail('Unknown request');
  } catch (err) {
    console.error(err);
    return fail('The sheet script hit a problem');
  } finally {
    lock.releaseLock();
  }
}

function register(body) {
  if (INVITE_CODE === 'CHANGE-ME' || INVITE_CODE.length < 8) return fail('Set an invite code of 8 or more characters in the script');
  if (tooMany('invite')) return fail('Too many tries. Wait ten minutes.');
  if (body.invite !== INVITE_CODE) { miss('invite'); return fail('Wrong invite code'); }
  if (!goodBlob(body.blob, body.id)) return fail('Bad request');
  if (find(body.id)) return fail('That username is taken');
  write(sheet().getLastRow() + 1, body.id, digest(body.auth), body.blob);
  return reply({ ok: true });
}

function login(body) {
  const found = check(body);
  if (found.error) return fail(found.error);
  return reply({ ok: true, blob: found.account.blob });
}

function save(body) {
  const found = check(body);
  if (found.error) return fail(found.error);
  if (!goodBlob(body.blob, body.id)) return fail('Bad request');
  const current = found.account.blob;
  // never let an older garden overwrite a newer one
  if (current.updated > body.blob.updated) return reply({ ok: true, stale: true, blob: current });
  write(found.account.row, body.id, found.account.auth, body.blob);
  return reply({ ok: true });
}

// the same message for an unknown name and a wrong password
function check(body) {
  if (tooMany(body.id)) return { error: 'Too many tries. Wait ten minutes.' };
  const account = find(body.id);
  if (!account || account.auth !== digest(body.auth)) { miss(body.id); return { error: 'Wrong username or password' }; }
  return { account: account };
}

function tooMany(key) { return Number(CacheService.getScriptCache().get('miss-' + key) || 0) >= MAX_TRIES; }
function miss(key) {
  const cache = CacheService.getScriptCache();
  cache.put('miss-' + key, String(Number(cache.get('miss-' + key) || 0) + 1), 600);
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
function fail(message) { return reply({ ok: false, error: message }); }

function hex64(v) { return typeof v === 'string' && /^[a-f0-9]{64}$/.test(v); }
function goodBlob(b, id) {
  return !!b && b.v === 2 && b.id === id && isFinite(b.updated) &&
    typeof b.iv === 'string' && /^[A-Za-z0-9+\/=]{16,32}$/.test(b.iv) &&
    typeof b.data === 'string' && b.data.length <= MAX_DATA && /^[A-Za-z0-9+\/=]+$/.test(b.data);
}

// only a fingerprint of the sign-in value is kept
function digest(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text)
    .map(function (n) { return ('0' + (n & 255).toString(16)).slice(-2); }).join('');
}

function sheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let s = book.getSheetByName(SHEET);
  if (!s) {
    s = book.insertSheet(SHEET);
    s.getRange(1, 1, 1, 4).setValues([['Account', 'Sign-in check', 'Updated', 'Lock value']]);
    s.setFrozenRows(1);
  }
  return s;
}

// text cells start with "~" so the sheet never treats them as numbers or formulas
function find(id) {
  const s = sheet(), last = s.getLastRow();
  if (last < 2) return null;
  const ids = s.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] !== '~' + id) continue;
    const r = s.getRange(i + 2, 1, 1, WIDTH).getValues()[0].map(String);
    return {
      row: i + 2,
      auth: r[1].slice(1),
      blob: { v: 2, id: id, updated: Number(r[2]), iv: r[3].slice(1), data: r.slice(4).map(function (c) { return c.slice(1); }).join('') }
    };
  }
  return null;
}

function write(row, id, auth, blob) {
  const cells = ['~' + id, '~' + auth, blob.updated, '~' + blob.iv];
  for (let i = 0; i < blob.data.length; i += CHUNK) cells.push('~' + blob.data.slice(i, i + CHUNK));
  while (cells.length < WIDTH) cells.push('');
  sheet().getRange(row, 1, 1, WIDTH).setValues([cells]);
}

/* ---------- neighbours ----------
 * Only what a gardener chooses to show: a garden name, the shapes of the plants, and signs.
 * This part is NOT encrypted. It never holds habit names, calendars, login names or passwords.
 */
const GATES = ['Gates', ['Account', 'Garden ID', 'Garden name', 'Updated', 'Plants', 'Blocked']];
const SIGNS = ['Signs', ['Sign ID', 'Garden ID', 'From ID', 'X', 'Y', 'Message', 'Written']];
const MAX_SIGNS = 40;        // on one garden

function hood(body) {
  const found = check(body);
  if (found.error) return fail(found.error);
  const gates = table(GATES);
  const me = gates.rows.filter(function (r) { return r[0] === '~' + body.id; })[0];
  const what = body.action.slice(5);
  if (what === 'open') return hoodOpen(body, gates, me);
  if (what === 'list') return hoodList(body, gates, me);
  if (!me) return what === 'close' ? reply({ ok: true }) : fail('Open your own gate first');
  const signs = table(SIGNS);
  const mine = cut(me[1]);
  if (what === 'close') {
    drop(signs, function (r) { return cut(r[1]) === mine || cut(r[2]) === mine; });
    drop(gates, function (r) { return r === me; });
    return reply({ ok: true });
  }
  if (what === 'visit' || what === 'sign') {
    const there = gates.rows.filter(function (r) { return cut(r[1]) === body.pid; })[0];
    if (!there || blocks(there, body.id)) return fail('That gate is closed');
    if (what === 'visit') {
      return reply({ ok: true, name: cut(there[2]), plants: JSON.parse(cut(there[4])), signs: signsOn(body.pid, mine, gates, signs) });
    }
    if (body.pid === mine) return fail('That is your own garden');
    const text = words(body.text, 140);
    if (!text) return fail('Write something on the sign');
    if (!isFinite(body.x) || !isFinite(body.y)) return fail('Bad request');
    const cache = CacheService.getScriptCache(), key = 'sign-' + body.id, used = Number(cache.get(key) || 0);
    if (used >= 20) return fail('That is a lot of signs. Wait ten minutes.');
    // one sign from each visitor in each garden: a new one moves it
    drop(signs, function (r) { return cut(r[1]) === body.pid && cut(r[2]) === mine; });
    if (signs.rows.filter(function (r) { return cut(r[1]) === body.pid; }).length >= MAX_SIGNS) return fail('No room for more signs there');
    cache.put(key, String(used + 1), 600);
    append(signs, ['~' + Utilities.getUuid(), '~' + body.pid, '~' + mine, spot(body.x), spot(body.y), '~' + text, Date.now()]);
    return reply({ ok: true, signs: signsOn(body.pid, mine, gates, signs) });
  }
  if (what === 'unsign') {
    const sign = signs.rows.filter(function (r) { return cut(r[0]) === body.sid; })[0];
    if (!sign) return reply({ ok: true });
    const owner = cut(sign[1]) === mine, author = cut(sign[2]) === mine;
    if (!owner && !author) return fail('That is not your sign to move');
    if (owner && body.block) {
      const who = gates.rows.filter(function (r) { return cut(r[1]) === cut(sign[2]); })[0];
      if (who) {
        const list = cut(me[5]).split(',').filter(String).concat(digest(cut(who[0]))).slice(-200);
        gates.tab.getRange(gates.rows.indexOf(me) + 2, 6, 1, 1).setValues([['~' + list.join(',')]]);
      }
    }
    drop(signs, function (r) { return r === sign; });
    return reply({ ok: true });
  }
  return fail('Unknown request');
}

function hoodOpen(body, gates, me) {
  const name = words(body.name, 20);
  if (name.length < 2) return fail('A garden name needs 2 or more letters');
  const taken = gates.rows.some(function (r) { return r !== me && cut(r[2]).toLowerCase() === name.toLowerCase(); });
  if (taken) return fail('Another garden already has that name');
  if (!Array.isArray(body.plants) || body.plants.length > 120) return fail('Bad request');
  // rebuilt number by number, so nothing else can ride along
  const plants = body.plants.map(function (p) {
    const days = whole(p.d, 3, 365);
    return { s: whole(p.s, 0, 2147483647), d: days, n: whole(p.n, 0, days), st: whole(p.st, 0, 2), w: whole(p.w, 0, 1), x: spot(p.x), y: spot(p.y) };
  });
  const pid = me ? cut(me[1]) : Utilities.getUuid();
  const row = ['~' + body.id, '~' + pid, '~' + name, Date.now(), '~' + JSON.stringify(plants), me ? me[5] : '~'];
  if (me) gates.tab.getRange(gates.rows.indexOf(me) + 2, 1, 1, row.length).setValues([row]);
  else append(gates, row);
  return reply({ ok: true, pid: pid, name: name });
}

function hoodList(body, gates, me) {
  if (!me) return reply({ ok: true, me: null });
  const mine = cut(me[1]);
  const gardens = gates.rows.filter(function (r) { return r !== me && !blocks(r, body.id) && !blocks(me, cut(r[0])); })
    .map(function (r) {
      const plants = JSON.parse(cut(r[4]));
      return { pid: cut(r[1]), name: cut(r[2]), updated: Number(r[3]), plants: plants.length, blooms: plants.filter(function (p) { return p.st === 1; }).length };
    })
    .sort(function (a, b) { return b.updated - a.updated; });
  return reply({ ok: true, me: { pid: mine, name: cut(me[2]) }, gardens: gardens, signs: signsOn(mine, mine, gates, table(SIGNS)) });
}

function signsOn(pid, viewer, gates, signs) {
  const names = {};
  gates.rows.forEach(function (r) { names[cut(r[1])] = cut(r[2]); });
  return signs.rows.filter(function (r) { return cut(r[1]) === pid; }).map(function (r) {
    return { sid: cut(r[0]), from: names[cut(r[2])] || 'someone', x: Number(r[3]), y: Number(r[4]), text: cut(r[5]), at: Number(r[6]), mine: cut(r[2]) === viewer };
  });
}

// has this gate's owner blocked that account?
function blocks(gate, account) { return cut(gate[5]).split(',').indexOf(digest(account.replace(/^~/, ''))) >= 0; }
function cut(cell) { return String(cell).slice(1); }
function words(v, most) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : ''; }
function whole(v, low, high) { return Math.max(low, Math.min(high, Math.round(Number(v)) || 0)); }
function spot(v) { return whole(v, -5000, 5000); }

function table(kind) {
  const book = SpreadsheetApp.getActiveSpreadsheet(), width = kind[1].length;
  let tab = book.getSheetByName(kind[0]);
  if (!tab) {
    tab = book.insertSheet(kind[0]);
    tab.getRange(1, 1, 1, width).setValues([kind[1]]);
    tab.setFrozenRows(1);
  }
  const last = tab.getLastRow();
  return { tab: tab, rows: last < 2 ? [] : tab.getRange(2, 1, last - 1, width).getValues() };
}
function append(t, row) { t.tab.getRange(t.tab.getLastRow() + 1, 1, 1, row.length).setValues([row]); t.rows.push(row); }
function drop(t, when) {
  for (let i = t.rows.length - 1; i >= 0; i--) if (when(t.rows[i])) { t.tab.deleteRow(i + 2); t.rows.splice(i, 1); }
}
