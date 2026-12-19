// 日历 App —— 对方「日历」：月视图，聚合纪念日/提醒/手记/通话/摘要。
import { el, icon } from '../ui.js?v=20261220033714';
import * as store from '../store.js?v=20261220033714';
import { V, fmt, dayKey, esc, actions, addBtn, empty, sec, chip, line, toast } from './sys-common.js?v=20261220033714';

export const id = 'calendar';
export const name = '日历';
export const iconName = 'clock';
const K = 'calendarEvents';

export async function render(root, ctx) {
  root.classList.add('app-calendar');
  actions(root);
  const cur = new Date(); let y = cur.getFullYear(), m = cur.getMonth(), sel = dayKey(Date.now());
  addBtn(root, 'plus', '加个日子', () => addEvent());

  async function events() { return (await store.kvGet(K, [])) || []; }
  async function autoMarks() {
    const out = {};
    const push = (t, label, kind) => { const k = dayKey(t); (out[k] ||= []).push({ label, kind }); };
    for (const r of (await store.getAll('reminders')) || []) push(r.dueAt || r.createdAt, r.title || '提醒', '提醒');
    for (const n of (await store.getAll('notes')) || []) push(n.createdAt || n.updatedAt, n.title || '手记', '手记');
    for (const c of (await store.getAll('callSessions')) || []) push(c.createdAt, '通话 ' + Math.round((c.duration || 0) / 60) + ' 分', '通话');
    for (const d of (await store.getAll('memoryDigests')) || []) push(d.createdAt, '记忆摘要', '摘要');
    for (const e of await events()) push(e.date, e.text, '纪念日');
    return out;
  }

  async function paint() {
    const marks = await autoMarks();
    const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), lead = first.getDay();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<i class="sy-cal__blank"></i>');
    for (let d = 1; d <= days; d++) {
      const k = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const has = marks[k] || [];
      cells.push(`<button class="sy-cal__d ${k === sel ? 'on' : ''} ${has.length ? 'has' : ''} ${k === dayKey(Date.now()) ? 'today' : ''}" data-d="${k}"><b>${d}</b>${has.length ? '<i></i>' : ''}</button>`);
    }
    const detail = (marks[sel] || []).map(x => `<div class="sy-card"><div class="sy-card__h">${chip(x.kind)}<b>${esc(x.label)}</b></div></div>`).join('')
      || '<div class="sy-hint">这天还没有留下什么</div>';
    root.innerHTML = `${sec('日历', '纪念日与提醒、手记、通话、记忆摘要自动汇到同一天')}
      <div class="sy-cal"><div class="sy-cal__h"><button data-nav="-1">‹</button><b>${y} 年 ${m+1} 月</b><button data-nav="1">›</button></div>
      <div class="sy-cal__w">${['日','一','二','三','四','五','六'].map(w=>`<span>${w}</span>`).join('')}</div>
      <div class="sy-cal__g">${cells.join('')}</div></div>
      <div class="sy-sec"><div class="sy-sec__t">${esc(sel)}</div>${detail}</div>`;
    root.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => {
      m += Number(b.dataset.nav); if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } paint();
    }));
    root.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { sel = b.dataset.d; paint(); }));
  }
  async function addEvent() {
    const pane = el('div', { class: 'sy-form' });
    pane.innerHTML = `<label class="field"><span class="field__label">日期</span><input class="input" id="c-d" type="date" value="${esc(sel)}"></label>
      <label class="field"><span class="field__label">写点什么</span><input class="input" id="c-t" placeholder="纪念日 / 约定"></label>
      <div class="row" style="gap:10px"><button class="btn btn--primary" id="c-s" style="flex:1">保存</button><button class="btn" id="c-b">返回</button></div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelector('#c-s').addEventListener('click', async () => {
      const date = pane.querySelector('#c-d').value, text = pane.querySelector('#c-t').value.trim();
      if (!date || !text) { toast('填全'); return; }
      const all = await events(); all.push({ id: store.uid(), date, text });
      await store.kvSet(K, all); sel = date; toast('已记下'); paint();
    });
    pane.querySelector('#c-b').addEventListener('click', paint);
  }
  await paint();
}
