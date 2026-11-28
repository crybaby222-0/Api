import fs from 'fs';
import path from 'path';
import { ApiError } from './errors.js';
import { assertPublicUrl, fetchBuffer } from './http.js';
import { FILES_DIR } from './youtube.js';
import { runYtDlp } from './ytdlp.js';
import { getText, hostIs, unescapeJson } from './web.js';
import * as providers from './providers.js';

const SHORTCODE = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;

function parseEmbed(html) {
  const videos = [...html.matchAll(/"video_url":"([^"]+)"/g)].map((m) => unescapeJson(m[1]));
  if (videos.length) return [...new Set(videos)].map((url) => ({ type: 'video', url }));

  const imgs = [
    ...[...html.matchAll(/"display_url":"([^"]+)"/g)].map((m) => unescapeJson(m[1])),
    ...[...html.matchAll(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')),
  ];
  return [...new Set(imgs)].map((url) => ({ type: 'image', url }));
}

async function viaYtDlp(url) {
  const out = await runYtDlp(['-J', '--skip-download', url], { timeout: 60000 });
  const info = JSON.parse(out);
  const items = info.entries?.length ? info.entries : [info];
  const medias = [];
  for (const it of items) {
    if (!it) continue;
    const fmts = (it.formats || []).filter((f) => f.url && f.vcodec && f.vcodec !== 'none');
    const best = fmts.length ? fmts[fmts.length - 1] : null;
    if (best) medias.push({ type: 'video', url: best.url });
    else if (it.url && /\.(mp4|mov)(\?|$)/i.test(it.url)) medias.push({ type: 'video', url: it.url });
    else if (it.thumbnail || it.url) medias.push({ type: 'image', url: it.url || it.thumbnail });
  }
  return medias;
}

/** Baixa as mídias do post e devolve links do próprio servidor (evita bloqueio/expiração do CDN). */
export async function download(link, baseUrl) {
  if (!hostIs(link, /(^|\.)instagram\.com$|(^|\.)instagr\.am$/i)) throw new ApiError('Link do Instagram inválido', 400);
  assertPublicUrl(link);
  const code = SHORTCODE.exec(link)?.[1];

  let medias = [];
  if (code) {
    try {
      const { text } = await getText(`https://www.instagram.com/p/${code}/embed/captioned/`);
      medias = parseEmbed(text);
    } catch { /* tenta o yt-dlp */ }
  }
  if (!medias.length && providers.configured()) {
    try {
      const r = await providers.resolve(link, 'mp4', 720);
      medias = r.picker
        ? r.picker.map((p) => ({ type: p.type === 'photo' ? 'image' : 'video', url: p.url }))
        : [{ type: 'video', url: r.url }];
    } catch { /* tenta o yt-dlp */ }
  }
  if (!medias.length) {
    try { medias = await viaYtDlp(link); } catch (e) { if (!medias.length) throw new ApiError(`Não consegui baixar esse post (privado ou bloqueado pelo Instagram): ${e.message}`, 502); }
  }
  if (!medias.length) throw new ApiError('Postagem não encontrada', 404);

  const saved = [];
  for (const m of medias.slice(0, 10)) {
    const buf = await fetchBuffer(m.url, { maxBytes: 60 * 1024 * 1024, timeout: 60000 });
    const name = `ig${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${m.type === 'video' ? 'mp4' : 'jpg'}`;
    fs.writeFileSync(path.join(FILES_DIR, name), buf);
    saved.push({ type: m.type, url: `${baseUrl}/files/${name}` });
  }
  return saved;
}
