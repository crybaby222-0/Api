// API própria da Nazuna — substitui a Vex API.
// Rotas compatíveis com as antigas, então o bot só precisa apontar para cá (config.json -> api_url).
import http from 'http';
import fs from 'fs';
import path from 'path';
import { bratImage, bratVideo } from './lib/brat.js';
import * as yt from './lib/youtube.js';
import * as tiktok from './lib/tiktok.js';
import * as lyrics from './lib/lyrics.js';
import { upscale, welcomeCard } from './lib/imagetools.js';
import { checkFfmpeg } from './lib/ffmpeg.js';
import * as pinterest from './lib/pinterest.js';
import * as instagram from './lib/instagram.js';
import * as logos from './lib/logos.js';
import * as ai from './lib/ai.js';
import * as spotify from './lib/spotify.js';
import * as social from './lib/social.js';
import * as shortener from './lib/shorten.js';
import { horoscopo } from './lib/horoscopo.js';
import { classify } from './lib/classify.js';
import { quoteImage } from './lib/quote.js';
import { fetchBuffer } from './lib/http.js';
import { UA } from './lib/web.js';

const PORT = Number(process.env.API_PORT || process.env.PORT || 3000);
const HOST = process.env.API_HOST || '127.0.0.1';          // só a própria máquina; use 0.0.0.0 se o bot estiver em outro servidor
const API_KEY = process.env.API_KEY || '';                  // opcional: se definida, exige ?apikey=
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');   // ex.: https://minha-api.exemplo.app (usado nos links de download)

