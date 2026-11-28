// Logos (1 e 2 textos) e edits de imagem gerados localmente com o ffmpeg.
// Não são iguais aos modelos da Vex: cada comando usa um "estilo" (cores/efeito) escolhido pelo nome.
import fs from 'fs';
import path from 'path';
import { ApiError } from './errors.js';
import { run, withTmp } from './ffmpeg.js';
import { fetchBuffer } from './http.js';
import { STYLE_TABLE, backgroundFilter } from './logostyles.js';

const W = 1280, H = 720;

// bgA/bgB: degradê do fundo • fill: cor do texto • edge: contorno • glow: brilho
const STYLES = {
  neon:   { bgA: '0x0b0221', bgB: '0x2a0a5e', fill: '0xffffff', edge: '0xff2bd6', glow: '0xff2bd6' },
  fire:   { bgA: '0x1a0500', bgB: '0x7a1a00', fill: '0xffd24a', edge: '0xff5a00', glow: '0xff3c00' },
  ice:    { bgA: '0x021b3a', bgB: '0x1f6fb5', fill: '0xeaffff', edge: '0x7fd8ff', glow: '0x4fc3ff' },
  gold:   { bgA: '0x0d0d0d', bgB: '0x3b2f0b', fill: '0xffd75e', edge: '0x8a6a00', glow: '0xffb800' },
  blood:  { bgA: '0x050000', bgB: '0x4a0000', fill: '0xff2a2a', edge: '0x300000', glow: '0xff0000' },
  sunset: { bgA: '0x2b0a4a', bgB: '0xff7b3d', fill: '0xfff3d6', edge: '0xb23a48', glow: '0xff9a5a' },
  galaxy: { bgA: '0x02010d', bgB: '0x2b1a6b', fill: '0xe6e0ff', edge: '0x7b5cff', glow: '0x9a7bff' },
  matrix: { bgA: '0x000a03', bgB: '0x053d12', fill: '0x7dff9b', edge: '0x00a82d', glow: '0x00ff55' },
  candy:  { bgA: '0x3a0a3a', bgB: '0x0aa5c8', fill: '0xffffff', edge: '0xff4fa3', glow: '0xffe14a' },
  steel:  { bgA: '0x101418', bgB: '0x39424d', fill: '0xdfe6ee', edge: '0x6b7886', glow: '0xaab8c8' }
};

const KEYWORDS = [
  [/neon|glitch|techstyle|ligature|vaporwave|mascoteneon/, 'neon'],
  [/fire|dragon|flame|lava|firework/, 'fire'],
  [/ice|frozen|snow|winter|cold/, 'ice'],
  [/gold|hollywood|glossy|royal|luxury|vintage/, 'gold'],
  [/blood|halloween|hallo|cemiterio|horror|pornhub/, 'blood'],
  [/sunset|summer|beach|america|cloud|sky/, 'sunset'],
  [/galaxy|space|doubleexposure|avengers|marvel|deadpool/, 'galaxy'],
  [/matrix|hacker|pubg|ff|avatar/, 'matrix'],
  [/colorful|multicolor|balloon|watercolor|graffiti|amongus/, 'candy'],
  [/metal|mascotemetal|eraser/, 'steel']
];

function pickStyle(type) {
  const t = String(type || '').toLowerCase();
  if (STYLE_TABLE[t]) return STYLE_TABLE[t];                 // estilo próprio de cada comando do menu
  for (const [re, name] of KEYWORDS) if (re.test(t)) return STYLES[name];
  const names = Object.keys(STYLES);
  let h = 0;
  for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return STYLES[names[h % names.length]];
}

