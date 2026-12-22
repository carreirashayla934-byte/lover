// 提醒事项：标题 / 截止日期时间 / 重复规则 / 完成勾选 / 到点通知 / 排序 / 删除
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261222122500';
import * as store from '../store.js?v=20261222122500';
import { requestPermission, repeatLabel } from '../notify.js?v=20261222122500';

export const id = 'reminder';
export const name = '提醒事项';
export const iconName = 'bell';

const REPEATS = ['none','daily','weekly','weekdays','monthly','yearly'];
const fmt = (ts) => new Date(ts).toLocaleString('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

// datetime-local 的 value（本地时区，无秒）
function toLocalInput(ts) {
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export async function render(root, ctx) {
  const bar = root.parentElement.querySelector('.appbar');
  root.classList.add('app-reminder');
  bar.querySelector('.appbar__title').textContent = '提醒事项';
  bar.querySelector('.appbar__actions').innerHTML = '';
  const add = el('button', { class: 'icon-btn', title: '新建提醒' });
  add.innerHTML = icon('plus');
  add.addEventListener('click', () => editor(null));
  bar.querySelector('.appbar__actions').append(add);

  async function list() {
    const items = (await store.getAll('reminders')).sort((a, b) => {
      if (a.done !== b.done) return (a.done ? 1 : 0) - (b.done ? 1 : 0);
      return (a.nextDue || a.dueAt) - (b.nextDue || b.dueAt);
    });
    root.innerHTML = '';
    if (!items.length) {
      root.innerHTML = `<div class="empty"><div class="empty__ico">${icon('bell')}</div><div class="empty__title">没有提醒事项</div><div class="empty__sub">点右上角 + 添加一个带日期的提醒</div></div>`;
      return;
    }
    const { nextOccurrence } = await import('../notify.js?v=20261222122500');
    items.forEach(r => {
      const card = el('div', { class: `rem-card ${r.done ? 'is-done' : ''}` });
      const due = r.nextDue || r.dueAt;
      const overdue = !r.done && due < Date.now();
      card.innerHTML = `
        <label class="rem-check" data-id="${r.id}"><input type="checkbox" ${r.done ? 'checked' : ''} /><span></span></label>
        <div class="rem-main" data-id="${r.id}">
          <div class="rem-title">${escapeHtml(r.title)}</div>
          <div class="rem-meta">
            <span class="badge ${overdue ? 'badge--dark' : ''}">${escapeHtml(fmt(due))}</span>
            <span class="badge">${repeatLabel(r.repeat)}</span>
          </div>
        </div>
        <button class="icon-btn icon-btn--plain rem-del" data-id="${r.id}" title="删除">${icon('trash')}</button>`;
      root.append(card);
    });

    root.querySelectorAll('.rem-check input').forEach(cb => {
      cb.addEventListener('change', async () => {
        const r = items.find(x => x.id === cb.closest('.rem-check').dataset.id);
        await store.put('reminders', { ...r, done: cb.checked, updatedAt: Date.now() });
        list();
      });
    });
    root.querySelectorAll('.rem-main').forEach(m => {
      m.addEventListener('click', () => {
        const r = items.find(x => x.id === m.dataset.id);
        editor(r);
      });
    });
    root.querySelectorAll('.rem-del').forEach(b => {
      b.addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这条提醒？', '删除后无法恢复。', { okText: '删除', danger: true });
        if (ok) { await store.del('reminders', b.dataset.id); toast('已删除'); list(); }
      });
    });
  }

  function editor(item) {
    const editing = !!item;
    const due = item ? item.dueAt : Date.now() + 60 * 60 * 1000;
    const pane = el('div', {});
    pane.innerHTML = `
      <label class="field"><span class="field__label">标题</span>
        <input class="input" id="r-title" placeholder="要提醒什么？" value="${escapeHtml(item?.title || '')}" /></label>
      <label class="field"><span class="field__label">日期与时间</span>
        <input class="input" id="r-due" type="datetime-local" value="${toLocalInput(due)}" /></label>
      <label class="field"><span class="field__label">重复</span>
        <select class="select" id="r-repeat">${REPEATS.map(r => `<option value="${r}" ${item?.repeat === r ? 'selected' : ''}>${repeatLabel(r)}</option>`).join('')}</select></label>
      <div class="row" style="gap:10px">
        <button class="btn btn--primary" id="r-save" style="flex:1">保存</button>
        ${editing ? '<button class="btn btn--danger" id="r-del">删除</button>' : ''}
      </div>
      <div class="field__hint" style="margin-top:14px">到点会在 App 内提示；允许浏览器通知后也会弹系统通知。</div>`;
    root.innerHTML = '';
    root.append(pane);

    pane.querySelector('#r-save').addEventListener('click', async () => {
      const title = pane.querySelector('#r-title').value.trim();
      const dueStr = pane.querySelector('#r-due').value;
      const repeat = pane.querySelector('#r-repeat').value;
      if (!title) { toast('请填写标题'); return; }
      if (!dueStr) { toast('请选择日期时间'); return; }
      const dueAt = new Date(dueStr).getTime();
      const rec = {
        id: item?.id || store.uid(), title, dueAt, repeat,
        done: item?.done || false,
        nextDue: dueAt,
        createdAt: item?.createdAt || Date.now(), updatedAt: Date.now(),
      };
      await store.put('reminders', rec);
      if (!item) {
        const perm = await requestPermission();
        if (perm === 'granted') toast('通知已开启，到点会提醒你');
      }
      window.pbAppThought?.('reminder', rec.title, '', { dueAt: rec.dueAt });
      toast(editing ? '已更新' : '已添加提醒');
      list();
    });
    if (editing) {
      pane.querySelector('#r-del').addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这条提醒？', '删除后无法恢复。', { okText: '删除', danger: true });
        if (ok) { await store.del('reminders', item.id); toast('已删除'); list(); }
      });
    }
  }

  await list();
}
