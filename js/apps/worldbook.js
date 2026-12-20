// 世界书 App（iOS 韩系极简 / 三级视图）：列表 → 详情 → 条目编辑。
// 两级数据：世界书 { name, enabled, personaIds, entries[] }，条目含触发策略/位置/深度/顺序/概率/递归。
// 注入逻辑在 ../worldbook-engine.js，本文件只做管理与展示。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261220175500';
import * as store from '../store.js?v=20261220175500';
import {
  getAllBooks, newBook, newEntry, parseKeywords, migrateIfNeeded, parseInjectKeys,
} from '../worldbook-engine.js?v=20261220175500';

export const id = 'world';
export const name = '世界书';
export const iconName = 'memory';

const STORE_NAME = () => 'worldbooks';

// 字段说明气泡文案（ⓘ 点击弹出）
const TIPS = {
  title: '这个名字只是给你看的，不会发给 AI。',
  keywords: '聊天里出现这个词，这条才会被激活。多个关键词用逗号分隔，比如：爱,喜欢,心动',
  content: '这里写的内容会在关键词命中时注入给 AI，告诉它「应该知道什么」。',
  trigger: '蓝灯（始终激活）=每轮都发给 AI，适合核心规则；绿灯（关键词触发）=聊天提到关键词才发，适合补充知识。',
  position: '角色设定前=AI 先看到这条再看角色人设（适合世界观、三观）；角色设定后=AI 先看人设再看这条（适合行为规矩、格式要求）。',
  depth: '0=贴在最新消息前面，AI 每轮必看；1=上一轮前面；数字越大越远。硬规矩放 0-1，文风放 4+。',
  order: '同一个位置的多个条目，数字小的排前面。',
  probability: '100%=每次命中必触发；50%=随机一半概率触发（适合让 AI 行为不完全固定）。',
  recursive: '开启后，这条正文里如果包含其他条目的关键词，也会连带触发那条。',
};

