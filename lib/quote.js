// Figurinha de citação (/qc): balão com avatar, nome e texto — gerado com o ffmpeg.
import fs from 'fs';
import path from 'path';
import { run, withTmp } from './ffmpeg.js';
import { fetchBuffer } from './http.js';
import { parseColor } from './colors.js';

const W = 512, AV = 72, BX = 100, BW = 396, PAD = 18, FS = 28, LH = 36, NAME = 26;
const CHARS = Math.floor((BW - PAD * 2) / (FS * 0.54));

function wrap(text) {
  const out = [];
  for (const para of String(text).split(/\r?\n/)) {
    let cur = '';
    for (let w of para.split(/\s+/).filter(Boolean)) {
      while (w.length > CHARS) { if (cur) { out.push(cur); cur = ''; } out.push(w.slice(0, CHARS)); w = w.slice(CHARS); }
      const t = cur ? `${cur} ${w}` : w;
      if (t.length <= CHARS) cur = t; else { out.push(cur); cur = w; }
    }
    out.push(cur);
  }
  return out.filter((l, i, a) => l !== '' || (i > 0 && i < a.length - 1)).slice(0, 14);
}

export async function quoteImage(q) {
  const nome = String(q.nome || 'Usuário').slice(0, 24);
  const lines = wrap(String(q.texto || '').slice(0, 500));
  if (!lines.length) lines.push(' ');
  const nameColor = parseColor(q.cor, '#ff9ecb');
  const bg = parseColor(q.fundo, '#2a1f3d');
  const bh = PAD + NAME + 8 + lines.length * LH + PAD;
  const H = Math.max(bh + 24, AV + 24);
  let avatar = null;
  if (q.avatar) { try { avatar = await fetchBuffer(q.avatar); } catch { /* sem foto */ } }

  return withTmp(async (dir) => {
    fs.writeFileSync(path.join(dir, 'nome.txt'), nome, 'utf8');
    const R = 22;
    const bubble = `color=c=${bg}:s=${BW}x${bh},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':` +
      `a='if(lte(hypot(max(abs(X-${BW / 2})-${BW / 2 - R},0),max(abs(Y-${bh / 2})-${bh / 2 - R},0)),${R}),255,0)'`;
    const args = ['-f', 'lavfi', '-i', `color=c=black@0:s=${W}x${H},format=rgba`, '-f', 'lavfi', '-i', `${bubble}`];
    const chain = [`[0:v][1:v]overlay=x=${BX}:y=12[a]`];
    let cur = '[a]';
    if (avatar) {
      fs.writeFileSync(path.join(dir, 'avatar.bin'), avatar);
      args.push('-i', 'avatar.bin');
    } else {
      args.push('-f', 'lavfi', '-i', `color=c=${nameColor}:s=${AV}x${AV},format=rgba`); // sem foto: círculo colorido
    }
    chain.push(`[2:v]scale=${AV}:${AV}:force_original_aspect_ratio=increase,crop=${AV}:${AV},format=rgba,` +
      `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-${AV / 2},Y-${AV / 2}),${AV / 2}),255,0)'[av]`);
    chain.push(`${cur}[av]overlay=x=14:y=12[b]`);
    cur = '[b]';
    const draws = [`drawtext=fontfile=fontb.ttf:textfile=nome.txt:fontsize=${NAME}:fontcolor=${nameColor}:x=${BX + PAD}:y=${12 + PAD}`];
    lines.forEach((l, i) => {
      const f = `l${i}.txt`;
      fs.writeFileSync(path.join(dir, f), l, 'utf8');
      draws.push(`drawtext=fontfile=font.ttf:textfile=${f}:fontsize=${FS}:fontcolor=white:x=${BX + PAD}:y=${12 + PAD + NAME + 8 + i * LH}`);
    });
    chain.push(`${cur}${draws.join(',')}[out]`);
    await run([...args, '-filter_complex', chain.join(';'), '-map', '[out]', '-frames:v', '1', 'out.png'], { cwd: dir });
    return fs.readFileSync(path.join(dir, 'out.png'));
  });
}
