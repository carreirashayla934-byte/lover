// 人设卡：TARGET ARCHIVES 档案板。当前激活的人设作为 system prompt 注入聊天。
import * as share from '../system/persona-share.js?v=20261226164008';
// 视觉：拍立得角色卡散落叠放 + 档案纸/胶带/便利贴；世界=persona.world 分组；深浅两套走令牌。
// 编辑页：按「人设档案模板」6 大分区逐字段填写，支持「AI 提取」从外部原文归类填入（不改写）。
import { uniquePhoneCode, formatPhoneCode } from '../phone-code.js?v=20261226164008';
import { el, icon, toast, escapeHtml, confirmDialog } from '../ui.js?v=20261226164008';
import * as store from '../store.js?v=20261226164008';

export const id = 'persona';
export const name = '人设卡';
export const iconName = 'user';

const DEFAULT_WORLD = '默认世界';
const WORLD_KEY = 'mp:personaWorld';
const WORLDS_KEY = 'mp:personaWorlds';
const LAYOUT_KEY = 'personaLayout';   // 档案板卡片位置（按世界）
const VIEW_KEY = 'personaView';       // board 散落 / list 列表

// ===== 档案模板字段结构（来自角色档案填写模板；6 大分区，含中英对照与子维度提示） =====
const FIELD_GROUPS = [
  { id: 'basic', title: '一、基础档案', en: 'Basic Profile', fields: [
    { k: 'summary', label: '一句话概述', en: 'Summary', ph: '用一句话概括 TA' },
    { k: 'cnName', label: '中文名', en: 'Chinese Name', ph: '填写角色中文名' },
    { k: 'enName', label: '英文名', en: 'English Name', ph: '填写角色英文名' },
    { k: 'aliases', label: '别名与昵称', en: 'Aliases & Nicknames', ph: '每行一个称呼与说明', hint: '熟人/同事 · 客气生疏称呼 · 长辈称呼 · 专属私密称呼 · 社媒与网络账号 · 游戏ID', area: true },
    { k: 'preferNick', label: '希望我怎么称呼你', en: 'Preferred Nicknames for User', ph: '例如：宝宝、乖乖、老婆…（TA 会怎么叫用户）', area: true },
    { k: 'age', label: '年龄', en: 'Age', ph: '例如：24岁' },
    { k: 'birthday', label: '生日与星座', en: 'Birthday & Zodiac', ph: '例如：四月十七日 / 白羊座' },
    { k: 'residence', label: '住所', en: 'Residence', ph: '住在哪里、房间布置…', hint: '地段 · 户型 · 风格 · 特别设施', area: true },
    { k: 'occupation', label: '职业', en: 'Occupation', ph: '做什么工作…', hint: '职位 · 工作室 · 学历 · 专长', area: true },
    { k: 'family', label: '家庭背景与成长', en: 'Family Background & Upbringing', ph: '家人、成长经历…', hint: '家境 · 父母关系 · 成长地', area: true },
  ] },
  { id: 'appearance', title: '二、外貌与感官', en: 'Appearance & Sensory Profile', fields: [
    { k: 'physique', label: '体型', en: 'Physique & Body Type', ph: '身高体重、体态…', area: true },
    { k: 'facial', label: '面部特征', en: 'Facial Features', ph: '五官、眼神、气质…', area: true },
    { k: 'marks', label: '显著标记', en: 'Distinguishing Marks', ph: '耳钉、痣、疤痕…', area: true },
    { k: 'scent', label: '气息 / 体味', en: 'Scent Profile', ph: '香水、洗衣液味…', area: true },
    { k: 'wardrobe', label: '着装与配饰', en: 'Wardrobe & Accessories', ph: '穿衣风格…', hint: 'Casual Wear 休闲 · Formal / Work Attire 正装/工作装', area: true },
  ] },
  { id: 'habits', title: '三、日常习惯与饮食', en: 'Daily Habits & Dietary Preferences', fields: [
    { k: 'taste', label: '口味偏好', en: 'Taste & Flavor Preferences', ph: '偏重口/清淡、喜辣喜甜…', area: true },
    { k: 'cuisines', label: '喜欢的菜系', en: 'Favorite Cuisines', ph: '家常菜、川湘菜…', area: true },
    { k: 'restrictions', label: '饮食禁忌与厌恶', en: 'Dietary Restrictions & Dislikes', ph: '乳糖不耐、忌口…', area: true },
    { k: 'beverages', label: '饮品与习惯', en: 'Beverages & Habits', ph: '咖啡、茶、抽烟喝酒…', area: true },
  ] },
  { id: 'psyche', title: '四、性格与心理核心', en: 'Personality & Psychological Core', fields: [
    { k: 'contradictions', label: '矛盾点', en: 'Contradictions', ph: '性格里的反差…', area: true },
    { k: 'vulnerabilities', label: '脆弱点', en: 'Vulnerabilities', ph: '软肋…', area: true },
    { k: 'fears', label: '恐惧', en: 'Fears', ph: '害怕什么…', area: true },
    { k: 'backstory', label: '背景与兴趣', en: 'Backstory & Interests', ph: '经历、爱好…', area: true },
    { k: 'milestones', label: '动态与里程碑', en: 'Dynamic & Milestones', ph: '重要时间节点…', area: true },
    { k: 'relationships', label: '关键关系', en: 'Key Relationships', ph: '与用户、他人的关系…', area: true },
    { k: 'mannerisms', label: '习惯动作', en: 'Mannerisms', ph: '下意识的小动作…', area: true },
    { k: 'speech', label: '说话风格', en: 'Speech Style', ph: '语气、句式、标点习惯…', hint: 'Pattern & Rhythm · Subject Omission · Online Text · Dialogue Simulation · Punctuation', area: true },
  ] },
  { id: 'forbidden', title: '五、严格禁止', en: 'Strict Forbidden List (Negative Constraints)', fields: [
    { k: 'banGreasy', label: '油腻 / CEO 套路禁词', en: 'Banned Terms - Greasy / CEO Tropes', ph: '不许出现的油腻台词…', area: true },
    { k: 'banRude', label: '粗鲁 / 不耐烦', en: 'Rude / Impatient', ph: '不许的表现…', area: true },
    { k: 'banOneshot', label: '一次性 / 敷衍', en: 'One-Shot', ph: '不许敷衍、一句话带过…', area: true },
  ] },
  // 亲密与隐私：字段结构来自模板 IX. Intimate & Sexual Dynamics，内容全部留空由用户自行填写
  { id: 'intimate', title: '六、亲密与隐私', en: 'Intimate & Sexual Dynamics', fields: [
    { k: 'intimateBody', label: '身体与私密特征', en: 'Physical & Intimate Profile', ph: '由你自行填写', area: true },
    { k: 'intimateAttitude', label: '亲密态度与经验', en: 'Sexual Attitude & Experience', ph: '由你自行填写', area: true },
    { k: 'intimateAtmosphere', label: '亲密氛围与核心', en: 'Intimate Atmosphere & Core', ph: '由你自行填写', area: true },
  ] },
];
const ALL_FIELDS = FIELD_GROUPS.flatMap(g => g.fields);
const FIELD_LABELS = Object.fromEntries(ALL_FIELDS.map(f => [f.k, f.label]));

