// Provedores externos de download (Cobalt e qualquer API configurável), tentados em ordem.
// COBALT_URLS (vírgula) • COBALT_API_KEY • EXTRA_API_URL (modelo com {url} {kind} {quality})
import fs from 'fs';
import path from 'path';
import { ApiError } from './errors.js';
import { FILES_DIR } from './youtube.js';

const instances = () => (process.env.COBALT_URLS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
export const configured = () => instances().length > 0 || !!process.env.EXTRA_API_URL;

async function cobalt(base, url, kind, quality) {
  const headers = { accept: 'application/json', 'content-type': 'application/json' };
  if (process.env.COBALT_API_KEY) headers.authorization = `Api-Key ${process.env.COBALT_API_KEY}`;
  const body = kind === 'mp3'
    ? { url, downloadMode: 'audio', audioFormat: 'mp3', audioBitrate: String(quality) }
    : { url, videoQuality: String(quality), youtubeVideoCodec: 'h264' };
  let r;
  try {
    r = await (await fetch(`${base}/`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) })).json();
  } catch (e) { throw new ApiError(`${new URL(base).hostname}: ${e.message}`, 502); }
  if ((r.status === 'tunnel' || r.status === 'redirect') && r.url) return { url: r.url, filename: r.filename };
  if (r.status === 'picker' && r.picker?.length) return { picker: r.picker };
  throw new ApiError(`cobalt: ${r.error?.code || r.status || 'resposta inválida'}`, 502);
}

function firstMedia(o) {
  if (typeof o === 'string') return /^https?:\/\/\S+$/.test(o) && /\.(mp3|mp4|m4a|webm)|download|dl|media|cdn/i.test(o) ? o : null;
  if (Array.isArray(o)) { for (const v of o) { const u = firstMedia(v); if (u) return u; } return null; }
  if (o && typeof o === 'object') {
    for (const k of ['url', 'link', 'download', 'downloadUrl', 'dlurl', 'dlink']) if (k in o) { const u = firstMedia(o[k]); if (u) return u; }
    for (const v of Object.values(o)) { const u = firstMedia(v); if (u) return u; }
  }
  return null;
}

async function extra(url, kind, quality) {
  const api = process.env.EXTRA_API_URL.replace('{url}', encodeURIComponent(url)).replace('{kind}', kind).replace('{quality}', String(quality));
  let j;
  try { j = await (await fetch(api, { signal: AbortSignal.timeout(40000), headers: { 'user-agent': 'Mozilla/5.0' } })).json(); }
  catch (e) { throw new ApiError(`API extra: ${e.message}`, 502); }
  const link = firstMedia(j);
  if (!link) throw new ApiError('API extra não devolveu link de mídia', 502);
  return { url: link };
}

/** { url, filename } ou { picker } pelo primeiro provedor que responder. */
export async function resolve(url, kind = 'mp4', quality = 360) {
  const errors = [];
  for (const base of instances()) {
    try { return await cobalt(base, url, kind, quality); } catch (e) { errors.push(e.message); console.warn(`[provedor] ${base}: ${e.message}`); }
  }
  if (process.env.EXTRA_API_URL) {
    try { return await extra(url, kind, quality); } catch (e) { errors.push(e.message); console.warn(`[provedor] EXTRA_API_URL: ${e.message}`); }
  }
  throw new ApiError(errors.join('; ') || 'nenhum provedor configurado', 502);
}

/** Baixa o arquivo do provedor para FILES_DIR (streaming, com limite). Retorna o nome. */
export async function saveTo(link, ext, maxBytes = 90 * 1024 * 1024) {
  const name = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const file = path.join(FILES_DIR, name);
  let res;
  try { res = await fetch(link, { signal: AbortSignal.timeout(180000), headers: { 'user-agent': 'Mozilla/5.0' } }); }
  catch (e) { throw new ApiError(`Falha ao baixar a mídia: ${e.message}`, 502); }
  if (!res.ok) throw new ApiError(`Falha ao baixar a mídia (HTTP ${res.status})`, 502);
  let size = 0;
  const out = fs.createWriteStream(file);
  try {
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > maxBytes) throw new ApiError('Arquivo muito grande', 413);
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
    }
    await new Promise((r) => out.end(r));
  } catch (e) { out.destroy(); fs.rmSync(file, { force: true }); throw e; }
  return name;
}
