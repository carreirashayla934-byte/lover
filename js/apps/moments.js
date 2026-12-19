// 朋友圈：文字动态 + 可选图片（媒体存 IndexedDB），点赞，删除。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261220033714';
import * as store from '../store.js?v=20261220033714';

export const id = 'moments';
export const name = '朋友圈';
export const iconName = 'camera';

const fmt = (ts) => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export async function render(root, ctx) {
  const bar = root.parentElement.querySelector('.appbar');
  root.classList.add('app-moments');
  bar.querySelector('.appbar__actions').innerHTML = '';
  const add = el('button', { class: 'icon-btn', title: '发动态' });
  add.innerHTML = icon('plus');
  add.addEventListener('click', () => editor());
  bar.querySelector('.appbar__actions').append(add);
  // v12：朋友圈引擎（定时发帖 / 用户发帖响应 / 评论楼层）
  const eng = el('button', { class: 'icon-btn', title: '朋友圈引擎' });
  eng.innerHTML = icon('refresh');
  eng.addEventListener('click', async () => {
    try { const E = await import('../system/moments-engine.js?v=20261220033714');
      const r = await E.triggerImmediatePost();
      toast(r?.skipped ? '睡眠时段或已关闭' : '角色发了一条动态');
      list();
    } catch (_) { toast('引擎未就绪'); }
  });
  bar.querySelector('.appbar__actions').append(eng);

  async function list() {
    const items = (await store.getAll('moments')).sort((a, b) => b.createdAt - a.createdAt);
    root.innerHTML = '';
    if (!items.length) {
      root.innerHTML = `<div class="empty"><div class="empty__ico">${icon('camera')}</div><div class="empty__title">还没有动态</div><div class="empty__sub">点右上角 + 发一条朋友圈</div></div>`;
      return;
    }
    for (const m of items) {
      const card = el('div', { class: 'moment-card' });
      let mediaHtml = '';
      if (m.mediaId) {
        try {
          const rec = await store.getMedia(m.mediaId);
          if (rec) {
            const url = URL.createObjectURL(rec.blob);
            mediaHtml = `<img class="moment-card__img" src="${url}" alt="动态图片" />`;
            setTimeout(() => URL.revokeObjectURL(url), 60000);
          }
        } catch (_) {}
      }
      card.innerHTML = `
        <div class="row">
          <div class="avatar">${icon('user')}</div>
          <div style="flex:1"><div style="font-weight:650">${escapeHtml(m.author || '我')}</div><div class="tiny muted">${fmt(m.createdAt)}</div></div>
          <button class="icon-btn icon-btn--plain" title="删除">${icon('trash')}</button>
        </div>
        <div class="moment-card__text">${escapeHtml(m.text || '')}</div>
        ${mediaHtml}
        <button class="badge ${m.liked ? 'badge--dark' : ''}" data-act="like">${m.liked ? '已赞' : '赞'} ${m.likes || 0}</button>`;
      card.querySelector('[title="删除"]').addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这条动态？', '删除后无法恢复。', { okText: '删除', danger: true });
        if (ok) { await store.del('moments', m.id); toast('已删除'); list(); }
      });
      card.querySelector('[data-act="like"]').addEventListener('click', async () => {
        await store.put('moments', { ...m, liked: !m.liked, likes: (m.likes || 0) + (m.liked ? -1 : 1) });
        list();
      });
      root.append(card);
    }
  }

  function editor() {
    const pane = el('div', {});
    pane.innerHTML = `
      <label class="field"><span class="field__label">说点什么</span>
        <textarea class="textarea" id="mo-text" placeholder="分享此刻…" style="min-height:120px"></textarea></label>
      <label class="field"><span class="field__label">配图（可选）</span>
        <input class="input" type="file" id="mo-file" accept="image/*" /></label>
      <button class="btn btn--primary btn--block" id="mo-post">发布</button>`;
    root.innerHTML = '';
    root.append(pane);
    pane.querySelector('#mo-post').addEventListener('click', async () => {
      const text = pane.querySelector('#mo-text').value.trim();
      const file = pane.querySelector('#mo-file').files?.[0];
      if (!text && !file) { toast('写点什么再发吧'); return; }
      let mediaId = null;
      if (file) mediaId = await store.saveMedia(file, file.name, file.type);
      await store.put('moments', { id: store.uid(), text, mediaId, author: '我', liked: false, likes: 0, createdAt: Date.now() });
      window.pbAppThought?.('moments', text || '发了一条动态', '', { post: true });
      toast('已发布');
      list();
    });
  }

  await list();
}
