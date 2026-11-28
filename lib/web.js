import { ApiError } from './errors.js';
import { assertPublicUrl } from './http.js';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** Baixa texto (HTML/JSON) seguindo redirecionamentos. Retorna { text, url } com a URL final. */
export async function getText(url, { headers = {}, timeout = 15000, publicOnly = true } = {}) {
  if (publicOnly) assertPublicUrl(url);
  let res;
  try {
    res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
      headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', ...headers },
    });
  } catch (e) {
    throw new ApiError(`Não consegui acessar o site: ${e.message}`, 502);
  }
  if (!res.ok) throw new ApiError(`O site respondeu HTTP ${res.status}`, 502);
  return { text: await res.text(), url: res.url };
}

export const unescapeJson = (s) => {
  try { return JSON.parse(`"${s}"`); } catch { return s.replace(/\\u0026/g, '&').replace(/\\\//g, '/'); }
};

export const hostIs = (url, re) => {
  try { return re.test(new URL(url).hostname); } catch { return false; }
};