// 兼容旧数据：旧顶层字段迁移进表单预填
function fieldsOf(item) {
  const f = { ...(item?.fields || {}) };
  if (item) {
    if (!f.cnName) f.cnName = item.name || '';
    if (!f.summary) f.summary = item.description || '';
    if (!f.contradictions && item.personality) f.contradictions = item.personality;
    if (!f.speech && item.speaking) f.speech = item.speaking;
    if (!f.backstory && item.backstory) f.backstory = item.backstory;
  }
  return f;
}

/** 任意一个角色的人设块（多 AI：每个角色用自己的人设说话） */
export function buildPersonaBlock(p) {
  if (!p) return '';
  const f = p.fields || {};
  const head = `【人设】${p.name || ''}\n${p.description || ''}`.trimEnd();
  const lines = [];
  FIELD_GROUPS.forEach(g => {
    const items = [];
    g.fields.forEach(fd => {
      if (fd.k === 'cnName' || fd.k === 'summary') return; // 已在 head
      const v = f[fd.k];
      if (v) items.push(`${fd.label}：${v}`);
    });
    if (items.length) lines.push(`〔${g.title}〕\n${items.join('\n')}`);
  });
  return head + (lines.length ? '\n\n' + lines.join('\n\n') : '');
}

/** world.roleId 指定「这次是谁在说话」；没指定才退回人设卡里激活的那个。 */
export async function buildSystemPrompt(cfgPrompt = '', world = null) {
  const personas = await store.getAll('personas');
  const roleId = world && world.roleId;
  const active = (roleId && personas.find(p => p.id === roleId)) || personas.find(p => p.active);
  const parts = [];
  if (cfgPrompt) parts.push(cfgPrompt);
  // 世界书 · 角色设定前
  if (world && world.before) parts.push(world.before);
  if (active) parts.push(buildPersonaBlock(active));
  // 世界书 · 角色设定后
  if (world && world.after) parts.push(world.after);
  return parts.join('\n\n');
}

