import fs from 'fs';
import os from 'os';
import path from 'path';
import { runYtDlp } from './ytdlp.js';

export const FILES_DIR = path.join(os.tmpdir(), 'nazuna-api-files');
fs.mkdirSync(FILES_DIR, { recursive: true });

const YT_HOST = /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i;
const FILE_TTL = 30 * 60 * 1000;

export function isYoutubeUrl(value) {
  try { return YT_HOST.test(new URL(value).hostname); } catch { return false; }
}

function fmtTimestamp(sec) {
  sec = Math.floor(sec || 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? `${h}:` : '') + `${mm}:${String(s).padStart(2, '0')}`;
}

function mapEntry(e) {
  const id = e.id;
  return {
    videoId: id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: e.title || '',
    description: e.description || '',
    thumbnail: e.thumbnails?.length ? e.thumbnails[e.thumbnails.length - 1].url : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    seconds: e.duration || 0,
    timestamp: fmtTimestamp(e.duration),
    views: e.view_count ?? 0,
    ago: e.upload_date || '',
    author: { name: e.channel || e.uploader || '' },
  };
}

export async function search(query, limit = 5) {
  if (isYoutubeUrl(query)) {
    const out = await runYtDlp(['-J', '--skip-download', query]);
    return [mapEntry(JSON.parse(out))];
  }
  const out = await runYtDlp(['--abort-on-error', '--flat-playlist', '-J', `ytsearch${limit}:${query}`]);
  return (JSON.parse(out).entries || []).filter((e) => e?.id).map(mapEntry);
}

// no máximo 3 downloads ao mesmo tempo
let active = 0;
const waiting = [];
async function slot() {
  if (active >= 3) await new Promise((r) => waiting.push(r));
  active++;
}
function release() { active--; waiting.shift()?.(); }

const inflight = new Map();

/** Baixa o vídeo/áudio e devolve { title, thumbnail, file } (arquivo dentro de FILES_DIR). */
export async function download(url, kind, quality) {
  if (!isYoutubeUrl(url)) throw new Error('Link do YouTube inválido');
  const key = `${kind}:${quality}:${url}`;
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    await slot();
    try {
      const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const tpl = path.join(FILES_DIR, `${stamp}.%(ext)s`);
      const args = ['--max-filesize', '90M', '-o', tpl, '--print', 'after_move:%(.{title,thumbnail,filepath})j'];
      if (kind === 'mp3') {
        args.push('-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', `${quality}K`);
      } else {
        const h = quality;
        args.push('-f', `bv*[height<=${h}][ext=mp4]+ba[ext=m4a]/b[height<=${h}][ext=mp4]/bv*[height<=${h}]+ba/b[height<=${h}]/b`,
          '--merge-output-format', 'mp4');
      }
      args.push(url);
      const out = await runYtDlp(args, { timeout: 5 * 60 * 1000 });
      const info = JSON.parse(out.trim().split('\n').filter(Boolean).pop());
      return { title: info.title, thumbnail: info.thumbnail, file: path.basename(info.filepath) };
    } finally { release(); }
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

// limpeza dos arquivos temporários
setInterval(() => {
  try {
    for (const f of fs.readdirSync(FILES_DIR)) {
      const p = path.join(FILES_DIR, f);
      if (Date.now() - fs.statSync(p).mtimeMs > FILE_TTL) fs.rmSync(p, { force: true });
    }
  } catch {}
}, 5 * 60 * 1000).unref();
