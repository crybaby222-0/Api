// Detecção de imagem imprópria para o anti-porn. Resposta no formato do antigo serviço:
// [{ className: 'Porn'|'Hentai'|'Neutral', probability }]
// Provedores (primeiro que estiver configurado):
//   NSFW_API_URL  – modelo com {url}, que devolva esse mesmo formato (ex.: um nsfwjs hospedado por você)
//   OPENAI_API_KEY – moderação de imagem da OpenAI (grátis; usa a nota "sexual")
//   HF_TOKEN      – modelo Falconsai/nsfw_image_detection no Hugging Face (grátis com conta)
import { ApiError } from './errors.js';
import { assertPublicUrl, fetchBuffer } from './http.js';

const toList = (porn, hentai = 0) => [
  { className: 'Porn', probability: porn },
  { className: 'Hentai', probability: hentai },
  { className: 'Neutral', probability: Math.max(0, 1 - Math.max(porn, hentai)) },
];

async function viaTemplate(url) {
  const r = await fetch(process.env.NSFW_API_URL.replace('{url}', encodeURIComponent(url)), { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`NSFW_API_URL HTTP ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error('NSFW_API_URL em formato inesperado');
  return j;
}

async function viaOpenAI(url) {
  const r = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'omni-moderation-latest', input: [{ type: 'image_url', image_url: { url } }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`OpenAI moderação HTTP ${r.status}`);
  const sc = (await r.json()).results?.[0]?.category_scores || {};
  return toList(Number(sc.sexual) || 0);
}

async function viaHF(url) {
  const buf = await fetchBuffer(url, { maxBytes: 8 * 1024 * 1024 });
  const endpoint = process.env.HF_NSFW_URL || 'https://router.huggingface.co/hf-inference/models/Falconsai/nsfw_image_detection';
  const r = await fetch(endpoint, {
    method: 'POST', headers: { authorization: `Bearer ${process.env.HF_TOKEN}`, 'content-type': 'application/octet-stream' },
    body: buf, signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) throw new Error(`Hugging Face HTTP ${r.status}`);
  const j = await r.json();
  const nsfw = (Array.isArray(j) ? j : []).find((x) => /nsfw/i.test(x.label))?.score ?? 0;
  return toList(nsfw);
}

export async function classify(url) {
  assertPublicUrl(url);
  const chain = [];
  if (process.env.NSFW_API_URL) chain.push(viaTemplate);
  if (process.env.OPENAI_API_KEY) chain.push(viaOpenAI);
  if (process.env.HF_TOKEN) chain.push(viaHF);
  if (!chain.length) throw new ApiError('Anti-porn precisa de OPENAI_API_KEY, HF_TOKEN ou NSFW_API_URL na API', 501);
  const errs = [];
  for (const fn of chain) {
    try { return await fn(url); } catch (e) { errs.push(e.message); console.warn(`[classify] ${e.message}`); }
  }
  throw new ApiError(errs.join('; '), 502);
}
