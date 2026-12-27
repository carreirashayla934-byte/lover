// 锁屏（2026-12-22 重做）：参考用户 iPhone 液态玻璃锁屏。
// - 壁纸：kv lockWpId（美化 › 锁屏壁纸）→ 没设置就跟桌面壁纸走
// - 日期行带农历（Intl chinese 历法），大号玻璃时间
// - 玻璃通知卡：未读聊天（chats.unread>0）最近 4 条
// - 底部手电筒 / 相机圆形玻璃按钮；点空白处解锁
// 玻璃：有壁纸且支持 WebGL2 时，通知卡和底部按钮用 apple-liquid-glass-webgl（MIT，js/vendor/liquid-glass）做真折射；
// 不支持 / 加载失败 / 没壁纸 → 保留 CSS 玻璃（.lk-glass 的 blur + 边缘高光）。大号时间是文字，库只画形状，仍用 CSS 玻璃字。
import { $, escapeHtml } from './ui.js?v=20261227163251';
import { kvGet, getMedia, getAll, getByIndex } from './store.js?v=20261227163251';

const WK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const CN_DAY = ['初一','初二','初三','初四','初五','初六','初七','初八','初九','初十','十一','十二','十三','十四','十五','十六','十七','十八','十九','二十','廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十'];
const CN_MON = { '一月': '正月', '十一月': '冬月', '十二月': '腊月' };

export function lunarText(d = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { year: 'numeric', month: 'long', day: 'numeric' }).formatToParts(d);
    const o = {}; parts.forEach(p => { o[p.type] = (o[p.type] || '') + p.value; });
    const year = o.yearName ? o.yearName + '年' : '';
    let mon = o.month || ''; mon = CN_MON[mon] || mon;
    let day = o.day || ''; const n = parseInt(day, 10); if (n >= 1 && n <= 30) day = CN_DAY[n - 1];
    return year + mon + day;
  } catch (_) { return ''; }
}

let wpUrl = '';
async function applyWp() {
  const ls = $('#lockscreen'); if (!ls) return;
  let id = kvGet('lockWpId', '') || kvGet('deskWpId', '');
  if (wpUrl) { URL.revokeObjectURL(wpUrl); wpUrl = ''; }
  if (id) {
    try { const rec = await getMedia(id); if (rec?.blob) wpUrl = URL.createObjectURL(rec.blob); } catch (_) {}
  }
  ls.style.setProperty('--lock-wp', wpUrl ? `url("${wpUrl}")` : 'none');
  ls.classList.toggle('has-wp', !!wpUrl);
  setupWebglGlass();
}

// ---- WebGL 液态玻璃 ----
let lg = null, lgTry = 0;
async function setupWebglGlass() {
  const ls = $('#lockscreen'); if (!ls) return;
  const my = ++lgTry;
  try { lg?.destroy(); } catch (_) {}
  lg = null; ls.classList.remove('lk-webgl');
  if (!wpUrl || window.__pbNoWebglGlass) return;
  try {
    const { LiquidGlass } = await import('./vendor/liquid-glass/dom.js?v=20261227163251');
    if (my !== lgTry || !LiquidGlass.isSupported()) return;
    const img = new Image(); img.src = wpUrl;
    await img.decode().catch(() => {});
    if (my !== lgTry || !img.naturalWidth) return;
    lg = new LiquidGlass(ls, {
      targets: '.lk-glass',
      backdrop: { source: img, fit: 'cover', anchor: ls },
      frost: 0.12, tint: 0.45, tintTone: 'light',
      fallback: 'none', maxDpr: 2,
    });
    await lg.ready;
    if (my !== lgTry) return;
    if (ls.getAttribute('data-liquid-glass') === 'webgl') ls.classList.add('lk-webgl');
  } catch (e) { console.warn('[lock] webgl glass off', e); try { lg?.destroy(); } catch (_) {} lg = null; ls.classList.remove('lk-webgl'); }
}

function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return '现在'; if (m < 60) return m + '分钟前';
  const h = Math.round(m / 60); if (h < 24) return h + '小时前';
  return Math.round(h / 24) + '天前';
}

