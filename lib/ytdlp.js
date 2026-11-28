import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const BIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin');
const isWin = process.platform === 'win32';
const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';

function assetName() {
  if (isWin) return 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  if (process.platform === 'android') return 'yt-dlp';            // Termux: zipapp (precisa de python)
  if (process.platform === 'linux') return os.arch() === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
  return 'yt-dlp';
}

function works(bin) {
  try { return spawnSync(bin, ['--version'], { timeout: 20000 }).status === 0; } catch { return false; }
}

let resolved = null;

/** Acha o yt-dlp: variável YTDLP_PATH > PATH do sistema > api/bin (baixa do GitHub se faltar). */
export async function ensureYtDlp() {
  if (resolved) return resolved;
  if (process.env.YTDLP_PATH && works(process.env.YTDLP_PATH)) return (resolved = process.env.YTDLP_PATH);
  if (works('yt-dlp')) return (resolved = 'yt-dlp');

  const local = path.join(BIN_DIR, isWin ? 'yt-dlp.exe' : 'yt-dlp');
  if (!works(local)) {
    fs.mkdirSync(BIN_DIR, { recursive: true });
    console.log('[API] Baixando yt-dlp do GitHub...');
    const res = await fetch(RELEASE + assetName(), { redirect: 'follow' }).catch(() => {
      throw new Error('Sem acesso ao GitHub para baixar o yt-dlp. Instale-o manualmente (pip install yt-dlp / pkg install yt-dlp) ou defina YTDLP_PATH.');
    });
    if (!res.ok) throw new Error(`Não consegui baixar o yt-dlp (HTTP ${res.status}). Instale manualmente ou defina YTDLP_PATH.`);
    fs.writeFileSync(local, Buffer.from(await res.arrayBuffer()));
    fs.chmodSync(local, 0o755);
    if (!works(local)) throw new Error('yt-dlp baixado mas não executa neste sistema (no Termux: pkg install python yt-dlp).');
  }
  return (resolved = local);
}

let cookieFromEnv;
/** Cookies: arquivo cookies.txt ao lado do server.js, YTDLP_COOKIES (caminho) ou conteúdo em YTDLP_COOKIES_B64 / YTDLP_COOKIES_TEXT. */
export function cookiesPath() {
  if (process.env.YTDLP_COOKIES) return process.env.YTDLP_COOKIES;
  const local = path.join(BIN_DIR, '..', 'cookies.txt');
  if (fs.existsSync(local)) return local;
  if (cookieFromEnv === undefined) {
    cookieFromEnv = '';
    let text = '';
    if (process.env.YTDLP_COOKIES_B64) text = Buffer.from(process.env.YTDLP_COOKIES_B64, 'base64').toString('utf8');
    else if (process.env.YTDLP_COOKIES_TEXT) text = process.env.YTDLP_COOKIES_TEXT.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    if (text.trim()) {
      const f = path.join(os.tmpdir(), 'nazuna-yt-cookies.txt');
      fs.writeFileSync(f, text.endsWith('\n') ? text : text + '\n', { mode: 0o600 });
      cookieFromEnv = f;
    }
  }
  return cookieFromEnv;
}

export async function runYtDlp(args, { timeout = 180000 } = {}) {
  const bin = await ensureYtDlp();
  const extra = [];
  const cookies = cookiesPath();
  if (cookies) extra.push('--cookies', cookies);
  // yt-dlp novo precisa de um runtime JavaScript para o YouTube; o Node serve (ex.: YTDLP_JS_RUNTIME=node)
  if (process.env.YTDLP_JS_RUNTIME) extra.push('--js-runtimes', process.env.YTDLP_JS_RUNTIME);
  if (process.env.YTDLP_PROXY) extra.push('--proxy', process.env.YTDLP_PROXY);
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['--no-playlist', ...extra, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('Tempo esgotado ao falar com o YouTube')); }, timeout);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (err.trim()) console.log('[yt-dlp]', err.trim().split('\n').slice(-6).join(' | ').slice(0, 600));
      if (code === 0) return resolve(out);
      const msg = err.split('\n').filter((l) => l.includes('ERROR')).pop() || err.trim().slice(-300) || `yt-dlp saiu com código ${code}`;
      reject(new Error(msg.replace(/^ERROR:\s*/, '')));
    });
  });
}
