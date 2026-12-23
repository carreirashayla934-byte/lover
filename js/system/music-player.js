// 全局播放器状态：音乐 App 和全局悬浮小唱片共用（换页、关 App 都不断）
import * as store from '../store.js?v=20261224031500';
import { toast } from '../ui.js?v=20261224031500';

export const P = { audio: null, now: null, room: null, queue: [], qi: -1 };
export const FAKE_LEN = 210000; // 推荐歌没有音源：按 3:30 走
let fakeTimer = null;
const subs = new Set();
export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const tell = () => { subs.forEach(f => { try { f(); } catch (_) {} }); window.dispatchEvent(new Event('pb-music-state')); };
export const songKey = s => (s.mediaId ? 'm:' + s.mediaId : s.url ? 'u:' + s.url : 'r:' + (s.title || '') + '|' + (s.artist || ''));

/** 放一首；queue 给了就换队列（上一首/下一首按它走） */
export async function play(song, queue = null) {
  if (queue) { P.queue = queue.slice(0, 300); P.qi = Math.max(0, P.queue.findIndex(x => songKey(x) === songKey(song))); }
  else { const i = P.queue.findIndex(x => songKey(x) === songKey(song)); if (i >= 0) P.qi = i; else { P.queue = [song]; P.qi = 0; } }
  stop(false);
  P.now = { key: songKey(song), title: song.title, artist: song.artist || '', mediaId: song.mediaId || '', url: song.url || '', cover: song.cover || '', startedAt: Date.now(), elapsed: 0, paused: false };
  if (song.url) {
    P.audio = new Audio(song.url);
    P.audio.onended = () => next();
    P.audio.onerror = () => { toast('这个链接放不了'); if (P.now) P.now.paused = true; tell(); };
    P.audio.play().catch(() => { if (P.now) P.now.paused = true; tell(); });
  } else if (song.mediaId) {
    let blob = song.blob;
    if (!blob) { const m = ((await store.getAll('media')) || []).find(x => x.id === song.mediaId); blob = m?.blob; }
    if (blob) {
      P.audio = new Audio(URL.createObjectURL(blob));
      P.audio.onended = () => next();
      P.audio.play().catch(() => { if (P.now) P.now.paused = true; toast('点一下播放键开始'); tell(); });
    }
  }
  else attachPreview(song);
  clearInterval(fakeTimer); fakeTimer = setInterval(() => {
    const n = P.now; if (!n) return;
    if (!P.audio && !n.paused) { n.elapsed += 1000; if (n.elapsed >= FAKE_LEN) { next(); return; } }
    tell();
  }, 1000);
  tell();
}
// ===== iTunes 30 秒试听（仅推广用途；旁边必须放商店链接 trackViewUrl）=====
const PV_KEY = 'itunesPreview';
const pvCache = () => store.kvGet(PV_KEY, {}) || {};
function jsonp(url, ms = 7000) {
  return new Promise((res, rej) => {
    const cb = '__itp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const sc = document.createElement('script');
    const done = () => { delete window[cb]; sc.remove(); clearTimeout(t); };
    const t = setTimeout(() => { done(); rej(new Error('timeout')); }, ms);
    window[cb] = d => { done(); res(d); };
    sc.onerror = () => { done(); rej(new Error('net')); };
    sc.src = url + '&callback=' + cb;
    document.head.append(sc);
  });
}
const norm = x => String(x || '').toLowerCase().replace(/[\s·・()（）\[\]【】'"’‘“”\-_.,，。!！?？&]/g, '');
/** 查试听：返回 { previewUrl, trackViewUrl, artwork } 或 null。失败不缓存，查不到缓存 3 天 */
export async function lookupPreview(song) {
  const k = norm(song.title) + '|' + norm(song.artist);
  if (!norm(song.title)) return null;
  const c = pvCache()[k];
  if (c && (c.hit || Date.now() - c.at < 3 * 864e5)) return c.hit || null;
  const term = encodeURIComponent([song.title, song.artist].filter(Boolean).join(' '));
  // 先查中国区；结果为空（部分网络下 cn 区搜索返回 0）再试港区、美区
  let list = [], ok = false;
  for (const cc of ['cn', 'hk', 'us']) {
    try {
      const d = await jsonp(`https://itunes.apple.com/search?term=${term}&media=music&entity=song&country=${cc}&limit=10`);
      ok = true; list = (d?.results || []).filter(r => r.previewUrl);
      if (list.length) break;
    } catch (_) { /* 网络失败：换下一个区 */ }
  }
  if (!ok) return null; // 全部失败不缓存
  const t = norm(song.title), a = norm(song.artist);
  const score = r => (norm(r.trackName) === t ? 4 : norm(r.trackName).includes(t) || t.includes(norm(r.trackName)) ? 2 : 0)
    + (a && (norm(r.artistName).includes(a) || a.includes(norm(r.artistName))) ? 3 : 0);
  const best = list.map(r => [score(r), r]).sort((x, y) => y[0] - x[0])[0];
  const r = best && best[0] >= 2 ? best[1] : null;
  const hit = r ? { previewUrl: r.previewUrl, trackViewUrl: r.trackViewUrl || r.collectionViewUrl || '', artwork: (r.artworkUrl100 || '').replace('100x100', '600x600') } : null;
  const all = pvCache(); all[k] = { at: Date.now(), hit }; store.kvSet(PV_KEY, all);
  return hit;
}
async function attachPreview(song) {
  const key = songKey(song);
  const hit = await lookupPreview(song);
  const n = P.now;
  if (!hit || !n || n.key !== key || P.audio) return; // 换歌了 / 没找到：保持计时逻辑
  const a = new Audio(hit.previewUrl);
  a.onended = () => next();
  a.onerror = () => { if (P.audio === a) { P.audio = null; n.preview = null; tell(); } }; // 预览坏了：退回计时
  P.audio = a;
  n.preview = { storeUrl: hit.trackViewUrl };
  if (!n.cover && hit.artwork) n.cover = hit.artwork;
  if (!n.paused) a.play().catch(() => { n.paused = true; tell(); });
  tell();
}
export function next(step = 1) {
  if (!P.queue.length) { stop(); return; }
  P.qi = (P.qi + step + P.queue.length) % P.queue.length;
  play(P.queue[P.qi]);
}
export const prev = () => { if (progress().pos > 5000) seek(0); else next(-1); };
export function progress() {
  const n = P.now; if (!n) return { pos: 0, len: 0 };
  if (P.audio) return { pos: (P.audio.currentTime || 0) * 1000, len: (isFinite(P.audio.duration) ? P.audio.duration : 0) * 1000 };
  return { pos: n.elapsed || 0, len: FAKE_LEN };
}
export function seek(ms) {
  const n = P.now; if (!n) return;
  if (P.audio) { try { P.audio.currentTime = ms / 1000; } catch (_) {} } else n.elapsed = Math.max(0, Math.min(FAKE_LEN - 1000, ms));
  tell();
}
export function shuffle() {
  if (P.queue.length < 2) return;
  const cur = P.queue[P.qi]; const rest = P.queue.filter((_, i) => i !== P.qi);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  P.queue = [cur, ...rest]; P.qi = 0; tell();
}
// 喜欢
const likedSet = () => new Set(store.kvGet('musicLiked', []) || []);
export const isLiked = s => likedSet().has(songKey(s));
export function toggleLike(s) {
  const k = songKey(s), set = likedSet();
  if (set.has(k)) set.delete(k); else set.add(k);
  store.kvSet('musicLiked', [...set]);
  const meta = store.kvGet('musicLikedMeta', {}) || {};
  if (set.has(k)) meta[k] = { title: s.title, artist: s.artist || '', mediaId: s.mediaId || '', url: s.url || '', cover: s.cover || '', at: Date.now() }; else delete meta[k];
  store.kvSet('musicLikedMeta', meta);
  tell(); return set.has(k);
}
export function toggle() {
  const n = P.now; if (!n) return;
  if (P.audio) { if (P.audio.paused) { P.audio.play(); n.paused = false; } else { P.audio.pause(); n.paused = true; } }
  else n.paused = !n.paused;
  tell();
}
export function stop(clear = true) {
  if (P.audio) { P.audio.pause(); try { URL.revokeObjectURL(P.audio.src); } catch (_) {} P.audio = null; }
  clearInterval(fakeTimer); fakeTimer = null;
  if (clear) { P.now = null; tell(); }
}