export async function render(root, ctx) {
  await migrateIfNeeded();
  const bar = root.parentElement.querySelector('.appbar');
  const titleEl = bar.querySelector('.appbar__title');
  const actionsEl = bar.querySelector('.appbar__actions');
  const homeEl = bar.querySelector('.appbar__home');
  root.classList.add('app-world');
  homeEl.style.display = '';

  // 顶栏：列表页显示小房子 + 右上新增；子页改用返回
  function barList() {
    bar.style.display = '';
    homeEl.style.display = '';
    root.classList.remove('app-flat');
    titleEl.textContent = name;
    actionsEl.innerHTML = '';
    actionsEl.append(makeAdd(() => createBook()));
  }
  function barSub(label) {
    bar.style.display = '';
    homeEl.style.display = 'none';
    root.classList.remove('app-flat');
    titleEl.textContent = label;
    actionsEl.innerHTML = '';
    const back = el('button', { class: 'icon-btn', title: '返回' });
    back.innerHTML = icon('back');
    back.addEventListener('click', () => list());
    actionsEl.prepend(back);
  }
  // 详情页 = 自带顶栏的逻辑控制台：整条 appbar 让位，铺平到顶部，唯一返回键在页面内
  function barFlat() {
    bar.style.display = 'none';
    root.classList.add('app-flat');
  }
  function makeAdd(onClick) {
    const b = el('button', { class: 'icon-btn', title: '新增' });
    b.innerHTML = icon('plus');
    b.addEventListener('click', onClick);
    return b;
  }

  // ---------- ⓘ 提示气泡（整页共用，挂到 window 根避免被裁切） ----------
  let tipEl = null;
  function closeTip() { if (tipEl) { tipEl.remove(); tipEl = null; } }
  function showTip(anchor, key) {
    closeTip();
    const tip = el('div', { class: 'wb-tip' });
    tip.innerHTML = `<div class="wb-tip__card">${escapeHtml(TIPS[key] || '')}</div><span class="wb-tip__arrow"></span>`;
    root.parentElement.append(tip);
    const a = anchor.getBoundingClientRect();
    const w = root.parentElement.getBoundingClientRect();
    const cardW = 260;
    let left = a.left - w.left + a.width / 2 - cardW / 2;
    left = Math.max(10, Math.min(left, w.width - cardW - 10));
    tip.style.left = left + 'px';
    tip.style.top = (a.bottom - w.top + 8) + 'px';
    tip.querySelector('.wb-tip__arrow').style.left = Math.max(14, Math.min(cardW - 14, a.left - w.left + a.width / 2 - left)) + 'px';
    tipEl = tip;
    const off = (e) => { if (!tip.contains(e.target)) { closeTip(); document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  }
  const infoIcon = (key) => {
    const b = el('span', { class: 'wb-info', title: '说明' });
    b.innerHTML = icon('info');
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); showTip(b, key); });
    return b;
  };

  // iOS 风格 toggle
  function toggle(on, onChange) {
    const sw = el('span', { class: `wb-switch ${on ? 'is-on' : ''}` });
    sw.innerHTML = '<i></i>';
    sw.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !sw.classList.contains('is-on');
      sw.classList.toggle('is-on', next);
      onChange(next);
    });
    return sw;
  }

  // ---------- 列表页（逻辑控制台风格，与详情页同套视觉）----------
  async function list() {
    closeTip();
    barFlat(); // 铺平：自带顶栏、单一 home 退出键
    const books = await getAllBooks();
    root.innerHTML = '';
    const wrap = el('div', { class: 'wcl-root' });

    // ===== 顶栏：home（唯一退出键）+ WORLDBOOKS 等宽大字 + 新建 =====
    const nav = el('div', { class: 'wcl-nav' });
    nav.innerHTML = `
      <button class="wcl-nav__home" data-act="home" title="回桌面">${icon('home')}</button>
      <span class="wcl-nav__title">WORLDBOOKS</span>
      <button class="wcl-nav__add" data-act="add" title="新建世界书">${icon('plus')}</button>`;
    nav.querySelector('[data-act="home"]').addEventListener('click', () => ctx.goHome());
    nav.querySelector('[data-act="add"]').addEventListener('click', () => createBook());
    wrap.append(nav);

    // ===== 概览 Bento：BOOKS / ENABLED / ENTRIES =====
    const totalEntries = books.reduce((n, b) => n + (b.entries || []).length, 0);
    const enabledCount = books.filter(b => b.enabled !== false).length;
    const stat = el('div', { class: 'wcl-stat' });
    stat.innerHTML = `
      <div class="wbc-bento__box wbc-bento__box--black"><span class="wbc-bento__label">BOOKS</span><span class="wbc-bento__value">${books.length}</span></div>
      <div class="wbc-bento__box"><span class="wbc-bento__label">ENABLED</span><span class="wbc-bento__value">${enabledCount}</span></div>
      <div class="wbc-bento__box"><span class="wbc-bento__label">ENTRIES</span><span class="wbc-bento__value">${totalEntries}</span></div>`;
    wrap.append(stat);

    // ===== 书籍列表卡片 =====
    if (!books.length) {
      const empty = el('div', { class: 'wcl-empty' });
      empty.innerHTML = `<div class="wcl-empty__ico">${icon('memory')}</div><div class="wcl-empty__t">NO WORLDBOOKS</div><div class="wcl-empty__s">点右上 ＋ 新建一本，把 AI 该知道的设定写进去</div>`;
      wrap.append(empty);
    } else {
      books.forEach(b => {
        const entries = b.entries || [];
        const alwaysOn = entries.filter(e => e.trigger === 'blue').length;
        const triggered = entries.filter(e => e.trigger !== 'blue').length;
        const shortId = String(b.id || '').slice(0, 8);
        const row = el('div', { class: 'wcl-book' + (b.enabled === false ? ' is-off' : '') });
        row.innerHTML = `
          <div class="wcl-book__del" data-act="del">${icon('trash')}</div>
          <div class="wcl-book__front" data-act="front">
            <div class="wcl-book__top">
              <span class="wcl-book__name">${escapeHtml(b.name || '未命名世界书')}</span>
              <span class="wcl-book__badge ${b.enabled === false ? 'is-off' : ''}">${b.enabled === false ? 'OFF' : 'ON'}</span>
            </div>
            <div class="wcl-book__id">ID: ${escapeHtml(shortId)}</div>
            <div class="wcl-book__meta">
              <span class="wbc-meta__tag">ENTRIES ${entries.length}</span>
              <span class="wbc-meta__tag">ALWAYS ${alwaysOn}</span>
              <span class="wbc-meta__tag">TRIGGER ${triggered}</span>
            </div>
            <span class="wcl-book__arrow">${icon('chevron')}</span>
          </div>`;
        const front = row.querySelector('[data-act="front"]');
        bindSwipe(row, front);
        row.querySelector('[data-act="del"]').addEventListener('click', async (e) => {
          e.stopPropagation();
          const ok = await ctx.confirm('删除这本世界书？', '里面的所有条目都会一起删除。', { okText: '删除', danger: true });
          if (ok) { await store.del(STORE_NAME(), b.id); toast('已删除'); list(); }
        });
        front.addEventListener('click', () => {
          if (front.dataset.swiped) return;
          if (front.classList.contains('is-open')) { front.classList.remove('is-open'); return; }
          detail(b.id);
        });
        wrap.append(row);
      });
    }

    // ===== 底部图例 =====
    const foot = el('div', { class: 'wcl-legend' });
    foot.innerHTML = `<span><i class="wb-dot wb-dot--blue"></i> ALWAYS ON · 常驻</span><span><i class="wb-dot wb-dot--green"></i> TRIGGERED · 命中</span>`;
    wrap.append(foot);

    root.append(wrap);
  }

  // 左滑显示删除：pointer 手势
  function bindSwipe(row, front) {
    let sx = 0, sy = 0, dragging = false, moved = false, base = 0;
    front.addEventListener('pointerdown', (e) => {
      sx = e.clientX; sy = e.clientY; dragging = true; moved = false;
      base = front.classList.contains('is-open') ? -84 : 0;
    });
    front.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) moved = true;
      if (moved) {
        const target = Math.max(-84, Math.min(0, base + dx));
        front.style.transition = 'none';
        front.style.transform = `translateX(${target}px)`;
      }
    });
    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      front.style.transition = '';
      front.style.transform = '';
      if (moved) {
        const dx = (e.clientX ?? sx) - sx;
        const open = base === 0 ? (dx < -40) : (dx < 40);
        front.classList.toggle('is-open', open);
        front.dataset.swiped = '1';
        setTimeout(() => { delete front.dataset.swiped; }, 260);
      }
    };
    front.addEventListener('pointerup', end);
    front.addEventListener('pointercancel', end);
  }

  // ---------- 详情页（车票票根版，按新设计稿重做；数据/功能沿用原逻辑）----------
  async function detail(bookId) {
    closeTip();
    barFlat();
    const books = await getAllBooks();
    const book = books.find(b => b.id === bookId);
    if (!book) { toast('世界书不存在'); return list(); }
    root.innerHTML = '';
    const wrap = el('div', { class: 'wbt-root' });
    const app = el('div', { class: 'app' });

    const entries = book.entries || [];
    const alwaysOn = entries.filter(e => e.trigger === 'blue').length;
    const triggered = entries.length - alwaysOn;
    const shortId = String(book.id || '').slice(0, 8);
    const updated = book.updatedAt
      ? new Date(book.updatedAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' }).replace('/', '.')
      : '--.--';

    // ===== 顶栏：返回 + WORLDBOOK + 总开关 =====
    const top = el('div', { class: 'top' });
    top.innerHTML = `
      <button class="wbt-back" data-act="back" title="返回">${icon('back')}</button>
      <div class="top-title-wrap">
        <div class="top-title">WORLDBOOK</div>
        <div class="top-sub">两级结构 · worldbooks → entries[]</div>
      </div>
      <div class="switch ${book.enabled === false ? 'off' : ''}"></div>`;
    top.querySelector('[data-act="back"]').addEventListener('click', () => list());
    const mainSw = top.querySelector('.switch');
    const badge = () => app.querySelector('.badge-live');
    mainSw.addEventListener('click', async (e) => {
      e.stopPropagation();
      const on = !mainSw.classList.contains('off');
      mainSw.classList.toggle('off', on);   // 当前 on → 变 off
      await store.put(STORE_NAME(), { ...book, enabled: !on, updatedAt: Date.now() });
      book.enabled = !on;
      badge().textContent = on ? 'DISABLED' : 'ENABLED';
      toast(on ? '已关闭' : '已启用');
    });
    app.append(top);

    // ===== 主信息卡：书名 / ID / 统计 / 绑定角色 =====
    const info = el('div', { class: 'book-card' });
    info.innerHTML = `
      <div class="book-head">
        <div>
          <div class="book-name" data-act="rename" title="点击重命名">${escapeHtml(book.name || '未命名世界书')}</div>
          <div class="book-meta">ID: ${escapeHtml(shortId)} · 更新于 ${escapeHtml(updated)}</div>
        </div>
        <span class="badge-live">${book.enabled === false ? 'DISABLED' : 'ENABLED'}</span>
      </div>
      <div class="stats">
        <div class="stat dark"><div class="stat-k">ENTRIES</div><div class="stat-v">${entries.length}</div></div>
        <div class="stat"><div class="stat-k">BLUE 蓝灯</div><div class="stat-v">${alwaysOn}</div></div>
        <div class="stat"><div class="stat-k">GREEN 绿灯</div><div class="stat-v">${triggered}</div></div>
      </div>
      <div class="persona-field">
        <div class="label-mini">BD · BOUND PERSONA IDS</div>
        <div class="persona-row" data-act="chips"></div>
      </div>`;
    info.querySelector('[data-act="rename"]').addEventListener('click', async () => {
      const val = await promptText('重命名世界书', '输入名称', book.name || '');
      const next = (val == null ? null : String(val).trim());
      if (next) { await store.put(STORE_NAME(), { ...book, name: next, updatedAt: Date.now() }); detail(bookId); }
    });
    const ps = await store.getAll('personas');
    const chips = info.querySelector('[data-act="chips"]');
    const bind = Array.isArray(book.personaIds) ? book.personaIds : [];
    // 「全部通用」= 不绑定任何角色（personaIds 为空即对全部角色生效）
    const gChip = el('span', { class: `chip ${bind.length === 0 ? 'on' : ''}`, text: '全局通用（空数组）' });
    gChip.addEventListener('click', async () => {
      await store.put(STORE_NAME(), { ...book, personaIds: [], updatedAt: Date.now() });
      detail(bookId);
    });
    chips.append(gChip);
    ps.forEach(p => {
      const c = el('span', { class: `chip ${bind.includes(p.id) ? 'on' : ''}`, text: p.name || '未命名' });
      c.addEventListener('click', async () => {
        const cur = new Set(Array.isArray(book.personaIds) ? book.personaIds : []);
        if (cur.has(p.id)) cur.delete(p.id); else cur.add(p.id);
        await store.put(STORE_NAME(), { ...book, personaIds: [...cur], updatedAt: Date.now() });
        detail(bookId);
      });
      chips.append(c);
    });
    app.append(info);

    // ===== 五段注入顺序 + 识别正文 KEY（原功能移到等宽小字位）=====
    const rail = el('div', { class: 'rail-card' });
    rail.innerHTML = `
      <div class="rail-title"><h3>五段精确注入顺序</h3><button class="wbt-keybtn" type="button" data-act="autokey">识别正文 KEY</button></div>
      <div class="rail">
        <span class="node">1 预设</span><span class="node-hint">→</span>
        <span class="node wb">2 世界书 before</span><span class="node-hint">→</span>
        <span class="node">3 人设六区</span><span class="node-hint">→</span>
        <span class="node wb">4 世界书 after</span><span class="node-hint">→</span>
        <span class="node">5 User/记忆</span>
      </div>`;
    rail.querySelector('[data-act="autokey"]').addEventListener('click', async () => {
      if (!entries.length) { toast('还没有条目'); return; }
      const ok = await ctx.confirm('识别所有条目的正文 KEY？',
        '逐条读取正文里写的 depth / position / probability / order / key，自动填入对应参数。没写 KEY 的条目保持不变。',
        { okText: '开始识别' });
      if (!ok) return;
      let changed = 0;
      const merged = (book.entries || []).map(e => {
        const got = parseInjectKeys(e.content || '');
        if (!Object.keys(got).length) return e;
        changed++;
        return { ...e, ...got };
      });
      if (!changed) { toast('没有条目正文里写了 KEY'); return; }
      await store.put(STORE_NAME(), { ...book, entries: merged, updatedAt: Date.now() });
      toast(`已识别 ${changed} 条`);
      detail(bookId);
    });
    app.append(rail);

    // ===== 筛选条 =====
    const FILTERS = [['all', '全部'], ['blue', '蓝灯常驻'], ['green', '绿灯触发'], ['before', 'BEFORE'], ['after', 'AFTER']];
    let curFilter = 'all';
    const filters = el('div', { class: 'filters' });
    FILTERS.forEach(([v, label]) => {
      const f = el('div', { class: `filter ${v === 'all' ? 'active' : ''}` });
      f.dataset.v = v;
      f.textContent = v === 'all' ? `全部 ${entries.length}` : label;
      f.addEventListener('click', () => {
        filters.querySelectorAll('.filter').forEach(x => x.classList.remove('active'));
        f.classList.add('active');
        curFilter = v;
        renderEntries();
      });
      filters.append(f);
    });
    app.append(filters);

    // ===== 条目计数 + 全部收展 =====
    const ebar = el('div', { class: 'entries-bar' });
    ebar.innerHTML = `<span class="entries-bar-left" data-act="count"></span>
      <button class="toggle-all-btn" type="button" data-act="all"><span>全部展开</span>
      <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg></button>`;
    const allBtn = ebar.querySelector('[data-act="all"]');
    allBtn.addEventListener('click', () => {
      const es = [...listEl.querySelectorAll('.entry')];
      const allOpen = es.length > 0 && es.every(e => e.classList.contains('open'));
      es.forEach(e => e.classList.toggle('open', !allOpen));
      updateAllBtn();
    });
    app.append(ebar);

    const listEl = el('div', { class: 'wbt-list' });
    app.append(listEl);

    // ===== 底部新增条目 =====
    const fab = el('button', { class: 'add-entry-fab', type: 'button' });
    fab.innerHTML = `<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>新增条目`;
    fab.addEventListener('click', () => editor(bookId, null));
    wrap.append(app, fab);
    root.append(wrap);

    // 单条目字段写回（不重渲染，保住展开/滚动状态）
    async function patchEntry(entId, patch) {
      const cur = await getAllBooks();
      const b2 = cur.find(b => b.id === bookId);
      if (!b2) return;
      const es = (b2.entries || []).map(e => e.id === entId ? { ...e, ...patch } : e);
      await store.put(STORE_NAME(), { ...b2, entries: es, updatedAt: Date.now() });
      const i = (book.entries || []).findIndex(e => e.id === entId);
      if (i >= 0) book.entries[i] = { ...book.entries[i], ...patch };
    }
    function updateAllBtn() {
      const es = [...listEl.querySelectorAll('.entry')];
      const allOpen = es.length > 0 && es.every(e => e.classList.contains('open'));
      allBtn.classList.toggle('all-open', allOpen);
      allBtn.querySelector('span').textContent = allOpen ? '全部收起' : '全部展开';
    }
    function updateCounts() {
      const n = listEl.querySelectorAll('.entry').length;
      ebar.querySelector('[data-act="count"]').textContent = `ENTRIES · ${n} / ${entries.length}`;
    }

    // ===== 票根条目渲染（默认全部收起：正文不全展开，可逐张收展）=====
    function renderEntries() {
      listEl.innerHTML = '';
      const sorted = [...entries].sort((a, b) => (a.position === b.position ? (Number(a.order) || 0) - (Number(b.order) || 0) : (a.position === 'before' ? -1 : 1)));
      const shown = sorted.filter(e => {
        if (curFilter === 'blue') return e.trigger === 'blue';
        if (curFilter === 'green') return e.trigger !== 'blue';
        if (curFilter === 'before') return e.position !== 'after';
        if (curFilter === 'after') return e.position === 'after';
        return true;
      });
      if (!shown.length) {
        listEl.append(el('div', { class: 'wbt-empty', text: '这个筛选下没有条目' }));
      }
      shown.forEach((ent, idx) => {
        const before = ent.position !== 'after';
        const prob = Math.max(0, Math.min(100, Number(ent.probability ?? 100)));
        const kws = ent.keywords || [];
        const blue = ent.trigger === 'blue';
        const no = String(idx + 1).padStart(3, '0');
        const card = el('div', { class: 'entry' });
        card.dataset.entId = ent.id;
        card.innerHTML = `
          <div class="ticket-top" data-act="fold">
            <div class="ticket-left">
              <span class="lamp ${blue ? 'blue' : 'green'}"><i class="dot"></i>${blue ? '蓝灯 · 常驻' : '绿灯 · 关键词'}</span>
              <span class="ticket-no">NO.${no}</span>
            </div>
            <div class="ticket-right">
              <div class="ticket-meta"><b>${before ? 'BEFORE' : 'AFTER'}</b><b>D${Number(ent.depth) || 0}</b><b>O${Number(ent.order) || 0}</b></div>
              <div class="chevron"><svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg></div>
            </div>
          </div>
          <div class="entry-summary" data-act="fold">
            <div class="summary-title">${escapeHtml(ent.title || '未命名条目')}</div>
            <div class="summary-sub">${prob}% · ${blue ? '常驻' : (kws.length ? kws.length + ' 关键词' : '未设置')}</div>
          </div>
          <div class="entry-body">
            <div class="entry-title-row">
              <div class="entry-title" data-act="edit">${escapeHtml(ent.title || '未命名条目')}</div>
              <button class="star-btn ${ent.star ? 'on' : ''}" type="button" data-act="star" title="标星">
                <svg viewBox="0 0 24 24"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/></svg>
              </button>
            </div>
            <div class="kw-wrap">${kws.map(k => `<span class="kw">${escapeHtml(k)}</span>`).join('')}<span class="kw-add" data-act="addkw">+ 关键词</span></div>
            <div class="logic">
              <div class="prob">
                <div class="prob-head"><span>PROBABILITY${blue ? ' · 固定 100%' : ' · 掷骰子'}</span><span>${prob}%</span></div>
                <div class="track"><div class="fill" style="width:${prob}%"></div><div class="thumb" style="left:${prob}%"></div></div>
              </div>
              <div class="rec-wrap"><span class="rec-label">RECURSIVE</span><div class="mini-switch ${ent.recursive ? '' : 'off'}" data-act="rec"></div></div>
            </div>
            <div class="content-box" contenteditable="true" data-placeholder="填写词条正文...">${escapeHtml(ent.content || '')}</div>
            <div class="entry-foot">
              <span>〔标题〕 / 正文 · INJECT ${before ? 'BEFORE' : 'AFTER'}</span>
              <div class="barcode">${'<i></i>'.repeat(10)}</div>
            </div>
          </div>`;
        card.querySelectorAll('[data-act="fold"]').forEach(n => n.addEventListener('click', () => {
          card.classList.toggle('open'); updateAllBtn();
        }));
        card.querySelector('[data-act="star"]').addEventListener('click', (e) => {
          e.stopPropagation();
          const b = e.currentTarget;
          const on = !b.classList.contains('on');
          b.classList.toggle('on', on);
          patchEntry(ent.id, { star: on });
        });
        card.querySelector('[data-act="rec"]').addEventListener('click', (e) => {
          e.stopPropagation();
          const sw = e.currentTarget;
          const on = sw.classList.contains('off'); // 当前 off → 打开
          sw.classList.toggle('off', !on);
          patchEntry(ent.id, { recursive: on });
        });
        card.querySelector('[data-act="edit"]').addEventListener('click', (e) => {
          e.stopPropagation(); editor(bookId, ent.id);
        });
        card.querySelector('[data-act="addkw"]').addEventListener('click', (e) => {
          e.stopPropagation(); editor(bookId, ent.id);
        });
        const box = card.querySelector('.content-box');
        box.addEventListener('click', (e) => e.stopPropagation());
        box.addEventListener('blur', () => {
          const val = box.innerText.trim();
          if (val === (ent.content || '')) return;
          ent.content = val;
          patchEntry(ent.id, { content: val });
          toast('正文已保存');
        });
        listEl.append(card);
      });
      updateCounts();
      updateAllBtn();
    }
    renderEntries();
  }

  // ---------- 条目编辑页（逻辑控制台风格，功能不变）----------
  async function editor(bookId, entryId) {
    closeTip();
    barFlat(); // 铺平：自带顶栏、单一返回键
    const books = await getAllBooks();
    const book = books.find(b => b.id === bookId);
    if (!book) return list();
    const ent = (book.entries || []).find(e => e.id === entryId) || newEntry();
    const isNew = !entryId;
    root.innerHTML = '';
    const wrap = el('div', { class: 'wce-root' });

    // ===== 顶栏：单一返回键 + ENTRY 等宽标题 =====
    const nav = el('div', { class: 'wce-nav' });
    nav.innerHTML = `
      <button class="wce-nav__back" data-act="back" title="返回">${icon('back')}</button>
      <span class="wce-nav__title">${isNew ? 'NEW ENTRY' : 'EDIT ENTRY'}</span>
      <span class="wce-nav__sp"></span>`;
    nav.querySelector('[data-act="back"]').addEventListener('click', () => detail(bookId));
    wrap.append(nav);

    // 通用字段构造（等宽技术标签 + 中文名）
    const field = (label, en, key, control) => {
      const f = el('div', { class: 'wce-field' });
      const lab = el('div', { class: 'wce-field__label' });
      lab.innerHTML = `<span class="wce-field__en">${escapeHtml(en)}</span><span class="wce-field__cn">${escapeHtml(label)}</span>`;
      lab.append(infoIcon(key));
      f.append(lab, control);
      return f;
    };
    const input = (id, val, ph, type = 'text') => {
      const n = el('input', { class: 'wb-input', id });
      n.type = type; n.value = val ?? ''; n.placeholder = ph || '';
      return n;
    };
    const textarea = (id, val, ph) => {
      const n = el('textarea', { class: 'wb-input wb-textarea', id });
      n.value = val ?? ''; n.placeholder = ph || '';
      return n;
    };

    // ===== 卡片 1：IDENTITY 身份与内容 =====
    const cardId = el('div', { class: 'wce-card' });
    cardId.append(el('div', { class: 'wce-card__title', text: 'IDENTITY / 身份设定' }));
    cardId.append(field('标题', 'TITLE', 'title', input('wb-title', ent.title, '随便取个名字，AI 看不到这个')));
    cardId.append(field('关键词', 'KEYWORDS', 'keywords', input('wb-keys', (ent.keywords || []).join(', '), '聊天里出现这些词才会触发，多个用逗号分隔')));
    const contentIn = textarea('wb-content', ent.content, '写你希望 AI 记住的设定、知识、背景...');
    cardId.append(field('正文', 'CONTENT', 'content', contentIn));

    // 从正文里写的 key 自动识别注入参数：depth/position/probability/order/keywords
    const autoBtn = el('button', { class: 'wce-auto', type: 'button' });
    autoBtn.innerHTML = `${icon('sparkle')} 从正文 KEY 自动识别注入参数`;
    autoBtn.addEventListener('click', () => {
      const raw = contentIn.value;
      const got = parseInjectKeys(raw);
      const names = { depth: '深度', position: '位置', probability: '优先率', order: '顺序', keywords: '关键词' };
      const hit = Object.keys(got).filter(k => k in names);
      if (!hit.length) {
        toast('正文里没找到可识别的 KEY（如 depth: 4 / position: after / 关键词: 猫）');
        return;
      }
      // 填进现有控件
      if ('depth' in got) wrap.querySelector('#wb-depth').value = String(got.depth);
      if ('order' in got) wrap.querySelector('#wb-order').value = String(got.order);
      if ('keywords' in got) wrap.querySelector('#wb-keys').value = got.keywords.join(', ');
      if ('position' in got) {
        posRow.querySelectorAll('.wb-seg__b').forEach(x => x.classList.toggle('is-on', x.dataset.v === got.position));
      }
      if ('probability' in got) {
        range.value = String(got.probability);
        probVal.textContent = got.probability + '%';
      }
      toast('已识别并填入：' + hit.map(k => names[k]).join('、') + '（记得点保存）');
    });
    cardId.append(autoBtn);
    wrap.append(cardId);

    // 触发策略（蓝灯/绿灯）
    const trigRow = el('div', { class: 'wb-seg' });
    [['blue', '始终激活'], ['green', '关键词触发']].forEach(([v, label]) => {
      const b = el('button', { class: `wb-seg__b ${(ent.trigger || 'green') === v ? 'is-on' : ''}`, 'data-v': v });
      b.innerHTML = `<i class="wb-lamp ${v === 'blue' ? 'is-blue' : ''}"></i>${label}`;
      b.addEventListener('click', () => {
        trigRow.querySelectorAll('.wb-seg__b').forEach(x => x.classList.toggle('is-on', x.dataset.v === v));
      });
      trigRow.append(b);
    });
    // 插入位置
    const posRow = el('div', { class: 'wb-seg' });
    [['before', '角色设定前'], ['after', '角色设定后']].forEach(([v, label]) => {
      const b = el('button', { class: `wb-seg__b ${(ent.position || 'before') === v ? 'is-on' : ''}`, 'data-v': v });
      b.textContent = label;
      b.addEventListener('click', () => {
        posRow.querySelectorAll('.wb-seg__b').forEach(x => x.classList.toggle('is-on', x.dataset.v === v));
      });
      posRow.append(b);
    });
    // ===== 卡片 2：LOGIC 触发与注入逻辑 =====
    const cardLogic = el('div', { class: 'wce-card' });
    cardLogic.append(el('div', { class: 'wce-card__title', text: 'LOGIC / 注入逻辑' }));
    cardLogic.append(field('触发策略', 'TRIGGER', 'trigger', trigRow));
    cardLogic.append(field('插入位置', 'POSITION', 'position', posRow));
    wrap.append(cardLogic);

    // 深度 + 顺序
    const depthIn = input('wb-depth', ent.depth ?? 2, '0', 'number');
    depthIn.min = '0'; depthIn.max = '9999';
    const orderIn = input('wb-order', ent.order ?? 0, '数字越小越靠前', 'number');
    const dWrap = field('深度', 'DEPTH', 'depth', depthIn);
    const oWrap = field('顺序', 'ORDER', 'order', orderIn);
    const numRow = el('div', { class: 'wb-numrow' });
    numRow.append(dWrap, oWrap);
    // 概率滑块
    const probVal = el('span', { class: 'wb-range__val', text: (ent.probability ?? 100) + '%' });
    const range = el('input', { class: 'wb-range', type: 'range' });
    range.min = '0'; range.max = '100'; range.value = String(ent.probability ?? 100);
    range.addEventListener('input', () => { probVal.textContent = range.value + '%'; });
    const probBox = el('div', { class: 'wb-range__box' });
    probBox.append(range, probVal);
    // 递归扫描
    const recRow = el('div', { class: 'wb-recrow' });
    recRow.append(el('span', { class: 'wb-recrow__label', text: '递归扫描正文里的关键词' }));
    const recToggle = toggle(!!ent.recursive, () => {});
    recRow.append(recToggle);

    // ===== 卡片 3：PARAMETERS 注入参数 =====
    const cardParam = el('div', { class: 'wce-card' });
    cardParam.append(el('div', { class: 'wce-card__title', text: 'PARAMETERS / 注入参数' }));
    cardParam.append(numRow);
    cardParam.append(field('触发概率', 'PROBABILITY', 'probability', probBox));
    cardParam.append(field('递归扫描', 'RECURSIVE', 'recursive', recRow));
    wrap.append(cardParam);

    // 保存 / 删除
    const ops = el('div', { class: 'wce-ops' });
    const save = el('button', { class: 'wce-btn wce-btn--primary', text: '保存条目  SAVE' });
    save.addEventListener('click', async () => {
      const title = wrap.querySelector('#wb-title').value.trim();
      const content = wrap.querySelector('#wb-content').value.trim();
      const keys = parseKeywords(wrap.querySelector('#wb-keys').value);
      if (!title && !content) { toast('标题和正文至少填一个'); return; }
      const trigger = trigRow.querySelector('.wb-seg__b.is-on')?.dataset.v || 'green';
      const position = posRow.querySelector('.wb-seg__b.is-on')?.dataset.v || 'before';
      const depth = Math.max(0, Math.min(9999, Number(wrap.querySelector('#wb-depth').value) || 0));
      const order = Number(wrap.querySelector('#wb-order').value) || 0;
      const probability = Math.max(0, Math.min(100, Number(range.value)));
      const recursive = recToggle.classList.contains('is-on');
      const updated = {
        ...ent, title, content, keywords: keys, trigger, position, depth, order, probability, recursive,
      };
      const entries = [...(book.entries || [])];
      const idx = entries.findIndex(e => e.id === ent.id);
      if (idx >= 0) entries[idx] = updated; else entries.push(updated);
      await store.put(STORE_NAME(), { ...book, entries, updatedAt: Date.now() });
      toast(isNew ? '已添加条目' : '已保存');
      detail(bookId);
    });
    ops.append(save);
    if (!isNew) {
      const del = el('button', { class: 'wce-btn wce-btn--danger', text: '删除条目  DELETE' });
      del.addEventListener('click', async () => {
        const ok = await ctx.confirm('删除这个条目？', '删除后聊天不再注入该设定。', { okText: '删除', danger: true });
        if (ok) {
          const entries = (book.entries || []).filter(e => e.id !== ent.id);
          await store.put(STORE_NAME(), { ...book, entries, updatedAt: Date.now() });
          toast('已删除'); detail(bookId);
        }
      });
      ops.append(del);
    }
    wrap.append(ops);
    root.innerHTML = '';
    root.append(wrap);
  }

  // 输入弹层（iOS 风格，挂 window 根避免被裁切）
  function promptText(title, tip, def) {
    return new Promise(resolve => {
      const mask = el('div', { class: 'modal-mask show' });
      const sheet = el('div', { class: 'modal-sheet' });
      sheet.innerHTML = `<div class="modal-sheet__title">${escapeHtml(title)}</div>
        <div style="font-size:12px;color:var(--c-ink-mute);margin:6px 0 12px">${escapeHtml(tip)}</div>`;
      const input = el('input', { class: 'wb-input', type: 'text' });
      input.value = def || ''; input.placeholder = title;
      sheet.append(input);
      const ok = el('button', { class: 'wb-btn wb-btn--primary', text: '确定', style: 'margin-top:14px;width:100%' });
      ok.addEventListener('click', () => { const v = input.value.trim(); mask.remove(); resolve(v); });
      const cancel = el('button', { class: 'wb-btn', text: '取消', style: 'margin-top:8px;width:100%' });
      cancel.addEventListener('click', () => { mask.remove(); resolve(''); });
      sheet.append(ok, cancel);
      mask.append(sheet);
      mask.addEventListener('click', (e) => { if (e.target === mask) { mask.remove(); resolve(''); } });
      root.closest('.window').append(mask);
      setTimeout(() => input.focus(), 50);
    });
  }

  async function createBook() {
    const val = await promptText('新建世界书', '给这本世界书起个名字', '新世界书');
    const name = (val == null ? null : String(val).trim()) || '新世界书';
    const b = newBook(name);
    await store.put(STORE_NAME(), b);
    toast('已新建世界书');
    detail(b.id);
  }

  await list();
}
