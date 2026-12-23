// 用户面具子页：参考「素材-用户面具」重做（灰暖色调 / USER MASK / ★N MASKS / 宽松圆角卡片 / 虚线新建框）。
// 由消息 App 的 Myself 页、或设置页顶部身份卡进入，不是独立桌面 App。
// 头像只支持上传（无 emoji），未上传时显示人形占位——绝不裁剪参考图当头像。
// 字段：名字 / 年龄 / 网名 / 性格背景；提供「AI 提取」从外部复制的人设里只提取、不改写。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261224023000';

// 面具数据变更后广播，让消息 App 的「讯息头像与面具同用」即时重算，无需切页重绘。
const emitMaskChanged = () => window.dispatchEvent(new Event('mask-changed'));
import * as store from '../store.js?v=20261224023000';

// 头像 HTML：上传过（dataURL）用上传图，否则显示人形占位；绝不再用 emoji、绝不裁图。
const avatarHtml = (m, cls = 'mk-avatar') => {
  const src = (m?.avatar && m.avatar.startsWith('data:')) ? m.avatar : '';
  return src
    ? `<div class="${cls}" style="background-image:url('${src}')"></div>`
    : `<div class="${cls} avatar--placeholder">${icon('user')}</div>`;
};

/**
 * 渲染面具管理子页到 container。
 * @param container 要渲染的容器
 * @param ctx 全局上下文（含 confirm）
 * @param onBack 返回回调
 */
