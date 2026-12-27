// 后台保活（2026-12-27 用户要的开关）。kv keepAlive，默认关。
// 原理：iOS/安卓浏览器切到后台会冻结页面 JS，AI 主动来信、定时器都停。开着时循环播放一段无声音频，
// 系统把它当「正在播放」，页面就不被冻结（锁屏控制中心会显示「小手机 · 后台运行中」）；回到前台再申请屏幕常亮（可选）。
// 限制写清楚：iOS 必须先有一次点按才能开始播放；被别的 App 抢走音频（放歌、打电话）后会停，回到小手机点一下自动续上。
// 真正关掉网页后的消息仍要靠「后台推送」（server/push-pages）。
import { kvGet, kvSet } from '../store.js?v=20261228051102';

const KEY = 'keepAlive';
let audio = null, wake = null, armed = false;

function silentWav(sec = 2, rate = 8000) {
  const n = sec * rate, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);           // 8-bit 静音 = 128
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

export const isOn = () => !!kvGet(KEY, false);
export const isRunning = () => !!(audio && !audio.paused);

async function start() {
  if (!audio) {
    audio = new Audio(silentWav()); audio.loop = true; audio.preload = 'auto';
    audio.setAttribute('playsinline', ''); audio.volume = 0.01;
    audio.addEventListener('pause', () => { if (isOn()) arm(); });
  }
  try { await audio.play(); } catch (_) { arm(); return false; }
  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: '后台运行中', artist: '小手机', album: '保活' });
      navigator.mediaSession.setActionHandler?.('pause', () => {});   // 别让控制中心一下就停掉
    }
  } catch (_) {}
  await lockScreen();
  window.dispatchEvent(new CustomEvent('keepalive-changed', { detail: true }));
  return true;
}
function stop() {
  try { audio?.pause(); } catch (_) {}
  try { wake?.release(); } catch (_) {} wake = null;
  try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = null; } catch (_) {}
  window.dispatchEvent(new CustomEvent('keepalive-changed', { detail: false }));
}
async function lockScreen() {
  if (!kvGet('keepAwake', false) || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try { wake = await navigator.wakeLock.request('screen'); } catch (_) {}
}
// 没有点按就播不了：等下一次点按再续上
function arm() {
  if (armed) return; armed = true;
  const go = () => { armed = false; window.removeEventListener('pointerdown', go, true); if (isOn()) start(); };
  window.addEventListener('pointerdown', go, true);
}

export async function setOn(on) {
  kvSet(KEY, !!on);
  if (on) return start();
  stop(); return true;
}
export function init() {
  if (isOn()) start();
  document.addEventListener('visibilitychange', () => {
    if (!isOn()) return;
    if (document.visibilityState === 'visible') { if (!isRunning()) start(); else lockScreen(); }
  });
}
