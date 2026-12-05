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
