// 桌面小组件页（2026-12-25）：在一起天数 / TA 在线卡 / 今日卡。参考用户素材 IMG_2217（头像+Online+爱心计数）、
// IMG_2106（Today's Pick 大号日期）。黑白极简：白色大圆角卡、黑色胶囊；不加新颜色。
// 每个小组件跟着「和谁」走（多角色），数据都来自本地：人设、状态、心声，不调用 API。
import * as store from './store.js?v=20261226041500';
import { escapeHtml as esc } from './ui.js?v=20261226041500';

const KEY = 'deskWidgets';
export const getCfg = () => ({ on: true, roleId: '', since: '', ...(store.kvGet(KEY, {}) || {}) });
export const setCfg = (patch) => { store.kvSet(KEY, { ...getCfg(), ...patch }); window.dispatchEvent(new CustomEvent('desk-widgets-changed')); };
export const widgetsOn = () => getCfg().on !== false;

const DAY = 86400000;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const atMidnight = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1).getTime(); };

/** 第几天（在一起当天算第 1 天）+ 最近的下一个纪念日（整百天或周年，取更近的） */
export function togetherInfo(since, now = new Date()) {
  if (!since) return null;
  const start = atMidnight(since), today = atMidnight(ymd(now));
  const day = Math.floor((today - start) / DAY) + 1;
  if (!(day >= 1)) return { day: 0, next: null };
  const next100 = Math.ceil((day + 1) / 100) * 100;
  const s = new Date(start); let years = 1, ann;
  while (true) { ann = new Date(s.getFullYear() + years, s.getMonth(), s.getDate()).getTime(); if (ann > today) break; years++; }
  const annDay = Math.floor((ann - start) / DAY) + 1;
  const pick = annDay - day < next100 - day ? { label: `${years} 周年`, left: annDay - day } : { label: `第 ${next100} 天`, left: next100 - day };
  return { day, next: pick };
}

async function role(cfg) {
  const ps = (await store.getAll('personas').catch(() => [])) || [];
  const p = ps.find(x => x.id === cfg.roleId) || ps.find(x => x.active) || ps[0] || null;
  if (!p) return null;
  const chats = (await store.getAll('chats').catch(() => [])) || [];
  const chat = chats.find(c => c.personaId === p.id) || null;
  let st = null; try { const C = await import('./character-state.js?v=20261226041500'); st = await C.getState(p.id) || (chat && await C.getState(chat.id)); } catch (_) {}
  let thought = ''; try { const X = window.pbExtras; const t = X?.latestThought ? await X.latestThought(p.id) : null; thought = t?.text || ''; } catch (_) {}
  return { p, chat, st, thought, avatar: chat?.avatar || p.avatar || '', name: chat?.title || p.name || 'TA' };
}

const av = (src, name, cls) => src ? `<i class="${cls}" style="background-image:url('${esc(src)}')"></i>` : `<i class="${cls}">${esc((name || '?').slice(0, 1))}</i>`;
const HEART = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/></svg>';

