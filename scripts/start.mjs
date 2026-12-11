#!/usr/bin/env node
// מפעיל "מהמחשב הנייד": מתקין תלויות בפעם הראשונה, בוחר פורט פנוי, מעלה את השרת, ופותח את מסך המארח (/host)
// בחלון אפליקציה של Chrome / Edge / Chromium. כשהחלון נסגר, השרת נשמר ונסגר, ושום דבר לא נשאר לרוץ.
// בלי תלויות חיצוניות (רץ גם לפני npm ci). דגלים: --no-open  --port N  --case ID  --prepare  --no-watchdog
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const LOG_FILE = path.join(DATA_DIR, 'launcher.log');
const LOCK_FILE = path.join(DATA_DIR, 'launcher.lock');
const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
// קודי יציאה (scripts/windows/launch.ps1 מתרגם אותם להודעה בעברית)
export const EXIT = { ok: 0, usage: 1, deps: 2, server: 3, node: 4 };

// ---------- ארגומנטים ----------
export function parseArgs(argv) {
  const o = { open: true, port: null, caseId: null, prepare: false, watchdog: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => (a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i]);
    if (a === '--no-open') o.open = false;
    else if (a === '--prepare') o.prepare = true;
    else if (a === '--no-watchdog') o.watchdog = false;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--port' || a.startsWith('--port=')) {
      const n = Number(val());
      if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`--port: מספר פורט לא תקין / invalid port`);
      o.port = n;
    } else if (a === '--case' || a.startsWith('--case=')) {
      const id = String(val() || '');
      if (!/^[\w-]+$/.test(id)) throw new Error('--case: מזהה תיק לא תקין / invalid case id');
      o.caseId = id;
    } else throw new Error(`דגל לא מוכר / unknown flag: ${a}`);
  }
  return o;
}

// ---------- לוג: למסוף וגם לקובץ (במצב נסתר ב-Windows אין מסוף) ----------
let logStream = null;
function openLog() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 512 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.old');
    logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
    logStream.on('error', () => (logStream = null));
  } catch {}
}
const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
function toFile(text) {
  try {
    logStream?.write(text.split('\n').map((l) => `${stamp()}  ${l}`).join('\n') + '\n');
  } catch {}
}
function log(...parts) {
  const text = parts.join(' ');
  console.log(text);
  toFile(text);
}
function logErr(...parts) {
  const text = parts.join(' ');
  console.error(text);
  toFile(`! ${text}`);
}

// ---------- תלויות ----------
const depsReady = () => ['ws', 'qrcode-generator'].every((d) => fs.existsSync(path.join(ROOT, 'node_modules', d, 'package.json')));

/** npm שמגיע עם ה-Node שמריץ אותנו (גם Node נייד בתיקיית runtime), בלי להישען על PATH */
function npmCommand() {
  const dir = path.dirname(process.execPath);
  for (const cli of [path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')]) {
    if (fs.existsSync(cli)) return { cmd: process.execPath, pre: [cli], shell: false };
  }
  return { cmd: 'npm', pre: [], shell: WIN }; // npm.cmd ב-Windows דורש shell
}

function ensureDeps() {
  if (depsReady()) return Promise.resolve(false);
  log('התקנה ראשונה: מורידים את רכיבי השרת (פחות מ-1MB, דורש אינטרנט)…');
  log('First run: installing server dependencies (needs internet)…');
  const { cmd, pre, shell } = npmCommand();
  const args = [...pre, fs.existsSync(path.join(ROOT, 'package-lock.json')) ? 'ci' : 'install', '--omit=dev', '--no-audit', '--no-fund'];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: ROOT, shell, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    p.stdout.on('data', (d) => log(String(d).trimEnd()));
    p.stderr.on('data', (d) => log(String(d).trimEnd()));
    p.on('error', (e) => reject(new Error(`npm לא הופעל / could not run npm: ${e.message}`)));
    p.on('exit', (code) => (code === 0 && depsReady() ? resolve(true) : reject(new Error(`npm נכשל (קוד ${code}) / npm failed`))));
  });
}

