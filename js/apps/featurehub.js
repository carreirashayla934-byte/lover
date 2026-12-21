// 功能一览 App —— 清单总览（黑白灰极简）+ 缺失功能补全入口
// 已有功能：点击直达对应 App / 面板；缺失功能：在本模块内做成真实可用的子页。
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261222023000';
import * as store from '../store.js?v=20261222023000';
import { getConfig, setConfig } from '../api.js?v=20261222023000';
import * as sound from '../sound.js?v=20261222023000';

export const id = 'featurehub';
export const name = '功能一览';
export const iconName = 'sparkle';

// 功能清单静态数据 —— 与「设置 → 全部功能」共用一份文案（改动只改这里，两处同步）。
// render 内的 GROUPS 由这份数据派生出 act，保证合并后不出现两份漂移的清单。
export const FEATURE_LIST = [
  { title:'聊天互动', en:'CHAT', items:[
    { ico:'chat', title:'单人聊天', sub:'从角色库挑选喜欢的对话', status:'has', key:'chat' },
    { ico:'user', title:'群聊', sub:'创建群组，设置群名与世界观', status:'new', key:'group' },
    { ico:'edit', title:'消息管理', sub:'编辑 · 引用 · 删除', status:'has', key:'chat' },
    { ico:'smile', title:'聊天模式', sub:'切换表达方式与语气', status:'has', key:'chat' },
    { ico:'sparkle', title:'表情包', sub:'自定义表情与释义', status:'new', key:'sticker' },
    { ico:'camera', title:'图片发送', sub:'聊天中分享图片', status:'new', key:'chat' },
    { ico:'send', title:'转账', sub:'角色间的转账互动', status:'new', key:'chat' },
    { ico:'hash', title:'@成员', sub:'群聊中提及成员', status:'new', key:'group' },
  ]},
  { title:'角色与个人设定', en:'PERSONA', items:[
    { ico:'user', title:'我的设置', sub:'头像 · 昵称 · 个人设定', status:'has', key:'settings' },
    { ico:'mask', title:'角色设定', sub:'头像 · 人设 · 口吻 · 说话特点', status:'has', key:'persona' },
    { ico:'doc', title:'世界观与开场白', sub:'自定义剧本与开场', status:'has', key:'world' },
  ]},
  { title:'界面外观', en:'APPEARANCE', items:[
    { ico:'camera', title:'背景图', sub:'自定义背景与插画', status:'has', key:'beautify' },
    { ico:'moon', title:'配色深色模式', sub:'自定义主题深浅', status:'has', key:'settings' },
    { ico:'sparkle', title:'玻璃质感', sub:'透明度 · 圆角 · 边框', status:'has', key:'beautify' },
    { ico:'sun', title:'桌面气象素材', sub:'分别设置背景与主题气象', status:'has', key:'deskwp' },
    { ico:'star', title:'独立图标', sub:'自定义图标与文字配色', status:'has', key:'beautify' },
    { ico:'settings', title:'颜色调色', sub:'自定义图标 · 背景 · 文字', status:'has', key:'beautify' },
  ]},
  { title:'体验设置', en:'EXPERIENCE', items:[
    { ico:'clock', title:'时间设置', sub:'显示时间 · 角色日期感知', status:'new', key:'time' },
    { ico:'music', title:'音效设置', sub:'模拟自定义提示音效', status:'new', key:'sound' },
    { ico:'shield', title:'全屏模式', sub:'专注聊天时的全屏', status:'has', key:'chat' },
    { ico:'home', title:'桌面快捷方式', sub:'把对话添加到手机桌面', status:'new', key:'shortcut' },
  ]},
  { title:'API 与模型', en:'API & MODEL', items:[
    { ico:'link', title:'API 配置', sub:'Key · Base URL · 模型 ID', status:'has', key:'settings' },
    { ico:'hash', title:'模型列表', sub:'拉取 Available 模型', status:'new', key:'model' },
    { ico:'camera', title:'图片识别', sub:'模型图片理解能力', status:'new', key:'vision' },
    { ico:'doc', title:'上下文与回复长度', sub:'设置上下文与回复长度', status:'has', key:'settings' },
    { ico:'bolt', title:'连接测试', sub:'测试并保存配置', status:'has', key:'settings' },
  ]},
  { title:'教程与数据', en:'GUIDE & DATA', items:[
    { ico:'sparkle', title:'新手引导', sub:'逐步认识页面功能', status:'new', key:'guide' },
    { ico:'doc', title:'功能教程', sub:'聊天 · +号 · 设置说明', status:'new', key:'tutorial' },
    { ico:'play', title:'API 教程视频', sub:'快速获取 API · 手把手', status:'new', key:'apiTutorial' },
    { ico:'backup', title:'数据备份', sub:'导出或备份聊天数据', status:'has', key:'settings' },
    { ico:'trash', title:'存储管理', sub:'查看数据占用', status:'has', key:'settings' },
  ]},
];


