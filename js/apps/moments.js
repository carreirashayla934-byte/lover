// 朋友圈：文字动态 + 可选图片（媒体存 IndexedDB），点赞，删除。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261220050500';
import * as store from '../store.js?v=20261220050500';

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
    try { const E = await import('../system/moments-engine.js?v=20261220050500');
      const r = await E.triggerImmediatePost();
      toast(r?.skipped === 'no-api' ? '先在设置里连上 API' : r?.skipped === 'no-persona' ? '先在人设卡激活一个角色' : r?.skipped ? '睡眠时段或已关闭' : '角色发了一条动态');
      list();
    } catch (_) { toast('引擎未就绪'); }
  });
  bar.querySelector('.appbar__actions').append(eng);

  const ENG = () => import('../system/moments-engine.js?v=20261220050500');
  const personaMap = async () => Object.fromEntries(((await store.getAll('personas')) || []).map(p => [p.id, p]));
  const avatarHtml = (p, isMe) => (p?.avatar && p.avatar.startsWith('data:'))
    ? `<div class="avatar" style="background-image:url('${escapeHtml(p.avatar)}');background-size:cover;background-position:center"></div>`
    : `<div class="avatar ${isMe ? '' : 'avatar--role'}">${icon('user')}</div>`;

  async function list() {
    const keep = root.querySelector('.mo-cin')?.dataset.post || '';
    const items = (await store.getAll('moments')).sort((a, b) => b.createdAt - a.createdAt);
    const comments = (await store.getAll('momentsComments')) || [];
    const pm = await personaMap();
    root.innerHTML = '';
    if (!items.length) {
      root.innerHTML = `<div class="empty"><div class="empty__ico">${icon('camera')}</div><div class="empty__title">还没有动态</div><div class="empty__sub">点右上角 + 发一条朋友圈，TA 会来评论</div></div>`;
      return;
    }
    for (const m of items) {
      const card = el('div', { class: 'moment-card' });
      const isMe = !m.roleId && (m.author || '我') === '我';
      const role = m.roleId ? pm[m.roleId] : null;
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
      const cms = comments.filter(c => c.postId === m.id).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      const likedBy = (m.likedBy || []).filter(Boolean);
      const likeLine = (likedBy.length || m.liked) ? `<div class="mo-likes">${icon('heart')}<span>${escapeHtml([...(m.liked ? ['我'] : []), ...likedBy].join('、'))}</span></div>` : '';
      const cmHtml = cms.map(c => {
        const parent = c.parentId ? cms.find(x => x.id === c.parentId) : null;
        const reply = parent && parent.author !== c.author ? ` <i>回复</i> <b>${escapeHtml(parent.author)}</b>` : '';
        return `<div class="mo-cm"><b>${escapeHtml(c.author || '我')}</b>${reply}：${escapeHtml(c.text || '')}</div>`;
      }).join('');
      card.innerHTML = `
        <div class="row">
          ${avatarHtml(role, isMe)}
          <div style="flex:1"><div style="font-weight:650">${escapeHtml(m.author || '我')}</div><div class="tiny muted">${fmt(m.createdAt)}</div></div>
          <button class="icon-btn icon-btn--plain" title="删除">${icon('trash')}</button>
        </div>
        <div class="moment-card__text">${escapeHtml(m.text || m.content || '')}</div>
        ${mediaHtml}
        <div class="mo-ops"><button class="badge ${m.liked ? 'badge--dark' : ''}" data-act="like">${m.liked ? '已赞' : '赞'} ${m.likes || 0}</button><button class="badge" data-act="cm">评论${cms.length ? ' ' + cms.length : ''}</button></div>
        ${(likeLine || cmHtml) ? `<div class="mo-thread">${likeLine}${cmHtml}</div>` : ''}`;
      card.querySelector('[title="删除"]').addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这条动态？', '删除后无法恢复。', { okText: '删除', danger: true });
        if (ok) {
          await store.del('moments', m.id);
          for (const c of cms) await store.del('momentsComments', c.id);
          toast('已删除'); list();
        }
      });
      card.querySelector('[data-act="like"]').addEventListener('click', async () => {
        const cur = (await store.getAll('moments')).find(x => x.id === m.id) || m;
        await store.put('moments', { ...cur, liked: !cur.liked, likes: Math.max(0, (cur.likes || 0) + (cur.liked ? -1 : 1)) });
        list();
      });
      const openInput = () => {
        root.querySelectorAll('.mo-cin').forEach(n => n.remove());
        const box = el('div', { class: 'mo-cin' });
        box.dataset.post = m.id;
        box.innerHTML = `<input class="input" placeholder="${isMe ? '说点什么…' : '回复 ' + escapeHtml(m.author || '') + '…'}" /><button class="btn btn--primary">发送</button>`;
        card.append(box);
        const inp = box.querySelector('input');
        setTimeout(() => inp.focus(), 30);
        const send = async () => {
          const text = inp.value.trim(); if (!text) return;
          const last = cms.slice(-1)[0];
          await store.put('momentsComments', { id: store.uid(), postId: m.id, author: '我', roleId: '', text, parentId: last?.id || '', createdAt: Date.now(), source: 'user' });
          box.remove(); await list();
          try { const E = await ENG(); const r = await E.onUserComment(m.id); if (r?.skipped === 'no-api') toast('连上 API 后 TA 才会回复'); } catch (_) {}
        };
        box.querySelector('button').addEventListener('click', send);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
      };
      card.querySelector('[data-act="cm"]').addEventListener('click', openInput);
      root.append(card);
      if (keep === m.id) openInput();
    }
  }

  // 角色在后台发帖 / 评论 / 回复时，开着的朋友圈自动刷新
  const onEvt = () => { if (!root.isConnected) { EVTS.forEach(n => window.removeEventListener(n, onEvt)); return; } if (!root.querySelector('.mo-cin input:focus')) list(); };
  const EVTS = ['yyk-moment-post', 'yyk-moment-comment', 'yyk-moment-reply'];
  EVTS.forEach(n => window.addEventListener(n, onEvt));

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
      const rec = { id: store.uid(), text, mediaId, author: '我', liked: false, likes: 0, createdAt: Date.now() };
      await store.put('moments', rec);
      window.pbAppThought?.('moments', text || '发了一条动态', '', { post: true });
      toast('已发布');
      await list();
      // 让 TA 来点赞、评论（按人设说话）
      try { const E = await ENG(); await E.onUserPost(rec); } catch (_) {}
    });
  }

  await list();
}