const clean = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Divide em 2 linhas perto do meio quando o texto é longo. */
function lines(text) {
  if (text.length <= 14 || !text.includes(' ')) return [text];
  const mid = text.length / 2;
  let best = -1;
  for (let i = 0; i < text.length; i++) if (text[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return [text.slice(0, best), text.slice(best + 1)];
}

function fit(ls, maxW, maxH, charW = 0.58) {
  const longest = Math.max(...ls.map((l) => l.length));
  return Math.max(28, Math.min(Math.floor(maxW / (longest * charW)), Math.floor(maxH / (ls.length * 1.15)), 220));
}

function textFilters(d, ls, fs, yTop, st, prefix) {
  const out = [];
  ls.forEach((l, i) => {
    fs_write(d, `${prefix}${i}.txt`, st.upper ? l.toUpperCase() : l);
    const y = yTop + i * fs * 1.15;
    const base = `fontfile=fontb.ttf:textfile=${prefix}${i}.txt:fontsize=${fs}`;
    // profundidade 3D: cópias deslocadas, da mais distante para a mais próxima
    const depth = Math.round((st.depth || 0) * fs / 45);
    for (let k = depth; k >= 1; k--) {
      out.push(`drawtext=${base}:fontcolor=${st.depthColor}:borderw=${Math.max(3, Math.round(fs / 22))}:bordercolor=${st.depthColor}:x=(w-text_w)/2+${k}:y=${(y + k).toFixed(0)}`);
    }
    out.push(`drawtext=${base}:fontcolor=${st.fill}:borderw=${Math.max(3, Math.round(fs / 22))}:bordercolor=${st.edge}:x=(w-text_w)/2:y=${y.toFixed(0)}`);
  });
  return out;
}
const fs_write = (d, name, text) => fs.writeFileSync(path.join(d, name), text, 'utf8');

async function render(d, st, layers) {
  // layers: filtros drawtext aplicados numa camada transparente, depois brilho + texto sobre o degradê
  const txt = `color=c=black@0.0:s=${W}x${H}:d=1,format=rgba,${layers.join(',')}[t]`;
  const chain = [
    `${backgroundFilter(st, W, H)},vignette=PI/4[bg]`,
    txt,
    `[t]split[t1][t2]`,
    `[t1]gblur=sigma=22,colorchannelmixer=aa=1.6[g]`,
    `[bg][g]overlay=format=auto[o]`,
    `[o][t2]overlay=format=auto,drawbox=x=18:y=18:w=${W - 36}:h=${H - 36}:color=${st.edge}@0.55:t=4`
  ];
  // o 1º filtro cria o fundo; o 2º cria a camada; como ambos são fontes, usamos filter_complex sem -i
  await run(['-filter_complex', chain.join(';'), '-frames:v', '1', '-update', '1', 'out.png'], { cwd: d });
  return fs.readFileSync(path.join(d, 'out.png'));
}

export async function logo(type, texto) {
  const text = clean(texto, 40);
  if (!text) throw new ApiError('O texto (query) é obrigatório', 400);
  const st = pickStyle(type);
  return withTmp(async (d) => {
    const ls = lines(text);
    const fs_ = fit(ls, W - 160, H - 200, st.upper ? 0.72 : 0.6);
    const total = ls.length * fs_ * 1.15;
    const layers = textFilters(d, ls, fs_, (H - total) / 2 + fs_ * 0.1, st, 'a');
    return render(d, st, layers);
  });
}

export async function logo2(type, texto1, texto2) {
  const a = clean(texto1, 24), b = clean(texto2, 24);
  if (!a || !b) throw new ApiError('Os dois textos são obrigatórios', 400);
  const st = pickStyle(type);
  const cw = st.upper ? 0.72 : 0.6;
  return withTmp(async (d) => {
    const fa = fit([a], W - 240, 200, cw);
    const fb = fit([b], W - 240, 300, cw);
    const gap = 30;
    const total = fa * 1.15 + gap + fb * 1.15;
    const top = (H - total) / 2;
    const topB = top + Math.min(fa, 120) * 1.15 + gap;
    let layers;
    if (String(type).toLowerCase() === 'pornhub') {
      // estilo "logo de duas partes": 1º texto branco, 2º preto sobre uma caixa laranja
      const stB = { ...st, fill: '0x000000', edge: '0xff9900', depth: 0 };
      const bw = Math.min(W - 80, Math.round(b.length * fb * cw + 90));
      layers = [
        ...textFilters(d, [a], Math.min(fa, 120), top, { ...st, edge: '0x000000' }, 'a'),
        `drawbox=x=${Math.round((W - bw) / 2)}:y=${Math.round(topB - 14)}:w=${bw}:h=${Math.round(fb * 1.15 + 28)}:color=0xff9900:t=fill:replace=1`,
        ...textFilters(d, [b], fb, topB, stB, 'b')
      ];
    } else {
      layers = [
        ...textFilters(d, [a], Math.min(fa, 120), top, st, 'a'),
        ...textFilters(d, [b], fb, topB, st, 'b')
      ];
    }
    return render(d, st, layers);
  });
}

// ---------- edits ----------
const EDITS = {
  blackwhite: () => 'hue=s=0,eq=contrast=1.15:brightness=0.02',
  desfoque: () => 'gblur=sigma=14',
  cinema: () => `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},eq=contrast=1.12:saturation=1.2,colorbalance=rs=0.05:bs=-0.05,vignette=PI/5,drawbox=y=0:h=80:w=iw:color=black:t=fill,drawbox=y=ih-80:h=80:w=iw:color=black:t=fill`,
  jornal: () => `scale=720:-2,hue=s=0,eq=contrast=1.45:brightness=0.04,colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131:0,noise=alls=22:allf=t,pad=iw+60:ih+170:30:130:0xe9dfc4,drawtext=fontfile=fontb.ttf:text='JORNAL DO DIA':fontsize=56:fontcolor=0x1a1a1a:x=(w-text_w)/2:y=34,drawbox=x=30:y=104:w=iw-60:h=3:color=0x1a1a1a:t=fill`
};

export async function edit(type, imageUrl) {
  const make = EDITS[String(type).toLowerCase()];
  if (!make) throw new ApiError(`O edit "${type}" não está disponível na API própria`, 501);
  const input = await fetchBuffer(imageUrl);
  return withTmp(async (d) => {
    fs.writeFileSync(path.join(d, 'in.bin'), input);
    await run(['-i', 'in.bin', '-vf', make(), '-frames:v', '1', '-q:v', '3', '-update', '1', 'out.jpg'], { cwd: d });
    return fs.readFileSync(path.join(d, 'out.jpg'));
  });
}