// ---------- פורט ----------
function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    // בלי host: כמו השרת עצמו (כל הממשקים)
    s.listen(port, () => s.close(() => resolve(true)));
  });
}
export async function pickPort(preferred = 8080, tries = 20) {
  for (let p = preferred; p < preferred + tries && p <= 65535; p++) if (await portFree(p)) return p;
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

// ---------- מופע יחיד ----------
function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}
async function hostInfo(port, timeoutMs = 1500) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/host/info`, { signal: ctl.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
/** מופע שכבר רץ (קובץ נעילה עם PID חי ושרת שעונה), או null */
async function runningInstance() {
  try {
    const lock = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
    if (!Number.isInteger(lock.pid) || !Number.isInteger(lock.port) || lock.pid === process.pid || !pidAlive(lock.pid)) return null;
    return (await hostInfo(lock.port)) ? lock : null;
  } catch {
    return null;
  }
}
const writeLock = (port) => fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, port, startedAt: new Date().toISOString() }));
function removeLock() {
  try {
    if (JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')).pid === process.pid) fs.unlinkSync(LOCK_FILE);
  } catch {}
}

// ---------- דפדפן ----------
function onPath(names) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const n of names) for (const d of dirs) if (fs.existsSync(path.join(d, n))) return path.join(d, n);
  return null;
}
/** ב-Windows: Edge קודם (קיים בכל Windows, ורק בו יש קולות עבריים טבעיים: Avri / Hila), אחריו Chrome ו-Chromium. במק ובלינוקס: Chrome קודם. LC_BROWSER גובר */
export function findBrowser(env = process.env, platform = process.platform, exists = fs.existsSync) {
  if (env.LC_BROWSER && exists(env.LC_BROWSER)) return env.LC_BROWSER;
  let list = [];
  if (platform === 'win32') {
    const bases = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA, env.ProgramW6432].filter(Boolean);
    for (const rel of ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe', 'Chromium\\Application\\chrome.exe']) {
      for (const b of bases) list.push(path.win32.join(b, rel));
    }
  } else if (platform === 'darwin') {
    for (const app of ['Google Chrome.app/Contents/MacOS/Google Chrome', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge', 'Chromium.app/Contents/MacOS/Chromium']) {
      list.push(`/Applications/${app}`, path.join(env.HOME || '', 'Applications', app));
    }
  } else {
    return onPath(['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable']);
  }
  return list.find((f) => exists(f)) || null;
}
export function browserArgs(url, profileDir, { fullscreen = false } = {}) {
  return [
    `--app=${url}`,
    `--user-data-dir=${profileDir}`,
    '--autoplay-policy=no-user-gesture-required', // הקול בטלוויזיה עובד בלי לחיצה
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-mode', // סגירת החלון סוגרת את התהליך
    '--disable-features=Translate',
    '--hide-crash-restore-bubble',
    fullscreen ? '--start-fullscreen' : '--start-maximized',
  ];
}
function openDefault(url) {
  const [cmd, args] = WIN ? ['cmd', ['/c', 'start', '""', url]] : MAC ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
    p.on('error', () => {});
    p.unref();
    return true;
  } catch {
    return false;
  }
}
function startFullscreenSetting() {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'host-settings.json'), 'utf8')).startFullscreen === true;
  } catch {
    return false;
  }
}
/** מריץ PowerShell נסתר עם פקודה מקודדת (עברית ומירכאות עוברות בשלום) */
function powershell(script, opts = {}) {
  return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true, ...opts });
}
/** Windows: מביא לחזית חלון קיים של המשחק לפי הכותרת. מחזיר true אם נמצא */
function focusExisting() {
  if (!WIN) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const p = powershell("$w = New-Object -ComObject WScript.Shell; if ($w.AppActivate('ליל חקירה')) { exit 0 } else { exit 1 }");
      p.on('error', () => resolve(false));
      p.on('exit', (code) => resolve(code === 0));
    } catch {
      resolve(false);
    }
  });
}

// ---------- המחשב נשאר ער (מאמץ סביר, בלי תלויות) ----------
function keepAwake() {
  return new Promise((resolve) => {
    let p = null;
    try {
      if (WIN) {
        // ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED, מתחדש כל חצי דקה, ונסגר לבד כשהמפעיל נסגר
        p = powershell(
          `$s = Add-Type -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint e);' -Name Awake -Namespace LeilChakira -PassThru; ` +
            `while ($true) { [void]$s::SetThreadExecutionState([uint32]2147483651); Start-Sleep -Seconds 30; if (-not (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue)) { exit } }`,
        );
      } else if (MAC) {
        p = spawn('caffeinate', ['-dimsu', '-w', String(process.pid)], { stdio: 'ignore' });
      } else if (onPath(['systemd-inhibit'])) {
        p = spawn('systemd-inhibit', ['--what=idle:sleep', '--who=Leil Chakira', '--why=Game night in progress', 'tail', `--pid=${process.pid}`, '-f', '/dev/null'], { stdio: 'ignore' });
      }
    } catch {}
    if (!p) return resolve(null);
    let done = false;
    const finish = (v) => !done && ((done = true), resolve(v));
    p.on('error', () => finish(null));
    p.on('exit', () => finish(null));
    setTimeout(() => finish(p), 700);
  });
}

