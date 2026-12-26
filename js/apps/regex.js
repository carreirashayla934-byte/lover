// 正则组管理（酒馆风格两级界面）：组列表 → 组详情（Regex Info + Regex Rules）。
// 由设置页「正则规则」进入，不是独立桌面 App。数据走 store，深浅两套走令牌。
// 清洗逻辑在 mask-engine.applyRegexes（读全部 regexes），本页只做管理，不影响清洗。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261226124500';
import * as store from '../store.js?v=20261226124500';

/**
 * 渲染正则组页面到 container。
 * @param container 设置 App 的 root
 * @param ctx 全局上下文（含 confirm）
 * @param onBack 返回设置主页回调
 */
export async function render(container, ctx, onBack) {
  container.innerHTML = '';
  const root = el('div', { class: 'rg-root' });
  container.append(root);
  await groupList();

  // ---------- 新建 / 编辑正则组 ----------
  function groupEditor(item) {
    root.innerHTML = '';
    const top = el('div', { class: 'rg-topbar rg-topbar--center' });
    top.innerHTML = `
      <button class="rg-back" data-act="back">${icon('back')}</button>
      <div class="rg-topbar__title">${item ? '编辑正则组' : '新建正则组'}</div>`;
    top.querySelector('[data-act="back"]').addEventListener('click', groupList);
    root.append(top);

    const body = el('div', { class: 'rg-form' });
    body.innerHTML = `
      <label class="rg-field"><span>正则组名称</span>
        <input class="rg-input" id="ge-name" value="${escapeHtml(item?.name || '')}" placeholder="正则组名称" /></label>
      <label class="rg-field"><span>简介描述</span>
        <input class="rg-input" id="ge-desc" value="${escapeHtml(item?.desc || '')}" placeholder="简介描述..." /></label>
      <button class="rg-addbtn" data-act="save">保存</button>`;
    root.append(body);

    body.querySelector('[data-act="save"]').addEventListener('click', async () => {
      const name = body.querySelector('#ge-name').value.trim();
      const desc = body.querySelector('#ge-desc').value.trim();
      if (!name) { toast('给正则组起个名字'); return; }
      const id = item?.id || store.uid();
      await store.put('regexGroups', { id, name, desc, createdAt: item?.createdAt || Date.now() });
      toast(item ? '已保存正则组' : '正则组已创建');
      groupDetail(id);
    });
  }

  // ---------- 第一级：正则组列表 ----------
  async function groupList() {
    const groups = (await store.getAll('regexGroups')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const rules = await store.getAll('regexes');
    root.innerHTML = '';

    // 顶栏：左圆形返回 + 右「导入正则」「新建正则」
    const top = el('div', { class: 'rg-topbar' });
    top.innerHTML = `
      <button class="rg-back" data-act="back">${icon('back')}</button>
      <div class="rg-topbar__actions">
        <button class="rg-pill rg-pill--ghost" data-act="import">${icon('upload')}<span>导入正则</span></button>
        <button class="rg-pill rg-pill--solid" data-act="new">${icon('plus')}<span>新建正则</span></button>
      </div>`;
    top.querySelector('[data-act="back"]').addEventListener('click', onBack);
    top.querySelector('[data-act="new"]').addEventListener('click', async () => {
      const id = store.uid();
      await store.put('regexGroups', { id, name: '新正则组', desc: '', createdAt: Date.now() });
      groupDetail(id);
    });
    top.querySelector('[data-act="import"]').addEventListener('click', importGroups);
    root.append(top);

    // 大标题
    root.append(el('div', { class: 'rg-h1', text: 'Regex' }));

    // 环节规则表（体系层）：按 [1]输入 / [2]输出 / [5]世界书 / [6]思维链 生效
    const L = window.pbSystem?.links;
    const scoped = el('div', { class: 'rg-scoped' });
    scoped.innerHTML = `<span>环节规则表 · ${(L?.listScopedRules?.() || []).length} 条生效</span><button data-act="scoped">载入推荐规则</button>`;
    scoped.querySelector('[data-act="scoped"]').addEventListener('click', () => {
      const n = L?.loadRecommendedRules?.();
      toast(n ? `已载入 ${n.length} 条环节规则` : '规则表暂不可用');
      groupList();
    });
    root.append(scoped);

    // 组卡片
    const list = el('div', { class: 'rg-list' });
    if (!groups.length) {
      list.innerHTML = '<div class="rg-empty">还没有正则组，点右上「新建正则」开始</div>';
    } else {
      groups.forEach(g => {
        const n = rules.filter(r => r.groupId === g.id).length;
        const card = el('button', { class: 'rg-group-card', 'data-id': g.id });
        card.innerHTML = `
          <span class="rg-gicon">${icon('hash')}</span>
          <span class="rg-gmain">
            <span class="rg-gname">${escapeHtml(g.name || '未命名组')}</span>
            <span class="rg-gsub">${n} 个规则</span>
          </span>
          <span class="rg-gmeta">规则 ${n}</span>
          <span class="rg-garrow">${icon('chevron')}</span>`;
        card.addEventListener('click', () => groupDetail(g.id));
        list.append(card);
      });
    }
    root.append(list);
  }

  // ---------- 第二级：组详情 ----------
  async function groupDetail(groupId) {
    let group = await store.get('regexGroups', groupId);
    if (!group) { toast('正则组不存在'); return groupList(); }
    const rules = (await store.getAll('regexes')).filter(r => r.groupId === groupId).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    root.innerHTML = '';

    const top = el('div', { class: 'rg-topbar rg-topbar--center' });
    top.innerHTML = `
      <button class="rg-back" data-act="back">${icon('back')}</button>
      <div class="rg-topbar__title">${escapeHtml(group.name || '未命名组')}</div>`;
    top.querySelector('[data-act="back"]').addEventListener('click', groupList);
    root.append(top);

    // 导出 / 删除
    const ops = el('div', { class: 'rg-ops' });
    ops.innerHTML = `
      <button class="rg-pill rg-pill--solid" data-act="export">${icon('download')}<span>导出正则</span></button>
      <button class="rg-pill rg-pill--danger" data-act="del">${icon('trash')}<span>删除正则</span></button>`;
    ops.querySelector('[data-act="export"]').addEventListener('click', () => exportGroup(groupId));
    ops.querySelector('[data-act="del"]').addEventListener('click', async () => {
      const ok = await ctx.confirm('删除正则组？', `「${group.name || '未命名组'}」及其中的规则都会被删除。`, { okText: '删除', danger: true });
      if (!ok) return;
      await store.del('regexGroups', groupId);
      for (const r of rules) await store.del('regexes', r.id);
      toast('已删除正则组');
      groupList();
    });
    root.append(ops);

    // Regex Info
    root.append(el('div', { class: 'rg-h2', text: 'Regex Info' }));
    const infoCard = el('div', { class: 'rg-info-card' });
    infoCard.innerHTML = `
      <label class="rg-field"><span>正则组名称</span>
        <input class="rg-input" id="rg-name" value="${escapeHtml(group.name || '')}" placeholder="正则组名称" /></label>
      <label class="rg-field"><span>简介描述</span>
        <input class="rg-input" id="rg-desc" value="${escapeHtml(group.desc || '')}" placeholder="简介描述..." /></label>`;
    root.append(infoCard);
    // 失焦即保存组名/简介
    const titleEl = top.querySelector('.rg-topbar__title');
    const saveInfo = async () => {
      const name = infoCard.querySelector('#rg-name').value.trim();
      const desc = infoCard.querySelector('#rg-desc').value.trim();
      await store.put('regexGroups', { ...group, name: name || '未命名组', desc });
      group = await store.get('regexGroups', groupId);
      if (titleEl) titleEl.textContent = group.name || '未命名组';
    };
    infoCard.querySelector('#rg-name').addEventListener('blur', saveInfo);
    infoCard.querySelector('#rg-desc').addEventListener('blur', saveInfo);

    // Regex Rules
    root.append(el('div', { class: 'rg-h2', text: `Regex Rules (${rules.length})` }));

    // 整组测试
    const testBtn = el('button', { class: 'rg-testbtn' });
    testBtn.innerHTML = `${icon('play')}<span>整组测试</span>`;
    testBtn.addEventListener('click', () => testGroup(rules));
    root.append(testBtn);

    if (!rules.length) {
      root.append(el('div', { class: 'rg-rule-empty', text: '没找到相关的正则规则' }));
    } else {
      const rl = el('div', { class: 'rg-rule-list' });
      rules.forEach(r => {
        const c = el('div', { class: 'rg-rule-card' + (r.enabled === false ? ' is-off' : '') });
        c.innerHTML = `
          <div class="rg-rule-head">
            <span class="rg-rule-name">${escapeHtml(r.name || '未命名规则')}</span>
            <label class="rg-switch"><input type="checkbox" ${r.enabled !== false ? 'checked' : ''}><span></span></label>
          </div>
          <div class="rg-rule-code">匹配：/${escapeHtml(r.pattern || '')}/${escapeHtml(r.flags || '')}</div>
          <div class="rg-rule-code">替换为：${escapeHtml(r.replacement || '')}</div>
          <div class="rg-rule-btns">
            <button data-act="edit">编辑</button><button data-act="del">删除</button>
          </div>`;
        c.querySelector('.rg-switch input').addEventListener('change', async (e) => {
          await store.put('regexes', { ...r, enabled: e.target.checked });
          groupDetail(groupId);
        });
        c.querySelector('[data-act="edit"]').addEventListener('click', () => ruleEditor(r, groupId));
        c.querySelector('[data-act="del"]').addEventListener('click', async () => {
          const ok = await ctx.confirm('删除规则？', r.name || '', { okText: '删除', danger: true });
          if (ok) { await store.del('regexes', r.id); toast('已删除'); groupDetail(groupId); }
        });
        rl.append(c);
      });
      root.append(rl);
    }

    const addBtn = el('button', { class: 'rg-addbtn' });
    addBtn.innerHTML = `${icon('plus')}<span>添加条目</span>`;
    addBtn.addEventListener('click', () => ruleEditor(null, groupId));
    root.append(addBtn);
  }

  // ---------- 规则条目编辑 ----------
  function ruleEditor(item, groupId) {
    root.innerHTML = '';
    const top = el('div', { class: 'rg-topbar rg-topbar--center' });
    top.innerHTML = `
      <button class="rg-back" data-act="back">${icon('back')}</button>
      <div class="rg-topbar__title">${item ? '编辑条目' : '添加条目'}</div>`;
    top.querySelector('[data-act="back"]').addEventListener('click', () => groupDetail(groupId));
    root.append(top);

    const body = el('div', { class: 'rg-form' });
    body.innerHTML = `
      <label class="rg-field"><span>规则名称</span>
        <input class="rg-input" id="rf-name" value="${escapeHtml(item?.name || '')}" placeholder="例如：去掉括号备注" /></label>
      <label class="rg-field"><span>匹配正则（pattern）</span>
        <input class="rg-input" id="rf-pat" value="${escapeHtml(item?.pattern || '')}" placeholder="（[^）]*）" /></label>
      <div class="rg-row2">
        <label class="rg-field"><span>标志 flags</span>
          <input class="rg-input" id="rf-flags" value="${escapeHtml(item?.flags || 'g')}" placeholder="g" /></label>
        <label class="rg-field"><span>作用范围</span>
          <select class="rg-input" id="rf-scope">
            <option value="all" ${(item?.scope || 'all') === 'all' ? 'selected' : ''}>全部</option>
            <option value="user" ${item?.scope === 'user' ? 'selected' : ''}>仅用户输入</option>
            <option value="ai" ${item?.scope === 'ai' ? 'selected' : ''}>仅 AI 输出</option>
          </select></label>
      </div>
      <label class="rg-field"><span>替换为（replacement）</span>
        <input class="rg-input" id="rf-rep" value="${escapeHtml(item?.replacement || '')}" placeholder="留空则删除匹配内容" /></label>
      <button class="rg-addbtn" data-act="save">保存条目</button>`;
    root.append(body);

    body.querySelector('[data-act="save"]').addEventListener('click', async () => {
      const name = body.querySelector('#rf-name').value.trim();
      const pattern = body.querySelector('#rf-pat').value;
      const flags = body.querySelector('#rf-flags').value.trim();
      const replacement = body.querySelector('#rf-rep').value;
      const scope = body.querySelector('#rf-scope').value;
      if (!pattern) { toast('请填匹配正则'); return; }
      try { new RegExp(pattern, flags); } catch (e) { toast('正则无效：' + e.message); return; }
      await store.put('regexes', {
        id: item?.id || store.uid(), groupId,
        name: name || '未命名规则', pattern, flags, replacement, scope,
        enabled: item?.enabled !== false,
        createdAt: item?.createdAt || Date.now(),
      });
      toast(item ? '已保存条目' : '条目已添加');
      groupDetail(groupId);
    });
  }

  // ---------- 整组测试：本地预览清洗结果 ----------
  function testGroup(rules) {
    const enabled = rules.filter(r => r.enabled !== false && r.pattern);
    const modal = el('div', { class: 'rg-modal' });
    modal.innerHTML = `
      <div class="rg-modal__card">
        <div class="rg-modal__title">整组测试</div>
        <div class="rg-modal__sub">输入一段文本，预览本组 ${enabled.length} 条启用规则的清洗结果</div>
        <textarea class="rg-input rg-modal__src" id="rt-src" placeholder="粘贴要测试的文本…"></textarea>
        <div class="rg-modal__label">清洗结果</div>
        <textarea class="rg-input rg-modal__out" id="rt-out" readonly placeholder="结果会显示在这里"></textarea>
        <div class="rg-modal__btns">
          <button class="rg-pill rg-pill--ghost" data-act="close">关闭</button>
          <button class="rg-pill rg-pill--solid" data-act="run">运行测试</button>
        </div>
      </div>`;
    root.append(modal);
    modal.querySelector('[data-act="close"]').addEventListener('click', () => modal.remove());
    modal.querySelector('[data-act="run"]').addEventListener('click', () => {
      let out = modal.querySelector('#rt-src').value;
      enabled
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
        .forEach(r => {
          try { out = out.replace(new RegExp(r.pattern, r.flags || 'g'), r.replacement || ''); } catch (_) {}
        });
      modal.querySelector('#rt-out').value = out;
    });
  }

  // ---------- 导入 / 导出 ----------
  function download(filename, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportGroup(groupId) {
    const group = await store.get('regexGroups', groupId);
    const rules = (await store.getAll('regexes')).filter(r => r.groupId === groupId);
    download(`${(group?.name || 'regex').replace(/[\\/:*?"<>|]/g, '_')}.json`, JSON.stringify({ name: group?.name, desc: group?.desc, rules }, null, 2));
    toast('已导出正则组');
  }
  function importGroups() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0]; if (!f) return;
      try {
        const text = await f.text();
        const data = JSON.parse(text);
        // 兼容单组 {name,desc,rules} 或多组数组 [{name,desc,rules}]
        const groupsArr = Array.isArray(data) ? data : (Array.isArray(data.rules) ? [data] : []);
        if (!groupsArr.length) throw new Error('格式不对');
        let count = 0;
        for (const g of groupsArr) {
          const gid = store.uid();
          await store.put('regexGroups', { id: gid, name: g.name || '导入的组', desc: g.desc || '', createdAt: Date.now() });
          for (const r of (g.rules || [])) {
            if (!r.pattern) continue;
            await store.put('regexes', {
              id: store.uid(), groupId: gid, name: r.name || '导入规则',
              pattern: r.pattern, flags: r.flags || 'g', replacement: r.replacement || '',
              scope: r.scope || 'all', enabled: r.enabled !== false, createdAt: Date.now() + count,
            });
            count++;
          }
        }
        toast(`已导入 ${groupsArr.length} 个组 / ${count} 条规则`);
        groupList();
      } catch (e) { toast('导入失败：' + (e.message || e)); }
    });
    inp.click();
  }
}