const MIME = { '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};
const binary = (res, buf, type) => {
  res.writeHead(200, { 'content-type': type, 'content-length': buf.length, 'cache-control': 'public, max-age=300' });
  res.end(buf);
};
const need = (q, name, label = name) => {
  if (!q[name]) throw Object.assign(new Error(`Parâmetro "${label}" é obrigatório`), { code: 400 });
  return q[name];
};
const unavailable = (what) => () => {
  throw Object.assign(new Error(`${what} não está disponível na API própria`), { code: 501 });
};

const baseUrl = (req) => PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;

// cache em memória (evita gastar crédito/CPU quando o bot repete o mesmo pedido)
const memos = new Map();
async function memo(key, fn, ttl = 30 * 60 * 1000, max = 40) {
  const hit = memos.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const v = await fn();
  memos.set(key, { v, t: Date.now() });
  if (memos.size > max) memos.delete(memos.keys().next().value);
  return v;
}

// ---- rotas ----------------------------------------------------------------
const routes = {
  '/api/canvas/brat': async (q, req, res) => binary(res, await bratImage(q), 'image/webp'),
  '/api/canvas/bratvideo': async (q, req, res) => binary(res, await bratVideo(q), 'image/webp'),
  '/api/canvas/welcome2': async (q, req, res) => { need(q, 'avatar'); need(q, 'nome'); binary(res, await welcomeCard(q), 'image/png'); },

  '/api/pesquisa/youtube': async (q, req, res) => {
    const results = await yt.search(need(q, 'query'));
    if (!results.length) return json(res, 404, { status: false, error: 'Nenhum vídeo encontrado' });
    json(res, 200, { status: true, results });
  },
  '/api/downloads/youtubemp3': (q, req, res) => ytDownload(q, req, res, 'mp3'),
  '/api/downloads/youtubemp4': (q, req, res) => ytDownload(q, req, res, 'mp4'),

  '/api/pesquisa/tiktok': async (q, req, res) => json(res, 200, { status: true, results: await tiktok.search(need(q, 'query')) }),
  '/api/downloads/tiktok': async (q, req, res) => json(res, 200, { status: true, result: await tiktok.download(need(q, 'query')) }),
  '/api/pesquisa/letra': async (q, req, res) => {
    const resultados = await lyrics.search(need(q, 'query'));
    if (!resultados.length) return json(res, 404, { status: false, error: 'Letra não encontrada' });
    json(res, 200, { status: true, results: { resultados } });
  },
  '/api/ferramentas/upscale': async (q, req, res) => binary(res, await memo(`up:${q.query}:${q.scale}`, () => upscale(need(q, 'query'), q.scale)), 'image/png'),
  '/api/ferramentas/removebg': async (q, req, res) => binary(res, await memo(`bg:${q.query}`, () => ai.removeBg(need(q, 'query'))), 'image/png'),
  '/api/ias/chat': async (q, req, res) => json(res, 200, { status: true, resposta: await ai.chat(need(q, 'query'), { context: q.context }) }),
  '/api/ias/transcrever': async (q, req, res) => {
    const texto = await memo(`tr:${q.query}:${q.lang || ''}`, () => ai.transcribe(need(q, 'query'), q.lang), 10 * 60 * 1000);
    json(res, 200, { status: true, texto, codigo: 200, message: 'sucesso' });
  },

  '/api/pesquisa/pinterest': async (q, req, res) => json(res, 200, { status: true, results: await pinterest.search(need(q, 'query')) }),
  '/api/pesquisas/pinterest': async (q, req, res) => json(res, 200, { status: true, results: await pinterest.download(need(q, 'query')) }),
  '/api/pesquisa/spotify': async (q, req, res) => {
    const results = await memo(`sp:${q.query}`, () => spotify.search(need(q, 'query')), 10 * 60 * 1000);
    if (!results.length) return json(res, 404, { status: false, error: 'Nenhuma música encontrada' });
    json(res, 200, { status: true, results });
  },
  '/api/downloads/spotify': (q, req, res) => longDownload(req, res, 'spotify', async () => {
    const r = await spotify.download(need(q, 'query'));
    return { title: r.title, artists: r.artists, thumbnail: r.thumbnail, file: r.file };
  }),
  '/api/pesquisa/soundcloud': async (q, req, res) => {
    const results = await memo(`sc:${q.query}`, () => social.searchSoundcloud(need(q, 'query'), Number(q.limit) || 8), 10 * 60 * 1000);
    if (!results.length) return json(res, 404, { status: false, error: 'Nenhum resultado' });
    json(res, 200, { status: true, results });
  },
  // Facebook, SoundCloud, Twitter/X, Kwai e outros sites que o yt-dlp/Cobalt entendem
  '/api/downloads/social': (q, req, res) => longDownload(req, res, 'social', () => social.download(need(q, 'query'), q.tipo)),
  '/api/pesquisas/horoscopo': async (q, req, res) => json(res, 200, { status: true, resultado: horoscopo(need(q, 'query')) }),
  '/api/image/classify': async (q, req, res) => json(res, 200, await memo(`nsfw:${q.url || q.query}`, () => classify(q.url || need(q, 'query', 'url')), 10 * 60 * 1000)),
  '/api/encurtar': async (q, req, res) => {
    const long = need(q, 'query');
    const id = shortener.shorten(long, q.alias);
    json(res, 200, { status: true, short_url: `${baseUrl(req)}/s/${id}`, long_url: long });
  },
  '/api/canvas/quote': async (q, req, res) => { need(q, 'texto'); binary(res, await quoteImage(q), 'image/png'); },

  // Baixa a mídia do Pinterest pela API (o bot usa quando o servidor dele é bloqueado pelo i.pinimg.com)
  '/api/media/proxy': async (q, req, res) => {
    const u = q.url || need(q, 'query');
    let host = '';
    try { host = new URL(u).hostname; } catch { return json(res, 400, { status: false, error: 'URL inválida' }); }
    if (!/(^|\.)pinimg\.com$/i.test(host)) return json(res, 400, { status: false, error: 'Só é permitido baixar mídia do Pinterest (pinimg.com)' });
    const real = /i\.pinimg\.com\/(\d+x|originals)\//.test(u) ? await pinterest.bestImage(u) : u;
    const buf = await fetchBuffer(real, { maxBytes: 60 * 1024 * 1024, timeout: 45000, headers: { 'user-agent': UA, referer: 'https://www.pinterest.com/', accept: 'image/avif,image/webp,image/*,video/*,*/*;q=0.8' } });
    binary(res, buf, /\.mp4(\?|$)/i.test(real) ? 'video/mp4' : /\.png(\?|$)/i.test(real) ? 'image/png' : /\.webp(\?|$)/i.test(real) ? 'image/webp' : 'image/jpeg');
  },
  '/api/downloads/instagram': async (q, req, res) => {
    const medias = await memo(`ig:${q.query}`, () => instagram.download(need(q, 'query'), baseUrl(req)), 10 * 60 * 1000);
    json(res, 200, { status: true, resposta: { medias } });
  },
};

// rotas com parâmetro no caminho: /api/logos/:tipo, /api/duallogos/:tipo, /api/edits/:tipo
const dynamicRoutes = [
  [/^\/api\/logos\/([a-z0-9_-]+)$/i, async (m, q, req, res) =>
    binary(res, await memo(`logo:${m[1]}:${q.query}`, () => logos.logo(m[1], need(q, 'query'))), 'image/png')],
  [/^\/api\/duallogos\/([a-z0-9_-]+)$/i, async (m, q, req, res) =>
    binary(res, await memo(`logo2:${m[1]}:${q.query}:${q.text2}`, () => logos.logo2(m[1], need(q, 'query'), need(q, 'text2'))), 'image/png')],
  [/^\/api\/edits\/([a-z0-9_-]+)$/i, async (m, q, req, res) =>
    binary(res, await memo(`edit:${m[1]}:${q.query}`, () => logos.edit(m[1], need(q, 'query'))), 'image/jpeg')],
];

// Download demorado: devolve o cabeçalho já e manda um espaço a cada 5 s (mantém a conexão viva no proxy da hospedagem).
async function longDownload(req, res, label, job) {
  const base = baseUrl(req);
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  const keepAlive = setInterval(() => res.write(' '), 5000);
  const t0 = Date.now();
  try {
    const r = await job();
    console.log(`[API] ${label} ok em ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    const { file, ...rest } = r;
    res.end(JSON.stringify({ status: true, resposta: { ...rest, dlurl: `${base}/files/${encodeURIComponent(file)}` } }));
  } catch (err) {
    console.error(`[API] ${label} falhou: ${err.message}`);
    res.end(JSON.stringify({ status: false, error: err.message }));
  } finally { clearInterval(keepAlive); }
}

async function ytDownload(q, req, res, kind) {
  const url = need(q, 'query');
  const quality = kind === 'mp3' ? Number(q.quality) || 128 : Number(q.quality) || 360;
  const base = baseUrl(req);

  // Responde o cabeçalho já e manda um espaço a cada 5 s (JSON ignora espaços no começo):
  // isso evita que o proxy da hospedagem derrube a conexão enquanto o download acontece.
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  const keepAlive = setInterval(() => res.write(' '), 5000);
  const t0 = Date.now();
  const mem = () => `${Math.round(process.memoryUsage().rss / 1048576)}MB`;
  console.log(`[API] ${kind} início: ${url} (mem ${mem()})`);
  try {
    const r = await yt.download(url, kind, quality);
    console.log(`[API] ${kind} ok em ${((Date.now() - t0) / 1000).toFixed(1)}s (mem ${mem()})`);
    res.end(JSON.stringify({
      status: true,
      resposta: { title: r.title, thumbnail: r.thumbnail, dlurl: `${base}/files/${encodeURIComponent(r.file)}` },
    }));
  } catch (err) {
    console.error(`[API] ${kind} falhou em ${((Date.now() - t0) / 1000).toFixed(1)}s: ${err.message}`);
    res.end(JSON.stringify({ status: false, error: err.message }));
  } finally {
    clearInterval(keepAlive);
  }
}

function serveFile(req, res, name) {
  const file = path.join(yt.FILES_DIR, path.basename(decodeURIComponent(name)));
  if (!fs.existsSync(file)) return json(res, 404, { status: false, error: 'Arquivo expirado ou inexistente' });
  const size = fs.statSync(file).size;
  const type = MIME[path.extname(file)] || 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const q = Object.fromEntries(url.searchParams);
  try {
    if (url.pathname === '/health') return json(res, 200, { status: true, name: 'nazuna-api', pinterest: 'v3-realpin-bing' });
    if (url.pathname.startsWith('/files/')) return serveFile(req, res, url.pathname.slice(7)); // nomes aleatórios, expiram em 30 min
    if (url.pathname.startsWith('/s/')) { // link encurtado (público)
      const dest = shortener.resolve(decodeURIComponent(url.pathname.slice(3)));
      if (!dest) return json(res, 404, { status: false, error: 'Link não encontrado' });
      res.writeHead(302, { location: dest });
      return res.end();
    }
    if (API_KEY && q.apikey !== API_KEY) return json(res, 401, { status: false, error: 'API key inválida' });

    for (const [re, fn] of dynamicRoutes) {
      const m = re.exec(url.pathname);
      if (m) return await fn(m, q, req, res);
    }

    const handler = routes[url.pathname];
    if (!handler) return json(res, 404, { status: false, error: 'Rota não encontrada' });
    await handler(q, req, res);
  } catch (err) {
    console.error(`[API] ${url.pathname}:`, err.message);
    if (!res.headersSent) json(res, err.code && Number.isInteger(err.code) ? err.code : 500, { status: false, error: err.message });
  }
});

checkFfmpeg();
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { console.log(`[API] recebi ${sig} — encerrando`); process.exit(0); });
if (HOST !== '127.0.0.1' && !API_KEY) console.warn('[API] ⚠️ API_KEY não definida e a API está acessível de fora! Defina API_KEY para evitar abuso.');
server.listen(PORT, HOST, () => console.log(`[API] Nazuna API rodando em http://${HOST}:${PORT}`));
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.log(`[API] Porta ${PORT} já está em uso — assumindo que a API já está rodando.`);
  else console.error('[API] Erro:', e.message);
});
