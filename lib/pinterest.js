import { ApiError } from './errors.js';
import { getText, hostIs, UA } from './web.js';

const PIN_IMG = /https:\/\/i\.pinimg\.com\/(?:\d+x|originals)\/[a-z0-9/_-]+\.(?:jpg|jpeg|png|webp)/gi;

// Fotos de pin ficam em .../ab/cd/ef/<md5 de 32 caracteres>.ext. Imagens de interface (ícones, banners) não seguem esse formato.
const REAL_PIN = /i\.pinimg\.com\/(?:\d+x|originals)\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.(?:jpg|jpeg|png|webp|gif)/i;
const isRealPin = (u) => REAL_PIN.test(String(u || ''));

const toBig = (u) => u.replace(/\/(?:\d+x|originals)\//, '/736x/');

async function viaResource(query) {
  const sourceUrl = `/search/pins/?q=${encodeURIComponent(query)}`;
  const data = JSON.stringify({ options: { query, scope: 'pins', rs: 'typed', source_url: sourceUrl }, context: {} });
  const url = `https://www.pinterest.com/resource/BaseSearchResource/get/?source_url=${encodeURIComponent(sourceUrl)}&data=${encodeURIComponent(data)}&_=${Date.now()}`;
  const { text } = await getText(url, {
    headers: { accept: 'application/json, text/javascript, */*; q=0.01', 'x-requested-with': 'XMLHttpRequest', 'x-pinterest-appstate': 'active' },
  });
  const j = JSON.parse(text);
  const results = j?.resource_response?.data?.results || [];
  return results.map((r) => r?.images?.orig?.url || r?.images?.['736x']?.url).filter((u) => u && isRealPin(u));
}

// (não usado na busca: a página de pesquisa sem login só traz ícones e banners do site, não fotos de pins)
async function viaHtml(query) {
  const { text } = await getText(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`);
  const found = new Map();
  for (const m of text.matchAll(PIN_IMG)) {
    if (!isRealPin(m[0])) continue;
    const key = m[0].split('/').slice(4).join('/');         // caminho sem o tamanho
    if (!found.has(key)) found.set(key, m[0]);
  }
  return [...found.values()];
}


/** Busca no Bing Imagens restrita ao Pinterest (funciona mesmo quando o Pinterest bloqueia a consulta direta). */
async function viaBing(query) {
  const q = `${query} site:pinterest.com`;
  const { text } = await getText(`https://www.bing.com/images/async?q=${encodeURIComponent(q)}&first=0&count=40&mmasync=1`, {
    headers: { 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8' },
  });
  const urls = [];
  for (const m of text.matchAll(/murl(?:&quot;|")\s*:\s*(?:&quot;|")(https?:[^"&]+?)(?:&quot;|")/gi)) {
    const u = m[1].replace(/&amp;/g, '&');
    if (isRealPin(u)) urls.push(u);
  }
  return urls;
}

export async function search(query) {
  let urls = [];
  try { urls = await viaResource(query); } catch (e) { console.warn('[pinterest] busca direta:', e.message); }
  if (!urls.length) { try { urls = await viaBing(query); } catch (e) { console.warn('[pinterest] busca Bing:', e.message); } }
  urls = [...new Set(urls)].slice(0, 10);
  if (!urls.length) throw new ApiError('Nenhuma imagem encontrada (o Pinterest pode ter bloqueado a consulta)', 404);
  const checked = await Promise.all(urls.map((u) => bestImage(u).catch(() => u)));
  return [...new Set(checked)].map((directLink) => ({ directLink }));
}

// ---------------- download de pin (foto, vídeo, galeria) ----------------
const SIZES = ['originals', '736x', '564x', '474x', '236x'];
const sized = (u, size) => u.replace(/\/(?:\d+x|originals)\//, `/${size}/`);

const IMG_HEADERS = { 'user-agent': UA, referer: 'https://www.pinterest.com/', accept: 'image/avif,image/webp,image/*,*/*;q=0.8' };

async function probe(u) {
  try {
    const r = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(8000), headers: IMG_HEADERS });
    if (r.ok) return /^image\//i.test(r.headers.get('content-type') || 'image/');
    if (r.status === 404 || r.status === 403) return false;
  } catch { /* tenta o GET */ }
  try {
    const r = await fetch(u, { headers: { ...IMG_HEADERS, range: 'bytes=0-0' }, signal: AbortSignal.timeout(8000) });
    return r.ok || r.status === 206;
  } catch { return false; }
}

/** Descobre qual variante do arquivo existe de verdade (tamanho e extensão) e devolve a melhor. */
export async function bestImage(u) {
  const clean = String(u).replace(/\\\//g, '/');
  const m = /^(https:\/\/i\.pinimg\.com)\/(?:\d+x|originals)\/(.+)\.(jpg|jpeg|png|webp|gif)$/i.exec(clean);
  if (!m) return clean;
  const [, host, base, ext] = m;
  const exts = [...new Set([ext.toLowerCase(), 'jpg', 'png', 'webp'])];
  const cands = [];
  for (const size of SIZES) for (const e of exts) cands.push(`${host}/${size}/${base}.${e}`);
  if (await probe(clean) && clean.includes('/originals/')) return clean;   // o original que já veio funciona
  for (const c of cands) if (await probe(c)) return c;
  return clean;
}

const pinIdOf = (u) => /\/pin\/(?:[^/?#]*?--)?(\d{6,})/.exec(u || '')?.[1] || null;

/** Dados do pin pela API interna do Pinterest (a mesma que o site usa). */
async function viaPinResource(id) {
  const data = JSON.stringify({ options: { id, field_set_key: 'detailed', noCache: true }, context: {} });
  const src = `/pin/${id}/`;
  const { text } = await getText(`https://www.pinterest.com/resource/PinResource/get/?source_url=${encodeURIComponent(src)}&data=${encodeURIComponent(data)}&_=${Date.now()}`, {
    headers: { accept: 'application/json, text/javascript, */*; q=0.01', 'x-requested-with': 'XMLHttpRequest', 'x-pinterest-appstate': 'active', 'x-pinterest-pws-handler': `www/pin/${id}.js`, referer: `https://www.pinterest.com${src}` },
  });
  const d = JSON.parse(text)?.resource_response?.data;
  if (!d) return [];
  const out = [];
  const bestMp4 = (list) => Object.values(list || {}).filter((v) => v?.url && /\.mp4(\?|$)/i.test(v.url)).sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url;

  // vídeo comum
  const v = bestMp4(d.videos?.video_list);
  if (v) out.push({ directLink: v, type: 'video' });

  // pin de história/galeria (várias páginas)
  const pages = d.story_pin_data?.pages || [];
  for (const pg of pages) {
    for (const b of pg.blocks || []) {
      const bv = bestMp4(b.video?.video_list);
      if (bv) { out.push({ directLink: bv, type: 'video' }); continue; }
      const bi = b.image?.images?.originals?.url || b.image?.images?.['736x']?.url;
      if (bi) out.push({ directLink: bi, type: 'image' });
    }
  }
  // carrossel
  for (const sl of d.carousel_data?.carousel_slots || []) {
    const u = sl.images?.orig?.url || sl.images?.['736x']?.url;
    if (u) out.push({ directLink: u, type: 'image' });
  }
  // foto simples
  if (!out.length) {
    const u = d.images?.orig?.url || d.images?.['736x']?.url || d.images?.['564x']?.url;
    if (u) out.push({ directLink: u, type: 'image' });
  }
  return out;
}

function viaHtmlPage(text) {
  const out = [];
  const video = text.match(/https:\\?\/\\?\/v1\.pinimg\.com\\?\/videos\\?\/[^"'\s<>]+?\.mp4/i);
  if (video) out.push({ directLink: video[0].replace(/\\\//g, '/'), type: 'video' });
  if (!out.length) {
    const og = /<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(text)
      || /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i.exec(text);
    const img = og?.[1] || text.match(PIN_IMG)?.[0];
    if (img) out.push({ directLink: img.replace(/&amp;/g, '&'), type: 'image' });
  }
  return out;
}

async function viaOembed(link) {
  const { text } = await getText(`https://www.pinterest.com/oembed.json?url=${encodeURIComponent(link)}`, { headers: { accept: 'application/json' } });
  const t = JSON.parse(text)?.thumbnail_url;
  return t ? [{ directLink: t, type: 'image' }] : [];
}

/** Link de pin (pinterest.com/pin/... ou pin.it/...) -> foto(s) ou vídeo direto. */
export async function download(link) {
  if (!hostIs(link, /(^|\.)(pinterest\.[a-z.]+|pin\.it)$/i)) throw new ApiError('Link do Pinterest inválido', 400);
  // abre a página (segue o pin.it) para descobrir o endereço final e ter o HTML de reserva
  let html = '', finalUrl = link;
  try { ({ text: html, url: finalUrl } = await getText(link)); } catch (e) { console.warn('[pinterest] página:', e.message); }
  if (!hostIs(finalUrl, /(^|\.)pinterest\.[a-z.]+$/i)) throw new ApiError('Link do Pinterest inválido', 400);

  let out = [];
  const id = pinIdOf(finalUrl) || pinIdOf(link);
  if (id) { try { out = await viaPinResource(id); } catch (e) { console.warn('[pinterest] PinResource:', e.message); } }
  if (!out.length && html) out = viaHtmlPage(html);
  if (!out.length) { try { out = await viaOembed(finalUrl); } catch (e) { console.warn('[pinterest] oembed:', e.message); } }
  if (!out.length) throw new ApiError('Não encontrei mídia nesse pin (o Pinterest pode ter bloqueado a consulta)', 404);

  // melhor tamanho disponível, sem repetidos, no máximo 10
  const seen = new Set();
  const result = [];
  for (const m of out) {
    const dl = m.type === 'image' ? await bestImage(m.directLink) : m.directLink;
    if (seen.has(dl)) continue;
    seen.add(dl);
    result.push({ directLink: dl, type: m.type });
    if (result.length >= 10) break;
  }
  return result;
}
