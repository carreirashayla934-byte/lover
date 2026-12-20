// 全局播放器状态：音乐 App 和全局悬浮小唱片共用（换页、关 App 都不断）
import * as store from '../store.js?v=20261220225000';
import { toast } from '../ui.js?v=20261220225000';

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
  clearInterval(fakeTimer); fakeTimer = setInterval(() => {
    const n = P.now; if (!n) return;
    if (!P.audio && !n.paused) { n.elapsed += 1000; if (n.elapsed >= FAKE_LEN) { next(); return; } }
    tell();
  }, 1000);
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
