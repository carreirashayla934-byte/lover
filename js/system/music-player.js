// 全局播放器状态：音乐 App 和全局悬浮小唱片共用（换页、关 App 都不断）
import * as store from '../store.js?v=20261220131500';
import { toast } from '../ui.js?v=20261220131500';

export const P = { audio: null, now: null, room: null };
let fakeTimer = null;
const subs = new Set();
export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const tell = () => { subs.forEach(f => { try { f(); } catch (_) {} }); window.dispatchEvent(new Event('pb-music-state')); };
export const songKey = s => (s.mediaId ? 'm:' + s.mediaId : 'r:' + (s.title || '') + '|' + (s.artist || ''));

export async function play(song) {
  stop(false);
  P.now = { key: songKey(song), title: song.title, artist: song.artist || '', mediaId: song.mediaId || '', cover: song.cover || '', startedAt: Date.now(), paused: false };
  if (song.mediaId) {
    let blob = song.blob;
    if (!blob) { const m = ((await store.getAll('media')) || []).find(x => x.id === song.mediaId); blob = m?.blob; }
    if (blob) {
      P.audio = new Audio(URL.createObjectURL(blob));
      P.audio.onended = () => { if (P.now) P.now.paused = true; tell(); };
      P.audio.play().catch(() => { if (P.now) P.now.paused = true; toast('点一下播放键开始'); tell(); });
    }
  }
  clearInterval(fakeTimer); fakeTimer = setInterval(tell, 1000);
  tell();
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