export async function widgetPageHtml() {
  const cfg = getCfg();
  const r = await role(cfg);
  const me = store.kvGet('namecard', {}) || {};
  const name = r?.name || 'TA';
  const info = togetherInfo(cfg.since);
  const now = new Date();
  const wk = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()];
  const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][now.getMonth()];
  const aff = r?.st ? Math.round(Number(r.st.affection) || 0) : null;
  const mood = r?.st ? (r.st.currentEmotion || r.st.surfaceEmotion || '') : '';
  const together = info && info.day > 0
    ? `<div class="dw-tg__top"><small>TOGETHER</small><div class="dw-tg__avs">${av(me.avatar, me.name || '我', 'dw-av')}${av(r?.avatar, name, 'dw-av')}</div></div>
       <div class="dw-tg__num"><b>${info.day}</b><span>天</span></div>
       <div class="dw-tg__foot"><span>和 ${esc(name)} 在一起</span>${info.next ? `<em>${esc(info.next.label)} · 还有 ${info.next.left} 天</em>` : ''}</div>`
    : `<div class="dw-tg__top"><small>TOGETHER</small><div class="dw-tg__avs">${av(me.avatar, me.name || '我', 'dw-av')}${av(r?.avatar, name, 'dw-av')}</div></div>
       <div class="dw-tg__empty">点这里，设置和 ${esc(name)} 在一起的日子</div>`;
  return `<div class="dw-page">
    <button class="dw-card dw-tg" data-dw="together">${together}</button>
    <div class="dw-row">
      <button class="dw-card dw-on" data-dw="online">
        <div class="dw-on__av">${av(r?.avatar, name, 'dw-av dw-av--lg')}<span class="dw-on__dot"></span></div>
        <b>${esc(name)}</b>
        <div class="dw-on__pills"><span class="dw-pill">${esc(mood || 'Online')}</span>${aff != null ? `<span class="dw-pill dw-pill--dark">${HEART}${aff}</span>` : ''}</div>
      </button>
      <button class="dw-card dw-today" data-dw="today">
        <div class="dw-today__d"><b>${now.getDate()}</b><span>${mon} · ${wk}</span></div>
        <p>${esc(r?.thought ? r.thought.slice(0, 38) : '还没有心声，聊一轮就有了')}</p>
        <small>${esc(name)} 的心声</small>
      </button>
    </div>
  </div>`;
}

/** 小组件设置浮层：顶部卡片样式、小组件页开关、和谁、在一起的日子 */
export async function openWidgetSheet(host, { onDone } = {}) {
  const cfg = getCfg();
  const ps = (await store.getAll('personas').catch(() => [])) || [];
  const curRole = cfg.roleId || ps.find(x => x.active)?.id || ps[0]?.id || '';
  const X = window.pbExtras || await import('./extras.js?v=20261226041500');
  const mode = X.getWidgetMode?.() || 'date';
  const mask = document.createElement('div'); mask.className = 'dw-mask';
  mask.innerHTML = `<div class="dw-sheet" role="dialog" aria-label="小组件">
    <button class="dw-x" data-a="x" aria-label="关闭"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <h3>小组件</h3>
    <div class="dw-sec"><span>顶部卡片</span><div class="dw-pills">${[['date', '日期'], ['state', '内心状态'], ['thought', '心声']].map(([k, l]) => `<button class="dw-p${mode === k ? ' is-on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div></div>
    <div class="dw-sec"><span>小组件页</span><div class="dw-pills"><button class="dw-p${cfg.on !== false ? ' is-on' : ''}" data-on="1">显示</button><button class="dw-p${cfg.on === false ? ' is-on' : ''}" data-on="0">隐藏</button></div><small>在桌面最后一页，左滑就到</small></div>
    <div class="dw-sec"><span>和谁</span><div class="dw-pills">${ps.map(p => `<button class="dw-p${p.id === curRole ? ' is-on' : ''}" data-role="${esc(p.id)}">${esc(p.name || '未命名')}</button>`).join('') || '<small>还没有角色</small>'}</div></div>
    <div class="dw-sec"><span>在一起的日子</span><input type="date" class="dw-date" value="${esc(cfg.since || '')}" max="${ymd(new Date())}"></div>
    <button class="dw-done" data-a="done">完成</button></div>`;
  host.append(mask);
  requestAnimationFrame(() => mask.classList.add('is-in'));
  const state = { on: cfg.on !== false, roleId: curRole, mode };
  const close = () => { mask.classList.remove('is-in'); setTimeout(() => mask.remove(), 220); };
  mask.addEventListener('click', (e) => {
    const t = e.target;
    if (t === mask || t.closest('[data-a="x"]')) return close();
    const b = t.closest('.dw-p');
    if (b) { b.parentElement.querySelectorAll('.dw-p').forEach(x => x.classList.toggle('is-on', x === b));
      if (b.dataset.mode) state.mode = b.dataset.mode; if (b.dataset.on) state.on = b.dataset.on === '1'; if (b.dataset.role) state.roleId = b.dataset.role; return; }
    if (t.closest('[data-a="done"]')) {
      setCfg({ on: state.on, roleId: state.roleId, since: mask.querySelector('.dw-date').value || '' });
      try { X.setWidgetMode?.(state.mode); } catch (_) {}
      close(); onDone?.();
    }
  });
}