export async function render(container, ctx, onBack) {
  await store.ensureDefaultMask();
  container.innerHTML = '';
  const root = el('div', { class: 'mk-root' });
  container.append(root);

  const masks = (await store.getAll('masks')).sort((a, b) => a.createdAt - b.createdAt);
  const activeId = store.kvGet('activeMaskId', '');

  // 顶栏：圆形返回 + 标题/副标题
  const bar = el('div', { class: 'mk-topbar' });
  bar.innerHTML = `
    <button class="mk-back" data-act="back">${icon('back')}</button>
    <div class="mk-titles"><div class="mk-title">用户面具</div><div class="mk-subtitle">USER MASK</div></div>`;
  bar.querySelector('[data-act="back"]').addEventListener('click', onBack);
  root.append(bar);

  // 统计行：★N MASKS + 选择 / 新建
  const stats = el('div', { class: 'mk-stats' });
  stats.innerHTML = `
    <div class="mk-count"><span class="mk-star">★</span> ${masks.length} MASKS</div>
    <div class="mk-actions">
      <button class="mk-pill mk-pill--ghost" data-act="pick">${icon('checklist')}<span>选择</span></button>
      <button class="mk-pill mk-pill--solid" data-act="new">${icon('plus')}<span>新建</span></button>
    </div>`;
  stats.querySelector('[data-act="new"]').addEventListener('click', () => editor(null));
  stats.querySelector('[data-act="pick"]').addEventListener('click', () => {
    toast(masks.length ? '点选一张面具设为当前使用' : '先新建一个面具');
  });
  root.append(stats);

  // 卡片网格：宽松、大留白
  const grid = el('div', { class: 'mk-grid' });
  masks.forEach((m) => {
    const inUse = m.id === activeId;
    const card = el('div', { class: 'mk-card' + (inUse ? ' is-inuse' : '') });
    const bg = (m.bg || m.description || '').replace(/\s+/g, ' ').trim();
    const shortBg = bg.slice(0, 30) || '点按填写性格背景';
    const meta = [m.netName ? `网名 ${m.netName}` : '', m.age ? `${m.age}岁` : ''].filter(Boolean).join(' · ');
    card.innerHTML = `
      <span class="mk-tag ${inUse ? 'mk-tag--star' : ''}">${inUse ? '★ ' : ''}MASK</span>
      <div class="mk-card__head" data-act="use">
        ${avatarHtml(m, 'mk-avatar')}
        <div class="mk-card__id">
          <div class="mk-card__name">${escapeHtml(m.name || '未命名')}</div>
          ${meta ? `<div class="mk-card__meta">${escapeHtml(meta)}</div>` : ''}
        </div>
      </div>
      <div class="mk-card__desc">${escapeHtml(shortBg)}</div>
      <div class="mk-card__foot">
        ${inUse ? '<span class="mk-inuse">★ IN USE</span>' : '<span class="mk-spacer"></span>'}
        <div class="mk-minis">
          <button class="mk-mini" data-act="edit" title="编辑">${icon('edit')}</button>
          <button class="mk-mini" data-act="del" title="删除">${icon('trash')}</button>
        </div>
      </div>`;
    card.querySelector('[data-act="use"]').addEventListener('click', async () => {
      await store.kvSet('activeMaskId', m.id);
      emitMaskChanged();
      toast(`已使用「${m.name || '面具'}」`);
      render(container, ctx, onBack);
    });
    card.querySelector('[data-act="edit"]').addEventListener('click', () => editor(m));
    card.querySelector('[data-act="del"]').addEventListener('click', async () => {
      const ok = await ctx.confirm('删除面具？', `「${m.name || '未命名'}」删除后无法恢复。`, { okText: '删除', danger: true });
      if (!ok) return;
      await store.del('masks', m.id);
      if (activeId === m.id) await store.kvSet('activeMaskId', '');
      for (const p of await store.getAll('personas')) {
        if (p.maskId === m.id) await store.put('personas', { ...p, maskId: '' });
      }
      emitMaskChanged();
      toast('已删除面具');
      render(container, ctx, onBack);
    });
    grid.append(card);
  });

  // 虚线新建框
  const addCard = el('button', { class: 'mk-new', 'data-act': 'new' });
  addCard.innerHTML = `<span class="mk-tag mk-tag--new">New</span><span class="mk-new__plus">＋</span><span class="mk-new__txt">新建面具</span>`;
  addCard.addEventListener('click', () => editor(null));
  grid.append(addCard);
  root.append(grid);

  root.append(el('div', { class: 'mk-foot', text: '面具会在聊天时告诉 AI「你是谁」' }));

  // ---------- 新增 / 编辑 ----------
  function editor(item) {
    container.innerHTML = '';
    const pane = el('div', { class: 'mk-root mk-editor' });
    container.append(pane);

    const bar2 = el('div', { class: 'mk-topbar' });
    bar2.innerHTML = `
      <button class="mk-back" data-act="back">${icon('back')}</button>
      <div class="mk-titles"><div class="mk-title">${item ? '编辑档案' : '新建档案'}</div><div class="mk-subtitle">USER MASK</div></div>
      <button class="mk-save" data-act="save">保存</button>`;
    bar2.querySelector('[data-act="back"]').addEventListener('click', () => render(container, ctx, onBack));
    pane.append(bar2);

    const body = el('div', { class: 'mk-form' });
    body.innerHTML = `
      <label class="mk-field">
        <div class="mk-label">头像（上传图片，未上传显示占位）</div>
        <div class="mk-avatar-pick">
          <div class="mk-avatar-lg" id="mk-av">${avatarHtml(item, 'mk-avatar-inner')}</div>
          <button class="mk-upload" data-act="upload">${icon('camera')}<span>上传图片</span></button>
          <input type="file" id="mk-file" accept="image/*" style="display:none" />
        </div>
      </label>
      <label class="mk-field">
        <div class="mk-label">名字</div>
        <input class="mk-input" id="mk-name" placeholder="填写面具名称" value="${escapeHtml(item?.name || '')}" />
      </label>
      <div class="mk-row2">
        <label class="mk-field">
          <div class="mk-label">年龄</div>
          <input class="mk-input" id="mk-age" placeholder="例如：20" value="${escapeHtml(item?.age || '')}" />
        </label>
        <label class="mk-field">
          <div class="mk-label">网名</div>
          <input class="mk-input" id="mk-netname" placeholder="填写网名" value="${escapeHtml(item?.netName || '')}" />
        </label>
      </div>
      <label class="mk-field">
        <div class="mk-label">性格背景</div>
        <textarea class="mk-input mk-textarea" id="mk-bg" placeholder="性格、经历、喜好、厌恶、习惯…">${escapeHtml(item?.bg || item?.description || '')}</textarea>
      </label>

      <div class="mk-aiextract">
        <div class="mk-ai-head"><span class="mk-ai-dot">✦</span> AI 提取</div>
        <div class="mk-ai-tip">从别处复制来的人设，粘贴到这里。AI 只提取、整理到上面的字段，不改写原内容。</div>
        <textarea class="mk-input mk-ai-src" id="mk-ai-src" placeholder="把整段人设原文粘贴到这里…"></textarea>
        <button class="mk-ai-btn" data-act="aiextract">${icon('sparkle')}<span>提取并整理</span></button>
      </div>`;
    pane.append(body);

    let uploadedData = item?.avatar && item.avatar.startsWith('data:') ? item.avatar : '';
    const av = body.querySelector('#mk-av');
    const paintAv = () => {
      av.innerHTML = uploadedData
        ? `<div class="mk-avatar-inner" style="background-image:url('${uploadedData}')"></div>`
        : `<div class="mk-avatar-inner avatar--placeholder">${icon('user')}</div>`;
    };
    paintAv();

    const fileInput = body.querySelector('#mk-file');
    body.querySelector('[data-act="upload"]').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try { uploadedData = await compressImage(f); paintAv(); }
      catch (_) { toast('图片读取失败'); }
    });

    // AI 提取：只提取关键、排列到字段，不改原文内容
    const aiBtn = body.querySelector('[data-act="aiextract"]');
    aiBtn.addEventListener('click', async () => {
      const raw = body.querySelector('#mk-ai-src').value.trim();
      if (!raw) { toast('先粘贴人设原文'); return; }
      aiBtn.classList.add('is-busy');
      aiBtn.querySelector('span').textContent = '提取中…';
      try {
        const { completeChat } = await import('../api.js?v=20261224023000');
        const system = '你是人设信息整理助手。用户会粘贴一段从别处复制的人设原文。你的任务：只从原文里提取关键信息并归类，绝不改写、扩写、润色或新增任何内容——原文怎么写就怎么填，原文没有的字段留空。严格只输出 JSON，不要任何解释文字，格式为：{"name":"名字","age":"年龄","netName":"网名","bg":"性格背景原文"}';
        const out = await completeChat([{ role: 'user', content: raw }], { system, temperature: 0.2 });
        let data;
        try {
          const jsonText = (out.match(/\{[\s\S]*\}/) || [''])[0];
          data = JSON.parse(jsonText);
        } catch (_) { throw new Error('AI 返回格式无法解析'); }
        const set = (id, v) => { if (v != null && String(v).trim()) body.querySelector(id).value = String(v).trim(); };
        set('#mk-name', data.name);
        set('#mk-age', data.age);
        set('#mk-netname', data.netName || data.netname);
        set('#mk-bg', data.bg || data.description);
        toast('已提取整理，请核对');
      } catch (e) {
        toast('提取失败：' + (e.message || e));
      } finally {
        aiBtn.classList.remove('is-busy');
        aiBtn.querySelector('span').textContent = '提取并整理';
      }
    });

    bar2.querySelector('[data-act="save"]').addEventListener('click', async () => {
      const name = body.querySelector('#mk-name').value.trim();
      if (!name) { toast('给档案起个名字'); return; }
      const id = item?.id || store.uid();
      await store.put('masks', {
        id, name,
        age: body.querySelector('#mk-age').value.trim(),
        netName: body.querySelector('#mk-netname').value.trim(),
        bg: body.querySelector('#mk-bg').value.trim(),
        avatar: uploadedData,
        createdAt: item?.createdAt || Date.now(),
      });
      if (!store.kvGet('activeMaskId', '')) await store.kvSet('activeMaskId', id);
      emitMaskChanged();
      toast(item ? '已保存档案' : '档案已创建');
      render(container, ctx, onBack);
    });
  }
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const MAX = 400;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/webp', 0.82));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
