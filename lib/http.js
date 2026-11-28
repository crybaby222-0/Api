import net from 'net';

const PRIVATE = /^(localhost|.*\.local|.*\.internal)$/i;
function isPrivateIp(h) {
  if (!net.isIP(h)) return false;
  if (net.isIPv6(h)) return h === '::1' || /^f[cd]/i.test(h) || /^fe80/i.test(h);
  const [a, b] = h.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/** Só aceita http(s) público (evita a API ser usada para acessar a rede interna). */
export function assertPublicUrl(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error('URL inválida'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('URL inválida');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (PRIVATE.test(host) || isPrivateIp(host)) throw new Error('URL não permitida');
  return u.toString();
}

export async function fetchBuffer(url, { maxBytes = 15 * 1024 * 1024, timeout = 20000, headers = {} } = {}) {
  const res = await fetch(assertPublicUrl(url), {
    signal: AbortSignal.timeout(timeout),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; NazunaAPI/1.0)', ...headers },
  });
  if (!res.ok) throw new Error(`Falha ao baixar arquivo (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error('Arquivo muito grande');
  return buf;
}

export async function fetchJson(url, opts = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(opts.timeout || 20000),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; NazunaAPI/1.0)', ...(opts.headers || {}) },
  });
  if (!res.ok) throw new Error(`Serviço externo respondeu HTTP ${res.status}`);
  return res.json();
}
