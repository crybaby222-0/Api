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

const PORT = Number(process.env.API_PORT || process.env.PORT || 3000);
const HOST = process.env.API_HOST || '127.0.0.1';          // só a própria máquina; use 0.0.0.0 se o bot estiver em outro servidor
const API_KEY = process.env.API_KEY || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');   // ex.: https://minha-api.hostless.app (usado nos links de download)                  // opcional: se definida, exige ?apikey=

const MIME = { '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.webm': 'video/webm' };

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
  '/api/ferramentas/upscale': async (q, req, res) => binary(res, await upscale(need(q, 'query'), q.scale), 'image/png'),

  // sem equivalente gratuito/offline — respondem com erro claro em vez de quebrar
  '/api/downloads/instagram': unavailable('Download de Instagram'),
  '/api/pesquisa/pinterest': unavailable('Pinterest'),
  '/api/pesquisas/pinterest': unavailable('Pinterest'),
  '/api/ias/transcrever': unavailable('Transcrição de áudio'),
  '/api/ferramentas/removebg': unavailable('Remover fundo'),
};

async function ytDownload(q, req, res, kind) {
  const url = need(q, 'query');
  const quality = kind === 'mp3' ? Number(q.quality) || 128 : Number(q.quality) || 360;
  const r = await yt.download(url, kind, quality);
  json(res, 200, {
    status: true,
    resposta: { title: r.title, thumbnail: r.thumbnail, dlurl: `${PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`}/files/${encodeURIComponent(r.file)}` },
  });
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
    if (url.pathname === '/health') return json(res, 200, { status: true, name: 'nazuna-api' });
    if (url.pathname.startsWith('/files/')) return serveFile(req, res, url.pathname.slice(7)); // nomes aleatórios, expiram em 30 min
    if (API_KEY && q.apikey !== API_KEY) return json(res, 401, { status: false, error: 'API key inválida' });

    if (/^\/api\/(edits|logos|duallogos)\//.test(url.pathname)) return json(res, 501, { status: false, error: 'Edits e logos não estão disponíveis na API própria' });

    const handler = routes[url.pathname];
    if (!handler) return json(res, 404, { status: false, error: 'Rota não encontrada' });
    await handler(q, req, res);
  } catch (err) {
    console.error(`[API] ${url.pathname}:`, err.message);
    if (!res.headersSent) json(res, err.code && Number.isInteger(err.code) ? err.code : 500, { status: false, error: err.message });
  }
});

checkFfmpeg();
if (HOST !== '127.0.0.1' && !API_KEY) console.warn('[API] ⚠️ API_KEY não definida e a API está acessível de fora! Defina API_KEY para evitar abuso.');
server.listen(PORT, HOST, () => console.log(`[API] Nazuna API rodando em http://${HOST}:${PORT}`));
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.log(`[API] Porta ${PORT} já está em uso — assumindo que a API já está rodando.`);
  else console.error('[API] Erro:', e.message);
});
