// 群聊 tab：群通知（列表，点进聊天）/ 群管理（左滑 编辑·解散）+ 建群页 + 编辑群资料页
import * as store from '../../../store.js?v=20261222034500';
import { listGroups, loadGroup, saveGroup, createGroup, deleteGroup, personasAll, memberOf, resolveMask, previewOf, GROUP_TYPES, ME } from './gdata.js?v=20261222034500';
import { esc, avatar, groupAvatar, IC, fmtListTime, readImageAsDataUrl, pickFile } from './gview.js?v=20261222034500';

export function createGroupList(D) {
  let seg = store.kvGet('gcSeg', 'list');   // list | manage

  async function render() {
    const box = D.viewBox(); if (!box) return;
    const [gs, ps] = await Promise.all([listGroups(), personasAll()]);
    const rows = gs.map(g => {
      const ms = g.memberIds.map(id => memberOf(g, ps, id));
      const pv = g.lastPreview ? previewOf(g.lastPreview) : (g.intro || (g.includeMe ? '群聊已创建' : '围观群 · 只有角色'));
      return `<div class="gc-row-wrap" data-gid="${esc(g.id)}">
        <div class="gc-row-acts"><button data-gc-edit="${esc(g.id)}">编辑</button><button class="danger" data-gc-dissolve="${esc(g.id)}">解散</button></div>
        <div class="gc-row" data-gc-open="${esc(g.id)}">
          ${groupAvatar(g, ms, 46)}
          <div class="gc-row__txt"><b>${esc(g.name)}${g.settings.pinned ? '<i class="gc-pin"></i>' : ''}${g.includeMe ? '' : '<em class="gc-tag">围观</em>'}</b>
            <small>${seg === 'manage' ? esc([g.type, `${g.memberIds.length + (g.includeMe ? 1 : 0)} 人`].filter(Boolean).join(' · ')) : esc(pv)}</small></div>
          <div class="gc-row__meta">${seg === 'manage' ? `<span class="gc-swipe-hint">${IC.chev}</span>` : `<time>${esc(fmtListTime(g.updatedAt))}</time>${g.unread ? `<span class="gc-badge">${g.unread > 99 ? '99+' : g.unread}</span>` : ''}`}</div>
        </div></div>`;
    }).join('');
    box.innerHTML = `<div class="gc-seg" role="tablist">
        <button class="${seg === 'list' ? 'on' : ''}" data-gc-seg="list">群通知</button>
        <button class="${seg === 'manage' ? 'on' : ''}" data-gc-seg="manage">群管理</button></div>
      ${seg === 'manage' ? '<p class="gc-hint gc-hint--pad">向左滑一个群：编辑资料或解散</p>' : ''}
      <div class="gc-rows ${seg === 'manage' ? 'is-manage' : ''}">${rows || `<div class="gc-empty"><span>${IC.users}</span><b>还没有群聊</b><small>点右上角「建群」，拉几个角色进来</small></div>`}</div>`;
    if (!box.__gcWired) { box.__gcWired = true; wire(box); }
  }

  function wire(box) {
    box.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-gc-seg]');
      if (s) { seg = s.dataset.gcSeg; store.kvSet('gcSeg', seg); render(); return; }
      const ed = e.target.closest('[data-gc-edit]');
      if (ed) { const g = await loadGroup(ed.dataset.gcEdit); if (g) openEdit(g, render); return; }
      const ds = e.target.closest('[data-gc-dissolve]');
      if (ds) {
        const g = await loadGroup(ds.dataset.gcDissolve); if (!g) return;
        if (!await D.confirm(`解散「${g.name}」？`, '群聊记录会一起删除，无法恢复', { okText: '解散', danger: true })) return;
        await deleteGroup(g.id); D.toast('已解散'); render(); return;
      }
      const op = e.target.closest('[data-gc-open]');
      if (op) {
        const wrap = op.closest('.gc-row-wrap');
        if (wrap?.classList.contains('open')) { wrap.classList.remove('open'); return; }
        if (seg === 'manage') { wrap?.classList.add('open'); return; }
        D.openRoom(op.dataset.gcOpen);
      }
    });
    // 群管理：左滑露出 编辑 / 解散
    let sx = 0, sy = 0, cur = null, dx = 0, lock = '';
    box.addEventListener('pointerdown', (e) => {
      if (seg !== 'manage') return;
      cur = e.target.closest('.gc-row-wrap'); if (!cur) return;
      sx = e.clientX; sy = e.clientY; dx = 0; lock = '';
      box.querySelectorAll('.gc-row-wrap.open').forEach(w => { if (w !== cur) w.classList.remove('open'); });
    });
    box.addEventListener('pointermove', (e) => {
      if (!cur) return;
      const mx = e.clientX - sx, my = e.clientY - sy;
      if (!lock) { if (Math.abs(mx) > 8) lock = 'x'; else if (Math.abs(my) > 8) lock = 'y'; }
      if (lock !== 'x') return;
      dx = Math.max(-150, Math.min(0, mx + (cur.classList.contains('open') ? -140 : 0)));
      cur.querySelector('.gc-row').style.transform = `translateX(${dx}px)`;
    });
    const end = () => {
      if (!cur) return;
      const row = cur.querySelector('.gc-row'); row.style.transform = '';
      if (lock === 'x') cur.classList.toggle('open', dx < -60);
      cur = null;
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  }

  // ---------- 建群 ----------
  async function openCreate() {
    const ps = await personasAll();
    const mask = await resolveMask({ settings: {} });
    const st = { picked: new Set(), includeMe: true, type: '', avatar: '', avatarMode: 'grid' };
    const page = D.page('建群', '');
    const body = page.body;
    const draw = () => {
      const chosen = [...st.picked].map(id => memberOf({}, ps, id));
      const preview = st.includeMe ? [{ name: mask.name || '我', avatar: mask.avatar || '' }, ...chosen] : chosen;
      const need = st.includeMe ? 1 : 2;
      body.innerHTML = `
        <section class="gc-form">
          <div class="gc-mode">
            <button class="${st.includeMe ? 'on' : ''}" data-cm="1"><b>包含我</b><small>我也在群里聊</small></button>
            <button class="${!st.includeMe ? 'on' : ''}" data-cm="0"><b>仅角色</b><small>我在旁边围观</small></button>
          </div>
          ${st.includeMe ? `<p class="gc-hint">你会以默认身份「${esc(mask.name || '我')}」加入，之后可以在群聊设置里换面具，不影响绑定关系。</p>` : ''}
          <h4>选择成员 <small>${st.picked.size} 位 · 至少 ${need} 位</small></h4>
          <div class="gc-pick">${ps.length ? ps.map(p => `<button class="gc-pick__i ${st.picked.has(p.id) ? 'on' : ''}" data-pick="${esc(p.id)}">${avatar(p, 44)}<span>${esc(p.name || '未命名')}</span><i class="gc-check"></i></button>`).join('') : '<p class="gc-hint">人设卡里还没有角色，先去建几个。</p>'}</div>
          <h4>群头像</h4>
          <div class="gc-avrow">${groupAvatar(st.avatarMode === 'custom' ? { avatar: st.avatar } : {}, preview, 56)}
            <div class="gc-chips"><button class="gc-chip ${st.avatarMode === 'grid' ? 'on' : ''}" data-av="grid">成员拼接</button><button class="gc-chip ${st.avatarMode === 'custom' ? 'on' : ''}" data-av="upload">上传图片</button></div></div>
          <label class="gc-field"><span>群昵称 <em>必填</em></span><input data-f="name" maxlength="30" placeholder="给群起个名字" value="${esc(st.name || '')}"></label>
          <div class="gc-field"><span>群类型 <small>可选</small></span>
            <div class="gc-chips">${GROUP_TYPES.map(t => `<button class="gc-chip ${st.type === t ? 'on' : ''}" data-type="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
          <label class="gc-field"><span>群介绍 <small>可选</small></span><textarea data-f="intro" rows="3" maxlength="2000" placeholder="这个群是干嘛的、平时聊什么">${esc(st.intro || '')}</textarea></label>
          <label class="gc-field"><span>群关系网 <small>可选</small></span><textarea data-f="relations" rows="3" maxlength="2000" placeholder="例：A 和 B 是发小；C 暗恋 A；D 跟谁都不熟">${esc(st.relations || '')}</textarea></label>
          <button class="gc-btn gc-btn--primary" data-create ${st.picked.size >= need ? '' : 'disabled'}>创建群聊</button>
        </section>`;
    };
    const keep = () => { for (const k of ['name', 'intro', 'relations']) { const i = body.querySelector(`[data-f="${k}"]`); if (i) st[k] = i.value; } };
    draw();
    body.addEventListener('click', async (e) => {
      const t = e.target;
      const cm = t.closest('[data-cm]'); if (cm) { keep(); st.includeMe = cm.dataset.cm === '1'; draw(); return; }
      const pk = t.closest('[data-pick]'); if (pk) { keep(); const id = pk.dataset.pick; st.picked.has(id) ? st.picked.delete(id) : st.picked.add(id); draw(); return; }
      const ty = t.closest('[data-type]'); if (ty) { keep(); st.type = st.type === ty.dataset.type ? '' : ty.dataset.type; draw(); return; }
      const av = t.closest('[data-av]');
      if (av) {
        keep();
        if (av.dataset.av === 'grid') { st.avatarMode = 'grid'; st.avatar = ''; draw(); return; }
        const f = await pickFile(); if (!f) return;
        st.avatar = await readImageAsDataUrl(f); st.avatarMode = 'custom'; draw(); return;
      }
      if (t.closest('[data-create]')) {
        keep();
        const name = (st.name || '').trim();
        if (!name) { D.toast('群昵称是必填的'); body.querySelector('[data-f="name"]')?.focus(); return; }
        if (st.picked.size < (st.includeMe ? 1 : 2)) { D.toast(st.includeMe ? '至少拉 1 个角色' : '仅角色的群至少要 2 位'); return; }
        const g = await createGroup({ name, type: st.type, intro: (st.intro || '').trim(), relations: (st.relations || '').trim(),
          memberIds: [...st.picked], includeMe: st.includeMe, avatar: st.avatarMode === 'custom' ? st.avatar : '' });
        page.close(); await render(); D.openRoom(g.id);
      }
    });
  }

  // ---------- 编辑群资料 ----------
  async function openEdit(g, after) {
    const ps = await personasAll();
    const st = { ...g };
    const page = D.page('编辑群资料', '');
    const body = page.body;
    const draw = () => {
      const ms = g.memberIds.map(id => memberOf(g, ps, id));
      body.innerHTML = `<section class="gc-form">
        <div class="gc-avrow">${groupAvatar({ avatar: st.avatar }, ms, 64)}
          <div class="gc-chips"><button class="gc-chip ${!st.avatar ? 'on' : ''}" data-av="grid">成员拼接</button><button class="gc-chip ${st.avatar ? 'on' : ''}" data-av="upload">上传图片</button></div></div>
        <label class="gc-field"><span>群昵称 <em>必填</em></span><input data-f="name" maxlength="30" value="${esc(st.name || '')}"></label>
        <div class="gc-field"><span>群类型</span><div class="gc-chips">${GROUP_TYPES.map(t => `<button class="gc-chip ${st.type === t ? 'on' : ''}" data-type="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
        <label class="gc-field"><span>群介绍</span><textarea data-f="intro" rows="3" maxlength="2000">${esc(st.intro || '')}</textarea></label>
        <label class="gc-field"><span>群关系网</span><textarea data-f="relations" rows="4" maxlength="2000">${esc(st.relations || '')}</textarea></label>
        <button class="gc-btn gc-btn--primary" data-save>保存</button></section>`;
    };
    const keep = () => { for (const k of ['name', 'intro', 'relations']) { const i = body.querySelector(`[data-f="${k}"]`); if (i) st[k] = i.value; } };
    draw();
    body.addEventListener('click', async (e) => {
      const ty = e.target.closest('[data-type]'); if (ty) { keep(); st.type = st.type === ty.dataset.type ? '' : ty.dataset.type; draw(); return; }
      const av = e.target.closest('[data-av]');
      if (av) { keep(); if (av.dataset.av === 'grid') { st.avatar = ''; draw(); return; } const f = await pickFile(); if (!f) return; st.avatar = await readImageAsDataUrl(f); draw(); return; }
      if (e.target.closest('[data-save]')) {
        keep();
        if (!(st.name || '').trim()) { D.toast('群昵称是必填的'); return; }
        const fresh = await loadGroup(g.id);
        await saveGroup({ ...fresh, name: st.name.trim(), type: st.type || '', intro: (st.intro || '').trim(), relations: (st.relations || '').trim(), avatar: st.avatar || '' });
        D.toast('已保存'); page.close(); after?.();
      }
    });
  }

  return { render, openCreate, openEdit };
}
export { ME };
