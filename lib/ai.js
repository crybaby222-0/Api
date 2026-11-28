// Remover fundo e transcrição de áudio: dependem de serviços externos com chave (gratuita ou paga).
import { ApiError } from './errors.js';
import { assertPublicUrl, fetchBuffer } from './http.js';

/** Remove o fundo via remove.bg. Defina REMOVEBG_API_KEY. */
export async function removeBg(imageUrl) {
  const key = process.env.REMOVEBG_API_KEY;
  if (!key) throw new ApiError('Remover fundo precisa da variável REMOVEBG_API_KEY (chave do remove.bg)', 501);
  assertPublicUrl(imageUrl);
  const form = new FormData();
  form.set('image_url', imageUrl);
  form.set('size', 'auto');
  form.set('format', 'png');
  let res;
  try {
    res = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST', headers: { 'X-Api-Key': key }, body: form, signal: AbortSignal.timeout(60000),
    });
  } catch (e) {
    throw new ApiError(`Falha ao falar com o remove.bg: ${e.message}`, 502);
  }
  if (!res.ok) {
    let msg = `remove.bg respondeu HTTP ${res.status}`;
    try { msg = (await res.json()).errors?.[0]?.title || msg; } catch {}
    throw new ApiError(msg, res.status === 402 ? 402 : 502);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** Transcreve áudio com Whisper. Defina GROQ_API_KEY (Groq) ou OPENAI_API_KEY. */
export async function transcribe(audioUrl, lang) {
  const groq = process.env.GROQ_API_KEY, openai = process.env.OPENAI_API_KEY;
  if (!groq && !openai) throw new ApiError('Transcrição precisa da variável GROQ_API_KEY (ou OPENAI_API_KEY)', 501);
  const audio = await fetchBuffer(audioUrl, { maxBytes: 24 * 1024 * 1024, timeout: 60000 });
  const form = new FormData();
  form.set('file', new Blob([audio]), 'audio.ogg');
  form.set('model', groq ? 'whisper-large-v3-turbo' : 'whisper-1');
  form.set('response_format', 'json');
  if (lang) form.set('language', String(lang).slice(0, 5));
  const endpoint = groq ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions';
  let res;
  try {
    res = await fetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${groq || openai}` }, body: form, signal: AbortSignal.timeout(120000) });
  } catch (e) {
    throw new ApiError(`Falha ao transcrever: ${e.message}`, 502);
  }
  if (!res.ok) {
    let msg = `Serviço de transcrição respondeu HTTP ${res.status}`;
    try { msg = (await res.json()).error?.message || msg; } catch {}
    throw new ApiError(msg, 502);
  }
  const text = ((await res.json()).text || '').trim();
  if (!text) throw new ApiError('Não consegui entender o áudio', 422);
  return text;
}

/** Chat com IA (Groq grátis ou OpenAI). Defina GROQ_API_KEY ou OPENAI_API_KEY. */
export async function chat(prompt, { system, context } = {}) {
  const groq = process.env.GROQ_API_KEY, openai = process.env.OPENAI_API_KEY;
  if (!groq && !openai) throw new ApiError('IA precisa da variável GROQ_API_KEY (ou OPENAI_API_KEY)', 501);
  const messages = [{ role: 'system', content: system || 'Você é a Nazuna, assistente de um bot de WhatsApp. Responda em português do Brasil, de forma curta, clara e simpática (no máximo ~900 caracteres, sem enrolação).' }];
  if (context) messages.push({ role: 'user', content: `Contexto (mensagem citada): ${String(context).slice(0, 1500)}` });
  messages.push({ role: 'user', content: String(prompt).slice(0, 3000) });
  const model = process.env.AI_MODEL || (groq ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini');
  const endpoint = groq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${groq || openai}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.7, max_tokens: 600 }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (e) { throw new ApiError(`Falha ao falar com a IA: ${e.message}`, 502); }
  if (!res.ok) {
    let msg = `IA respondeu HTTP ${res.status}`;
    try { msg = (await res.json()).error?.message || msg; } catch {}
    throw new ApiError(msg, res.status === 429 ? 429 : 502);
  }
  const text = ((await res.json()).choices?.[0]?.message?.content || '').trim();
  if (!text) throw new ApiError('A IA não respondeu', 502);
  return text;
}
