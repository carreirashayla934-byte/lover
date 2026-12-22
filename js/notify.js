// 到点通知：浏览器 Notification + 应用内 toast 双通道。
// 重复规则：none / daily / weekly / weekdays / monthly / yearly
import { toast } from './ui.js?v=20261222232000';

export function requestPermission() {
  if (!('Notification' in window)) return Promise.resolve('unsupported');
  if (Notification.permission === 'granted') return Promise.resolve('granted');
  if (Notification.permission === 'denied') return Promise.resolve('denied');
  return Notification.requestPermission();
}

// 当前权限状态：granted / denied / default / unsupported
export function getPermission() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission || 'default';
}

// 统一系统通知出口。
// 移动端 PWA（添加到主屏幕）里 new Notification() 不会真正弹出，
// 必须走 Service Worker 的 registration.showNotification()。
// 返回 true 表示已交给系统通知通道。
function legacyNotify(title, options) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, options);
      return true;
    }
  } catch (_) {}
  return false;
}

function systemNotify(title, body, extra = {}) {
  const options = {
    body,
    tag: 'mini-phone',
    icon: './assets/icon-192.png?v=20261222232000',
    badge: './assets/favicon.png?v=20261222232000',
    vibrate: [80, 40, 80],
    // 点击通知时回到本 App 当前地址（含 sharecode），不会丢鉴权
    data: { url: location.href },
    ...extra,
  };

  if (!('serviceWorker' in navigator)) {
    return Promise.resolve(legacyNotify(title, options));
  }

  // SW 可能还在安装/激活，给一个短超时后降级，避免"永远 pending"
  const ready = navigator.serviceWorker.ready;
  const withTimeout = Promise.race([
    ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error('sw-timeout')), 4000)),
  ]);

  return withTimeout
    .then((reg) => {
      if (reg && typeof reg.showNotification === 'function') {
        return reg.showNotification(title, options).then(() => true).catch(() => legacyNotify(title, options));
      }
      return legacyNotify(title, options);
    })
    .catch(() => legacyNotify(title, options));
}

// 发送一条测试通知（未授权时先申请；浏览器不支持则只给应用内提示）
export async function sendTestNotification() {
  if (!('Notification' in window)) {
    toast('当前浏览器不支持系统通知，已用应用内提示代替', 4000);
    return 'unsupported';
  }
  let perm = Notification.permission;
  if (perm !== 'granted') {
    try { perm = await Notification.requestPermission(); } catch (_) { perm = 'denied'; }
  }
  if (perm === 'granted') {
    const ok = await systemNotify('小手机 · 通知测试', '浏览器通知已开启，到点提醒会这样弹出来。', { tag: 'mini-phone-test' });
    toast(ok ? '测试通知已发送' : '系统通知弹出失败，请检查浏览器通知设置', ok ? 3000 : 4000);
  } else if (perm === 'denied') {
    toast('通知被浏览器拒绝，请在网站设置里允许通知', 4000);
  } else {
    toast('未获得通知权限', 3000);
  }
  return perm;
}

function fire(title, body) {
  systemNotify(title, body, { tag: 'mini-phone-reminder' });
  toast(`${title} · ${body}`, 5000);
}

// 计算下次触发时间（毫秒时间戳）
export function nextOccurrence(dueAt, repeat, from = Date.now()) {
  const d = new Date(dueAt);
  if (!repeat || repeat === 'none') return dueAt <= from ? null : dueAt;
  const n = new Date(d);
  switch (repeat) {
    case 'daily':
      while (n.getTime() <= from) n.setDate(n.getDate() + 1);
      break;
    case 'weekly':
      while (n.getTime() <= from) n.setDate(n.getDate() + 7);
      break;
    case 'weekdays':
      while (n.getTime() <= from) {
        n.setDate(n.getDate() + 1);
        const w = n.getDay();
        if (w === 0 || w === 6) continue;
      }
      break;
    case 'monthly':
      while (n.getTime() <= from) n.setMonth(n.getMonth() + 1);
      break;
    case 'yearly':
      while (n.getTime() <= from) n.setFullYear(n.getFullYear() + 1);
      break;
    default:
      return null;
  }
  return n.getTime();
}

const REPEAT_LABEL = { none: '不重复', daily: '每天', weekly: '每周', weekdays: '工作日', monthly: '每月', yearly: '每年' };
export const repeatLabel = (r) => REPEAT_LABEL[r] || '不重复';

// 定时器：每 20 秒检查一次到点提醒，最多提前 60 秒窗口，避免错过
let timer = null;
const fired = new Set();

export function startReminderLoop(getReminders, onComplete) {
  if (timer) clearInterval(timer);
  const check = async () => {
    const now = Date.now();
    let list = [];
    try { list = await getReminders(); } catch (_) {}
    for (const r of list) {
      if (r.done) continue;
      const due = r.nextDue || r.dueAt;
      if (!due) continue;
      // 到点（含 60 秒容差）且本轮未触发过
      if (due <= now + 60_000 && due > now - 10 * 60_000) {
        const key = `${r.id}:${due}`;
        if (fired.has(key)) continue;
        fired.add(key);
        fire(r.title, repeatLabel(r.repeat) === '不重复' ? '该做的事到时间了' : `${repeatLabel(r.repeat)}重复提醒`);
        if (r.repeat && r.repeat !== 'none') {
          const next = nextOccurrence(r.dueAt, r.repeat, now);
          if (onComplete) await onComplete(r, next);
        }
      }
    }
  };
  check();
  timer = setInterval(check, 20_000);
}
