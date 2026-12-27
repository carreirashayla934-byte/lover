// 锁屏（2026-12-22 重做）：参考用户 iPhone 液态玻璃锁屏。
// - 壁纸：kv lockWpId（美化 › 锁屏壁纸）→ 没设置就跟桌面壁纸走
// - 日期行带农历（Intl chinese 历法），大号玻璃时间
// - 玻璃通知卡：未读聊天（chats.unread>0）最近 4 条
// - 底部手电筒 / 相机圆形玻璃按钮；点空白处解锁
// 玻璃：有壁纸且支持 WebGL2 时，通知卡和底部按钮用 apple-liquid-glass-webgl（MIT，js/vendor/liquid-glass）做真折射；
// 不支持 / 加载失败 / 没壁纸 → 保留 CSS 玻璃（.lk-glass 的 blur + 边缘高光）。大号时间是文字，库只画形状，仍用 CSS 玻璃字。
import { $, escapeHtml } from './ui.js?v=20261228042736';
import { kvGet, getMedia, getAll, getByIndex } from './store.js?v=20261228042736';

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
    const { LiquidGlass } = await import('./vendor/liquid-glass/dom.js?v=20261228042736');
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

function tick() {
  const n = new Date();
  const t = $('#lock-time'), d = $('#lock-date');
  if (t) t.textContent = `${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}`;
  if (d) {
    const cap = kvGet('lockCaption', '');
    d.innerHTML = `${n.getMonth() + 1}月${n.getDate()}日 星期${'日一二三四五六'[n.getDay()]}` + (cap ? `<span class="lk-cap">${escapeHtml(cap)}</span>` : '');
  }
}