// ---------- הריצה ----------
async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    return EXIT.usage;
  }
  if (opts.help) {
    console.log('node scripts/start.mjs [--no-open] [--port N] [--case ID] [--prepare] [--no-watchdog]');
    return EXIT.ok;
  }
  if (Number(process.versions.node.split('.')[0]) < 18) {
    console.error(`דרוש Node.js 18 ומעלה (מותקן ${process.versions.node}). Node.js 18+ is required: https://nodejs.org/`);
    return EXIT.node;
  }
  openLog();
  toFile(`--- start ${process.argv.slice(2).join(' ')} (node ${process.versions.node}, ${process.platform} ${os.release()})`);

  try {
    await ensureDeps();
  } catch (e) {
    logErr(e.message);
    logErr('בדקו שיש חיבור לאינטרנט ונסו שוב. Check the internet connection and try again.');
    return EXIT.deps;
  }
  if (opts.prepare) {
    log('הכול מותקן. Ready.');
    return EXIT.ok;
  }

  const browser = opts.open ? findBrowser() : null;
  const profileDir = path.join(DATA_DIR, 'browser-profile');
  const launchWindow = (url) => {
    if (!browser) return openDefault(url) ? { app: false, proc: null } : null;
    try {
      const proc = spawn(browser, browserArgs(url, profileDir, { fullscreen: startFullscreenSetting() }), { stdio: 'ignore', windowsHide: false });
      proc.on('error', (e) => logErr('הדפדפן לא נפתח / browser failed:', e.message));
      return { app: true, proc };
    } catch (e) {
      logErr('הדפדפן לא נפתח / browser failed:', e.message);
      return openDefault(url) ? { app: false, proc: null } : null;
    }
  };

  // מופע יחיד: אם המשחק כבר רץ, רק מביאים את החלון שלו (או פותחים חלון חדש על אותו שרת)
  const other = await runningInstance();
  if (other) {
    const url = `http://localhost:${other.port}/host/`;
    log(`המשחק כבר רץ (פורט ${other.port}). Already running: ${url}`);
    if (opts.open && !(await focusExisting())) launchWindow(url)?.proc?.unref();
    return EXIT.ok;
  }
  // נעילה שנשארה מהפעלה שנקטעה (כיבוי המחשב, תהליך שנהרג)
  try {
    fs.unlinkSync(LOCK_FILE);
  } catch {}

  const port = await pickPort(opts.port || Number(process.env.PORT) || 8080);
  if (opts.port && port !== opts.port) log(`פורט ${opts.port} תפוס, עוברים ל-${port}. Port ${opts.port} is busy, using ${port}.`);
  const awake = await keepAwake();
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR,
    LC_LAUNCHER: '1',
    LC_KEEP_AWAKE: awake ? '1' : '0',
    LC_AUTOPLAY: browser ? '1' : '0',
  };
  if (opts.caseId) env.CASE = opts.caseId;
  // חלון שנסגר = המשחק נסגר. בלי חלון (--no-open) אין מה לשמור עליו
  if (opts.open && opts.watchdog) env.HOST_WATCHDOG_MS = process.env.HOST_WATCHDOG_MS || '60000';
  else delete env.HOST_WATCHDOG_MS;

  let server = null;
  let closing = false;
  let win = null;
  let restarts = 0;
  let finish;
  const done = new Promise((r) => (finish = r));

  function startServer() {
    const startedAt = Date.now();
    server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });
    server.stdout.on('data', (d) => log(String(d).trimEnd()));
    server.stderr.on('data', (d) => logErr(String(d).trimEnd()));
    server.on('error', (e) => logErr('השרת לא עלה / server failed to start:', e.message));
    server.on('exit', (code, signal) => {
      if (closing) return;
      // יציאה מסודרת של השרת עצמו: ״לסגור את המשחק״ במסך המארח, או שהחלון נסגר (כלב השמירה)
      if (code === 0) return stop(EXIT.ok, true);
      if (Date.now() - startedAt > 60000) restarts = 0;
      if (++restarts > 5) {
        logErr(`השרת נפל שוב ושוב (קוד ${code ?? signal}). The server keeps crashing.`);
        return stop(EXIT.server);
      }
      logErr(`השרת נעצר (קוד ${code ?? signal}). מעלים מחדש… Restarting the server…`);
      setTimeout(() => !closing && startServer(), 1000);
    });
  }

  function stop(code, closeWindow = false) {
    if (closing) return;
    closing = true;
    const end = () => {
      try {
        awake?.kill();
      } catch {}
      // החלון שלנו נסגר יחד עם המשחק (רק מופע ייעודי שאנחנו פתחנו)
      try {
        if (closeWindow && win?.proc && win.proc.exitCode === null) win.proc.kill();
      } catch {}
      removeLock();
      toFile(`--- stop (${code})`);
      finish(code);
    };
    if (!server || server.exitCode !== null || server.signalCode) return end();
    const force = setTimeout(() => {
      try {
        server.kill();
      } catch {}
    }, 5000);
    server.once('exit', () => {
      clearTimeout(force);
      end();
    });
    try {
      // ערוץ ה-IPC עובד גם ב-Windows, שם אין SIGTERM אמיתי
      if (server.connected) server.send('shutdown');
      else server.kill('SIGTERM');
    } catch {
      try {
        server.kill();
      } catch {}
    }
  }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(EXIT.ok, true));

  startServer();
  let info = null;
  for (let i = 0; i < 80 && !info && !closing; i++) {
    await new Promise((r) => setTimeout(r, 250));
    info = await hostInfo(port, 1000);
  }
  if (closing) return done;
  if (!info) {
    logErr('השרת לא עונה. The server did not answer in time.');
    stop(EXIT.server);
    return done;
  }
  writeLock(port);

  const hostUrl = `http://localhost:${port}/host/`;
  log('');
  log(`ליל חקירה רץ. מסך המארח (במחשב הזה): ${hostUrl}`);
  if (info.interfaces.length) {
    log('הכתובת לטלפונים (אותה רשת Wi-Fi) / Phones on the same Wi-Fi:');
    for (const i of info.interfaces) log(`   ${i.url}   (${i.name})${i.selected ? '  <- QR' : ''}`);
  } else {
    log('המחשב לא מחובר לרשת. מתחברים ל-Wi-Fi, והכתובת תופיע במסך המארח. No network yet: connect to Wi-Fi.');
  }
  if (WIN) {
    log('חומת האש של Windows: אם קופץ חלון ״לאפשר גישה״ עבור Node.js, מסמנים ״רשתות פרטיות״ ולוחצים ״אפשר גישה״.');
    log('Windows Firewall: if asked about Node.js, tick "Private networks" and click "Allow access".');
  }
  log(awake ? 'המחשב יישאר ער בזמן המשחק. Sleep is blocked while this runs.' : 'כדאי לבטל הערב את מצב השינה של המחשב. Consider disabling sleep for tonight.');
  log(opts.open ? 'לסגירה: סוגרים את חלון המשחק (או Ctrl+C כאן). To quit: close the game window.' : 'לסגירה: Ctrl+C. To quit: Ctrl+C.');
  log('');

  if (opts.open) {
    win = launchWindow(hostUrl);
    if (!win) log(`לא הצלחנו לפתוח דפדפן. פתחו ידנית: ${hostUrl}`);
    else if (win.app) {
      // מופע ייעודי (פרופיל משלו) נשאר חי כל עוד החלון פתוח. אם התהליך יצא מיד, הוא מסר את החלון
      // למופע קיים של אותו פרופיל, ואז נשענים רק על כלב השמירה של השרת.
      const openedAt = Date.now();
      win.proc.on('exit', () => {
        if (closing) return;
        if (Date.now() - openedAt < 8000) return toFile('browser process handed off; relying on watchdog');
        log('חלון המשחק נסגר. שומרים וסוגרים. Window closed, shutting down.');
        setTimeout(() => stop(EXIT.ok), 1200);
      });
    } else log('נפתח בדפדפן ברירת המחדל. הקול בטלוויזיה יופעל בלחיצה אחת על המסך.');
  }
  return done;
}

const direct = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (direct) {
  main().then(
    (code) => {
      const exit = () => process.exit(code ?? 0);
      if (logStream) logStream.end(exit);
      else exit();
      setTimeout(exit, 1000);
    },
    (e) => {
      logErr('שגיאה לא צפויה / unexpected error:', e?.stack || String(e));
      process.exit(EXIT.server);
    },
  );
}
