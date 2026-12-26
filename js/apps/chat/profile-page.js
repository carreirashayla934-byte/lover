// 消息 App 的「Myself」个人页：名片、头像、导入导出选择（从 chat.js 拆出）
import { el, icon64 as icon, escapeHtml, toast } from '../../ui.js?v=20261226164338';
import * as store from '../../store.js?v=20261226164338';
import { avatarHtml, resolveMsgAvatar } from './view-base.js?v=20261226164338';

export function createProfilePage(D) {
  const { ctx, pages, closeProfile, openMasks } = D;
  // ============ Myself ============
  async function renderProfile() {
    const p = pages.profile;
    // 回到 Myself 即退出面具铺平态，恢复底部 tab-bar
    p.closest('.app-shell')?.classList.remove('is-masking');
    p.innerHTML = '';
    const bar = el('div', { class: 'page-top-bar' });
    bar.innerHTML = `<div class="page-title">我的资料</div>
      <div class="pc-profile-back" data-act="back">‹ 返回</div>`;
    bar.querySelector('[data-act="back"]').addEventListener('click', closeProfile);
    p.append(bar);
    const scroll = el('div', { class: 'page-scroll' });
    p.append(scroll);
    const all = await store.kvAll();
    const me = all.namecard || {};
    const isDark = all.wallpaper === 'dark';

    const useMaskAvatar = !!store.kvGet('msgAvatarUseMask', false);
    const shownAvatar = await resolveMsgAvatar(me);
    const top = el('div', { class: 'profile-top', 'data-act': 'avatar' });
    top.innerHTML = `
      ${avatarHtml(shownAvatar, me.name || '我', 'profile-avatar avatar')}
      <div><div class="profile-name">${escapeHtml(me.name || '我')}</div><div class="profile-sign">${escapeHtml(me.bio || '点击编辑签名')}</div></div>`;
    // 与面具同用时，点头像直接进面具页改面具头像（改名片头像不会生效，避免点了没反应）
    top.addEventListener('click', () => useMaskAvatar ? openMasks() : pickAvatar(me));
    scroll.append(top);

    // 当前用户面具（点击进面具管理页）
    let mask = null;
    try {
      const { resolveActiveMask } = await import('../../mask-engine.js?v=20261226164338');
      const activeP = (await store.getAll('personas')).find(p => p.active);
      mask = await resolveActiveMask(activeP?.id || '');
    } catch (_) {}
    const maskRow = el('div', { class: 'profile-row', 'data-act': 'mask' });
    const maskSrc = (mask?.avatar && mask.avatar.startsWith('data:')) ? mask.avatar : '';
    const maskAv = maskSrc
      ? `<span class="pf-mask-av" style="background-image:url('${maskSrc}')"></span>`
      : `<span class="pf-mask-av avatar--placeholder">${icon('user')}</span>`;
    maskRow.innerHTML = `<span class="label">用户面具</span>${maskAv}<span class="val">${escapeHtml(mask?.name || '默认')}</span><span class="arr">›</span>`;
    maskRow.addEventListener('click', () => openMasks());
    scroll.append(maskRow);

    const sec1 = el('div', { class: 'profile-section' });
    sec1.innerHTML = `
      <div class="profile-row" data-act="sign"><span class="label">个性签名</span><span class="val">${escapeHtml(me.bio || '点击编辑签名')}</span><span class="arr">›</span></div>
      <div class="profile-row" data-act="avatar"><span class="label">头像</span><span class="val">${useMaskAvatar ? '与面具同用' : (me.avatar ? '已设置' : '从相册选择')}</span><span class="arr">›</span></div>`;
    sec1.querySelector('[data-act="sign"]').addEventListener('click', () => editText(me, 'bio', '个性签名'));
    sec1.querySelector('[data-act="avatar"]').addEventListener('click', () => useMaskAvatar ? openMasks() : pickAvatar(me));
    scroll.append(sec1);

    const sec2 = el('div', { class: 'profile-section' });
    sec2.innerHTML = `
      <div class="profile-row"><span class="label">深色模式</span>
        <label class="switch"><input type="checkbox" ${isDark ? 'checked' : ''}><span class="track"></span></label></div>
      <div class="profile-row"><span class="label">讯息头像与面具同用</span>
        <label class="switch"><input type="checkbox" data-sw="msgmask" ${useMaskAvatar ? 'checked' : ''}><span class="track"></span></label></div>`;
    const sw = sec2.querySelector('.switch input:not([data-sw])');
    sw.addEventListener('change', () => {
      ctx.applyWallpaper(sw.checked ? 'dark' : 'light');
      store.kvSet('wallpaper', sw.checked ? 'dark' : 'light');
      renderProfile();
    });
    const swMask = sec2.querySelector('[data-sw="msgmask"]');
    swMask.addEventListener('change', async () => {
      await store.kvSet('msgAvatarUseMask', swMask.checked);
      toast(swMask.checked ? '讯息头像已与面具同用' : '讯息头像已用回名片头像');
      renderProfile();
    });
    scroll.append(sec2);

    const sec3 = el('div', { class: 'profile-section' });
    sec3.innerHTML = `
      <div class="profile-row" data-act="export"><span class="label">备份我的数据</span><span class="val">导出为文件</span><span class="arr">›</span></div>
      <div class="profile-row" data-act="import"><span class="label">恢复数据</span><span class="val">导入备份文件</span><span class="arr">›</span></div>`;
    sec3.querySelector('[data-act="export"]').addEventListener('click', () => dataPicker('export'));
    sec3.querySelector('[data-act="import"]').addEventListener('click', () => dataPicker('import'));
    scroll.append(sec3);

    scroll.append(el('div', { class: 'dm-footer', text: 'Mini Phone · 数据仅保存在本机' }));
  }

  // ---------- 备份 / 导入：先选内容再执行 ----------
  // 每个类别映射到 store 的仓库；kv（设置）随「设置」类走，media 随勾选项决定。
  const DATA_CATEGORIES = [
    { id: 'chat',   name: 'AI 聊天',        sub: '会话与消息记录',   stores: ['chats', 'messages'] },
    { id: 'mem',    name: '记忆',           sub: '长期记忆与归档',   stores: ['memories', 'memlogs'] },
    { id: 'role',   name: '角色卡与世界书', sub: '人设卡、面具与世界书', stores: ['personas', 'worldbooks', 'masks', 'regexes', 'regexGroups'] },
    { id: 'note',   name: '备忘与提醒',     sub: '备忘、提醒事项',   stores: ['notes', 'reminders'] },
    { id: 'social', name: '回声',           sub: '动态 · 点赞 · 评论',       stores: ['moments'] },
    { id: 'setting',name: '设置',           sub: '接口、主题、签名等', stores: [], kv: true },
  ];
  const defaultCatIds = ['chat', 'mem']; // 默认聚焦「AI 聊天 + 记忆」

  function dataPicker(mode) {
    const isExport = mode === 'export';
    const p = pages.profile.closest('.window'); // 挂到窗口根，避免被 tab-bar(z-index:5) 盖住底部按钮
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet dp-sheet' });
    const selected = new Set(defaultCatIds);
    const rowHtml = DATA_CATEGORIES.map(c => `
      <label class="dp-row" data-id="${c.id}">
        <span class="dp-check">${icon('check')}</span>
        <span class="dp-body"><span class="dp-name">${c.name}</span><span class="dp-sub">${c.sub}</span></span>
      </label>`).join('');
    sheet.innerHTML = `
      <h3>${isExport ? '备份我的数据' : '恢复数据'}</h3>
      <div class="dp-tip">${isExport ? '选择要导出为文件的内容' : '选择备份文件后，勾选要恢复的内容'}</div>
      <div class="dp-list">${rowHtml}</div>
      <div class="dp-actions">
        <button class="btn-cancel" data-act="cancel">取消</button>
        <button class="btn-save" data-act="confirm">${isExport ? '导出所选' : '选择文件'}</button>
      </div>`;
    mask.append(sheet); p.append(mask);
    const close = () => mask.remove();
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelectorAll('.dp-row').forEach(row => {
      const sync = () => row.classList.toggle('on', selected.has(row.dataset.id));
      sync();
      row.addEventListener('click', () => {
        const id = row.dataset.id;
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        sync();
      });
    });
    sheet.querySelector('[data-act="confirm"]').addEventListener('click', async () => {
      if (!selected.size) { toast('请至少选择一项', 2200, 'error'); return; }
      const picked = DATA_CATEGORIES.filter(c => selected.has(c.id));
      const stores = [...new Set(picked.flatMap(c => c.stores))];
      const includeKv = picked.some(c => c.kv);
      if (isExport) {
        close();
        toast('正在生成备份…');
        try {
          const payload = await store.exportModules(stores, { includeMedia: true });
          if (!includeKv && payload.data) delete payload.data.kv;
          const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = el('a', { href: url, download: `小手机备份-${Date.now()}.json` });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast(`已导出 ${picked.length} 类数据`);
        } catch (e) { toast('导出失败：' + (e.message || e)); }
      } else {
        // 先选文件，再用选中的类别过滤导入
        const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
        document.body.append(input);
        input.addEventListener('change', async () => {
          const f = input.files?.[0]; if (!f) { input.remove(); return; }
          try {
            const payload = JSON.parse(await f.text());
            await store.importData(payload, { merge: true, stores, includeKv, includeMedia: true });
            close();
            toast(`已恢复 ${picked.length} 类数据`);
            try { window.dispatchEvent(new CustomEvent('pb:data-imported')); } catch (_) {}
            renderProfile();
          } catch (e) { toast('导入失败：' + (e.message || e), 3500); }
          input.remove();
        });
        input.click();
      }
    });
  }

  function editText(me, field, title) {
    const p = pages.profile.closest('.window'); // 挂到窗口根，避免被 tab-bar 盖住底部按钮
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet' });
    sheet.innerHTML = `
      <h3>${escapeHtml(title)}</h3>
      <input id="et-val" value="${escapeHtml(me[field] || '')}" placeholder="${escapeHtml(title)}" />
      <div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button><button class="btn-save" data-act="save">保存</button></div>`;
    mask.append(sheet);
    p.append(mask);
    const close = () => mask.remove();
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="save"]').addEventListener('click', async () => {
      me[field] = sheet.querySelector('#et-val').value.trim();
      await store.kvSet('namecard', me);
      close(); renderProfile(); toast('已保存');
    });
    setTimeout(() => sheet.querySelector('#et-val').focus(), 30);
  }

  function pickAvatar(me) {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.style.display = 'none';
    document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      try {
        const dataUrl = await compressImage(f);
        me.avatar = dataUrl;
        await store.kvSet('namecard', me);
        renderProfile(); toast('头像已更新');
      } catch (_) { toast('图片读取失败'); }
    });
    input.click();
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

  return { renderProfile };
}