// 时间下方两格小组件（像 iOS 锁屏一排）：左=未读消息，右=最近的提醒。都没有就不显示。
async function renderWidgets() {
  const box = $('#lock-widgets'); if (!box) return;
  const ic = {
    msg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M12 3.5c5 0 9 3.3 9 7.5s-4 7.5-9 7.5c-.9 0-1.8-.1-2.6-.3L5 20l.9-3.6C4.1 15 3 13.1 3 11c0-4.2 4-7.5 9-7.5z"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke-linecap="round"/></svg>' };
  const cells = [];
  try {
    const chats = (await getAll('chats')).filter(c => Number(c.unread) > 0).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const n = chats.reduce((s, c) => s + (Number(c.unread) || 0), 0);
    if (n) cells.push(`<div class="lk-w"><b>${ic.msg}${n}</b><span>条消息</span><small>来自 ${escapeHtml(chats[0].title || '')}${chats.length > 1 ? ' 等' : ''}</small></div>`);
  } catch (_) {}
  try {
    const now = Date.now();
    const r = ((await getAll('reminders')) || []).filter(x => !x.done && Number(x.dueAt) > now).sort((a, b) => a.dueAt - b.dueAt)[0];
    if (r) {
      const days = Math.floor((new Date(r.dueAt).setHours(0,0,0,0) - new Date().setHours(0,0,0,0)) / 864e5);
      const when = days <= 0 ? new Date(r.dueAt).toTimeString().slice(0, 5) : days === 1 ? '明天' : `${days} 天`;
      cells.push(`<div class="lk-w"><b>${ic.cal}${when}</b><span>${escapeHtml(r.title || '提醒')}</span><small>${escapeHtml(r.note || r.desc || '提醒事项')}</small></div>`);
    }
  } catch (_) {}
  box.innerHTML = cells.join('');
}

// ---- 输入密码（上滑后出现，像 iPhone）：kv lockPasscode 6 位；没设就随便输 6 位都能进 ----
const KEYS = [['1',''],['2','ABC'],['3','DEF'],['4','GHI'],['5','JKL'],['6','MNO'],['7','PQRS'],['8','TUV'],['9','WXYZ'],['',''],['0',''],['','']];
function passHtml() {
  return `<div class="lk-pass" id="lk-pass">
    <svg class="lk-lock" viewBox="0 0 24 24" width="20" height="20"><path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><rect x="5.5" y="10" width="13" height="10" rx="2.6" fill="currentColor"/></svg>
    <div class="lk-pass__t">输入密码</div>
    <div class="lk-dots">${'<i></i>'.repeat(6)}</div>
    <div class="lk-pad">${KEYS.map(([d, l]) => d ? `<button type="button" class="lk-key" data-k="${d}"><b>${d}</b>${l ? `<small>${l}</small>` : ''}</button>` : '<span></span>').join('')}</div>
    <button type="button" class="lk-cancel" data-pass="cancel">取消</button>
  </div>`;
}
export function initLockscreen() {
  const ls = $('#lockscreen'); if (!ls) return;
  const LOCK = '<svg class="lk-lock" viewBox="0 0 24 24" width="24" height="24"><path class="lk-shackle" d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><rect x="5.5" y="10" width="13" height="10" rx="2.6" fill="currentColor"/></svg>';
  ls.innerHTML = `
    <div class="lk-main">
      <div class="lk-head">${LOCK}<div class="lk-date" id="lock-date"></div><div class="lk-time" id="lock-time"></div></div>
      <div class="lk-widgets" id="lock-widgets"></div>
      <div class="lk-notes" id="lock-notes"></div>
    </div>
    ${passHtml()}
    <div class="lk-torch" aria-hidden="true"></div>
    <div class="lk-home" aria-hidden="true"></div>`;
  tick(); setInterval(tick, 10_000);
  applyWp(); renderNotes(); renderWidgets();
  window.pbLock = { applyWp, renderNotes: () => { renderNotes(); renderWidgets(); }, glass: () => lg };

  const unlock = () => {
    if (ls.classList.contains('is-unlocked')) return;
    ls.classList.add('is-opening'); setTimeout(() => ls.classList.add('is-unlocked'), 120);
    setTimeout(() => { ls.style.display = 'none'; try { lg?.destroy(); } catch (_) {} lg = null; ls.classList.remove('lk-webgl'); lgTry++; }, 520);
  };
  // 上滑：锁屏内容跟手上移，松手过阈值 → 出密码键盘（不设密码也照样出，像真机）
  let code = '';
  const dots = () => ls.querySelectorAll('.lk-dots i').forEach((d, i) => d.classList.toggle('on', i < code.length));
  const showPass = () => { code = ''; dots(); ls.classList.add('show-pass'); main.style.transform = ''; main.style.opacity = ''; };
  const hidePass = () => { ls.classList.remove('show-pass'); code = ''; dots(); };
  const main = ls.querySelector('.lk-main');
  let sy = null, st = 0, dragged = false;
  ls.addEventListener('pointerdown', (e) => { if (ls.classList.contains('show-pass') || e.target.closest('button')) return; sy = e.clientY; st = performance.now(); dragged = false; main.style.transition = 'none'; });
  ls.addEventListener('pointermove', (e) => { if (sy == null) return; const dy = Math.min(0, e.clientY - sy); if (dy < -6) dragged = true; main.style.transform = `translateY(${dy * .6}px)`; main.style.opacity = String(1 + dy / 420); });
  const end = (e) => {
    if (sy == null) return; const dy = Math.min(0, (e.clientY ?? sy) - sy), v = dy / Math.max(1, performance.now() - st); sy = null; main.style.transition = '';
    if (dragged && (dy < -90 || v < -0.5)) showPass(); else { main.style.transform = ''; main.style.opacity = ''; }
  };
  ls.addEventListener('pointerup', end); ls.addEventListener('pointercancel', end);
  ls.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    const k = e.target.closest('[data-k]');
    if (k) {
      if (code.length >= 6) return;
      code += k.dataset.k; dots(); try { navigator.vibrate?.(8); } catch (_) {}
      if (code.length === 6) {
        const want = String(kvGet('lockPasscode', '') || '');
        setTimeout(() => {
          if (!want || want === code) { unlock(); setTimeout(hidePass, 600); }
          else { const d = ls.querySelector('.lk-dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); code = ''; setTimeout(dots, 380); }
        }, 120);
      }
      return;
    }
    if (e.target.closest('[data-pass="cancel"]')) { if (code) { code = code.slice(0, -1); dots(); } else hidePass(); return; }
    if (!ls.classList.contains('show-pass')) showPass();   // 轻点也行
  });
  // 重新上锁时回到锁屏面
  let wasUnlocked = false;
  new MutationObserver(() => { const u = ls.classList.contains('is-unlocked'); if (wasUnlocked && !u) { if (ls.classList.contains('is-opening')) ls.classList.remove('is-opening'); if (ls.classList.contains('show-pass')) ls.classList.remove('show-pass'); renderWidgets(); } wasUnlocked = u; }).observe(ls, { attributes: true, attributeFilter: ['class'] });
}
