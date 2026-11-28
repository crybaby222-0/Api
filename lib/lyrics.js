import { fetchJson } from './http.js';

export async function search(query) {
  const list = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
  return list
    .filter((x) => x.plainLyrics)
    .slice(0, 5)
    .map((x) => ({
      txt: x.trackName,
      art: x.artistName,
      lyrics: x.plainLyrics,
      link: `https://lrclib.net/api/get/${x.id}`,
      img: null,
    }));
}
