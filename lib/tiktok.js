import { fetchJson } from './http.js';

const BASE = 'https://www.tikwm.com';
const abs = (u) => (!u ? null : u.startsWith('/') ? BASE + u : u);

export async function search(query) {
  const j = await fetchJson(`${BASE}/api/feed/search?keywords=${encodeURIComponent(query)}&count=5&cursor=0&hd=1`);
  if (j.code !== 0) throw new Error(j.msg || 'Erro ao pesquisar no TikTok');
  return (j.data?.videos || []).map((v) => ({
    title: v.title,
    no_watermark: abs(v.hdplay || v.play),
    music: { play: abs(v.music) },
    cover: abs(v.cover),
    link: `https://www.tiktok.com/@${v.author?.unique_id}/video/${v.video_id}`,
    views: v.play_count,
  }));
}

export async function download(url) {
  const j = await fetchJson(`${BASE}/api/?url=${encodeURIComponent(url)}&hd=1`);
  if (j.code !== 0 || !j.data) throw new Error(j.msg || 'Não foi possível obter o vídeo');
  const d = j.data;
  const isImages = Array.isArray(d.images) && d.images.length > 0;
  return {
    desc: d.title,
    type: isImages ? 'image' : 'video',
    video: { playAddr: isImages ? d.images.map(abs) : [abs(d.hdplay || d.play)] },
    author: { nickname: d.author?.nickname, username: d.author?.unique_id },
    statistics: { playCount: d.play_count, likeCount: d.digg_count, commentCount: d.comment_count, shareCount: d.share_count },
  };
}
