import https from '../utils/httpAny.js';
import fs from 'fs';
import verificarAPI from '../API.js';

const CONFIG_FILE = JSON.parse(
  fs.readFileSync(new URL('../../config.json', import.meta.url), 'utf8')
);

const cache = new Map();
const CACHE_TTL = 30 * 60 * 1000;

function getCached(key) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() - item.ts > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  return item.val;
}

function setCache(key, val) {
  if (cache.size >= 1000) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, { val, ts: Date.now() });
}

function request(url) {
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          reject(new Error('Resposta inválida da API'));
        }
      });
    }).on('error', reject);
  });
}

async function search(query) {

  const checkAPI = await verificarAPI();
  if (checkAPI !== true) return { ok: false, msg: checkAPI };

  try {

    if (!query) {
      return { ok: false, msg: 'Termo de pesquisa inválido' };
    }

    const cached = getCached(`search:${query.toLowerCase()}`);
    if (cached) return { ok: true, ...cached, cached: true };

    const api_url = (CONFIG_FILE.api_url || 'http://127.0.0.1:3000').replace(/\/+$/, '')
    const api_key = CONFIG_FILE.api_key || '';

    const url = `${api_url}/api/pesquisa/pinterest?apikey=${encodeURIComponent(api_key)}&query=${encodeURIComponent(query)}`;

    const data = await request(url);

    const checkAfter = await verificarAPI(data);
    if (checkAfter !== true) return { ok: false, msg: checkAfter };

    if (!data?.status || !data?.results?.length) {
      return { ok: false, msg: 'Nenhuma imagem encontrada' };
    }

    const REAL_PIN = /i\.pinimg\.com\/(?:\d+x|originals)\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.(?:jpg|jpeg|png|webp|gif)/i;
    const all = data.results.map(r => r.directLink).filter(Boolean);
    const urls = all.filter(u => REAL_PIN.test(u));
    if (!urls.length) {
      console.log('[pinterest] API devolveu só links que não são fotos de pin (API desatualizada?):', all.slice(0, 3));
      return { ok: false, msg: 'Nenhuma imagem encontrada' };
    }

    const result = {
      criador: 'Hiudy',
      type: 'image',
      mime: 'image/jpeg',
      query,
      count: urls.length,
      urls
    };

    setCache(`search:${query.toLowerCase()}`, result);

    return { ok: true, ...result };

  } catch (err) {
    return { ok: false, msg: err.message };
  }
}

async function dl(url) {

  const checkAPI = await verificarAPI();
  if (checkAPI !== true) return { ok: false, msg: checkAPI };

  try {

    if (!url) {
      return { ok: false, msg: 'URL inválida' };
    }

    const cached = getCached(`download:${url}`);
    if (cached) return { ok: true, ...cached, cached: true };

    const api_url = (CONFIG_FILE.api_url || 'http://127.0.0.1:3000').replace(/\/+$/, '')
    const api_key = CONFIG_FILE.api_key || '';

    const api = `${api_url}/api/pesquisas/pinterest?apikey=${encodeURIComponent(api_key)}&query=${encodeURIComponent(url)}`;

    const data = await request(api);

    const checkAfter = await verificarAPI(data);
    if (checkAfter !== true) return { ok: false, msg: checkAfter };

    if (!data?.status || !data?.results?.length) {
      return { ok: false, msg: 'Não foi possível obter o conteúdo' };
    }

    const urls = data.results.map(r => r.directLink).filter(Boolean);
    const isVideo = urls.length > 0 && urls.every(u => /\.mp4(\?|$)/i.test(u));

    const result = {
      criador: 'Tokyo',
      type: isVideo ? 'video' : 'image',
      mime: isVideo ? 'video/mp4' : 'image/jpeg',
      urls
    };

    setCache(`download:${url}`, result);

    return { ok: true, ...result };

  } catch (err) {
    return { ok: false, msg: err.message };
  }
}

export {
  search,
  dl
};