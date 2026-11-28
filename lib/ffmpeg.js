// Renderização via ffmpeg (que o bot já exige) — evita dependências nativas como o sharp,
// que não têm binário pronto para Termux/Android.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const FONTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fonts');
const FONT = path.join(FONTS, 'LiberationSans-Regular.ttf');
const FONT_BOLD = path.join(FONTS, 'LiberationSans-Bold.ttf');

export function run(args, { cwd, timeout = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('ffmpeg demorou demais')); }, timeout);
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => { clearTimeout(timer); reject(new Error(e.code === 'ENOENT' ? 'ffmpeg não encontrado (instale: pkg install ffmpeg)' : e.message)); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve();
      const line = err.trim().split('\n').pop() || `ffmpeg saiu com código ${code}`;
      reject(new Error(/color|Invalid argument/i.test(line) ? `Parâmetro inválido (cor?): ${line}` : line));
    });
  });
}

/** Cria uma pasta temporária com a fonte copiada (font.ttf), roda fn(dir) e limpa depois. */
export async function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nazuna-render-'));
  try {
    fs.copyFileSync(FONT, path.join(dir, 'font.ttf'));
    fs.copyFileSync(FONT_BOLD, path.join(dir, 'fontb.ttf'));
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Avisa na inicialização se o ffmpeg não tem o que a API precisa. */
export function checkFfmpeg() {
  try {
    const f = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout || '';
    const e = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || '';
    const missing = [];
    if (!/\bdrawtext\b/.test(f)) missing.push('filtro drawtext (libfreetype)');
    if (!/libwebp/.test(e)) missing.push('encoder libwebp');
    if (missing.length) console.warn(`[API] ⚠️ Seu ffmpeg não tem: ${missing.join(', ')}. brat/welcome não vão funcionar.`);
  } catch {
    console.warn('[API] ⚠️ ffmpeg não encontrado — brat, welcome e upscale não vão funcionar.');
  }
}
