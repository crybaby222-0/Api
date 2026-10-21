import fs from 'fs';
import path from 'path';
import { run, withTmp } from './ffmpeg.js';
import { parseColor, clamp } from './colors.js';

const SIZE = 512;
const X_SCALE = 0.86;                       // deixa a fonte "estreita" estilo brat
const CW = Math.round(SIZE / X_SCALE);      // desenha numa tela mais larga e depois comprime para 512
const PAD = 28;
const PADX = PAD / X_SCALE;
const CHAR_W = 0.5;                         // largura média de um caractere (em "em")
const BRAT_GREEN = '#8ACF00';
const FPS = 10;

function wrap(words, maxChars) {
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (test.length <= maxChars || !cur) cur = test;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Maior fonte em que o texto cabe no quadrado.
function layout(words) {
  const innerW = CW - PADX * 2, innerH = SIZE - PAD * 2;
  const longest = Math.max(...words.map((w) => w.length));
  for (let fs = 220; fs >= 14; fs -= 2) {
    const maxChars = Math.floor(innerW / (fs * CHAR_W));
    if (longest > maxChars) continue;
    const lines = wrap(words, maxChars);
    if (lines.length * fs * 1.08 <= innerH) return { fs, lines };
  }
  return { fs: 14, lines: wrap(words, Math.floor(innerW / (14 * CHAR_W))) };
}

function options(q) {
  return {
    bg: parseColor(q.bg, BRAT_GREEN),
    color: parseColor(q.text_color, '#000000'),
    blur: clamp(q.blur, 0, 12, 2),
  };
}

function prepare(query) {
  const text = String(query.query || '').replace(/\s+/g, ' ').trim().slice(0, 250).toLowerCase();
  if (!text) throw Object.assign(new Error('O texto (query) é obrigatório'), { code: 400 });
  return text.split(' ');
}

// drawtext de um trecho de linha (o texto vai por arquivo para não precisar escapar nada)
function draw(dir, id, text, x, base, fs, color, enable) {
  fs_write(dir, `t${id}.txt`, text);
  return `drawtext=fontfile=font.ttf:textfile=t${id}.txt:fontsize=${fs}:fontcolor=${color}:x=${x.toFixed(1)}:y=${base.toFixed(1)}-ascent` +
    (enable ? `:enable='${enable}'` : '');
}
const fs_write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text, 'utf8');

function tail(blur) {
  return `scale=${SIZE}:${SIZE}:flags=lanczos` + (blur > 0 ? `,gblur=sigma=${blur}` : '');
}

/** Sticker estático (webp 512x512) */
export async function bratImage(query) {
  const words = prepare(query);
  const o = options(query);
  const { fs: size, lines } = layout(words);
  return withTmp(async (dir) => {
    const lh = size * 1.08;
    const vf = lines
      .map((l, i) => draw(dir, i, l, PADX, PAD + i * lh + 0.82 * size, size, o.color))
      .concat(tail(o.blur)).join(',');
    await run(['-f', 'lavfi', '-i', `color=c=${o.bg}:s=${CW}x${SIZE}:d=1`, '-vf', vf, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '90', '-an', 'out.webp'], { cwd: dir });
    return fs.readFileSync(path.join(dir, 'out.webp'));
  });
}

/** Sticker animado: as palavras vão aparecendo, no ritmo do bpm */
export async function bratVideo(query) {
  const words = prepare(query).slice(0, 40);
  const o = options(query);
  const bpm = clamp(query.bpm, 30, 400, 120);
  const stepFrames = Math.max(1, Math.round((60 / bpm) * FPS));
  const holdFrames = Math.max(15, stepFrames * 3);
  const total = words.length * stepFrames + holdFrames;
  const { fs: size, lines } = layout(words);

  return withTmp(async (dir) => {
    const lh = size * 1.08;
    const filters = [];
    let g = 0; // índice global da palavra
    lines.forEach((line, li) => {
      const lw = line.split(' ');
      lw.forEach((_, p) => {
        const start = (g * stepFrames) / FPS - 0.01;
        const last = p === lw.length - 1;
        const end = ((g + 1) * stepFrames) / FPS - 0.01;
        const enable = last ? `gte(t,${start.toFixed(3)})` : `gte(t,${start.toFixed(3)})*lt(t,${end.toFixed(3)})`;
        filters.push(draw(dir, `${li}_${p}`, lw.slice(0, p + 1).join(' '), PADX, PAD + li * lh + 0.82 * size, size, o.color, enable));
        g++;
      });
    });
    filters.push(tail(o.blur));
    await run(['-f', 'lavfi', '-i', `color=c=${o.bg}:s=${CW}x${SIZE}:r=${FPS}:d=${total / FPS}`, '-vf', filters.join(','),
      '-c:v', 'libwebp_anim', '-loop', '0', '-q:v', '60', '-compression_level', '3', '-an', 'out.webp'], { cwd: dir, timeout: 120000 });
    return fs.readFileSync(path.join(dir, 'out.webp'));
  });
}
