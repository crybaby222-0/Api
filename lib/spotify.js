// Spotify sem a API do Spotify: lê nome/artista da página do link (oEmbed/og:tags) e baixa o áudio
// equivalente pelo YouTube. A "busca" também é feita no YouTube.
import { ApiError } from './errors.js';
import { getText } from './web.js';
import * as yt from './youtube.js';

const TRACK = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]+)/i;
export const isSpotifyUrl = (v) => TRACK.test(String(v || ''));

const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** { name, artist, image } a partir do link da faixa. */
export async function trackInfo(link) {
  const id = TRACK.exec(link)?.[1];
  if (!id) throw new ApiError('Link de faixa do Spotify inválido', 400);
  const url = `https://open.spotify.com/track/${id}`;
  let name = '', artist = '', image = null;
  try {
    const { text } = await getText(url, { headers: { 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8' } });
    const og = (p) => decode(new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`, 'i').exec(text)?.[1] || '');
    name = og('title');
    const desc = og('description');             // "Artista · Álbum · Música · 2020" (varia por idioma)
    artist = desc.split('·')[0].trim();
    image = og('image') || null;
  } catch { /* tenta o oEmbed */ }
  if (!name) {
    try {
      const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(10000) });
      const j = await r.json();
      name = decode(j.title); image = j.thumbnail_url || image;
    } catch { /* sem dados */ }
  }
  if (!name) throw new ApiError('Não consegui ler os dados dessa faixa do Spotify', 502);
  return { id, name, artist, image, link: url };
}

/** Busca (no YouTube) no formato que o bot espera do Spotify. */
export async function search(query) {
  const list = await yt.search(query, 6);
  return list.map((v) => ({
    name: v.title,
    artists: v.author?.name ? [v.author.name] : [],
    link: v.url,
    song_link: v.url,
    image: v.thumbnail,
    duration: v.timestamp,
  }));
}

/** Baixa o áudio de uma faixa do Spotify (ou de um link do YouTube) como MP3. */
export async function download(input) {
  let info = null, ytUrl = input;
  if (isSpotifyUrl(input)) {
    info = await trackInfo(input);
    const hit = (await yt.search(`${info.name} ${info.artist} audio`, 3))[0];
    if (!hit) throw new ApiError('Não achei essa música para baixar', 404);
    ytUrl = hit.url;
  } else if (!yt.isYoutubeUrl(input)) {
    const hit = (await yt.search(`${input} audio`, 1))[0];
    if (!hit) throw new ApiError('Nenhuma música encontrada', 404);
    ytUrl = hit.url;
  }
  const r = await yt.download(ytUrl, 'mp3', 128);
  return {
    title: info?.name || r.title,
    artists: info?.artist ? [info.artist] : [],
    thumbnail: info?.image || r.thumbnail,
    file: r.file,
  };
}