async function renderNotes() {
  const box = $('#lock-notes'); if (!box) return;
  let html = '';
  try {
    const chats = (await getAll('chats')).filter(c => Number(c.unread) > 0);
    if (chats.length) {
      const rows = (await Promise.all(chats.map(async c => {
        let last = null;
        try { last = (await getByIndex('messages', 'chatId', c.id)).filter(m => m.role === 'assistant').sort((a, b) => b.createdAt - a.createdAt)[0]; } catch (_) {}
        return { c, last, t: last?.createdAt || c.updatedAt || 0 };
      }))).sort((a, b) => b.t - a.t).slice(0, 4);
      html = rows.map(({ c, last, t }) => {
        const av = c.avatar ? `<img src="${escapeHtml(c.avatar)}" alt="">` : `<span>${escapeHtml((c.title || '?').slice(0, 1))}</span>`;
        const body = String(last?.content || c.preview || '发来新消息').replace(/\/\/\//g, ' ').slice(0, 80);
        const n = Number(c.unread) || 0;
        return `<div class="lk-note lk-glass"><div class="lk-note__av">${av}</div><div class="lk-note__main">
          <div class="lk-note__top"><b>${escapeHtml(c.title || '')}</b>${n > 1 ? `<i>${n}</i>` : ''}<time>${t ? ago(t) : ''}</time></div>
          <div class="lk-note__body">${escapeHtml(body)}</div></div></div>`;
      }).join('');
    }
  } catch (_) {}
  box.innerHTML = html;
}

// 玻璃数字（参考 MechtaFork/iOSDemo 的 iOS 26 锁屏，MIT）：SVG 文字 + 滤镜做出厚玻璃——
// 半透明本体、按字形算的高光（feSpecularLighting）、底边暗沿、柔投影。SVG 元素上的滤镜 iOS Safari 也支持。
const GLASS_TIME = `<svg class="lk-tsvg" viewBox="0 0 360 124" aria-hidden="true"><defs>
<filter id="lkGlass" x="-8%" y="-20%" width="116%" height="150%" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="b"/>
<feSpecularLighting in="b" surfaceScale="6" specularConstant="1.7" specularExponent="18" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="52"/></feSpecularLighting>
<feComposite in="s" in2="SourceAlpha" operator="in" result="sp"/>
<feOffset in="b" dy="-2.2" result="o"/><feComposite in="SourceAlpha" in2="o" operator="out" result="rimA"/>
<feFlood class="lk-rimc" flood-color="#000" flood-opacity=".62"/><feComposite in2="rimA" operator="in" result="rim"/>
<feOffset in="b" dy="2.2" result="o2"/><feComposite in="SourceAlpha" in2="o2" operator="out" result="topA"/>
<feFlood flood-color="#fff" flood-opacity=".85"/><feComposite in2="topA" operator="in" result="top"/>
<feGaussianBlur in="SourceAlpha" stdDeviation="7" result="sb"/><feOffset in="sb" dy="7" result="so"/>
<feFlood flood-color="#141826" flood-opacity=".22"/><feComposite in2="so" operator="in" result="shadow"/>
<feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/><feMergeNode in="rim"/><feMergeNode in="top"/><feMergeNode in="sp"/></feMerge>
</filter></defs><text x="180" y="104" text-anchor="middle" filter="url(#lkGlass)"></text></svg>`;

function tick() {
  const n = new Date();
  const t = $('#lock-time'), d = $('#lock-date');
  if (t) {
    const txt = `${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}`;
    let tx = t.querySelector('text');
    if (!tx) { t.innerHTML = GLASS_TIME; tx = t.querySelector('text'); }
    if (tx.textContent !== txt) tx.textContent = txt;
  }
  if (d) { const lu = lunarText(n); d.textContent = `${n.getMonth() + 1}月${n.getDate()}日 星期${'日一二三四五六'[n.getDay()]}${lu ? '  ' + lu.replace(/^.*?年/, '') : ''}`; }
}

export function initLockscreen() {
  const ls = $('#lockscreen'); if (!ls) return;
  ls.innerHTML = `
    <div class="lk-head"><svg class="lk-lock" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="lk-shackle" d="M8 10V7.5a4 4 0 0 1 8 0V10"/><rect x="5.5" y="10" width="13" height="10" rx="2.6" fill="currentColor" stroke="none"/></svg><div class="lk-date" id="lock-date"></div><div class="lk-time" id="lock-time"></div></div>
    <div class="lk-notes" id="lock-notes"></div>
    <div class="lk-foot">
      <button class="lk-btn lk-glass" type="button" data-lk="flash" aria-label="手电筒"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8v3l-2 4v10a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V10L8 6z"/><path d="M8 6h8"/><circle cx="12" cy="14" r="1"/></svg></button>
      <span class="lk-tip">向上轻扫解锁</span>
      <button class="lk-btn lk-glass" type="button" data-lk="camera" aria-label="相机"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1-1.6h6.6l1 1.6h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3"/></svg></button>
    </div>
    <div class="lk-torch" aria-hidden="true"></div>
    <div class="lk-home" aria-hidden="true"></div>`;
  tick(); setInterval(tick, 10_000);
  applyWp(); renderNotes();
  window.pbLock = { applyWp, renderNotes, glass: () => lg };

  const unlock = () => {
    if (ls.classList.contains('is-unlocked')) return;
    ls.classList.add('is-opening'); setTimeout(() => ls.classList.add('is-unlocked'), 140);
    setTimeout(() => { ls.style.display = 'none'; try { lg?.destroy(); } catch (_) {} lg = null; ls.classList.remove('lk-webgl'); lgTry++; }, 520);
  };
  // 像 iPhone：从屏幕上往上推解锁（跟手，推过三分之一或甩一下就开；也保留轻点）
  let sy = null, st = 0, dragged = false;
  ls.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-lk]')) return; sy = e.clientY; st = performance.now(); dragged = false; ls.style.transition = 'none'; });
  ls.addEventListener('pointermove', (e) => { if (sy == null) return; const dy = Math.min(0, e.clientY - sy); if (dy < -6) dragged = true; ls.style.transform = `translateY(${dy}px)`; ls.style.opacity = String(1 + dy / (ls.clientHeight * 1.2)); });
  const end = (e) => {
    if (sy == null) return; const dy = Math.min(0, (e.clientY ?? sy) - sy), v = dy / Math.max(1, performance.now() - st); sy = null;
    ls.style.transition = ''; 
    if (dragged && (dy < -ls.clientHeight / 3 || v < -0.6)) { ls.style.transform = 'translateY(-100%)'; ls.style.opacity = '0'; unlock(); }
    else { ls.style.transform = ''; ls.style.opacity = ''; }
  };
  ls.addEventListener('pointerup', end); ls.addEventListener('pointercancel', end);
  ls.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    const b = e.target.closest('[data-lk]');
    if (!b) { unlock(); return; }
    e.stopPropagation();
    if (b.dataset.lk === 'flash') { b.classList.toggle('is-on'); ls.classList.toggle('torch-on'); }
    if (b.dataset.lk === 'camera') { unlock(); window.pbLock.openCamera?.(); }
  });
}
