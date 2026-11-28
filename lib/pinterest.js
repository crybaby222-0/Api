import { ApiError } from './errors.js';
import { getText, hostIs, UA } from './web.js';

const PIN_IMG = /https:\/\/i\.pinimg\.com\/(?:\d+x|originals)\/[a-z0-9/_-]+\.(?:jpg|jpeg|png|webp)/gi;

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
  return results.map((r) => r?.images?.orig?.url || r?.images?.['736x']?.url).filter(Boolean);
}

async function viaHtml(query) {
  const { text } = await getText(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`);
  const found = new Map();
  for (const m of text.matchAll(PIN_IMG)) {
    const key = m[0].split('/').slice(4).join('/');         // caminho sem o tamanho
    if (!found.has(key)) found.set(key, toBig(m[0]));
  }
  return [...found.values()];
}

export async function search(query) {
  let urls = [];
  try { urls = await viaResource(query); } catch { /* tenta o HTML */ }
  if (!urls.length) {
    try { urls = await viaHtml(query); } catch (e) { if (!urls.length) throw e; }
  }
  urls = [...new Set(urls)].slice(0, 10);
  if (!urls.length) throw new ApiError('Nenhuma imagem encontrada (o Pinterest pode ter bloqueado a consulta)', 404);
  return urls.map((directLink) => ({ directLink }));
}

// ---------------- download de pin (foto, vídeo, galeria) ----------------
const SIZES = ['originals', '736x', '564x', '474x', '236x'];
const sized = (u, size) => u.replace(/\/(?:\d+x|originals)\//, `/${size}/`);

/** Confere (HEAD) qual tamanho existe: o "originals" nem sempre está disponível. */
async function bestImage(u) {
  const clean = u.replace(/\\\//g, '/');
  if (!/i\.pinimg\.com\/(?:\d+x|originals)\//.test(clean)) return clean;
  for (const size of SIZES) {
    const cand = sized(clean, size);
    try {
      const r = await fetch(cand, { method: 'HEAD', signal: AbortSignal.timeout(8000), headers: { 'user-agent': UA } });
      if (r.ok && /^image\//i.test(r.headers.get('content-type') || 'image/')) return cand;
    } catch { /* tenta o próximo tamanho */ }
  }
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
