// 记忆 App：完全按参考图重做。三层记忆 + 头像轮播 + 分类 + 记忆管理 / 手动总结 / 设置。
// 每个角色（人设）拥有独立记忆；头像由用户上传，未上传显示「无」。
import { el, legacyIcon as icon, toast, escapeHtml } from '../ui.js?v=20261226163537';
import * as store from '../store.js?v=20261226163537';
import {
  CATEGORIES, CATEGORY_META, SUMMARY_SCOPES,
  getMemConfig, buildMemoryContext, promiseShort, summarizeChat, archiveDay, archiveMonth,
  cleanupSuggestions, exportMemory, importMemory, decayWeight, vectorStats,
} from '../memory-engine.js?v=20261226163537';
import { runSummary } from '../auto-summary.js?v=20261226163537';

export const id = 'memory';
export const name = '记忆';
export const iconName = 'memory';

const CAT_ICON = { 关系: 'heart', 关键: 'bolt', 剧情: 'hash', 生活: 'smile', 纪念日: 'star' };
const SRC_LABEL = { auto: '自动', manual: '手动', collect: '收藏' };
const fmtDay = (ts) => {
  const d = new Date(ts);
  return { day: String(d.getDate()).padStart(2, '0'), mon: ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'][d.getMonth()] };
};
const fmtShort = (ts) => new Date(ts).toLocaleString('zh-CN', { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' });

export async function render(root, ctx) {
  const bar = root.parentElement.querySelector('.appbar');
  root.classList.add('app-memory');
  // 窗口壳左上「回到桌面」也随本 App 用回旧线性图标（不改全局 router）
  bar.querySelector('[data-act="home"]').innerHTML = icon('home');

  let personas = await store.getAll('personas');
  let currentIdx = 0; // -1 表示"无角色"
  let activeCat = CATEGORIES[0];
  const cfg = await getMemConfig();

  // 向量记忆状态（供设置 / 管理面板展示）
  async function refreshVStat() {
    try { return await vectorStats(); }
    catch (_) { return { on: false, ready: false, total: 0, vectorized: 0 }; }
  }

  // ---------- 顶部工具栏 ----------
  function setBar(actions) {
    const box = bar.querySelector('.appbar__actions');
    box.innerHTML = '';
    actions.forEach(a => box.append(a));
  }
  const iconBtn = (name, title, onClick) => {
    const b = el('button', { class: 'icon-btn', title });
    b.innerHTML = icon(name);
    b.addEventListener('click', onClick);
    return b;
  };

  // 进入子页时更换标题与按钮
  function pushSub(title, build, opts = {}) {
    bar.querySelector('.appbar__title').textContent = title;
    setBar(opts.actions ? opts.actions() : [iconBtn('check', '保存', () => {})]);
    root.innerHTML = '';
    build(root);
  }
  function backToMain() {
    bar.querySelector('.appbar__title').textContent = name;
    main();
  }

  // ---------- 主界面 ----------
  async function main() {
    personas = (await store.getAll('personas')).sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0));
    if (currentIdx < -1) currentIdx = -1;
    if (personas.length && currentIdx < 0) currentIdx = 0;
    if (!personas.length) currentIdx = -1;
    const persona = personas[currentIdx] || null;
    const pid = persona ? persona.id : '';

    setBar([
      iconBtn('memory', '记忆体系', () => systemPanel(pid, persona)),
      iconBtn('search', '搜索记忆', () => searchPanel(pid, persona)),
      iconBtn('doc', '记忆管理 / 手动总结', () => manage(pid, persona)),
      iconBtn('plus', '记忆设置', () => settingsPanel(persona)),
    ]);

    let all = (await store.getByIndex('memories', 'personaId', pid));
    // 体系层核心记忆并入主列表（记忆 UI 主体不变，只是多一路数据源）
    all = await mergeSystemMemories(all, pid);
    const shown = all.filter(m => m.category === activeCat).sort((a, b) => b.createdAt - a.createdAt);
    const pinned = all.filter(m => m.pinned).length;
    const pending = all.filter(m => !m.confirmed).length;

    const app = el('div', { class: 'mem-app' });

    // 头像轮播
    const hero = el('div', { class: 'mc-hero' });
    const carousel = el('div', { class: 'mc-carousel' });
    const slides = [];
    const total = personas.length;
    if (!total) {
      const s = el('div', { class: 'mc-slide', style: '--x:0px;--s:1;--op:1;--z:1' });
      s.innerHTML = `<div class="mc-slide__ph">${icon('user')}无头像</div>`;
      slides.push(s); carousel.append(s);
    } else {
      personas.forEach((p, i) => {
        const s = el('div', { class: 'mc-slide' });
        const avatar = p.avatar ? `<img src="${escapeHtml(p.avatar)}" alt="">` : `<div class="mc-slide__ph">${icon('user')}无头像</div>`;
        s.innerHTML = avatar;
        s.style.cssText = slideStyle(i, currentIdx, total);
        s.addEventListener('click', () => {
          if (i !== currentIdx) { currentIdx = i; activeCat = CATEGORIES[0]; main(); }
        });
        slides.push(s); carousel.append(s);
      });
    }
    // 左右箭头
    if (total > 1) {
      const prev = el('button', { class: 'mc-carousel__nav mc-carousel__nav--prev' });
      prev.innerHTML = icon('back');
      prev.addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
      const next = el('button', { class: 'mc-carousel__nav mc-carousel__nav--next' });
      next.innerHTML = icon('chevron');
      next.addEventListener('click', (e) => { e.stopPropagation(); step(1); });
      carousel.append(prev, next);
    }
    // 手势滑动
    let sx = null;
    carousel.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    carousel.addEventListener('touchend', e => {
      if (sx == null || !total) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    hero.append(carousel);

    // memories 计数
    hero.append(el('div', { class: 'mc-count', text: `${all.length} memories` }));

    // 角色名 + 箭头
    const pLine = el('div', { class: `mc-persona ${!persona ? 'mc-no-persona' : ''}` });
    if (persona) {
      const pa = el('button', { class: 'mc-persona__arrow' }); pa.innerHTML = icon('back');
      pa.addEventListener('click', () => step(-1));
      const pn = el('button', { class: 'mc-persona__arrow' }); pn.innerHTML = icon('chevron');
      pn.addEventListener('click', () => step(1));
      pLine.append(pa, el('span', { class: 'mc-persona__name', text: persona.name }), pn);
    } else {
      pLine.append(el('span', { class: 'mc-persona__name', text: '无角色' }));
    }
    hero.append(pLine);

    // 分页点
    const dots = el('div', { class: 'mc-dots' });
    const dotCount = Math.max(1, total);
    for (let i = 0; i < dotCount; i++) dots.append(el('i', { class: i === currentIdx ? 'on' : '' }));
    hero.append(dots);
    app.append(hero);

    // 导入导出
    const io = el('div', { class: 'mc-io' });
    const ex = el('button', { html: icon('download') + ' 导出' });
    ex.addEventListener('click', () => doExport(persona));
    const im = el('button', { html: icon('upload') + ' 导入' });
    im.addEventListener('click', () => doImport(persona));
    io.append(ex, im);
    app.append(io);

    // 最近心声：直接读全 App 心声流（记忆 UI 主体不变，只多一条同语汇卡片）
    const th = await (window.pbExtras?.latestThought?.(pid) || Promise.resolve(null));
    if (th?.text) {
      const tcard = el('div', { class: 'mc-thought' });
      tcard.innerHTML = `<span class="mc-thought__k">最近心声</span><p>${escapeHtml(th.text)}</p><span class="mc-thought__src">${escapeHtml(th.app || '')}</span>`;
      app.append(tcard);
    }

    // 三栏统计
    const stats = el('div', { class: 'mc-stats' });
    [[all.length, 'TOTAL'], [pinned, 'PINNED'], [pending, 'PENDING']].forEach(([n, label]) => {
      const c = el('div', { class: 'mc-stats__cell' });
      c.append(el('div', { class: 'mc-stats__num', text: String(n) }), el('div', { class: 'mc-stats__label', text: label }));
      stats.append(c);
    });
    app.append(stats);

    // 分类 Tab
    const tabs = el('div', { class: 'mc-tabs' });
    CATEGORIES.forEach(cat => {
      const t = el('button', { class: `mc-tab ${cat === activeCat ? 'on' : ''}` });
      t.innerHTML = `${icon(CAT_ICON[cat])}<span>${cat}</span>`;
      t.addEventListener('click', () => { activeCat = cat; main(); });
      tabs.append(t);
    });
    app.append(tabs);

    // 记忆卡片列表
    if (!shown.length) {
      const empty = el('div', { class: 'mc-empty' });
      empty.innerHTML = `<div class="mc-empty__ico">${icon('memory')}</div>
        <div class="mc-empty__title">暂无记忆</div>
        <div class="mc-empty__sub">聊天中的重要内容会自动提取为记忆，<br>你也可以手动添加</div>`;
      app.append(empty);
    } else {
      shown.forEach(m => app.append(memCard(m, persona)));
    }

    root.innerHTML = '';
    root.append(app);

    function step(dir) {
      if (!personas.length) return;
      currentIdx = (currentIdx + dir + personas.length) % personas.length;
      activeCat = CATEGORIES[0];
      main();
    }
  }

  function slideStyle(i, cur, total) {
    let d = i - cur;
    if (d > total / 2) d -= total;
    if (d < -total / 2) d += total;
    const x = d * 172, s = d === 0 ? 1 : 0.8, op = Math.abs(d) > 1 ? 0 : (d === 0 ? 1 : 0.5), z = 10 - Math.abs(d);
    const blur = d === 0 ? 0 : 2;
    return `--x:${x}px;--s:${s};--op:${op};--z:${z};--blur:${blur}px`;
  }

  function memCard(m, persona) {
    const { day, mon } = fmtDay(m.createdAt);
    const card = el('div', { class: 'mc-card' });
    const acts = el('div', { class: 'mc-card__acts' });
    const edit = el('button', { title: '编辑' }); edit.innerHTML = icon('edit');
    edit.addEventListener('click', () => editMemory(m, persona));
    const del = el('button', { title: '删除' }); del.innerHTML = icon('trash');
    del.addEventListener('click', async () => {
      const ok = await ctx.confirm('删除这条记忆？', '删除后无法恢复。', { okText: '删除', danger: true });
      if (ok) {
        await store.del('memories', m.id); await store.del('memvec', m.id);
        if (m._sys) await store.del('coreMemories', m.id);
        toast('已删除'); main();
      }
    });
    acts.append(edit, del);
    card.innerHTML = `
      <div class="mc-card__date"><div class="mc-card__day">${day}</div><div class="mc-card__mon">${mon}</div></div>
      <div class="mc-card__divider"></div>
      <div class="mc-card__main">
        <div class="mc-card__text">${escapeHtml(m.content)}</div>
        <div class="mc-card__meta">
          <span class="mc-card__src">${SRC_LABEL[m.source] || '手动'} ${fmtShort(m.createdAt)}</span>
          ${m.promise ? `<span class="mc-tag${m.promise.done ? ' is-done' : ''}">${m.promise.done ? '约定·已兑现' : '约定' + (promiseShort(m) ? '·' + promiseShort(m) : '')}</span>` : ''}
          ${m.certain === false && !m.confirmed ? '<span class="mc-tag is-guess">推测</span>' : ''}
          ${m.pinned ? `<span class="mc-card__pin">${icon('pin')}</span>` : ''}
        </div>
      </div>`;
    card.append(acts);
    return card;
  }

  // ---------- 新增 / 编辑记忆 ----------
  function editMemory(item, persona) {
    const pid = persona ? persona.id : '';
    pushSub(item ? '编辑记忆' : '新增记忆', (box) => {
      const pane = el('div', {});
      pane.innerHTML = `
        <label class="field"><span class="field__label">分类</span>
          <div class="mseg" id="e-cat">${CATEGORIES.map(c => `<button data-c="${c}" class="${c === (item?.category||'剧情') ? 'on':''}">${c}</button>`).join('')}</div></label>
        <label class="field"><span class="field__label">内容</span>
          <textarea class="textarea" id="e-body" placeholder="记住：……" style="min-height:130px">${escapeHtml(item?.content||'')}</textarea></label>
        <label class="field"><span class="field__label">标记</span>
          <div class="mseg" id="e-flag">
            <button data-f="pin" class="${item?.pinned?'on':''}">固定</button>
            <button data-f="confirm" class="${item?.confirmed?'on':''}">已确认</button>
            <button data-f="collect" class="${item?.source==='collect'?'on':''}">收藏瞬间</button>
            <button data-f="guess" class="${item?.certain===false?'on':''}">只是推测</button>
          </div></label>
        <label class="field"><span class="field__label">约定</span>
          <div class="mseg" id="e-prom">
            <button data-p="on" class="${item?.promise?'on':''}">这是一个约定</button>
            <button data-p="done" class="${item?.promise?.done?'on':''}">已兑现</button>
          </div>
          <input class="input" id="e-due" type="date" value="${escapeHtml(item?.promise?.due||'')}" style="margin-top:8px">
        </label>`;
      pane.querySelector('#e-prom').addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.classList.toggle('on'); });
      box.append(pane);
      let cat = item?.category || '剧情';
      const flags = { pin: !!item?.pinned, confirm: !!item?.confirmed, collect: item?.source === 'collect' };
      pane.querySelector('#e-cat').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        cat = b.dataset.c;
        [...b.parentNode.children].forEach(x => x.classList.toggle('on', x === b));
      });
      pane.querySelector('#e-flag').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        flags[b.dataset.f] = !flags[b.dataset.f];
        b.classList.toggle('on', flags[b.dataset.f]);
      });
    }, {
      actions: () => [
        iconBtn('close', '取消', backToMain),
        iconBtn('check', '保存', async () => {
          const body = root.querySelector('#e-body')?.value.trim();
          if (!body) { toast('内容为空'); return; }
          const catOn = root.querySelector('#e-cat button.on');
          const flags = {};
          root.querySelectorAll('#e-flag button').forEach(b => flags[b.dataset.f] = b.classList.contains('on'));
          const saved = {
            id: item?.id || store.uid(), personaId: pid,
            category: catOn?.dataset.c || '剧情', content: body,
            source: flags.collect ? 'collect' : (item?.source || 'manual'),
            pinned: flags.pin, confirmed: flags.confirm,
            certain: !flags.guess,
            ...(root.querySelector('#e-prom [data-p="on"]')?.classList.contains('on')
              ? { promise: { ...(item?.promise || { who: '一起' }), due: root.querySelector('#e-due')?.value || '', done: !!root.querySelector('#e-prom [data-p="done"]')?.classList.contains('on') } } : {}),
            importance: item?.importance || 1, weight: 1,
            createdAt: item?.createdAt || Date.now(), updatedAt: Date.now(),
          };
          if (item?._sys) {
            const clean = { ...item }; delete clean._sys; delete clean._label;
            await store.put('coreMemories', { ...clean, category: saved.category, content: body,
              updatedAt: Date.now() });
          } else {
            await store.put('memories', saved);
            // 手动记忆同步进体系层核心记忆（去重由 buildCoreMemories 口径近似处理）
            await store.put('coreMemories', {
              id: 'core_' + saved.id, personaId: pid, category: saved.category, content: body,
              weight: saved.pinned ? 4 : (saved.importance || 1), source: saved.source || 'manual',
              createdAt: saved.createdAt, updatedAt: Date.now(),
            });
          }
          // 内容变更时刷新该条向量（异步，不阻塞保存）
          try {
            const { vectorizeItems } = await import('../memory-engine.js?v=20261226163537');
            const { getVecConfig, vecReady } = await import('../vector-api.js?v=20261226163537');
            const vc = await getVecConfig();
            if (vc.vecOn && vecReady(vc)) {
              if (item && item.content !== body) await store.del('memvec', saved.id);
              await vectorizeItems([saved]);
            }
          } catch (_) {}
          toast(item ? '已更新' : '已添加记忆');
          backToMain();
        }),
      ],
    });
  }

  // ---------- 体系层并入：核心记忆 → 记忆卡片（记忆 UI 主体不变） ----------
  async function mergeSystemMemories(list, pid) {
    try {
      const cores = (await store.getByIndex('coreMemories', 'personaId', pid)) || [];
      const seen = new Set(list.map(m => String(m.content).slice(0, 40)));
      const extra = cores.filter(c => !seen.has(String(c.content).slice(0, 40)))
        .filter(c => CATEGORIES.includes(c.category))
        .map(c => ({ ...c, _sys: true, _label: '体系',
          source: c.source === 'ai' || c.source === 'user' ? 'auto' : (c.source || 'auto'),
          pinned: (c.weight || 1) >= 4, confirmed: true }));
      return [...list, ...extra];
    } catch (_) { return list; }
  }

  // ---------- 记忆体系子页（沿用 msheet / mseg / mc-card 的记忆 UI） ----------
  async function systemPanel(pid, persona) {
    const M = window.pbSystem?.memory;
    const SYS_TABS = [['core', '核心'], ['digest', '摘要'], ['search', '检索'], ['scene', '场景'], ['sticky', '便签']];
    let tab = 'core', q = '';

    async function paint(box) {
      const cfg = M?.getCfg?.() || {};
      const cores = (await store.getByIndex('coreMemories', 'personaId', pid)) || [];
      const digests = (M ? await M.listDigests(pid) : []) || [];
      const scenes = (M ? await M.listScenes(pid) : []) || [];
      const stickies = (M ? await M.listStickies(pid) : []) || [];
      const injection = M ? await M.formatInjection(pid) : '';
      const hits = (tab === 'search' && q && M) ? await M.semanticSearch(pid, q) : [];

      const head = `
        <div class="msheet__head">MEMORY SYSTEM · 记忆体系</div>
        <div class="msheet__big"><strong>${cores.length}</strong><span>条核心记忆</span></div>
        <div class="msheet__desc">核心记忆构建 · 注入格式化 · 摘要 · 语义检索 · 场景记忆 · 便签墙</div>
        <div class="mc-stats">
          <div class="mc-stats__cell"><div class="mc-stats__num">${digests.length}</div><div class="mc-stats__label">摘要</div></div>
          <div class="mc-stats__cell"><div class="mc-stats__num">${scenes.length}</div><div class="mc-stats__label">场景</div></div>
          <div class="mc-stats__cell"><div class="mc-stats__num">${stickies.length}</div><div class="mc-stats__label">便签</div></div>
        </div>
        <div class="mseg" id="mc-sys-tabs">${SYS_TABS.map(([k,n]) => `<button data-t="${k}" class="${k===tab?'on':''}">${n}</button>`).join('')}</div>`;

      let body = '';
      const card = (t, meta, tag = '') => `<div class="mc-card"><div class="mc-card__main">
        <div class="mc-card__text">${escapeHtml(t)}</div>
        <div class="mc-card__meta"><span class="mc-card__src">${escapeHtml(meta)}</span>${tag?`<span class="mcy-tag">${escapeHtml(tag)}</span>`:''}</div>
      </div></div>`;
      if (tab === 'core') body = cores.length
        ? cores.sort((a,b)=>b.weight-a.weight).map(c => card(c.content, `${c.category} · 权重 ${c.weight} · ${fmtShort(c.createdAt)}`)).join('')
        : '<div class="mc-empty"><div class="mc-empty__title">还没有核心记忆</div><div class="mc-empty__sub">聊天与「自动总结一次对话」会自动构建</div></div>';
      else if (tab === 'digest') body = digests.length
        ? digests.sort((a,b)=>b.createdAt-a.createdAt).map(d => card(d.text, `${d.kind} · ${fmtShort(d.createdAt)}`)).join('')
        : '<div class="mc-empty"><div class="mc-empty__title">还没有摘要</div></div>';
      else if (tab === 'search') {
        body = `<div class="mcy-search"><input class="input" id="mcy-q" placeholder="搜一句，例：想你 生日" value="${escapeHtml(q)}"><button class="btn btn--soft" id="mcy-go">检索</button></div>` +
          (hits.length ? hits.map(h => card(h.content, `相似度 ${(h.score||0).toFixed(2)} · ${h.category||'核心'}`, '语义')).join('')
            : '<div class="mc-empty"><div class="mc-empty__title">输入关键词检索</div><div class="mc-empty__sub">配了向量接口走 Embedding，否则字符相似度</div></div>');
      }
      else if (tab === 'scene') body = scenes.length
        ? scenes.sort((a,b)=>b.createdAt-a.createdAt).map(x => card(x.text, `${x.scene} · ${fmtShort(x.createdAt)}`)).join('')
        : '<div class="mc-empty"><div class="mc-empty__title">还没有场景记忆</div></div>';
      else body = stickies.length
        ? stickies.sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)).map(x => card(x.text, `${x.pinned?'置顶 · ':''}${fmtShort(x.createdAt)}`, x.color==='default'?'':'便签')).join('')
        : '<div class="mc-empty"><div class="mc-empty__title">便签墙空着</div></div>';

      box.innerHTML = `<div class="msheet">${head}
        <div class="mcy-inject"><div class="msheet__head">INJECTION · 下一轮注入</div><pre>${escapeHtml(injection || '（暂无注入内容）')}</pre></div>
        <div class="msheet__desc" style="margin:14px 0 8px">注入上限 ${cfg.coreLimit||12} 条 · 半衰期 ${cfg.halfLifeDays||30} 天</div>
        <button class="btn btn--soft btn--block" id="mcy-auto">${icon('sparkle')} 自动总结一次对话</button>
        <div class="mcy-list">${body}</div></div>`;

      box.querySelectorAll('#mc-sys-tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; paint(box); }));
      box.querySelector('#mcy-go')?.addEventListener('click', () => { q = box.querySelector('#mcy-q')?.value.trim() || ''; paint(box); });
      box.querySelector('#mcy-auto')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = '正在总结…';
        try {
          const chats = (await store.getAll('chats')) || [];
          const c = chats.filter(x => !pid || x.personaId === pid).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0]
            || chats.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];
          const r = await runSummary(c?.id || '');
          toast(r.ok ? `已总结 ${r.count} 条（${r.source==='api'?'API':'本地降级'}）` : (r.reason || '没有可总结的对话'));
          paint(box);
        } finally { btn.disabled = false; btn.innerHTML = `${icon('sparkle')} 自动总结一次对话`; }
      });
    }

    pushSub('记忆体系', (box) => { paint(box); }, { actions: () => [iconBtn('back', '返回', backToMain)] });
  }

  // ---------- 搜索 ----------
  function searchPanel(pid, persona) {
    pushSub('搜索记忆', (box) => {
      const input = el('input', { class: 'input', placeholder: '输入关键词…' });
      const listBox = el('div', { style: 'margin-top:16px' });
      box.append(input, listBox);
      const render = async (q, semantic = false) => {
        let items = await mergeSystemMemories(await store.getByIndex('memories', 'personaId', pid), pid);
        if (q && semantic && window.pbSystem?.memory) {
          const hits = await window.pbSystem.memory.semanticSearch(pid, q);
          const ids = new Set(hits.map(h => h.content));
          items = items.filter(m => ids.has(m.content) || String(m.content).includes(q));
          items.sort((a, b) => (hits.findIndex(h => h.content === b.content) + 1) - (hits.findIndex(h => h.content === a.content) + 1));
        } else if (q) items = items.filter(m => String(m.content).includes(q));
        else items.sort((a,b)=>b.createdAt-a.createdAt);
        listBox.innerHTML = '';
        if (!items.length) { listBox.innerHTML = `<div class="mc-empty"><div class="mc-empty__title">${q ? '没有匹配的记忆' : '暂无记忆'}</div></div>`; return; }
        items.forEach(m => {
          const c = el('div', { class: 'mc-card' });
          const { day, mon } = fmtDay(m.createdAt);
          c.innerHTML = `<div class="mc-card__date"><div class="mc-card__day">${day}</div><div class="mc-card__mon">${mon}</div></div><div class="mc-card__divider"></div><div class="mc-card__main"><div class="mc-card__text">${escapeHtml(m.content)}</div><div class="mc-card__meta"><span class="mc-card__src">${m.category || '核心'}${m._sys ? ' · 体系' : ''}</span></div></div>`;
          listBox.append(c);
        });
      };
      const sem = el('button', { class: 'btn btn--ghost btn--block', html: icon('sparkle') + ' 语义检索（Embedding 优先）', style: 'margin-top:10px' });
      sem.addEventListener('click', () => render(input.value.trim(), true));
      box.append(sem);
      input.addEventListener('input', () => render(input.value.trim()));
      render('');
    }, { actions: () => [iconBtn('back', '返回', backToMain)] });
  }

  // ---------- 记忆管理（+ 旁的文档图标）：统计 + 手动总结入口 ----------
  async function manage(pid, persona) {
    const all = await mergeSystemMemories(await store.getByIndex('memories', 'personaId', pid), pid);
    const vstat = await refreshVStat();
    const confirmed = all.filter(m => m.confirmed).length;
    const pinned = all.filter(m => m.pinned).length;
    const pending = all.filter(m => !m.confirmed).length;
    const byCat = CATEGORIES.map(c => ({ c, n: all.filter(m => m.category === c).length }));
    const lastLog = (await store.getByIndex('memlogs', 'personaId', pid))
      .filter(l => l.type === 'day').sort((a,b)=>b.createdAt-a.createdAt)[0];

    pushSub('记忆管理', (box) => {
      const pane = el('div', { class: 'msheet' });
      pane.innerHTML = `
        <div class="msheet__head">MEMORIES</div>
        <div class="msheet__big"><strong>${all.length}</strong><span>条记忆</span></div>
        <div class="msheet__desc">${new Set(all.map(m=>m.category)).size} 个类别</div>
        <div class="mc-stats">
          <div class="mc-stats__cell"><div class="mc-stats__num">${confirmed}</div><div class="mc-stats__label">确认</div></div>
          <div class="mc-stats__cell"><div class="mc-stats__num">${pinned}</div><div class="mc-stats__label">固定</div></div>
          <div class="mc-stats__cell"><div class="mc-stats__num">${pending}</div><div class="mc-stats__label">待确认</div></div>
        </div>
        <div class="mm-list" id="mm-cats">
          ${byCat.map(x => `<div class="mm-row" data-c="${x.c}"><div class="mm-row__ico">${icon(CAT_ICON[x.c])}</div><div class="mm-row__name">${x.c}</div><div class="mm-row__count">${x.n}</div></div>`).join('')}
        </div>
        <div class="msheet__desc" style="margin-top:18px">上次总结 · ${lastLog ? fmtShort(lastLog.createdAt) : '从未'}</div>
        <div class="msheet__desc" style="margin-top:6px">向量记忆 · ${vstat.vectorized}/${vstat.total} 条已向量化（${vstat.on ? '语义检索开启' : '未开启'}）</div>
        <div class="mm-row" id="mm-sys"><div class="mm-row__ico">${icon('layers')}</div><div class="mm-row__name">记忆体系 · 核心 / 摘要 / 场景 / 便签</div><div class="mm-row__count">›</div></div>
        <button class="btn btn--soft btn--block" id="mm-manual">${icon('refreshx')} 手动总结当前对话</button>
        <button class="btn btn--ghost btn--block" id="mm-auto" style="margin-top:10px">${icon('sparkle')} 自动总结一次对话（API）</button>
        <button class="btn btn--ghost btn--block" id="mm-revec" style="margin-top:10px">${icon('sparkle')} 重建该角色记忆向量</button>
        <button class="btn btn--ghost btn--block" id="mm-clean" style="margin-top:10px">${icon('sparkle')} 定期整理建议</button>`;
      box.append(pane);
      pane.querySelectorAll('.mm-row').forEach(r => r.addEventListener('click', () => { activeCat = r.dataset.c; backToMain(); }));
      pane.querySelector('#mm-manual').addEventListener('click', () => manualSummary(pid, persona));
      pane.querySelector('#mm-sys')?.addEventListener('click', () => systemPanel(pid, persona));
      pane.querySelector('#mm-auto')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = '正在总结…';
        try {
          const chats = (await store.getAll('chats')) || [];
          const c = chats.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];
          const r = await runSummary(c?.id || '');
          toast(r.ok ? `已总结 ${r.count} 条（${r.source==='api'?'API':'本地降级'}）` : (r.reason || '没有可总结的对话'));
          manage(pid, persona);
        } finally { btn.disabled = false; btn.innerHTML = `${icon('sparkle')} 自动总结一次对话（API）`; }
      });
      pane.querySelector('#mm-clean').addEventListener('click', () => cleanupPanel(pid));
      pane.querySelector('#mm-revec').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const { rebuildVectors } = await import('../memory-engine.js?v=20261226163537');
        const { getVecConfig, vecReady } = await import('../vector-api.js?v=20261226163537');
        const vc = await getVecConfig();
        if (!vc.vecOn || !vecReady(vc)) { toast('请先在「设置 → 向量记忆接口」配置并启用'); return; }
        btn.disabled = true; btn.textContent = '重建中…';
        try {
          const n = await rebuildVectors(pid, (done, total) => { btn.textContent = `重建 ${done}/${total}…`; });
          toast(`已向量化 ${n} 条记忆`);
          manage(pid, persona);
        } catch (err) { toast('重建失败：' + err.message, 4000); }
        finally { btn.disabled = false; btn.textContent = '重建该角色记忆向量'; }
      });
    }, { actions: () => [iconBtn('back', '返回', backToMain)] });
  }

  // ---------- 手动总结面板 ----------
  function manualSummary(pid, persona) {
    const scopes = new Set(cfg.memScope);
    pushSub('手动总结', (box) => {
      const pane = el('div', { class: 'msheet' });
      pane.innerHTML = `
        <div class="row row--between" style="margin-bottom:8px">
          <span class="msheet__desc" style="margin:0">选择总结范围</span>
          <button class="badge" id="ms-all">全选 / 取消</button>
        </div>
        <div id="ms-scopes">
          ${SUMMARY_SCOPES.map(s => `<div class="mscope ${scopes.has(s.id)?'on':''}" data-s="${s.id}">
            <div class="mscope__check">${icon('check')}</div>
            <div><div class="mscope__title">${s.label}</div><div class="mscope__desc">${s.desc}</div></div>
          </div>`).join('')}
        </div>
        <div class="msheet__desc" style="margin-top:6px">关系状态变化会自动提取，无需单独勾选。</div>`;
      box.append(pane);
      pane.querySelectorAll('.mscope').forEach(elx => elx.addEventListener('click', () => {
        const id = elx.dataset.s;
        elx.classList.toggle('on');
        if (elx.classList.contains('on')) scopes.add(id); else scopes.delete(id);
      }));
      pane.querySelector('#ms-all').addEventListener('click', () => {
        const allOn = scopes.size === SUMMARY_SCOPES.length;
        scopes.clear();
        if (!allOn) SUMMARY_SCOPES.forEach(s => scopes.add(s.id));
        pane.querySelectorAll('.mscope').forEach(x => x.classList.toggle('on', !allOn));
      });
    }, {
      actions: () => [
        iconBtn('close', '取消', backToMain),
        iconBtn('check', '确定', async () => {
          toast('正在总结，请稍候…', 6000);
          try {
            // 汇总该角色的所有聊天消息
            const chats = await store.getAll('chats');
            const msgs = [];
            for (const ch of chats) {
              const rows = await store.getByIndex('messages', 'chatId', ch.id);
              rows.forEach(m => msgs.push({ role: m.role, content: m.content }));
            }
            const res = await summarizeChat(msgs, pid, [...scopes], 'manual');
            await store.kvSet('memScope', [...scopes]);
            // 同步体系层：核心记忆构建 + 摘要（失败不影响总结结果）
            try {
              const M = window.pbSystem?.memory;
              if (M) { await M.buildCoreMemories(pid, msgs); await M.writeDigest(pid, '手动总结', msgs.slice(-12)); }
            } catch (_) {}
            toast(`总结完成：新增 ${res.added} 条${res.skipped ? `，去重 ${res.skipped} 条` : ''}`);
            backToMain();
          } catch (e) { toast('总结失败：' + e.message, 4000); }
        }),
      ],
    });
  }

  // ---------- 记忆设置（+）：总结频率 / 记忆天数 / 自动提取 ----------
  function settingsPanel(persona) {
    pushSub('记忆设置', (box) => {
      const pane = el('div', { class: 'msheet' });
      pane.innerHTML = `
        <div class="msheet__head">FREQUENCY · 总结频率</div>
        <div class="msheet__big"><strong>${cfg.memFrequency}</strong><span>轮对话</span></div>
        <div class="msheet__desc">触发一次自动总结</div>
        <div class="mbars" id="set-bars">${[5,10,15,20,30].map(n => `<i class="${n<=cfg.memFrequency?'on':''}"></i>`).join('')}</div>
        <div class="mseg" id="set-freq">${[5,10,15,20,30].map(n => `<button class="${n===cfg.memFrequency?'on':''}" data-n="${n}">${n}<span style="font-size:9px;display:block;margin-top:-2px">轮</span></button>`).join('')}</div>
        <div class="mnote mnote--toggle" id="set-auto-row"><div class="mscope__check ${cfg.memAuto?'on':''}" id="set-auto" style="border-radius:8px">${icon('check')}</div><div><div class="mnote__title">自动提取</div><div class="mnote__desc">达到轮数后关键信息存入长期记忆</div></div></div>
        <div class="msheet__head" style="margin-top:26px">WINDOW · 记忆天数</div>
        <div class="msheet__big"><strong>${cfg.memDays==='all'?'∞':cfg.memDays}</strong><span>${cfg.memDays==='all'?'全部':'DAYS'}</span></div>
        <div class="msheet__desc">${cfg.memDays==='all'?'读取所有记忆':'读取最近 '+cfg.memDays+' 天内的角色记忆'}</div>
        <div class="mseg" id="set-days">${[7,15,30,60,'all'].map(n => `<button class="${n===cfg.memDays?'on':''}" data-n="${n}">${n==='all'?'全部':n}</button>`).join('')}</div>
        <div class="mnote"><div class="mnote__ico">${icon('clock')}</div><div><div class="mnote__title">记忆窗口</div><div class="mnote__desc">越长上下文越丰富，角色记忆更连贯</div></div></div>
        <div class="mnote"><div class="mnote__ico">${icon('pin')}</div><div><div class="mnote__title">永久保留</div><div class="mnote__desc">固定记忆与纪念日始终注入，不受限制</div></div></div>
        <div class="msheet__desc" style="margin-top:10px">选择「全部」会读取所有记忆，消耗更多 token。</div>
        <div class="msheet__head" style="margin-top:26px">VECTOR · 向量记忆</div>
        <div class="mnote" id="m-vec-note"><div class="mnote__ico">${icon('sparkle')}</div><div><div class="mnote__title">读取中…</div><div class="mnote__desc">向量记忆接口状态</div></div></div>`;
      box.append(pane);
      // 异步填充向量状态 + 点击跳到设置里的向量接口页
      refreshVStat().then(vs => {
        const note = pane.querySelector('#m-vec-note');
        if (!note) return;
        note.innerHTML = `<div class="mnote__ico">${icon('sparkle')}</div><div><div class="mnote__title">${vs.on ? '语义检索已开启' : (vs.ready ? '接口已就绪 · 未开启' : '未配置接口')}</div><div class="mnote__desc">${vs.vectorized}/${vs.total} 条记忆已向量化 · 在「设置 → 向量记忆接口」配置（单开）</div></div>`;
        note.style.cursor = 'pointer';
        note.addEventListener('click', () => ctx.openApp('settings'));
      });

      const cur = { freq: cfg.memFrequency, days: cfg.memDays, auto: !!cfg.memAuto };
      pane.querySelector('#set-freq').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        cur.freq = Number(b.dataset.n);
        [...b.parentNode.children].forEach(x => x.classList.toggle('on', x === b));
        pane.querySelectorAll('#set-bars i').forEach((x,i) => x.classList.toggle('on', [5,10,15,20,30][i] <= cur.freq));
      });
      pane.querySelector('#set-days').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        cur.days = b.dataset.n === 'all' ? 'all' : Number(b.dataset.n);
        [...b.parentNode.children].forEach(x => x.classList.toggle('on', x === b));
      });
      const toggleAuto = () => {
        cur.auto = !cur.auto;
        pane.querySelector('#set-auto').classList.toggle('on', cur.auto);
      };
      pane.querySelector('#set-auto-row').addEventListener('click', toggleAuto);
      pane._cur = cur;
    }, {
      actions: () => [
        iconBtn('back', '返回', backToMain),
        iconBtn('check', '保存', async () => {
          const c = root.querySelector('.msheet')._cur;
          await store.kvSet('memFrequency', c.freq);
          await store.kvSet('memDays', c.days);
          await store.kvSet('memAuto', c.auto);
          Object.assign(cfg, { memFrequency: c.freq, memDays: c.days, memAuto: c.auto });
          toast('记忆设置已保存');
          backToMain();
        }),
      ],
    });
  }

  // ---------- 定期整理 ----------
  async function cleanupPanel(pid) {
    const { stale, dupGroups } = await cleanupSuggestions(pid);
    pushSub('定期整理', (box) => {
      const pane = el('div', { class: 'msheet' });
      const dupCount = dupGroups.reduce((n,g)=>n+g.length-1, 0);
      pane.innerHTML = `
        <div class="msheet__head">CLEANUP</div>
        <div class="msheet__big"><strong>${stale.length + dupCount}</strong><span>条建议</span></div>
        <div class="msheet__desc">系统按时间加权衰减与内容相似度给出的整理建议。</div>
        ${stale.length ? `<div class="msheet__head">较旧、权重较低的记忆（${stale.length}）</div>${stale.map(m=>`<div class="mc-card"><div class="mc-card__main"><div class="mc-card__text">${escapeHtml(m.content)}</div><div class="mc-card__meta"><span class="mc-card__src">权重 ${decayWeight(m.createdAt).toFixed(2)}</span></div></div></div>`).join('')}` : ''}
        ${dupGroups.length ? `<div class="msheet__head" style="margin-top:16px">可能重复（${dupGroups.length} 组）</div>${dupGroups.map(g=>`<div class="mc-card"><div class="mc-card__main"><div class="mc-card__text">${escapeHtml(g[0].content)}</div><div class="mc-card__meta"><span class="mc-card__src">${g.length} 条相似</span></div></div></div>`).join('')}` : ''}
        ${(!stale.length && !dupGroups.length) ? `<div class="mc-empty"><div class="mc-empty__title">很整齐，无需整理</div></div>` : ''}`;
      box.append(pane);
    }, { actions: () => [iconBtn('back', '返回', () => manage(pid, personas.find(p=>p.id===pid)))] });
  }

  // ---------- 导入 / 导出 ----------
  async function doExport(persona) {
    try {
      const payload = await exportMemory(persona ? persona.id : '');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: `记忆-${persona?.name||'全部'}-${Date.now()}.json` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('记忆已导出');
    } catch (e) { toast('导出失败：' + e.message); }
  }
  function doImport(persona) {
    const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; if (!f) return;
      try {
        const payload = JSON.parse(await f.text());
        const n = await importMemory(payload, { personaId: persona ? persona.id : '' });
        toast(`已导入 ${n} 条记忆`);
        input.remove(); main();
      } catch (e) { toast('导入失败：' + e.message, 3500); input.remove(); }
    });
    input.click();
  }

  await main();
}

// 供外部调用：把记忆注入聊天上下文
export { buildMemoryContext };
