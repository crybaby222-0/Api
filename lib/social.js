// Download genérico (Facebook, SoundCloud, Twitter/X, Kwai, Spotify...) e busca no SoundCloud.
// Ordem: provedores externos configurados (Cobalt/EXTRA_API_URL) -> yt-dlp.
import path from 'path';
import { ApiError } from './errors.js';
import { assertPublicUrl } from './http.js';
import { FILES_DIR } from './youtube.js';
import { runYtDlp } from './ytdlp.js';
import * as providers from './providers.js';

const AUDIO_HOSTS = /(^|\.)soundcloud\.com$|(^|\.)spotify\.com$/i;

let active = 0;
const waiting = [];
async function slot() { if (active >= 3) await new Promise((r) => waiting.push(r)); active++; }
function release() { active--; waiting.shift()?.(); }

/** { title, thumbnail, file, kind } — file fica em FILES_DIR (servido em /files/). */
export async function download(link, kind) {
  assertPublicUrl(link);
  const host = new URL(link).hostname;
  const k = kind === 'mp3' || kind === 'audio' || (!kind && AUDIO_HOSTS.test(host)) ? 'mp3' : 'mp4';
  await slot();
  try {
    if (providers.configured()) {
      try {
        const r = await providers.resolve(link, k, k === 'mp3' ? 128 : 720);
        if (!r.picker) {
          const file = await providers.saveTo(r.url, k);
          return { title: (r.filename || '').replace(/\.[^.]+$/, '') || host, thumbnail: null, file, kind: k };
        }
      } catch (e) { console.warn(`[social] provedor externo falhou (${e.message}); tentando yt-dlp`); }
    }
    const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const tpl = path.join(FILES_DIR, `${stamp}.%(ext)s`);
    const args = ['--no-playlist', '--max-filesize', '90M', '-o', tpl, '--print', 'after_move:%(.{title,thumbnail,filepath,uploader})j'];
    if (k === 'mp3') args.push('-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '128K');
    else args.push('-f', 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/b', '--merge-output-format', 'mp4');
    args.push(link);
    let out;
    try { out = await runYtDlp(args, { timeout: 5 * 60 * 1000 }); }
    catch (e) { throw new ApiError(`Não consegui baixar esse link (${String(e.message).split('\n').pop().slice(0, 160)})`, 502); }
    const info = JSON.parse(out.trim().split('\n').filter(Boolean).pop());
    return { title: info.title, artist: info.uploader, thumbnail: info.thumbnail, file: path.basename(info.filepath), kind: k };
  } finally { release(); }
}

/** Busca no SoundCloud via yt-dlp (scsearch). */
export async function searchSoundcloud(query, limit = 8) {
  const out = await runYtDlp(['--flat-playlist', '-J', `scsearch${limit}:${query}`], { timeout: 60000 });
  return (JSON.parse(out).entries || []).filter((e) => e?.url || e?.webpage_url).map((e) => ({
    id: e.id,
    title: e.title || '',
    artist: e.uploader || e.channel || '',
    artwork: e.thumbnails?.length ? e.thumbnails[e.thumbnails.length - 1].url : null,
    duration: Math.round(e.duration || 0),
    permalink_url: e.webpage_url || e.url,
  }));
}
