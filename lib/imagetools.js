import fs from 'fs';
import path from 'path';
import { run, withTmp } from './ffmpeg.js';
import { fetchBuffer } from './http.js';
import { parseColor, clamp } from './colors.js';

/** Aumenta a imagem (Lanczos + nitidez). Não é IA, mas melhora fotos pequenas. */
export async function upscale(url, scale) {
  const input = await fetchBuffer(url);
  const s = clamp(scale, 1, 4, 2);
  return withTmp(async (dir) => {
    fs.writeFileSync(path.join(dir, 'in.bin'), input);
    await run(['-i', 'in.bin', '-vf', `scale='min(4096,iw*${s})':-2:flags=lanczos,unsharp=5:5:0.8:5:5:0`, '-frames:v', '1', 'out.png'], { cwd: dir });
    return fs.readFileSync(path.join(dir, 'out.png'));
  });
}

const W = 900, H = 400, R = 110, CX = 450, CY = 135;
const circle = (color, r, size) =>
  `color=c=${color}:s=${size}x${size}:d=1,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-${size / 2},Y-${size / 2}),${r}),255,0)'`;

/** Cartão de boas-vindas 900x400 */
export async function welcomeCard(q) {
  const frame = parseColor(q.corMoldura, '#ffffff');
  const lines = parseColor(q.corLinhas, '#ffffff');
  const glow = q.glow === 'true';
  const nome = String(q.nome || '').slice(0, 28);
  const texto = String(q.texto || 'Bem vindo (a)!').slice(0, 40);

  const avatar = await fetchBuffer(q.avatar);
  let bg = null;
  if (q.fundo) { try { bg = await fetchBuffer(q.fundo); } catch {} }

  return withTmp(async (dir) => {
    fs.writeFileSync(path.join(dir, 'avatar.bin'), avatar);
    fs.writeFileSync(path.join(dir, 'texto.txt'), texto, 'utf8');
    fs.writeFileSync(path.join(dir, 'nome.txt'), nome, 'utf8');
    if (bg) fs.writeFileSync(path.join(dir, 'bg.bin'), bg);

    const args = bg ? ['-i', 'bg.bin'] : ['-f', 'lavfi', '-i', `color=c=#2a1458:s=${W}x${H}:d=1`];
    args.push('-i', 'avatar.bin', '-f', 'lavfi', '-i', circle(frame, R + 6, (R + 6) * 2));
    if (glow) args.push('-f', 'lavfi', '-i', circle(frame, R + 14, (R + 60) * 2));

    const chain = [
      `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},format=rgba${bg ? ',eq=brightness=-0.25' : ''}[bg]`,
      `[1:v]scale=${R * 2}:${R * 2}:force_original_aspect_ratio=increase,crop=${R * 2}:${R * 2},format=rgba,` +
        `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-${R},Y-${R}),${R}),255,0)'[av]`,
    ];
    let cur = '[bg]';
    if (glow) {
      chain.push(`[3:v]gblur=sigma=9[gl]`);
      chain.push(`${cur}[gl]overlay=x=${CX - (R + 60)}:y=${CY - (R + 60)}[g1]`);
      cur = '[g1]';
    }
    chain.push(`${cur}[2:v]overlay=x=${CX - R - 6}:y=${CY - R - 6}[r1]`);
    chain.push(`[r1][av]overlay=x=${CX - R}:y=${CY - R}[a1]`);
    chain.push(
      `[a1]drawbox=x=12:y=12:w=${W - 24}:h=${H - 24}:color=${lines}@0.8:t=3,` +
      `drawtext=fontfile=font.ttf:textfile=texto.txt:fontsize=46:fontcolor=white:x=(w-text_w)/2:y=290,` +
      `drawtext=fontfile=font.ttf:textfile=nome.txt:fontsize=30:fontcolor=${lines}:x=(w-text_w)/2:y=348`
    );

    await run([...args, '-filter_complex', chain.join(';'), '-frames:v', '1', 'out.png'], { cwd: dir });
    return fs.readFileSync(path.join(dir, 'out.png'));
  });
}
