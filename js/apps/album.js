// 相册：展示已存媒体图片，可上传，可删除。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261226131500';
import * as store from '../store.js?v=20261226131500';

export const id = 'album';
export const name = '相册';
export const iconName = 'camera';

export async function render(root, ctx) {
  const bar = root.parentElement.querySelector('.appbar');
  root.classList.add('app-album');
  bar.querySelector('.appbar__actions').innerHTML = '';
  const add = el('button', { class: 'icon-btn', title: '添加图片' });
  add.innerHTML = icon('plus');
  add.addEventListener('click', () => fileInput.click());
  bar.querySelector('.appbar__actions').append(add);

  const fileInput = el('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' });
  bar.append(fileInput);
  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files || []);
    for (const f of files) await store.saveMedia(f, f.name, f.type);
    window.pbAppThought?.('album', files.map(f => f.name).join('、') || '新照片', '', { count: files.length });
    toast(`已添加 ${files.length} 张`);
    fileInput.value = '';
    list();
  });

  async function list() {
    const items = (await store.getAll('media')).filter(m => (m.type || '').startsWith('image/')).sort((a, b) => b.createdAt - a.createdAt);
    root.innerHTML = '';
    if (!items.length) {
      root.innerHTML = `<div class="empty"><div class="empty__ico">${icon('camera')}</div><div class="empty__title">相册是空的</div><div class="empty__sub">点右上角 + 添加图片</div></div>`;
      return;
    }
    const grid = el('div', { class: 'album-grid' });
    for (const m of items) {
      const cell = el('div', { class: 'album-cell' });
      const url = URL.createObjectURL(m.blob);
      cell.innerHTML = `<img src="${url}" alt="${escapeHtml(m.name || '图片')}" />`;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      cell.addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这张图片？', '引用它的动态会失去配图。', { okText: '删除', danger: true });
        if (ok) { await store.del('media', m.id); toast('已删除'); list(); }
      });
      grid.append(cell);
    }
    root.append(grid);
  }

  await list();
}