const V = '20261217030226';
const kvGet = (k, d) => store.kvGet(k, d);
const kvSet = (k, v) => store.kvSet(k, v);

export async function render(root, ctx) {
  const bar = root.parentElement.querySelector('.appbar');
  const actions = bar.querySelector('.appbar__actions');
  root.classList.add('app-featurehub');
  root.classList.remove('app-dm');

  function barMain() {
    bar.style.display = '';
    bar.querySelector('.appbar__actions').innerHTML = '';
    const home = bar.querySelector('.appbar__home');
    if (home) home.style.display = '';
    const title = bar.querySelector('.appbar__title');
    if (title) title.textContent = name;
  }
  function barSub(title) {
    bar.style.display = '';
    const home = bar.querySelector('.appbar__home');
    if (home) home.style.display = 'none';
    const titleEl = bar.querySelector('.appbar__title');
    if (titleEl) titleEl.textContent = title;
    actions.innerHTML = '';
    const back = el('button', { class: 'icon-btn', title: '返回' });
    back.innerHTML = icon('back');
    back.addEventListener('click', () => { clearScroll(); list(); });
    actions.append(back);
  }
  function clearScroll() { root.innerHTML = ''; }
  function mount(node, { scroll = true } = {}) {
    clearScroll();
    if (scroll) {
      const box = el('div', { class: 'fh-scroll' });
      box.append(node);
      root.append(box);
    } else root.append(node);
  }

  // ---------- 清单数据 ----------
  // status: 'has' 已有（直达） / 'new' 本次补全
  const GROUPS = [
    {
      title: '聊天互动', en: 'CHAT', items: [
        { ico: 'chat', title: '单人聊天', sub: '从角色库挑选喜欢的对话', status: 'has', act: () => ctx.openApp('chat') },
        { ico: 'user', title: '群聊', sub: '在消息 › 群聊里建群、围观', status: 'has', act: () => { kvSet('pcTab', 'group'); ctx.openApp('chat'); } },
        { ico: 'edit', title: '消息管理', sub: '编辑 · 引用 · 删除', status: 'has', act: () => ctx.openApp('chat') },
        { ico: 'smile', title: '聊天模式', sub: '切换表达方式与语气', status: 'has', act: () => ctx.openApp('chat') },
        { ico: 'sparkle', title: '表情包', sub: '自定义表情与释义', status: 'new', act: stickerPage },
        { ico: 'camera', title: '图片发送', sub: '聊天中分享图片', status: 'new', act: () => { ctx.openApp('chat'); toast('在聊天输入框点「+」→ 发送图片'); } },
        { ico: 'send', title: '转账', sub: '角色间的转账互动', status: 'new', act: () => { ctx.openApp('chat'); toast('在聊天输入框点「+」→ 转账'); } },
        { ico: 'hash', title: '@成员', sub: '群聊中提及成员', status: 'has', act: () => { kvSet('pcTab', 'group'); ctx.openApp('chat'); } },
      ],
    },
    {
      title: '角色与个人设定', en: 'PERSONA', items: [
        { ico: 'user', title: '我的设置', sub: '头像 · 昵称 · 个人设定', status: 'has', act: () => ctx.openApp('settings') },
        { ico: 'mask', title: '角色设定', sub: '头像 · 人设 · 口吻 · 说话特点', status: 'has', act: () => ctx.openApp('persona') },
        { ico: 'doc', title: '世界观与开场白', sub: '自定义剧本与开场', status: 'has', act: () => ctx.openApp('world') },
      ],
    },
    {
      title: '界面外观', en: 'APPEARANCE', items: [
        { ico: 'camera', title: '背景图', sub: '自定义背景与插画', status: 'has', act: () => ctx.openApp('beautify') },
        { ico: 'moon', title: '配色深色模式', sub: '自定义主题深浅', status: 'has', act: () => ctx.openApp('settings') },
        { ico: 'sparkle', title: '玻璃质感', sub: '透明度 · 圆角 · 边框', status: 'has', act: () => ctx.openApp('beautify') },
        { ico: 'sun', title: '桌面气象素材', sub: '分别设置背景与主题气象', status: 'has', act: () => ctx.applyDeskWp?.() },
        { ico: 'star', title: '独立图标', sub: '自定义图标与文字配色', status: 'has', act: () => ctx.openApp('beautify') },
        { ico: 'settings', title: '颜色调色', sub: '自定义图标 · 背景 · 文字', status: 'has', act: () => ctx.openApp('beautify') },
      ],
    },
    {
      title: '体验设置', en: 'EXPERIENCE', items: [
        { ico: 'clock', title: '时间设置', sub: '显示时间 · 角色日期感知', status: 'new', act: timePage },
        { ico: 'music', title: '音效设置', sub: '模拟自定义提示音效', status: 'new', act: soundPage },
        { ico: 'shield', title: '全屏模式', sub: '专注聊天时的全屏', status: 'has', act: () => { toast('在聊天页右上角进入全屏'); ctx.openApp('chat'); } },
        { ico: 'home', title: '桌面快捷方式', sub: '把对话添加到手机桌面', status: 'new', act: shortcutPage },
      ],
    },
    {
      title: 'API 与模型', en: 'API & MODEL', items: [
        { ico: 'link', title: 'API 配置', sub: 'Key · Base URL · 模型 ID', status: 'has', act: () => ctx.openApp('settings') },
        { ico: 'hash', title: '模型列表', sub: '拉取 Available 模型', status: 'new', act: modelPage },
        { ico: 'camera', title: '图片识别', sub: '模型图片理解能力', status: 'new', act: visionPage },
        { ico: 'doc', title: '上下文与回复长度', sub: '设置上下文与回复长度', status: 'has', act: () => ctx.openApp('settings') },
        { ico: 'bolt', title: '连接测试', sub: '测试并保存配置', status: 'has', act: () => ctx.openApp('settings') },
      ],
    },
    {
      title: '教程与数据', en: 'GUIDE & DATA', items: [
        { ico: 'sparkle', title: '新手引导', sub: '逐步认识页面功能', status: 'new', act: () => guideFlow(true) },
        { ico: 'doc', title: '功能教程', sub: '聊天 · +号 · 设置说明', status: 'new', act: tutorialPage },
        { ico: 'play', title: 'API 教程视频', sub: '快速获取 API · 手把手', status: 'new', act: apiTutorialPage },
        { ico: 'backup', title: '数据备份', sub: '导出或备份聊天数据', status: 'has', act: () => { ctx.openApp('settings'); toast('在「设置 → 数据管理」里备份'); } },
        { ico: 'trash', title: '存储管理', sub: '查看数据占用', status: 'has', act: () => { ctx.openApp('settings'); toast('在「设置 → 数据管理」里查看占用'); } },
      ],
    },
  ];

  // ---------- 主页 ----------
  function list() {
    barMain();
    const frag = document.createDocumentFragment();
    const hero = el('div', { class: 'fh-hero' });
    hero.innerHTML = `
      <div class="fh-hero__kicker"><i></i>FEATURE OVERVIEW</div>
      <h1><b>功能一览</b><span class="fh-hero__star">☆</span></h1>
      <p>把聊天体验，慢慢调成喜欢的样子。</p>`;
    frag.append(hero);

    GROUPS.forEach((g, gi) => {
      const sec = el('section', { class: 'fh-group' });
      sec.style.animation = `fhRise .5s cubic-bezier(.22,1,.36,1) ${gi * .04}s both`;
      const head = el('div', { class: 'fh-group__head' });
      head.innerHTML = `<h2>${g.title}</h2><span>${g.en}</span><span class="fh-line"></span>`;
      const grid = el('div', { class: 'fh-grid' });
      g.items.forEach(it => {
        const card = el('button', { class: 'fh-card' });
        const tagText = it.status === 'new' ? 'NEW' : '已有';
        const tagCls = it.status === 'new' ? 'is-new' : 'is-has';
        card.innerHTML = `
          <div class="fh-card__top">
            <span class="fh-card__ico">${icon(it.ico)}</span>
            <span class="fh-card__tag ${tagCls}">${tagText}</span>
          </div>
          <h3>${it.title}</h3>
          <p>${it.sub}</p>
          <span class="fh-card__arrow">${icon('chevron')}</span>`;
        card.addEventListener('click', () => it.act());
        grid.append(card);
      });
      sec.append(head, grid);
      frag.append(sec);
    });
    const foot = el('div', { class: 'fh-foot', text: '— 持续更新 ing… —' });
    frag.append(foot);
    mount(frag);

    // 首次进入自动弹新手引导（仅一次）
    if (!kvGet('fhGuideSeen', false)) {
      kvSet('fhGuideSeen', true);
      setTimeout(() => guideFlow(false), 450);
    }
  }

  // ---------- 子页外壳 ----------
  function subShell(title, buildBody) {
    barSub(title);
    const wrap = el('div', { class: 'fh-sub' });
    buildBody(wrap);
    mount(wrap);
    return wrap;
  }

  // ---------- 群聊 ----------
  function groupPage() {
    subShell('群聊', (wrap) => {
      const groups = kvGet('fhGroups', []);
      const box = el('div', {});
      box.innerHTML = `<div class="fh-sec"><h4>创建群组</h4><p>设置群名与世界观，让角色们在同一个群里互动。</p></div>`;
      const form = el('div', { class: 'fh-card-static' });
      form.innerHTML = `
        <input class="fh-input" id="g-name" placeholder="群名，例如：深夜聊天室" style="margin-bottom:10px" />
        <input class="fh-input" id="g-world" placeholder="群世界观 / 设定（可选）" style="margin-bottom:10px" />
        <input class="fh-input" id="g-members" placeholder="@成员，用逗号分隔（可选）" style="margin-bottom:12px" />
        <button class="fh-btn" id="g-add" style="width:100%">创建群组</button>`;
      box.append(form);
      const listBox = el('div', { class: 'fh-sec' });
      listBox.innerHTML = `<h4>我的群组 <span class="fh-badge">${groups.length}</span></h4>`;
      groups.forEach((g, idx) => {
        const row = el('div', { class: 'fh-card-static' });
        row.innerHTML = `<div class="fh-row">
          <span class="fh-row__ico">${icon('chat')}</span>
          <div class="fh-row__txt"><b>${escapeHtml(g.name || '未命名群')}</b><span>${escapeHtml((g.world || '暂无群设定').slice(0, 30))} · ${(g.members || []).length} 位成员</span></div>
        </div>`;
        const del = el('button', { class: 'fh-btn fh-btn--ghost', text: '删除' });
        del.addEventListener('click', async () => {
          const ok = await ctx.confirm('删除群组？', `「${g.name}」将被移除。`, { okText: '删除', danger: true });
          if (ok) { const all = kvGet('fhGroups', []); all.splice(idx, 1); kvSet('fhGroups', all); toast('已删除'); groupPage(); }
        });
        row.append(del);
        listBox.append(row);
      });
      if (!groups.length) listBox.append(el('p', { class: 'fh-hint', text: '还没有群组，先在上面创建一个吧。' }));
      form.querySelector('#g-add').addEventListener('click', () => {
        const name = form.querySelector('#g-name').value.trim();
        if (!name) { toast('请填写群名'); return; }
        const world = form.querySelector('#g-world').value.trim();
        const members = form.querySelector('#g-members').value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const all = kvGet('fhGroups', []);
        all.unshift({ id: store.uid(), name, world, members, createdAt: Date.now() });
        kvSet('fhGroups', all);
        toast('群组已创建'); groupPage();
      });
      wrap.append(box, listBox);
    });
  }

  // ---------- 表情包 ----------
  const EMOJI_PRESETS = [
    { e: '🥹', d: '委屈但可爱' }, { e: '😌', d: '安心' }, { e: '🥰', d: '喜欢你' },
    { e: '😴', d: '困了' }, { e: '😎', d: '酷' }, { e: '🥺', d: '求你了' },
    { e: '😭', d: '哭了' }, { e: '🤔', d: '思考中' }, { e: '😏', d: '坏笑' },
    { e: '🫣', d: '偷看' }, { e: '😇', d: '无辜' }, { e: '🤗', d: '抱抱' },
  ];
  async function stickerPage() {
    subShell('表情包', (wrap) => {
      const custom = kvGet('fhStickers', []);
      const box = el('div', {});
      box.innerHTML = `<div class="fh-sec"><h4>表情与释义 <span class="fh-badge">点按复制</span></h4><p>点一个表情即可复制，可自定义表情与释义。</p></div>`;
      const grid = el('div', { class: 'fh-sticker-grid' });
      [...custom, ...EMOJI_PRESETS].forEach(s => {
        const b = el('button', { class: 'fh-sticker', title: s.d });
        b.innerHTML = `<span class="fh-sticker__emo">${escapeHtml(s.e)}</span><span class="fh-sticker__def">${escapeHtml(s.d || '')}</span>`;
        b.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(s.e); toast('已复制 ' + s.e); }
          catch (_) { toast(s.e + ' · ' + (s.d || '')); }
        });
        grid.append(b);
      });
      const add = el('button', { class: 'fh-sticker fh-sticker-add' });
      add.innerHTML = `<span class="fh-sticker__emo">＋</span><span class="fh-sticker__def">自定义</span>`;
      add.addEventListener('click', () => {
        const pane = el('div', { class: 'fh-card-static' });
        pane.innerHTML = `<input class="fh-input" id="se" placeholder="表情符号，如 🦊" style="margin-bottom:10px"/>
          <input class="fh-input" id="sd" placeholder="释义，如 小狐狸" style="margin-bottom:10px"/>
          <button class="fh-btn" id="ssave" style="width:100%">保存表情</button>`;
        grid.children[grid.children.length - 1].before(pane);
        pane.querySelector('#ssave').addEventListener('click', () => {
          const e = pane.querySelector('#se').value.trim();
          const d = pane.querySelector('#sd').value.trim();
          if (!e) { toast('请填表情符号'); return; }
          const all = kvGet('fhStickers', []);
          all.unshift({ e, d });
          kvSet('fhStickers', all);
          toast('已保存'); stickerPage();
        });
      });
      grid.append(add);
      box.append(grid);
      wrap.append(box);
    });
  }

  // ---------- 时间设置 ----------
  function timePage() {
    subShell('时间设置', (wrap) => {
      const card = el('div', { class: 'fh-card-static' });
      const showTime = kvGet('fhShowTime', true);
      const senseDate = kvGet('fhSenseDate', true);
      card.innerHTML = `
        <div class="fh-row">
          <span class="fh-row__ico">${icon('clock')}</span>
          <div class="fh-row__txt"><b>显示消息时间</b><span>在气泡下显示发送时间</span></div>
          <input class="switch" type="checkbox" id="t-show" ${showTime ? 'checked' : ''}/>
        </div>
        <div class="fh-row">
          <span class="fh-row__ico">${icon('calendar')}</span>
          <div class="fh-row__txt"><b>角色感知日期时间</b><span>关闭后角色不会读取设备日期</span></div>
          <input class="switch" type="checkbox" id="t-sense" ${senseDate ? 'checked' : ''}/>
        </div>
        <p class="fh-hint">「角色感知日期时间」会在每轮对话把当前日期注入提示词；关闭后角色不知道今天几号，适合不限定现实时间的剧本。</p>`;
      card.querySelector('#t-show').addEventListener('change', e => { kvSet('fhShowTime', e.target.checked); toast(e.target.checked ? '已开启时间显示' : '已隐藏时间'); });
      card.querySelector('#t-sense').addEventListener('change', e => { kvSet('fhSenseDate', e.target.checked); toast(e.target.checked ? '角色将感知日期' : '角色不再感知日期'); });
      wrap.append(card);
    });
  }

  // ---------- 音效设置（复用全局 sound 模块，支持上传）----------
  function soundPage() {
    subShell('音效设置', (wrap) => {
      wrap.append(sound.panel());
    });
  }

  // ---------- 桌面快捷方式 ----------
  function shortcutPage() {
    subShell('桌面快捷方式', (wrap) => {
      const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
      const card = el('div', { class: 'fh-card-static' });
      card.innerHTML = `
        <div class="fh-sec"><h4>把对话添加到手机桌面</h4>
        <p>${standalone ? '✓ 当前已在独立窗口（PWA）中运行。' : '像 App 一样，从桌面一键打开小手机。'}</p></div>
        <div class="fh-row"><span class="fh-row__ico">${icon('phone')}</span><div class="fh-row__txt"><b>iPhone / iPad（Safari）</b><span>点底部「分享」→「添加到主屏幕」→「添加」</span></div></div>
        <div class="fh-row"><span class="fh-row__ico">${icon('settings')}</span><div class="fh-row__txt"><b>安卓（Chrome）</b><span>点右上角「⋮」→「添加到主屏幕」→「安装」</span></div></div>
        <p class="fh-hint">添加后从桌面图标打开，即可全屏使用、不显示浏览器地址栏。</p>`;
      const btn = el('button', { class: 'fh-btn', text: '安装 / 添加到主屏幕' });
      btn.style.width = '100%';
      btn.addEventListener('click', async () => {
        if (window.__fhInstallPrompt) {
          window.__fhInstallPrompt.prompt();
          const { outcome } = await window.__fhInstallPrompt.userChoice;
          toast(outcome === 'accepted' ? '已添加' : '已取消');
          window.__fhInstallPrompt = null;
        } else {
          toast(standalone ? '已经在桌面模式中' : '请使用浏览器菜单中的「添加到主屏幕」');
        }
      });
      card.append(btn);
      wrap.append(card);
    });
  }

  // ---------- 模型列表 ----------
  async function modelPage() {
    subShell('模型列表', (wrap) => {
      const card = el('div', { class: 'fh-card-static' });
      const status = el('div', { class: 'fh-hint', text: '从当前 API 地址拉取可用模型（OpenAI 兼容 /v1/models）。' });
      const list = el('div', {});
      const btn = el('button', { class: 'fh-btn', text: '拉取模型列表' });
      btn.style.width = '100%';
      btn.addEventListener('click', async () => {
        const cfg = await getConfig();
        if (!cfg.baseUrl) { toast('请先到「模型接口」填写 Base URL'); return; }
        btn.disabled = true; btn.textContent = '拉取中…'; status.textContent = '正在请求…';
        try {
          const url = cfg.baseUrl.replace(/\/+$/, '') + '/models';
          const res = await fetch(url, { headers: { Authorization: 'Bearer ' + (cfg.apiKey || '') } });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.json();
          const models = (data.data || []).map(m => m.id).filter(Boolean).sort();
          if (!models.length) throw new Error('返回列表为空');
          kvSet('fhModels', models);
          status.textContent = `共 ${models.length} 个模型 · 点选设为当前模型`;
          list.innerHTML = '';
          models.forEach(id => {
            const row = el('div', { class: 'fh-model' + (id === cfg.model ? ' on' : '') });
            row.innerHTML = `<div><b>${escapeHtml(id)}</b><small>${id === cfg.model ? '当前使用' : '点击使用'}</small></div><i></i>`;
            row.addEventListener('click', async () => {
              await setConfig({ model: id });
              kvSet('fhSelectedModel', id);
              ctx.emit?.('config-changed');
              toast('已设为当前模型：' + id);
              list.querySelectorAll('.fh-model').forEach(x => x.classList.toggle('on', x === row));
            });
            list.append(row);
          });
          toast('拉取成功');
        } catch (e) {
          status.textContent = '拉取失败：' + (e.message || e) + '（检查地址与 Key）';
          toast('拉取失败', 3000);
        } finally { btn.disabled = false; btn.textContent = '重新拉取'; }
      });
      card.append(status, btn, el('div', { style: { height: '12px' } }), list);
      wrap.append(card);
    });
  }

  // ---------- 图片识别 ----------
  function visionPage() {
    subShell('图片识别', (wrap) => {
      const on = kvGet('fhVision', true);
      const card = el('div', { class: 'fh-card-static' });
      card.innerHTML = `
        <div class="fh-row">
          <span class="fh-row__ico">${icon('camera')}</span>
          <div class="fh-row__txt"><b>图片理解能力</b><span>发送图片时一并交给模型识别</span></div>
          <input class="switch" type="checkbox" id="v-on" ${on ? 'checked' : ''}/>
        </div>
        <label class="fh-sec" style="display:block"><h4>识图提示词</h4>
          <input class="fh-input" id="v-prompt" placeholder="例如：描述这张图片的内容" value="${escapeHtml(kvGet('fhVisionPrompt', '请描述这张图片的内容，并结合我们的对话给出回应。'))}"/>
        </label>
        <p class="fh-hint">开启后，通过聊天「+」发送的图片会以 base64 数据 URL 附带在消息里；是否真正支持识图取决于你填写的模型是否具备视觉能力。</p>`;
      card.querySelector('#v-on').addEventListener('change', e => { kvSet('fhVision', e.target.checked); toast(e.target.checked ? '图片识别已开启' : '图片识别已关闭'); });
      card.querySelector('#v-prompt').addEventListener('change', e => { kvSet('fhVisionPrompt', e.target.value.trim()); toast('提示词已保存'); });
      wrap.append(card);
    });
  }

  // ---------- 新手引导 ----------
  function guideFlow(force) {
    const phone = document.getElementById('phone') || root.closest('#phone') || root.parentElement;
    window.fhGuideStart = guideFlow;   // 供总设置里的「新手引导」入口调用
    if (!phone) { toast('引导不可用'); return; }
    let old = phone.querySelector('.fh-guide');
    if (old) old.remove();
    const steps = [
      { t: '欢迎来到小手机', d: '这是一台装在浏览器里的手机。接下来几步，带你认识它的核心玩法。' },
      { t: '桌面与 Dock', d: '中间是应用网格，底部 Dock 常驻常用 App。长按图标可拖动排序。' },
      { t: '聊天是核心', d: '打开「消息」，挑一个角色开始对话；输入框「+」里有图片、转账等玩法。' },
      { t: '调成你喜欢的样子', d: '「设置」里改外观、配 API；「功能一览」汇总了全部功能，随时回来看看。' },
    ];
    let i = 0;
    const mask = el('div', { class: 'fh-guide' });
    const card = el('div', { class: 'fh-guide__card' });
    mask.append(card);
    function paint() {
      const s = steps[i];
      card.innerHTML = `
        <div class="fh-guide__step">新手引导 · ${i + 1} / ${steps.length}</div>
        <h3>${s.t}</h3>
        <p>${s.d}</p>
        <div class="fh-guide__dots">${steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="fh-guide__acts">
          <button class="fh-btn fh-btn--ghost" id="gd-skip">跳过</button>
          <button class="fh-btn" id="gd-next">${i === steps.length - 1 ? '开始体验' : '下一步'}</button>
        </div>`;
      card.querySelector('#gd-skip').addEventListener('click', close);
      card.querySelector('#gd-next').addEventListener('click', () => { if (i === steps.length - 1) close(); else { i++; paint(); } });
    }
    function close() { mask.classList.remove('show'); setTimeout(() => mask.remove(), 320); kvSet('fhGuideSeen', true); }
    phone.append(mask);
    requestAnimationFrame(() => mask.classList.add('show'));
    paint();
  }

  // ---------- 功能教程 ----------
  function tutorialPage() {
    subShell('功能教程', (wrap) => {
      const card = el('div', { class: 'fh-card-static' });
      card.innerHTML = `
        <div class="fh-sec"><h4>① 开始一段聊天</h4><p>打开「消息」→ 点右上角或新建 → 从角色库挑选角色，即可开始对话。角色会按你设定的人设、口吻回复。</p></div>
        <div class="fh-sec"><h4>② 输入框「+」能做什么</h4><p>发送图片、转账、更换聊天背景；右上角「···」里有聊天设置、置顶、删除等消息管理。</p></div>
        <div class="fh-sec"><h4>③ 三点菜单 · 聊天设置</h4><p>字号、气泡样式、壁纸、上下文条数、双语翻译、主动发信息、角色状态、收藏消息，都在这里即改即存。</p></div>
        <div class="fh-sec"><h4>④ 让角色更像</h4><p>「人设卡」编辑角色头像与人设；「世界书」写世界观与开场白；「记忆」让角色记住关键信息。</p></div>
        <div class="fh-sec"><h4>⑤ 设置里配好 API</h4><p>「设置 → 模型接口」填 Base URL、Key、模型，点「测试连接」确认可用；「功能一览 → 模型列表」可一键拉取模型。</p></div>
        <p class="fh-hint">所有数据只保存在本机浏览器，不会上传。记得在「数据管理」里定期备份。</p>`;
      wrap.append(card);
    });
  }

  // ---------- API 教程 ----------
  function apiTutorialPage() {
    subShell('API 教程', (wrap) => {
      const cfg = kvGet('fhApiGuide', {});
      const card = el('div', { class: 'fh-card-static' });
      card.innerHTML = `
        <div class="fh-sec"><h4>快速获取 API（图文步骤）</h4>
        <p>1. 选择一家兼容 OpenAI 格式的服务商，注册并登录。</p>
        <p>2. 在控制台创建 API Key，复制保存好（通常只显示一次）。</p>
        <p>3. 记下接口地址 Base URL，例如 <b>https://api.openai.com/v1</b>。</p>
        <p>4. 选一个模型名，例如 <b>gpt-4o-mini</b>。</p>
        <p>5. 回到「设置 → 模型接口」填入，点「测试连接」看到回复即成功。</p></div>
        <div class="fh-sec"><h4>常用服务商预设</h4>
        <p>「模型接口」页底部有一键预设按钮，点一下自动填好地址与模型，只剩 Key 需要你填。</p></div>
        <p class="fh-hint">说明：本页为图文教程，不含外部视频资源；按步骤操作即可完成配置。</p>`;
      const btn = el('button', { class: 'fh-btn', text: '去填写 API 配置' });
      btn.style.width = '100%';
      btn.addEventListener('click', () => ctx.openApp('settings'));
      card.append(btn);
      wrap.append(card);
    });
  }

  // 捕获安装事件，供桌面快捷方式使用
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__fhInstallPrompt = e; });

  await list();
}
