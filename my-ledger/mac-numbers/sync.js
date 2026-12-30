// Copies the ledger from Firestore into Apple Numbers. Run by launchd once a minute with: osascript -l JavaScript sync.js
// It only reads your own data, and stores no password: just a sign-in token in the macOS Keychain.
ObjC.import('Foundation');
function sh(cmd, args, input) {
  const t = $.NSTask.alloc.init, out = $.NSPipe.pipe, err = $.NSPipe.pipe, inp = $.NSPipe.pipe;
  t.launchPath = cmd; t.arguments = $(args); t.standardOutput = out; t.standardError = err; t.standardInput = inp;
  t.launch;
  if (input !== undefined) inp.fileHandleForWriting.writeData($(input).dataUsingEncoding(4));
  inp.fileHandleForWriting.closeFile;
  const str = d => ObjC.unwrap($.NSString.alloc.initWithDataEncoding(d, 4)) || '';
  const o = str(out.fileHandleForReading.readDataToEndOfFile), e = str(err.fileHandleForReading.readDataToEndOfFile);
  t.waitUntilExit;
  if (t.terminationStatus !== 0) throw new Error((e || o || cmd + ' failed').trim());
  return o;
}
const HOME = sh('/usr/bin/printenv', ['HOME']).trim(), DIR = HOME + '/Library/Application Support/Amar Hisab', STATE = DIR + '/years.json';
const read = f => { try { return sh('/bin/cat', [f]) } catch (e) { if (/No such file/.test(e.message)) return ''; throw e } };
const save = (f, s) => sh('/bin/sh', ['-c', 'umask 077; cat > "$1.tmp" && mv "$1.tmp" "$1"', 'sh', f], s);
// Tokens go to curl through stdin, so they never show in the process list
const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
function http(url, o) {
  o = o || {};
  const c = ['url = ' + q(url), 'silent', 'show-error', 'max-time = 30'];
  if (o.method) c.push('request = ' + q(o.method));
  if (o.token) c.push('header = ' + q('Authorization: Bearer ' + o.token));
  if (o.type) c.push('header = ' + q('Content-Type: ' + o.type));
  if (o.body !== undefined) c.push('data-raw = ' + q(o.body));
  const r = JSON.parse(sh('/usr/bin/curl', ['-K', '-'], c.join('\n') + '\n'));
  if (r.error) throw new Error('E_HTTP ' + (r.error.message || r.error));
  return r;
}
const keep = t => sh('/usr/bin/security', ['-i'], 'add-generic-password -U -a ledger -s my-ledger-sync -w ' + t + '\n');
function login(cfg) {
  const env = n => sh('/usr/bin/printenv', [n]).replace(/\n$/, '');
  const r = http('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + cfg.apiKey, { type: 'application/json', body: JSON.stringify({ email: env('LEDGER_EMAIL'), password: env('LEDGER_PASS'), returnSecureToken: true }) });
  keep(r.refreshToken);
}
const plain = v => 'mapValue' in v ? fields(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(plain) : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? +v.doubleValue : 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : null;
const fields = f => { const o = {}; for (const k in f || {}) o[k] = plain(f[k]); return o };

const HEAD = {
  Transactions: ['Date', 'Type', 'Category', 'Income', 'Expense', 'USD', 'Rate', 'Client', 'Note', 'ID'],
  Summary: ['Month', 'Income', 'Expense', 'Balance', 'ID'],
  Debts: ['Date', 'Person', 'Type', 'Total', 'Paid', 'Left', 'Due', 'Note', 'ID'],
  Budget: ['Category', 'Monthly limit', 'ID']
};
const SCRIPT=app=>`on typed(s)
if (length of s) is 2 then return ""
set v to text 3 thru -1 of s
if s starts with "n:" then return (v as number) / 100
if s starts with "d:" then
set x to current date
set time of x to 0
set day of x to 1
set year of x to ((text 1 thru 4 of v) as integer)
set month of x to ((text 6 thru 7 of v) as integer)
set day of x to ((text 9 thru 10 of v) as integer)
return x
end if
return v
end typed
on present(f)
set r to do shell script "/bin/ls -d " & quoted form of f & " 2>&1 || true"
if r contains "No such file" then return false
if r contains "not permitted" or r contains "denied" then error "E_LOOK " & r
return true
end present
on place(L, v)
repeat with i from 1 to count of L
if (item i of L) is v then return i
end repeat
return 0
end place
on run argv
set filePath to item 1 of argv
set runMode to item 2 of argv
set nS to (item 3 of argv) as integer
set k to 4
set sNames to {}
set sHeads to {}
repeat nS times
set end of sNames to item k of argv
set n to (item (k + 1) of argv) as integer
set end of sHeads to items (k + 2) thru (k + 1 + n) of argv
set k to k + 2 + n
end repeat
set recs to {}
repeat while k is less than or equal to (count of argv)
set si to (item k of argv) as integer
set op to item (k + 1) of argv
set rid to item (k + 2) of argv
set vals to {}
if op is "S" then
set n to (count of item si of sHeads) - 1
repeat with j from 1 to n
set end of vals to my typed(item (k + 2 + j) of argv)
end repeat
set k to k + 3 + n
else
set k to k + 3
end if
set end of recs to {si, op, rid, vals}
end repeat
set f to POSIX file filePath
set madeNew to false
set AppleScript's text item delimiters to "/"
set folderPath to (text items 1 thru -2 of filePath) as text
set AppleScript's text item delimiters to ""
if not present(folderPath) then error "E_ICLOUD " & folderPath
set fileExists to present(filePath)
if not fileExists and runMode is not "create" then error "E_OPEN The file is missing"
with timeout of 300 seconds
tell application "${app}"
set n0 to count of documents
if fileExists then
set d to missing value
try
set d to open f
on error m number e
error "E_OPEN " & m number e
end try
if d is missing value then error "E_OPEN Numbers could not read the file"
else
set d to make new document
set madeNew to true
end if
try
if madeNew then
repeat with i from 1 to nS
set nm to item i of sNames
set hs to item i of sHeads
if i is 1 then
set name of sheet 1 of d to nm
else
tell d to make new sheet with properties {name:nm}
end if
try
delete every table of sheet nm of d
end try
tell sheet nm of d to make new table with properties {name:nm, row count:2, column count:(count of hs)}
set t to table nm of sheet nm of d
try
set header column count of t to 0
end try
try
set header row count of t to 1
end try
repeat with j from 1 to count of hs
set value of cell j of row 1 of t to (item j of hs)
end repeat
end repeat
end if
if runMode is "rename" then
repeat with i from 1 to nS
set hs to item i of sHeads
set t to table 1 of sheet (item i of sNames) of d
if (value of cell (count of hs) of row 1 of t) is not "ID" then error "E_HEADER " & (item i of sNames)
repeat with j from 1 to count of hs
set value of cell j of row 1 of t to (item j of hs)
end repeat
end repeat
end if
repeat with i from 1 to nS
set hasOps to false
repeat with r in recs
if (item 1 of r) is i then set hasOps to true
end repeat
if hasOps then
set hs to item i of sHeads
set t to table 1 of sheet (item i of sNames) of d
set headVals to value of every cell of row 1 of t
set cols to {}
repeat with h in hs
set c to my place(headVals, contents of h)
if c is 0 then error "E_HEADER " & (item i of sNames) & ": " & (contents of h)
set end of cols to c
end repeat
set idc to last item of cols
set ids to value of every cell of column idc of t
repeat with r in recs
if (item 1 of r) is i then
set rid to item 3 of r
set rn to my place(ids, rid)
if (item 2 of r) is "D" then
if rn is greater than 1 then
if (row count of t) is 2 then
repeat with c in cols
set value of cell (contents of c) of row 2 of t to ""
end repeat
else
delete row rn of t
end if
set ids to value of every cell of column idc of t
end if
else
if rn is 0 then
set rc to row count of t
if rc is 2 and (value of cell idc of row 2 of t) is missing value and (value of cell (item 1 of cols) of row 2 of t) is missing value then
set rn to 2
set ids to {item 1 of ids, rid}
else
set row count of t to rc + 1
set rn to rc + 1
set end of ids to rid
end if
set value of cell idc of row rn of t to rid
end if
set vals to item 4 of r
repeat with j from 1 to count of vals
set value of cell (item j of cols) of row rn of t to (item j of vals)
end repeat
end if
end if
end repeat
end if
end repeat
if madeNew then
save d in f
else
save d
end if
on error m number e
if madeNew then
try
close d saving no
end try
end if
error m number e
end try
if madeNew then
set waited to 0
repeat while waited is less than 20 and not (my present(filePath))
delay 0.5
set waited to waited + 1
end repeat
if waited is 20 then error "E_SAVE The new file did not appear"
end if
if (count of documents) is greater than n0 then close d saving yes
end tell
end timeout
return "OK"
end run`;
function rows(months, debts, cfg) {
  const R = {}, n100 = v => 'n:' + Math.round(v * 100), txt = s => 't:' + String(s || '').replace(/^=/, '＝').replace(/\0/g, '');
  const cn = id => { const o = (cfg.cats || {})[id]; return o && o.n || 'No category' };
  for (const m in months) {
    let i = 0, x = 0, n = 0;
    for (const id in months[m]) {
      const e = months[m][id]; if (!e) continue; n++; if (e.k === 'in') i += e.a; else x += e.a;
      R['1|t-' + id] = ['d:' + e.d, txt(e.k === 'in' ? 'Income' : 'Expense'), txt(cn(e.c)), e.k === 'in' ? n100(e.a) : 'n:', e.k === 'ex' ? n100(e.a) : 'n:', e.u ? n100(e.u) : 'n:', e.r ? n100(e.r) : 'n:', txt(e.cl), txt(e.n)];
    }
    if (n) R['2|m-' + m] = ['d:' + m + '-01', n100(i), n100(x), n100(i - x)];
  }
  for (const id in debts) { const d = debts[id]; if (d) R['3|d-' + id] = ['d:' + d.d, txt(d.w), txt(d.k === 'lent' ? 'Owes me' : 'I owe'), n100(d.a), n100(d.p), n100(Math.max(0, d.a - d.p)), 'd:' + (d.due || ''), txt(d.n)] }
  for (const c in cfg.budgets || {}) if (cfg.budgets[c]) R['4|b-' + c] = [txt(cn(c)), n100(cfg.budgets[c])];
  return R;
}
// S is this year's record: which rows its file already holds
function toNumbers(R, S, year, keepS) {
  const docs = HOME + '/Library/Mobile Documents/com~apple~Numbers/Documents', file = docs + '/My Ledgers/' + year + '.numbers';
  let there = true; try { sh('/bin/ls', ['-d', file]) } catch (e) { if (/No such file/.test(e.message)) there = false; else throw new Error('E_LOOK ' + e.message) }
  if (!there) S.rows = {};
  const ops = [];
  for (const k in R) if (S.rows[k] !== JSON.stringify(R[k])) ops.push([k, 'S', R[k]]);
  for (const k in S.rows) if (!R[k]) ops.push([k, 'D', []]);
  if (!there && !ops.length) return 0;
  // Files made by an earlier version have Bangla headings: rename them once
  const rename = there && S.lang === 'bn';
  if (!ops.length && there && !rename) return 0;
  try { sh('/bin/ls', ['-d', docs]) } catch (e) { throw new Error((/No such file/.test(e.message) ? 'E_ICLOUD ' : 'E_LOOK ') + e.message) }
  try { sh('/bin/mkdir', ['-p', docs + '/My Ledgers']) } catch (e) { throw new Error('E_LOOK ' + e.message) }
  const app = sh('/bin/ls', ['/Applications']).split('\n').filter(n => /^Numbers[A-Za-z ]*\.app$/.test(n)).sort()[0];
  if (!app) throw new Error('E_APP');
  const H = HEAD, head = ['4']; for (const n in H) head.push(n, String(H[n].length), ...H[n]);
  for (let i = 0; i === 0 || i < ops.length; i += 40) {
    const part = ops.slice(i, i + 40), a = [];
    for (const [k, o, v] of part) a.push(k.split('|')[0], o, k.slice(2), ...v);
    sh('/usr/bin/osascript', ['-e', SCRIPT('/Applications/' + app), file, rename && !i ? 'rename' : there || i ? 'sync' : 'create', ...head, ...a]);
    for (const [k, o, v] of part) if (o === 'S') S.rows[k] = JSON.stringify(v); else delete S.rows[k];
    S.lang = 'en'; keepS();
  }
  return ops.length;
}
const SAY = m => /-1743/.test(m) ? 'On your Mac, open System Settings › Privacy & Security › Automation and allow osascript to control Numbers.'
  : /E_LOOK/.test(m) ? 'Your Mac blocks access to the Numbers folder. Check Privacy & Security › Files & Folders.'
  : /E_APP/.test(m) ? 'Numbers is not in the Applications folder.'
  : /E_ICLOUD/.test(m) ? 'There is no Numbers folder in iCloud Drive. Turn on iCloud Drive and open Numbers once.'
  : /E_OPEN/.test(m) ? 'The Numbers file could not be opened.'
  : /E_HEADER/.test(m) ? 'A column heading was changed in the Numbers file. Change it back.' : 'Something went wrong in Numbers: ' + m.slice(0, 200);
function main(argv) {
  const cfg = JSON.parse(read(DIR + '/config.json'));
  if (argv[0] === 'login') { login(cfg); return 'OK' }
  const a = http('https://securetoken.googleapis.com/v1/token?key=' + cfg.apiKey, { type: 'application/x-www-form-urlencoded', body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(sh('/usr/bin/security', ['find-generic-password', '-a', 'ledger', '-s', 'my-ledger-sync', '-w']).trim()) });
  if (a.refresh_token) keep(a.refresh_token);
  const root = 'https://firestore.googleapis.com/v1/projects/' + cfg.projectId + '/databases/(default)/documents/users/' + a.user_id + '/', tok = a.id_token;
  const all = c => { const o = {}; let p = ''; do { const r = http(root + c + '?pageSize=300' + (p ? '&pageToken=' + encodeURIComponent(p) : ''), { token: tok }); for (const d of r.documents || []) o[d.name.split('/').pop()] = fields(d.fields); p = r.nextPageToken } while (p); return o };
  const book = all('book'), seen = (book.touch || {}).t || 0, was = book.sync || {};
  let S; try { S = JSON.parse(read(STATE) || 'null') } catch (e) { S = null }
  S = S || {};
  // Nothing new since the last good run. After an error, try again every ten minutes.
  if (!Object.keys(S).some(y => S[y].lang === 'bn') && was.at && was.seen === seen && (!was.err || Date.now() - was.at < 600000)) return 'nothing new';
  let err = '', n = 0;
  try {
    const M = all('months'), months = {}; for (const m in M) months[m] = M[m].e || {};
    if (!Object.keys(months).length && Object.keys(S).some(y => Object.keys(S[y].rows).some(k => k[0] === '1'))) return 'the ledger is empty online, so Numbers was left alone';
    const cfg = book.settings || {}, debts = (book.debts || {}).e || {}, now = String(new Date().getFullYear()), pickY = (o, f) => { const r = {}; for (const k in o) if (f(k, o[k])) r[k] = o[k]; return r };
    const years = Object.keys(S).concat(Object.keys(months).filter(m => Object.keys(months[m]).some(k => months[m][k])).map(m => m.slice(0, 4)), Object.keys(debts).filter(k => debts[k]).map(k => debts[k].d.slice(0, 4)));
    for (const y of years.filter((y, i) => years.indexOf(y) === i).sort()) {
      const T = S[y] = S[y] || { lang: 'en', rows: {} };
      const R = rows(pickY(months, m => m.slice(0, 4) === y), pickY(debts, (k, d) => d && d.d.slice(0, 4) === y), cfg);
      // Limits belong to the current year. An older file keeps the limits it had.
      if (y !== now) { for (const k in R) if (k[0] === '4') delete R[k]; for (const k in T.rows) if (k[0] === '4') R[k] = JSON.parse(T.rows[k]) }
      n += toNumbers(R, T, y, () => save(STATE, JSON.stringify(S)));
    }
  } catch (e) { err = SAY(e.message); console.log(e.message) }
  http(root + 'book/sync', { method: 'PATCH', token: tok, type: 'application/json', body: JSON.stringify({ fields: { at: { integerValue: String(Date.now()) }, seen: { integerValue: String(seen) }, err: { stringValue: err } } }) });
  return err || n + ' rows written';
}
function run(argv) { return main(argv || []) }
