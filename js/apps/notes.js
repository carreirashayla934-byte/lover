// 备忘 App：轻量笔记，存 IndexedDB。
import { el, icon, toast, confirmDialog, escapeHtml } from '../ui.js?v=20261223133000';
import * as store from '../store.js?v=20261223133000';

export const id = 'notes';
export const name = '备忘';
export const iconName = 'notes';

const fmt = (ts) => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export async function render(root, ctx) {
  const bar = root.parentElement.querySelector('.appbar');
  root.classList.add('app-notes');
  bar.querySelector('.appbar__actions').innerHTML = '';
  const add = el('button', { class: 'icon-btn', title: '新建备忘' });
  add.innerHTML = icon('plus');
  add.addEventListener('click', () => editor(null));
  bar.querySelector('.appbar__actions').append(add);

  async function list() {
    const notes = (await store.getAll('notes')).sort((a, b) => b.updatedAt - a.updatedAt);
    root.innerHTML = '';
    if (!notes.length) {
      root.innerHTML = `<div class="empty"><div class="empty__ico">${icon('notes')}</div><div class="empty__title">还没有备忘</div><div class="empty__sub">点右上角 + 记一条</div></div>`;
      return;
    }
    const wrap = el('div', { class: 'app-notes__list' });
    notes.forEach(n => {
      const card = el('div', { class: 'note-card' });
      card.innerHTML = `
        <div class="note-card__title">${escapeHtml(n.title || '无标题')}</div>
        <div class="note-card__body">${escapeHtml(n.body || '')}</div>
        <div class="note-card__meta">${fmt(n.updatedAt)}</div>`;
      card.addEventListener('click', () => editor(n));
      wrap.append(card);
    });
    root.append(wrap);
  }

  function editor(note) {
    const editing = !!note;
    const pane = el('div', {});
    pane.innerHTML = `
      <label class="field"><span class="field__label">标题</span>
        <input class="input" id="n-title" placeholder="标题" value="${escapeHtml(note?.title || '')}" /></label>
      <label class="field"><span class="field__label">内容</span>
        <textarea class="textarea" id="n-body" placeholder="写点什么…" style="min-height:200px">${escapeHtml(note?.body || '')}</textarea></label>
      <div class="row" style="gap:10px">
        <button class="btn btn--primary" id="n-save" style="flex:1">保存</button>
        ${editing ? '<button class="btn btn--danger" id="n-del">删除</button>' : ''}
      </div>`;
    root.innerHTML = '';
    root.append(pane);
    pane.querySelector('#n-save').addEventListener('click', async () => {
      const title = pane.querySelector('#n-title').value.trim();
      const body = pane.querySelector('#n-body').value.trim();
      if (!title && !body) { toast('内容为空'); return; }
      await store.put('notes', {
        id: note?.id || store.uid(), title, body,
        createdAt: note?.createdAt || Date.now(), updatedAt: Date.now(),
      });
      window.pbAppThought?.('notes', title || body, '', { noteId: note?.id || '' });
      toast(editing ? '已更新' : '已保存');
      list();
    });
    if (editing) {
      pane.querySelector('#n-del').addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这条备忘？', '删除后无法恢复。', { okText: '删除', danger: true });
        if (ok) { await store.del('notes', note.id); toast('已删除'); list(); }
      });
    }
  }

  await list();
}