export async function render(root, ctx) {
  root.classList.add('app-persona');
  const bar = root.parentElement.querySelector('.appbar');
  if (bar) bar.style.display = 'none';

  let editing = false;             // 整理模式：显示删除角标
  let world = store.kvGet(WORLD_KEY, DEFAULT_WORLD) || DEFAULT_WORLD;
  async function allPersonas() {
    return (await store.getAll('personas')).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  function worldsOf(list) {
    const set = new Set([DEFAULT_WORLD]);
    (store.kvGet(WORLDS_KEY, []) || []).forEach(w => set.add(w));
    list.forEach(p => { if (p.world) set.add(p.world); });
    if (world) set.add(world); // 当前世界始终保留（即便还没角色）
    return [...set];
  }

  // ===== 档案板：可拖动的拍立得卡 =====
  // 位置按世界分别记在 kv：{ [world]: { [personaId]: { x(0~1 宽度比例), y(px), r(旋转), z(层级) } } }
  // 新角色自动落到不重叠的空位；长按卡片 0.28 秒拿起即可拖动，松手记住位置；轻点打开编辑。
  const CARD_W = 124, CARD_H = 196, ROW_H = 214;
  let view = store.kvGet(VIEW_KEY, 'board') || 'board';

  function loadLayout() {
    const all = store.kvGet(LAYOUT_KEY, {}) || {};
    return { all, cur: all[world] || {} };
  }
  function saveLayout(cur) {
    const all = store.kvGet(LAYOUT_KEY, {}) || {};
    all[world] = cur;
    store.kvSet(LAYOUT_KEY, all);
  }
  function hashRot(id) {
    let h = 0; const s = String(id || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return ((Math.abs(h) % 11) - 5) * 1.1;   // -5.5° ~ 5.5°
  }
  // 自动排位：两列（宽屏三列）错落排布，偶数列下沉半格，像散在桌上但互不遮挡
  function autoSlot(i, W, id) {
    const cols = W >= 440 ? 3 : 2;
    const colW = W / cols;
    const col = i % cols, row = Math.floor(i / cols);
    const x = col * colW + (colW - CARD_W) / 2 + (col % 2 ? 6 : -6);
    const y = 14 + row * ROW_H + (col % 2 ? 34 : 0);
    return { x: Math.max(0, x) / W, y, r: hashRot(id), z: 10 + i };
  }
  function overlaps(a, b, W) {
    const ax = a.x * W, bx = b.x * W;
    const ox = Math.min(ax + CARD_W, bx + CARD_W) - Math.max(ax, bx);
    const oy = Math.min(a.y + CARD_H, b.y + CARD_H) - Math.max(a.y, b.y);
    return ox > CARD_W * .35 && oy > CARD_H * .35;
  }
  function firstFreeSlot(taken, W, id) {
    for (let i = 0; i < 400; i++) {
      const s = autoSlot(i, W, id);
      if (!taken.some(t => overlaps(s, t, W))) return s;
    }
    return autoSlot(taken.length, W, id);
  }

  function cardHTML(p) {
    const avatar = (p.avatar && p.avatar.startsWith('data:'))
      ? `<div class="tac-photo" style="background-image:url('${escapeHtml(p.avatar)}')"></div>`
      : `<div class="tac-photo tac-photo--ph">${icon('user')}</div>`;
    const ref = 'REF:' + String(p.id || p.createdAt || Date.now()).replace(/\D/g, '').slice(-3).padStart(3, '0');
    return `
      <span class="tac-tape"></span>
      ${p.active ? '<span class="tac-asset">ACTIVE</span>' : ''}
      ${p.npc ? '<span class="tac-npcflag">NPC</span>' : ''}
      <button class="tac-more" title="编辑">${icon('dots')}</button>
      ${editing ? `<button class="tac-del" title="删除">${icon('close')}</button>` : ''}
      ${avatar}
      <div class="tac-name">${escapeHtml(p.name || '未命名')}</div>
      <div class="tac-ref">${ref}</div>
      <div class="tac-barcode"></div>`;
  }

  function wireCardButtons(card, p) {
    card.querySelector('.tac-more')?.addEventListener('click', (e) => { e.stopPropagation(); editor(p); });
    card.querySelector('.tac-del')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await ctx.confirm('删除档案？', `「${p.name || '未命名'}」删除后无法恢复。`, { okText: '删除', danger: true });
      if (!ok) return;
      await store.del('personas', p.id);
      const { cur } = loadLayout(); delete cur[p.id]; saveLayout(cur);
      toast('已删除');
      ctx.emit?.('persona-changed');
      board();
    });
  }

  // 长按拿起 → 拖动 → 松手落位；短按 = 打开编辑；滑动 = 正常滚动档案板
  function makeDraggable(card, p, boardEl, scroller, layout, W, onDrop) {
    let timer = 0, lifted = false, sx = 0, sy = 0, ox = 0, oy = 0, moved = false, pid = null;
    const cancelTimer = () => { clearTimeout(timer); timer = 0; };
    const blockScroll = (e) => { if (lifted) e.preventDefault(); };
    card.addEventListener('touchmove', blockScroll, { passive: false });

    card.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('button')) return;
      sx = e.clientX; sy = e.clientY; moved = false; pid = e.pointerId;
      const pos = layout[p.id];
      ox = pos.x * W; oy = pos.y;
      cancelTimer();
      timer = setTimeout(() => {
        lifted = true;
        try { card.setPointerCapture(pid); } catch (_) {}
        const maxZ = Math.max(10, ...Object.values(layout).map(v => v.z || 0));
        layout[p.id].z = maxZ + 1;
        card.style.zIndex = String(maxZ + 1);
        card.classList.add('is-lifted');
        boardEl.classList.add('is-dragging');
        navigator.vibrate?.(8);
      }, e.pointerType === 'mouse' ? 120 : 280);
    });

    card.addEventListener('pointermove', (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!lifted) {
        if (Math.hypot(dx, dy) > 8) { moved = true; cancelTimer(); }
        return;
      }
      e.preventDefault();
      moved = true;
      const maxX = W - CARD_W;
      const nx = Math.min(maxX, Math.max(0, ox + dx));
      const ny = Math.max(0, oy + dy + (scroller.scrollTop - (card._st0 ?? (card._st0 = scroller.scrollTop))));
      layout[p.id].x = nx / W; layout[p.id].y = ny;
      card.style.left = nx + 'px'; card.style.top = ny + 'px';
      // 靠近上下边缘时自动滚动，拖到很下面也行
      const r = scroller.getBoundingClientRect();
      if (e.clientY > r.bottom - 70) scroller.scrollTop += 10;
      else if (e.clientY < r.top + 50) scroller.scrollTop -= 10;
      const need = ny + CARD_H + 140;
      if (need > boardEl.offsetHeight) boardEl.style.height = need + 'px';
    });

    const end = () => {
      cancelTimer();
      if (lifted) {
        lifted = false; card._st0 = undefined;
        card.classList.remove('is-lifted');
        boardEl.classList.remove('is-dragging');
        onDrop();
        return;
      }
      if (!moved && !editing) editor(p);
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', () => { cancelTimer(); if (lifted) end(); });
    card.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  async function board() {
    const all = await allPersonas();
    const worlds = worldsOf(all);
    if (!worlds.includes(world)) world = worlds[0];
    const items = all.filter(p => (p.world || DEFAULT_WORLD) === world);
    const prevScroll = root.querySelector('.tac-scroll')?.scrollTop || 0;

    root.innerHTML = '';
    const wrap = el('div', { class: 'tac-root' + (editing ? ' is-editing-mode' : '') });

    // 顶部导航
    const top = el('div', { class: 'tac-top' });
    const back = el('button', { class: 'tac-rnd', title: '回到桌面' });
    back.innerHTML = icon('back');
    back.addEventListener('click', () => ctx.goHome());
    const edit = el('button', { class: 'tac-rnd' + (editing ? ' is-on' : ''), title: '整理档案' });
    edit.innerHTML = editing ? icon('check') : icon('edit');
    edit.addEventListener('click', () => { editing = !editing; toast(editing ? '整理模式：点卡片左上角 × 删除' : '已退出整理'); board(); });
    top.append(back, el('div', { class: 'tac-title', text: 'Target Archives' }), edit);
    wrap.append(top);

    // 世界行：世界胶囊 + 新建世界 + 视图切换
    const wrow = el('div', { class: 'tac-worldrow' });
    const wpill = el('button', { class: 'tac-worldpill' });
    wpill.innerHTML = `${escapeHtml(world)} <span class="tac-wcount">${items.length}</span> ${icon('chevron')}`;
    wpill.addEventListener('click', worldPicker);
    const wadd = el('button', { class: 'tac-worldadd', title: '新建世界' });
    wadd.innerHTML = icon('plus');
    wadd.addEventListener('click', () => newWorld());
    const seg = el('div', { class: 'tac-seg' });
    [['board', '散落'], ['list', '列表']].forEach(([k, label]) => {
      const b = el('button', { class: 'tac-seg__b' + (view === k ? ' on' : ''), text: label });
      b.addEventListener('click', () => { if (view === k) return; view = k; store.kvSet(VIEW_KEY, k); board(); });
      seg.append(b);
    });
    wrow.append(wpill, wadd, seg);
    wrap.append(wrow);

    // 提示条 + 一键整理（只在散落视图）
    if (view === 'board' && items.length) {
      const hint = el('div', { class: 'tac-hint' });
      hint.innerHTML = `<span>长按卡片可拖动，位置会记住</span>`;
      const tidy = el('button', { class: 'tac-hint__btn', text: '自动排列' });
      tidy.addEventListener('click', () => {
        const { cur } = loadLayout();
        items.forEach(p => delete cur[p.id]);
        saveLayout(cur);
        toast('已重新排列');
        board();
      });
      hint.append(tidy);
      wrap.append(hint);
    }

    // 可滚动的档案区
    const scroller = el('div', { class: 'tac-scroll' });
    const boardEl = el('div', { class: 'tac-board tac-board--' + view });
    scroller.append(boardEl);
    wrap.append(scroller);

    const ordered = [...items].sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0));

    // 底部工具栏
    const tools = el('div', { class: 'tac-toolbar' });
    const mkTool = (cls, ico, label, fn) => {
      const b = el('button', { class: 'tac-tool ' + cls });
      b.innerHTML = `${icon(ico)}<span>${label}</span>`;
      b.addEventListener('click', fn);
      return b;
    };
    tools.append(
      mkTool('', 'download', 'IMPORT', importMenu),
      mkTool('', 'plus', 'CREATE', () => editor(null, false)),
      mkTool('tac-tool--npc', 'user', 'NPC', () => editor(null, true)),
    );
    wrap.append(tools);
    root.append(wrap);

    if (!items.length) {
      const empty = el('div', { class: 'tac-empty' });
      empty.innerHTML = `${icon('user')}<div class="tac-empty__t">这个世界还没有档案</div><div class="tac-empty__s">点下方 CREATE 或 NPC 建一个角色</div>`;
      boardEl.append(empty);
      return;
    }

    if (view === 'list') {
      ordered.forEach(p => {
        const card = el('div', { class: 'tac-photo-card tac-photo-card--list' + (p.active ? ' is-active-card' : '') + (editing ? ' is-editing' : '') });
        card.innerHTML = cardHTML(p);
        card.addEventListener('click', (e) => { if (e.target.closest('button') || editing) return; editor(p); });
        wireCardButtons(card, p);
        boardEl.append(card);
      });
      scroller.scrollTop = prevScroll;
      return;
    }

    // 散落视图：已存位置优先，新角色找空位
    const W = Math.max(CARD_W + 10, boardEl.clientWidth || scroller.clientWidth || 358);
    const { cur } = loadLayout();
    const taken = ordered.filter(p => cur[p.id]).map(p => cur[p.id]);
    const hadLayout = taken.length > 0;
    let fresh = null, changed = false, freshCount = 0;
    ordered.forEach(p => {
      if (!cur[p.id]) {
        const s = firstFreeSlot(taken, W, p.id);
        s.z = Math.max(10, ...taken.map(t => t.z || 0)) + 1;
        cur[p.id] = s; taken.push(s); changed = true;
        freshCount++;
        if (!fresh || (p.createdAt || 0) > (fresh.createdAt || 0)) fresh = p;
      }
    });
    if (changed) saveLayout(cur);

    let maxBottom = 0;
    const nodes = {};
    ordered.forEach(p => {
      const pos = cur[p.id];
      const x = Math.min(W - CARD_W, Math.max(0, pos.x * W));
      const card = el('div', { class: 'tac-photo-card' + (p.active ? ' is-active-card' : '') + (editing ? ' is-editing' : '') });
      card.style.left = x + 'px';
      card.style.top = pos.y + 'px';
      card.style.setProperty('--rot', (pos.r || 0) + 'deg');
      card.style.zIndex = String(pos.z || 10);
      card.innerHTML = cardHTML(p);
      wireCardButtons(card, p);
      makeDraggable(card, p, boardEl, scroller, cur, W, () => saveLayout(cur));
      boardEl.append(card);
      nodes[p.id] = card;
      maxBottom = Math.max(maxBottom, pos.y + CARD_H);
    });
    boardEl.style.height = Math.max(scroller.clientHeight, maxBottom + 130) + 'px';
    scroller.scrollTop = prevScroll;

    // 刚新建 / 导入的角色：滚到它并闪一下
    if (fresh && hadLayout && freshCount <= 3 && nodes[fresh.id]) {
      const n = nodes[fresh.id];
      n.classList.add('is-new');
      requestAnimationFrame(() => {
        const target = cur[fresh.id].y - scroller.clientHeight / 2 + CARD_H / 2;
        scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      });
      setTimeout(() => n.classList.remove('is-new'), 1600);
    }
  }

  // 世界切换弹层
  async function worldPicker() {
    const all = await allPersonas();
    const worlds = worldsOf(all);
    const mask = el('div', { class: 'tac-sheet' });
    const card = el('div', { class: 'tac-sheet__card' });
    card.innerHTML = '<div class="tac-sheet__h">切换世界</div>';
    worlds.forEach(w => {
      const count = all.filter(p => (p.world || DEFAULT_WORLD) === w).length;
      const row = el('div', { class: 'tac-sheet__row' + (w === world ? ' on' : '') });
      row.innerHTML = `${w === world ? icon('check') : icon('link')}<span>${escapeHtml(w)}</span><span class="cnt">${count}</span>`;
      row.addEventListener('click', async () => {
        world = w;
        store.kvSet(WORLD_KEY, w);
        mask.remove();
        board();
      });
      card.append(row);
    });
    const add = el('button', { class: 'tac-sheet__close', text: '＋ 新建世界' });
    add.addEventListener('click', () => { mask.remove(); newWorld(); });
    card.append(add);
    const close = el('button', { class: 'tac-sheet__close', text: '取消' });
    close.style.marginTop = '8px';
    close.addEventListener('click', () => mask.remove());
    card.append(close);
    mask.append(card);
    mask.addEventListener('click', e => { if (e.target === mask) mask.remove(); });
    root.closest('.window').append(mask);
  }

  async function newWorld() {
    const name = await promptText('新建世界', '输入世界名称', '');
    if (!name) return;
    const list = store.kvGet(WORLDS_KEY, []) || [];
    if (!list.includes(name) && name !== DEFAULT_WORLD) {
      list.push(name);
      store.kvSet(WORLDS_KEY, list);
    }
    world = name;
    store.kvSet(WORLD_KEY, name);
    toast(`已切换到「${name}」`);
    board();
  }

  // 导入入口：文件 / 人设码
  function importMenu() {
    const mask = el('div', { class: 'tac-sheet' });
    const card = el('div', { class: 'tac-sheet__card' });
    card.innerHTML = '<div class="tac-sheet__h">导入角色</div>';
    const b1 = el('button', { class: 'tac-sheet__close', text: '粘贴人设码' });
    b1.style.background = 'var(--c-ink)'; b1.style.color = 'var(--c-surface)';
    b1.addEventListener('click', () => { mask.remove(); pasteCode(); });
    const b2 = el('button', { class: 'tac-sheet__close', text: '从文件导入（.json）' });
    b2.style.marginTop = '8px';
    b2.addEventListener('click', () => { mask.remove(); importRoles(); });
    const b3 = el('button', { class: 'tac-sheet__close', text: '取消' });
    b3.style.marginTop = '8px';
    b3.addEventListener('click', () => mask.remove());
    card.append(b1, b2, b3); mask.append(card);
    mask.addEventListener('click', e => { if (e.target === mask) mask.remove(); });
    root.closest('.window').append(mask);
  }

  // 粘贴人设码 → 预览 → 导入 / 更新已有
  function pasteCode() {
    const mask = el('div', { class: 'tac-sheet' });
    const card = el('div', { class: 'tac-sheet__card' });
    card.innerHTML = `<div class="tac-sheet__h">粘贴人设码</div><div style="font-size:12px;color:var(--c-ink-mute);margin-bottom:10px">以「小手机人设码:」开头的一整串</div>`;
    const ta = document.createElement('textarea');
    ta.className = 'textarea'; ta.style.cssText = 'width:100%;box-sizing:border-box;min-height:110px;font-size:12px';
    const prev = el('div', { class: 'psh-prev' });
    const go = el('button', { class: 'tac-sheet__close', text: '识别' });
    go.style.background = 'var(--c-ink)'; go.style.color = 'var(--c-surface)';
    const cancel = el('button', { class: 'tac-sheet__close', text: '取消' });
    cancel.style.marginTop = '8px';
    cancel.addEventListener('click', () => mask.remove());
    card.append(ta, prev, go, cancel); mask.append(card);
    root.closest('.window').append(mask);
    setTimeout(() => ta.focus(), 50);
    let decoded = null;
    go.addEventListener('click', async () => {
      if (decoded) return;
      try { decoded = await share.decode(ta.value); }
      catch (e) { toast(e.message || '识别失败'); return; }
      const o = decoded;
      const all = await allPersonas();
      const same = all.find(p => p.id === o.sid || p.shareFrom === o.sid);
      const filled = Object.values(o.fields || {}).filter(v => String(v || '').trim()).length;
      const changes = same ? share.diff(same, o, FIELD_LABELS) : [];
      prev.innerHTML = `<div class="psh-card">${o.avatar ? `<div class="psh-av" style="background-image:url('${escapeHtml(o.avatar)}')"></div>` : ''}<div><b>${escapeHtml(o.name)}</b><span>${escapeHtml(String(o.description || o.fields?.summary || '').slice(0, 60))}</span><small>填了 ${filled} 项档案${same ? ` · 本机已有「${escapeHtml(same.name)}」` : ''}</small></div></div>`
        + (same ? `<div class="psh-diff">${changes.length ? '这次改了：' + changes.map(escapeHtml).join('、') : '和本机的一模一样'}</div>` : '');
      ta.hidden = true;
      go.remove();
      const mk = (txt, primary, fn) => { const b = el('button', { class: 'tac-sheet__close', text: txt }); if (primary) { b.style.background = 'var(--c-ink)'; b.style.color = 'var(--c-surface)'; } b.style.marginTop = '8px'; b.addEventListener('click', fn); card.insertBefore(b, cancel); };
      const asNew = async () => {
        await store.put('personas', {
          id: store.uid(), name: String(o.name), avatar: o.avatar || '',
          description: String(o.description || ''), personality: String(o.personality || ''), speaking: String(o.speaking || ''), backstory: String(o.backstory || ''),
          fields: o.fields && typeof o.fields === 'object' ? o.fields : {},
          phoneCode: await uniquePhoneCode(), maskId: '', world, active: false,
          shareFrom: o.sid, shareRev: o.rev, createdAt: Date.now(), updatedAt: Date.now(),
        });
        mask.remove(); toast(`已导入「${o.name}」到「${world}」`); ctx.emit?.('persona-changed'); board();
      };
      if (same && changes.length) mk('更新「' + same.name + '」', true, async () => {
        await store.put('personas', { ...same, name: String(o.name), avatar: o.avatar || same.avatar, description: String(o.description || ''),
          personality: String(o.personality || ''), speaking: String(o.speaking || ''), backstory: String(o.backstory || ''),
          fields: o.fields || {}, shareFrom: same.id === o.sid ? same.shareFrom : o.sid, shareRev: o.rev, updatedAt: Date.now() });
        mask.remove(); toast('已更新'); ctx.emit?.('persona-changed'); board();
      });
      mk(same ? '另存为新角色' : '导入', !same, asNew);
    });
  }

  // 生成分享码：复制到剪贴板，同时显示出来可以手动全选
  async function showShareCode(p) {
    let code = '';
    try { code = await share.encode(p); } catch (e) { toast('这台设备不支持生成人设码'); return; }
    let copied = false;
    try { await navigator.clipboard.writeText(code); copied = true; } catch (_) {}
    const mask = el('div', { class: 'tac-sheet' });
    const card = el('div', { class: 'tac-sheet__card' });
    card.innerHTML = `<div class="tac-sheet__h">「${escapeHtml(p.name || '')}」的人设码</div><div style="font-size:12px;color:var(--c-ink-mute);margin-bottom:10px">${copied ? '已复制。' : ''}发给朋友，在人设卡 › IMPORT › 粘贴人设码 就能导入；以后改了再分享，对方可以直接更新。${p.avatar && p.avatar.length >= 80000 ? '头像太大没带上。' : ''}</div>`;
    const ta = document.createElement('textarea');
    ta.className = 'textarea'; ta.readOnly = true; ta.value = code;
    ta.style.cssText = 'width:100%;box-sizing:border-box;min-height:110px;font-size:11px';
    ta.addEventListener('focus', () => ta.select());
    const cp = el('button', { class: 'tac-sheet__close', text: '复制' });
    cp.style.background = 'var(--c-ink)'; cp.style.color = 'var(--c-surface)';
    cp.addEventListener('click', async () => { try { await navigator.clipboard.writeText(code); toast('已复制'); } catch (_) { ta.focus(); ta.select(); toast('长按选中复制'); } });
    const sh = navigator.share ? el('button', { class: 'tac-sheet__close', text: '发送给…' }) : null;
    if (sh) { sh.style.marginTop = '8px'; sh.addEventListener('click', () => navigator.share({ text: code }).catch(() => {})); }
    const close = el('button', { class: 'tac-sheet__close', text: '关闭' });
    close.style.marginTop = '8px';
    close.addEventListener('click', () => mask.remove());
    card.append(ta, cp, ...(sh ? [sh] : []), close); mask.append(card);
    mask.addEventListener('click', e => { if (e.target === mask) mask.remove(); });
    root.closest('.window').append(mask);
  }

  // 导入角色（JSON：单个对象或数组）
  function importRoles() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        let arr = Array.isArray(data) ? data : (data.personas || (data.data && data.data.personas) || [data]);
        const valid = arr.filter(o => o && typeof o === 'object' && (o.name || o['角色名']));
        if (!valid.length) { toast('文件里没有可导入的角色'); return; }
        let n = 0;
        for (const o of valid) {
          const base = {
            id: store.uid(),
            name: String(o.name || o['角色名'] || '导入角色'),
            avatar: (typeof o.avatar === 'string' && o.avatar.startsWith('data:')) ? o.avatar : '',
            description: String(o.description || o['一句话描述'] || ''),
            personality: String(o.personality || o['性格'] || ''),
            speaking: String(o.speaking || o['说话方式'] || ''),
            backstory: String(o.backstory || o['背景故事'] || ''),
            fields: (o.fields && typeof o.fields === 'object') ? o.fields : {},
            phoneCode: await uniquePhoneCode(),
            maskId: '', world, active: false,
            createdAt: Date.now() + n, updatedAt: Date.now() + n,
          };
          await store.put('personas', base);
          n++;
        }
        toast(`已导入 ${n} 个角色到「${world}」`);
        ctx.emit?.('persona-changed');
        board();
      } catch (e) { toast('导入失败：' + (e.message || e)); }
    });
    inp.click();
  }

  // 简单文本输入弹层（避免原生 prompt 在移动端的样式问题）
  function promptText(title, tip, def) {
    return new Promise(resolve => {
      const mask = el('div', { class: 'tac-sheet' });
      const card = el('div', { class: 'tac-sheet__card' });
      card.innerHTML = `<div class="tac-sheet__h">${escapeHtml(title)}</div>
        <div style="font-size:12px;color:var(--c-ink-mute);margin-bottom:10px">${escapeHtml(tip)}</div>`;
      const input = document.createElement('input');
      input.className = 'input'; input.value = def || ''; input.placeholder = title;
      input.style.cssText = 'width:100%;box-sizing:border-box';
      card.append(input);
      const ok = el('button', { class: 'tac-sheet__close', text: '确定' });
      ok.style.background = 'var(--c-ink)'; ok.style.color = 'var(--c-surface)';
      ok.addEventListener('click', () => { const v = input.value.trim(); mask.remove(); resolve(v); });
      card.append(ok);
      const cancel = el('button', { class: 'tac-sheet__close', text: '取消' });
      cancel.style.marginTop = '8px';
      cancel.addEventListener('click', () => { mask.remove(); resolve(''); });
      card.append(cancel);
      mask.append(card);
      setTimeout(() => input.focus(), 50);
      root.closest('.window').append(mask);
    });
  }

  // ===== 新建 / 编辑角色：档案填写表单 =====
  function editor(item, isNpc) {
    const f = fieldsOf(item);
    const pane = el('div', { class: 'tac-root tac-file' });
    const top = el('div', { class: 'tac-top' });
    const back = el('button', { class: 'tac-rnd', title: '返回' });
    back.innerHTML = icon('back');
    back.addEventListener('click', board);
    const title = el('div', { class: 'tac-title', text: item ? 'Edit File' : (isNpc ? 'New NPC' : 'New File') });
    const save = el('button', { class: 'tac-rnd', title: '保存' });
    save.innerHTML = icon('check');
    save.addEventListener('click', doSave);
    if (item) {
      const sh = el('button', { class: 'tac-rnd', title: '分享人设码' });
      sh.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
      sh.addEventListener('click', () => showShareCode(item));
      top.append(back, title, sh, save);
    } else top.append(back, title, save);
    pane.append(top);

    const form = el('div', { class: 'tac-file__scroll' });

    // —— AI 提取（剪切）区块 ——
    const ai = el('div', { class: 'tac-file-ai' });
    ai.innerHTML = `
      <div class="tac-file-ai__head"><span class="tac-file-ai__dot">✦</span> AI 帮忙提取</div>
      <div class="tac-file-ai__tip">从别处复制来的整段人设，粘贴到这里。AI 只从原文提取、归类到下面的档案字段，不改写、不扩写；原文没有的留空。提取后请核对。</div>
      <textarea class="tac-file-ai__src" id="p-ai-src" placeholder="把整段人设原文粘贴到这里…"></textarea>
      <button type="button" class="tac-file-ai__btn" id="p-ai-btn">${icon('sparkle')}<span>提取并填入档案</span></button>`;
    form.append(ai);

    // —— 头像卡 ——
    const avCard = el('div', { class: 'tac-file-card' });
    avCard.innerHTML = `
      <div class="tac-file-card__h"><b>档案照片</b><span>PORTRAIT</span></div>
      <div class="tac-file-avatar">
        <div class="mk-avatar-lg tac-editor-av" id="p-avatar-preview" style="border-radius:12px"></div>
        <button type="button" class="mk-upload" data-act="upload">${icon('camera')}<span>上传图片</span></button>
        <input type="file" id="p-avatar-file" accept="image/*" style="display:none" />
      </div>`;
    form.append(avCard);

    // —— 6 大分区字段 ——
    FIELD_GROUPS.forEach(g => {
      const gcard = el('div', { class: 'tac-file-card' });
      const gh = el('div', { class: 'tac-file-card__h' });
      gh.innerHTML = `<b>${escapeHtml(g.title)}</b><span>${escapeHtml(g.en)}</span>`;
      gcard.append(gh);
      g.fields.forEach(fd => {
        const row = el('div', { class: 'tac-file-f' });
        const lab = el('div', { class: 'tac-file-f__label' });
        lab.innerHTML = `${escapeHtml(fd.label)}<span>${escapeHtml(fd.en)}</span>`;
        row.append(lab);
        let ctl;
        if (fd.area) {
          ctl = document.createElement('textarea');
          ctl.className = 'tac-file-f__input tac-file-f__area';
        } else {
          ctl = document.createElement('input');
          ctl.type = 'text';
          ctl.className = 'tac-file-f__input';
        }
        ctl.id = 'f-' + fd.k;
        ctl.dataset.f = fd.k;
        ctl.value = f[fd.k] || '';
        ctl.placeholder = fd.ph || '';
        row.append(ctl);
        if (fd.hint) {
          const hint = el('div', { class: 'tac-file-f__hint', text: fd.hint });
          row.append(hint);
        }
        gcard.append(row);
      });
      form.append(gcard);
    });

    // —— 归属设置 ——
    const setCard = el('div', { class: 'tac-file-card' });
    setCard.innerHTML = `
      <div class="tac-file-card__h"><b>档案归属</b><span>FILING</span></div>
      <div class="tac-file-f"><div class="tac-file-f__label">所属世界<span>World</span></div>
        <select class="tac-file-f__input" id="p-world"></select></div>
      <div class="tac-file-f"><div class="tac-file-f__label">绑定面具<span>Mask</span></div>
        <select class="tac-file-f__input" id="p-mask"><option value="">不绑定（用全局当前面具）</option></select></div>
      <div class="tac-file-f"><div class="tac-file-f__label">虚拟电话码<span>Phone code</span></div>
        <div class="tac-file-f__hint" style="font-size:14px;color:var(--c-ink);letter-spacing:.06em">${item?.phoneCode ? formatPhoneCode(item.phoneCode) : '保存档案时自动生成'}</div></div>
      ${item ? '<button type="button" class="btn btn--danger btn--block" id="p-del" style="margin-top:4px">删除档案</button>' : ''}`;
    form.append(setCard);

    pane.append(form);
    root.innerHTML = ''; root.append(pane);

    // 世界 / 面具下拉
    (async () => {
      const all = await allPersonas();
      const sel = form.querySelector('#p-world');
      worldsOf(all).forEach(w => {
        const opt = document.createElement('option');
        opt.value = w; opt.textContent = w;
        if ((item?.world || DEFAULT_WORLD) === w) opt.selected = true;
        sel.append(opt);
      });
      if (isNpc && !item) sel.value = world;
      const masks = await store.getAll('masks');
      const msel = form.querySelector('#p-mask');
      masks.forEach(mk => {
        const o = document.createElement('option');
        o.value = mk.id; o.textContent = mk.name || '未命名';
        if (item?.maskId === mk.id) o.selected = true;
        msel.append(o);
      });
    })();

    // 头像上传
    let avatarData = item?.avatar || '';
    const pv = form.querySelector('#p-avatar-preview');
    const paintAv = () => {
      pv.innerHTML = avatarData
        ? `<img src="${escapeHtml(avatarData)}" style="width:100%;height:100%;object-fit:cover;border-radius:12px">`
        : `<div class="avatar--placeholder" style="width:100%;height:100%">${icon('user')}</div>`;
    };
    paintAv();
    const file = form.querySelector('#p-avatar-file');
    form.querySelector('[data-act="upload"]').addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f2 = file.files?.[0]; if (!f2) return;
      try {
        avatarData = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => { const img = new Image(); img.onload = () => {
            const MAX = 400, s = Math.min(1, MAX / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/webp', 0.82));
          }; img.onerror = reject; img.src = r.result; };
          r.onerror = reject; r.readAsDataURL(f2);
        });
        paintAv();
      } catch (_) { toast('图片读取失败'); }
    });

    // —— AI 提取：只提取归类、不改写原文 ——
    const aiBtn = form.querySelector('#p-ai-btn');
    aiBtn.addEventListener('click', async () => {
      const raw = form.querySelector('#p-ai-src').value.trim();
      if (!raw) { toast('先粘贴要提取的人设原文'); return; }
      const keys = ALL_FIELDS.map(fd => fd.k);
      const labelList = keys.map(k => `${k}(${FIELD_LABELS[k] || k})`).join('、');
      const system = '你是人设档案整理助手。用户会粘贴一段从别处复制的角色人设原文。你的任务：只从原文里提取信息并归类到指定字段，绝不改写、扩写、润色、推断或新增原文没有的内容——原文怎么写就怎么填；原文没提到的字段填空字符串。严格只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。JSON 必须且只能包含这些键：' + labelList + '。';
      aiBtn.classList.add('is-busy');
      aiBtn.querySelector('span').textContent = '提取中…';
      try {
        const { completeChat } = await import('../api.js?v=20261226164008');
        const out = await completeChat([{ role: 'user', content: raw }], { system, temperature: 0.2, maxTokens: 4000 });
        const mm = out.match(/\{[\s\S]*\}/);
        if (!mm) throw new Error('AI 返回格式无法解析');
        const data = JSON.parse(mm[0]);
        let n = 0;
        keys.forEach(k => {
          const ctl = form.querySelector(`[data-f="${k}"]`);
          const v = data[k] ?? data[FIELD_LABELS[k]];
          if (ctl && v != null && v !== '') { ctl.value = String(v); n++; }
        });
        toast(n ? `已提取 ${n} 项，请核对` : '原文里没提取到可填内容');
      } catch (e) {
        toast('提取失败：' + (e.message || e));
      } finally {
        aiBtn.classList.remove('is-busy');
        aiBtn.querySelector('span').textContent = '提取并填入档案';
      }
    });

    async function doSave() {
      const cn = (form.querySelector('[data-f="cnName"]')?.value || '').trim();
      if (!cn) { toast('给档案填个中文名'); return; }
      const isFirst = (await allPersonas()).length === 0;
      const w = form.querySelector('#p-world').value || world || DEFAULT_WORLD;
      const fields = {};
      ALL_FIELDS.forEach(fd => {
        const ctl = form.querySelector(`[data-f="${fd.k}"]`);
        fields[fd.k] = ctl ? ctl.value.trim() : '';
      });
      const pid = item?.id || store.uid();
      await store.put('personas', {
        id: pid, name: cn, avatar: avatarData,
        phoneCode: item?.phoneCode || await uniquePhoneCode(await allPersonas()),
        description: fields.summary || '',
        // 旧字段保留派生，兼容旧代码路径
        personality: fields.contradictions || '', speaking: fields.speech || '',
        backstory: fields.backstory || '',
        fields,
        maskId: form.querySelector('#p-mask').value || '',
        world: w, npc: isNpc || (item?.npc ?? false),
        active: item?.active ?? isFirst,
        ...(item?.shareFrom ? { shareFrom: item.shareFrom, shareRev: item.shareRev } : {}),
        createdAt: item?.createdAt || Date.now(), updatedAt: Date.now(),
      });
      // 头像/名字改了要同步到该角色的会话快照：消息列表、聊天室顶栏、气泡都读 chat.avatar / chat.title
      // 不动 updatedAt，避免会话列表排序跳动；mock 会话 personaId 为空，不受影响
      const linkedChats = (await store.getAll('chats')).filter(c => c.personaId === pid);
      if (linkedChats.length) {
        await store.putMany('chats', linkedChats.map(c => ({ ...c, avatar: avatarData, title: cn })));
      }
      const wl = store.kvGet(WORLDS_KEY, []) || [];
      if (w !== DEFAULT_WORLD && !wl.includes(w)) { wl.push(w); store.kvSet(WORLDS_KEY, wl); }
      world = w; store.kvSet(WORLD_KEY, w);
      toast(item ? '已更新档案' : (isNpc ? 'NPC 已创建' : '档案已创建'));
      ctx.emit?.('persona-changed');
      board();
    }
    if (item) {
      form.querySelector('#p-del').addEventListener('click', async () => {
        const ok = await ctx.confirm('删除档案？', `「${item.name || '未命名'}」删除后无法恢复。`, { okText: '删除', danger: true });
        if (!ok) return;
        await store.del('personas', item.id);
        toast('已删除'); ctx.emit?.('persona-changed'); board();
      });
    }
  }

  await board();
}
