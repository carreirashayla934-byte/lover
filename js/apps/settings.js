// 设置 App：iOS 风格分组列表。分组含「连接 / 个性化 / 数据」。
// 模型接口配置保留原有能力，作为子页；数据管理为独立子页（深色 iOS 风格）。
import { el, iconDuo as icon, toast, escapeHtml } from '../ui.js?v=20261228122243';
import * as store from '../store.js?v=20261228122243';
import { kvGet, kvSet } from '../store.js?v=20261228122243';
const { getAll: storeGetAll, put: storePut, del: storeDel, uid: storeUid } = store;
import { API_DEFAULTS, getConfig, setConfig, chatReady, streamChat, getUsageStats, getUsageLog, clearUsageStats, estimateCost, resolvePrice } from '../api.js?v=20261228122243';
import { render as renderDataManage } from './datamanage.js?v=20261228122243';
import { render as renderRegex } from './regex.js?v=20261228122243';
import { getPermission, requestPermission, sendTestNotification } from '../notify.js?v=20261228122243';
import * as ka from '../system/keepalive.js?v=20261228122243';
import * as msgPopup from '../msg-popup.js?v=20261228122243';
import * as preset from '../preset.js?v=20261228122243';
import * as panels from '../feature-panels.js?v=20261228122243';
import { renderFeatureCenter, CENTER_GROUPS, CENTER_ROW_COUNT } from './feature-center.js?v=20261228122243';
import * as sound from '../sound.js?v=20261228122243';
import { getVecConfig, setVecConfig, vecReady, testVector } from '../vector-api.js?v=20261228122243';
import { vectorStats, rebuildVectors } from '../memory-engine.js?v=20261228122243';

export const id = 'settings';
export const name = '设置';
export const iconName = 'settings';

const PRESETS = [
  { name: 'OpenAI',        baseUrl: 'https://api.openai.com/v1',      model: 'gpt-4o-mini' },
  { name: 'DeepSeek',      baseUrl: 'https://api.deepseek.com/v1',   model: 'deepseek-chat' },
  { name: '通义千问',      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { name: '智谱 GLM',      baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { name: 'Moonshot',      baseUrl: 'https://api.moonshot.cn/v1',    model: 'moonshot-v1-8k' },
];

export async function render(root, ctx) {
  const win = root.parentElement;
  const bar = root.parentElement.querySelector('.appbar');
  const titleEl = bar.querySelector('.appbar__title');
  const actionsEl = bar.querySelector('.appbar__actions');
  const homeEl = bar.querySelector('.appbar__home');

  const iconBtn = (name, title, onClick) => {
    const b = el('button', { class: 'icon-btn', title });
    b.innerHTML = icon(name);
    b.addEventListener('click', onClick);
    return b;
  };
  function setBar(title, actions = []) {
    titleEl.textContent = title;
    actionsEl.innerHTML = '';
    actions.forEach(a => actionsEl.append(a));
  }
  const backAction = () => [iconBtn('back', '返回', () => main())];
  const vecReadyLocal = async () => vecReady(await getVecConfig());

  // 顶栏统一规则：一个界面只保留一个退出键，铺平不叠加。
  // 主页：显示标题 + 回桌面小房子（唯一退出键）；
  // 普通子页：隐藏小房子，只用右上角返回（唯一退出键，回上一级）；
  // 自带顶栏的子页（面具/正则）：整条 appbar 隐藏，用页面自己的顶栏（唯一返回键），铺满到顶部。
  function barHome() {            // 主页：标题 + 唯一小房子
    bar.style.display = '';
    homeEl.style.display = '';
    root.classList.remove('app-flat');
    setBar(name);
  }
  function barSub(title) {        // 普通子页：唯一返回键
    bar.style.display = '';
    homeEl.style.display = 'none';
    root.classList.remove('app-flat');
    setBar(title, backAction());
  }
  function barFlat() {            // 自带顶栏子页：整条让位给页面顶栏
    bar.style.display = 'none';
    root.classList.add('app-flat');
  }

  function row({ id, ico, icoColor, label, value = '', arrow = true, onClick }) {
    const b = el('button', { class: 'ios-row', id });
    b.innerHTML = `
      <span class="ios-row__ico ${icoColor ? 'ios-row__ico--' + icoColor : ''}">${icon(ico)}</span>
      <span class="ios-row__label">${label}</span>
      ${value ? `<span class="ios-row__value">${escapeHtml(value)}</span>` : ''}
      ${arrow ? `<span class="ios-row__arrow">${icon('chevron')}</span>` : ''}`;
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function group(title, rows) {
    const g = el('div', { class: 'ios-group' });
    if (title) g.append(el('div', { class: 'ios-group__title', text: title }));
    const card = el('div', { class: 'ios-group__card' });
    rows.forEach(r => card.append(r));
    g.append(card);
    return g;
  }

  // ---------- 主页 ----------
  async function main() {
    win.classList.remove('win-ios'); // 设置跟随全局主题（浅/深双套）
    root.classList.remove('app-dm');
    root.classList.add('app-settings', 'ios-settings');
    root.classList.remove('fc-host');
    barHome();
    const cfg = await getConfig();
    const deviceName = kvGet('deviceName', '我的小手机');
    const wallpaper = kvGet('wallpaper', 'light');
    const isDark = wallpaper === 'dark';
    const themeName = { light: '浅色', dark: '深色', warm: '暖色' }[wallpaper] || '浅色';

    const wrap = el('div', { class: 'iset-root' });

    // 顶部身份卡：动态跟随当前激活面具的头像与名字，整张卡点击进入面具子页（唯一交互）
    // 头像只用用户上传图（webp dataURL），未上传显示人形占位——绝不裁图/emoji。
    let activeMask = null;
    try {
      const masks = await storeGetAll('masks');
      const activeId = kvGet('activeMaskId', '');
      activeMask = masks.find(m => m.id === activeId) || masks[0] || null;
    } catch (e) { activeMask = null; }
    const mName = activeMask?.name || '我';
    const mAvatar = (activeMask?.avatar && activeMask.avatar.startsWith('data:')) ? activeMask.avatar : '';
    const mNet = activeMask?.netName || '';
    const mAge = activeMask?.age || '';
    const mBg = (activeMask?.bg || activeMask?.description || '').replace(/\s+/g, ' ').trim();
    const ageText = mAge ? (/\d/.test(mAge) && !/岁/.test(mAge) ? mAge + '岁' : mAge) : '';
    const mSub = [mNet ? '网名 ' + mNet : '', ageText].filter(Boolean).join(' · ')
      || mBg.slice(0, 18) || '点按设置你的用户面具';
    const card = el('button', { class: 'iset-idcard iset-idcard--dynamic', id: 'iset-mask-entry', title: '进入用户面具' });
    card.innerHTML = `
      <span class="iset-idcard__label">用户面具 <em>USER MASK</em></span>
      <span class="iset-idcard__main">
        <span class="iset-idcard__avatar${mAvatar ? '' : ' avatar--placeholder'}"${mAvatar ? ` style="background-image:url('${mAvatar}')"` : ''}>${mAvatar ? '' : icon('user')}</span>
        <span class="iset-idcard__id">
          <span class="iset-idcard__name">${escapeHtml(mName)}</span>
          <span class="iset-idcard__sub">${escapeHtml(mSub)}</span>
        </span>
        <span class="iset-idcard__arrow">${icon('chevron')}</span>
      </span>`;
    card.addEventListener('click', openMasks);
    wrap.append(card);

    // 深色模式独立开关卡（素材第二行的胶囊开关）
    const darkCard = el('div', { class: 'iset-row' });
    darkCard.innerHTML = `
      <span class="iset-row__ico">${icon('moon')}</span>
      <span class="iset-row__label">深色模式</span>`;
    const sw = el('div', { class: `iset-switch ${isDark ? 'is-on' : ''}`, id: 'iset-dark' });
    sw.innerHTML = '<i></i>';
    sw.addEventListener('click', async () => {
      const next = sw.classList.contains('is-on') ? 'light' : 'dark';
      sw.classList.toggle('is-on', next === 'dark');
      await kvSet('wallpaper', next);
      ctx.applyWallpaper?.(next);
      toast(next === 'dark' ? '已切换到深色' : '已切换到浅色');
    });
    darkCard.append(sw);
    wrap.append(darkCard);

    // 全局玻璃主题：一键切，整台手机（含设置）每个界面都变玻璃；和 美化 › 玻璃质感 是同一个开关
    const { getGlassTex, setGlassTex } = await import('../glass.js?v=20261228122243');
    const glassCard = el('div', { class: 'iset-row iset-glass' });
    const TEX = [['off', '关闭'], ['frosted', '雾面'], ['clear', '清透'], ['deep', '深玻璃'], ['auto', '自适应']];
    glassCard.innerHTML = `<span style="display:flex;align-items:center;gap:12px"><span class="iset-row__ico"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="5"/><path d="M8 15l7-7M11 16l5-5" stroke-linecap="round"/></svg></span><span class="iset-row__label">玻璃主题 · 全局</span></span>
      <div class="tex-row" role="radiogroup">${TEX.map(([k, n]) => `<button type="button" role="radio" class="tex-pill" data-tex="${k}">${n}</button>`).join('')}</div>`;
    const paintG = v => glassCard.querySelectorAll('.tex-pill').forEach(b => { const on = b.dataset.tex === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    paintG(getGlassTex());
    glassCard.querySelectorAll('.tex-pill').forEach(b => b.addEventListener('click', async () => { paintG(await setGlassTex(b.dataset.tex)); toast(b.dataset.tex === 'off' ? '已关闭玻璃主题' : '玻璃主题：' + b.textContent); }));
    wrap.append(glassCard);

    // iOS 分组卡片：一张白卡内多行、细线分隔；图标黑白方块（跟随主题反色）
    wrap.append(el('div', { class: 'iset-group__title', text: '设备' }));
    const g1 = el('div', { class: 'iset-card' });
    const perm = getPermission();
    const permText = { granted: '已允许', denied: '已拒绝', default: '未开启', unsupported: '不支持' }[perm] || '未开启';
    g1.append(
      isetRow({ ico: 'user', label: '个人信息', value: deviceName, onClick: devicePanel }),
      isetRow({ ico: 'sun', label: '外观主题', value: themeName, onClick: appearancePanel }),
      isetRow({ ico: 'bell', label: '浏览器通知', value: permText, onClick: notifyPanel }),
    );
    wrap.append(g1);

    wrap.append(el('div', { class: 'iset-group__title', text: '连接与数据' }));
    const g2 = el('div', { class: 'iset-card' });
    let wbCount = 0;
    try { wbCount = (await storeGetAll('worldbooks')).filter(x => x && Array.isArray(x.entries)).length; } catch (_) {}
    g2.append(
      isetRow({ ico: 'memory', label: '世界书', value: wbCount ? `${wbCount} 本` : '', onClick: () => ctx.openApp('world') }),
      isetRow({ ico: 'link', label: '模型接口', value: chatReady(cfg) ? '已连接' : '未配置', onClick: apiPanel }),
      isetRow({ ico: 'sparkle', label: '向量记忆接口', value: (await vecReadyLocal()) ? '单开 · 已配置' : '单开 · 未配置', onClick: vecApiPanel }),
      isetRow({ ico: 'doc', label: '提示词预设', value: preset.isOn() ? '已启用' : '已停用', onClick: presetPanel }),
      isetRow({ ico: 'hash', label: '正则规则', value: '回复清洗', onClick: regexPanel }),
      isetRow({ ico: 'backup', label: '数据管理', value: '占用 · 备份 · 清理', onClick: dataPage }),
      isetRow({ ico: 'music', label: '网易云音乐', value: neteaseLabel(), onClick: neteasePanel }),
      isetRow({ ico: 'music', label: 'QQ 音乐', value: qqLabel(), onClick: qqPanel }),
      isetRow({ ico: 'link', label: '显示模式自检', value: '栏 · 版本 · 容器', onClick: () => {
        if (window.pbOpenDiag) { window.pbOpenDiag(); return; }
        import('../diag.js?v=20261228122243').then(m => m.openDiag()).catch(() => toast('自检模块加载失败'));
      } }),
    );
    wrap.append(g2);

    // 群聊 / 表情 / 时间 / 图片识别归到「聊天工具」（聊天里也能进），其余归总设置
    wrap.append(el('div', { class: 'iset-group__title', text: '功能与工具' }));
    const g3 = el('div', { class: 'iset-card' });
    g3.append(
      isetRow({ ico: 'grid', label: '全部功能', value: `${CENTER_ROW_COUNT} 项 · 已合并`, onClick: featureCenterPage }),
      isetRow({ ico: 'music', label: '音效设置', value: sound.isOn() ? '已开启' : '已关闭', onClick: () => panelPage('音效设置', () => panels.soundPanel()) }),
      isetRow({ ico: 'hash', label: '模型列表', value: '拉取 / 选用', onClick: () => panelPage('模型列表', () => panels.modelPanel(ctx)) }),
      isetRow({ ico: 'home', label: '桌面快捷方式', value: '添加到主屏', onClick: () => panelPage('桌面快捷方式', () => panels.shortcutPanel()) }),
      isetRow({ ico: 'sparkle', label: '新手引导', value: '四步认识', onClick: () => panelPage('新手引导', () => panels.guidePanel()) }),
      isetRow({ ico: 'doc', label: '功能教程', value: '玩法说明', onClick: () => panelPage('功能教程', () => panels.tutorialPanel()) }),
      isetRow({ ico: 'play', label: 'API 教程', value: '快速获取 Key', onClick: () => panelPage('API 教程', () => panels.apiTutorialPanel(ctx)) }),
    );
    wrap.append(g3);

    wrap.append(el('div', { class: 'iset-foot', text: 'Mini Phone · 功能统一收在设置 · 数据仅保存在本机浏览器' }));

    root.innerHTML = '';
    root.append(wrap);
  }

  // iOS 分组卡内的行：细线分隔、低饱和图标色块
  function isetRow({ id, ico, tone, label, value = '', onClick }) {
    const b = el('button', { class: 'iset-line', id });
    b.innerHTML = `
      <span class="iset-row__ico ${tone ? 'iset-row__ico--' + tone : ''}">${icon(ico)}</span>
      <span class="iset-row__label">${label}</span>
      ${value ? `<span class="iset-row__value">${escapeHtml(value)}</span>` : ''}
      <span class="iset-row__arrow">${icon('chevron')}</span>`;
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  // ---------- 通用功能面板子页（复用 feature-panels 共享实现）----------
  function panelPage(title, build) {
    barSub(title);
    root.classList.remove('app-dm');
    root.innerHTML = '';
    const pane = el('div', { class: 'ios-form fp-host' });
    try { pane.append(build(ctx)); }
    catch (e) { pane.append(el('p', { class: 'ios-hint', text: '面板加载失败：' + (e.message || e) })); }
    root.append(pane);
  }

  // ---------- 全部功能（合并入口）----------
  // 散落在「功能一览 / 聊天工具 / 内心档案 / 各配置弹层」的功能，统一从这里进去。
  // dispatch 只做分派：app 走 ctx.openApp，sub/panel 走本文件已有子页与共享面板，fn 走全局入口。
  const PANEL_MAP = {
    sound:      ['音效设置',     () => panels.soundPanel()],
    model:      ['模型列表',     () => panels.modelPanel(ctx)],
    shortcut:   ['桌面快捷方式', () => panels.shortcutPanel()],
    guide:      ['新手引导',     () => panels.guidePanel()],
    tutorial:   ['功能教程',     () => panels.tutorialPanel()],
    apiTutorial:['API 教程',     () => panels.apiTutorialPanel(ctx)],
    time:       ['时间设置',     () => panels.timePanel()],
    sticker:    ['表情包',       () => panels.stickerPanel()],
    group:      ['群聊 / @成员', () => panels.groupPanel(ctx)],
    vision:     ['图片识别',     () => panels.visionPanel()],
  };
  const SUB_MAP = { api: apiPanel, vec: vecApiPanel, preset: presetPanel, regex: regexPanel,
    data: dataPage, notify: notifyPanel, appearance: appearancePanel, device: devicePanel };
  function dispatchAct(act) {
    if (!act) return;
    try {
      if (act.t === 'app') return ctx.openApp?.(act.v);
      if (act.t === 'sub') return SUB_MAP[act.v]?.();
      if (act.t === 'panel') { const [title, build] = PANEL_MAP[act.v] || []; if (build) return panelPage(title, build); }
      if (act.t === 'fn') {
        if (act.v === 'diag') return window.pbOpenDiag ? window.pbOpenDiag()
          : import('../diag.js?v=20261228122243').then(m => m.openDiag()).catch(() => toast('自检模块加载失败'));
        if (act.v === 'archive') return window.pbOpenInnerArchive?.();
        if (act.v === 'linkage') return window.pbOpenInnerArchive?.({ tab: 'links' });
      }
      toast('暂不可用');
    } catch (e) { toast('打开失败：' + (e?.message || e)); }
  }
  function featureCenterPage() {
    barSub('全部功能');
    root.classList.remove('app-dm');
    root.classList.add('fc-host');
    root.innerHTML = '';
    root.append(renderFeatureCenter(dispatchAct));
    root.scrollTop = 0;
  }

  // ---------- 浏览器通知子页 ----------
  async function notifyPanel() {
    barSub('浏览器通知');
    root.classList.remove('app-dm');
    root.innerHTML = '';
    const pane = el('div', { class: 'ios-form' });

    async function paint() {
      const perm = getPermission();
      const map = {
        granted: { label: '已允许', desc: '系统通知已开启，提醒事项到点会弹出系统通知。', cls: 'is-ok' },
        denied: { label: '已拒绝', desc: '浏览器已拒绝通知。请到浏览器/网站设置里手动允许后重试。', cls: 'is-bad' },
        default: { label: '未开启', desc: '开启后，提醒事项到点会弹出系统通知（未开启时仍有应用内提示）。', cls: 'is-idle' },
        unsupported: { label: '不支持', desc: '当前浏览器不支持系统通知，将只用应用内提示。', cls: 'is-bad' },
      }[perm] || { label: '未开启', desc: '', cls: 'is-idle' };
      pane.innerHTML = `
        <div class="ios-group__title">通知权限</div>
        <div class="ntf-status ${map.cls}">
          <span class="ntf-status__ico">${icon('bell')}</span>
          <div class="ntf-status__body">
            <b class="ntf-status__label">${map.label}</b>
            <span class="ntf-status__desc">${map.desc}</span>
          </div>
        </div>
        <div class="ios-form__btns">
          <button class="ios-bigbtn" id="ntf-enable"${perm === 'granted' || perm === 'unsupported' ? ' disabled' : ''}>${perm === 'denied' ? '重试申请权限' : '开启浏览器通知'}</button>
          <button class="ios-bigbtn ios-bigbtn--ghost" id="ntf-test">发送测试通知</button>
        </div>
        <div class="ios-hint">系统通知由浏览器接管：手机需允许本网站通知、且页面保持可接收状态；锁屏/后台弹出取决于系统设置。</div>
        <div class="ios-group__title">应用内消息弹窗</div>
        <div class="iset-card">
          <div class="iset-row">
            <span class="iset-row__ico">${icon('chat')}</span>
            <span class="iset-row__label">消息弹窗</span>
            <label class="switch"><input type="checkbox" id="mp-enabled" ${msgPopup.isEnabled() ? 'checked' : ''} /><span class="switch__track"></span></label>
          </div>
        </div>
        <div class="ios-hint">开启后：AI 主动来信，或你发消息后切到别的界面、回复到达时，会在屏幕顶部弹出玻璃质感横幅，点击可回到对话。正在聊天页时不弹。</div>
        <div class="ios-form__btns">
          <button class="ios-bigbtn ios-bigbtn--ghost" id="mp-preview">预览弹窗</button>
        </div>
        <div class="ios-group__title">后台保活</div>
        <div class="iset-card">
          <div class="iset-row">
            <span class="iset-row__ico">${icon('bell')}</span>
            <span class="iset-row__label">后台保活 <small class="ka-st">${ka.isRunning() ? '运行中' : ka.isOn() ? '等你点一下屏幕' : ''}</small></span>
            <label class="switch"><input type="checkbox" id="ka-on" ${ka.isOn() ? 'checked' : ''} /><span class="switch__track"></span></label>
          </div>
          <div class="iset-row">
            <span class="iset-row__ico">${icon('sparkle')}</span>
            <span class="iset-row__label">开着小手机时屏幕不熄</span>
            <label class="switch"><input type="checkbox" id="ka-awake" ${kvGet('keepAwake', false) ? 'checked' : ''} /><span class="switch__track"></span></label>
          </div>
        </div>
        <div class="ios-hint">开启后切到别的 App 或锁屏，小手机仍在后台运行，AI 主动来信、定时消息照常到（锁屏控制中心会出现「小手机 · 后台运行中」）。会多耗一点电。放歌、打电话会把它挤掉，回来点一下屏幕自动续上。彻底关掉网页后要收消息，请用「后台推送」。</div>`;
      const enable = pane.querySelector('#ntf-enable');
      if (enable) enable.addEventListener('click', async () => {
        const p = await requestPermission();
        toast(p === 'granted' ? '浏览器通知已开启' : (p === 'denied' ? '通知被拒绝，请在网站设置里允许' : '未获得通知权限'));
        await paint();
      });
      pane.querySelector('#ntf-test').addEventListener('click', async () => {
        await sendTestNotification();
        await paint();
      });
      pane.querySelector('#mp-enabled')?.addEventListener('change', (e) => {
        msgPopup.setEnabled(e.target.checked);
        toast(e.target.checked ? '消息弹窗已开启' : '消息弹窗已关闭');
      });
      pane.querySelector('#ka-on')?.addEventListener('change', async (e) => {
        const ok = await ka.setOn(e.target.checked);
        toast(e.target.checked ? (ok ? '后台保活已开启' : '已开启，点一下屏幕开始运行') : '后台保活已关闭'); await paint();
      });
      pane.querySelector('#ka-awake')?.addEventListener('change', async (e) => { kvSet('keepAwake', e.target.checked); if (ka.isOn()) await ka.setOn(true); toast(e.target.checked ? '小手机开着时屏幕不熄' : '已关闭'); });
      pane.querySelector('#mp-preview')?.addEventListener('click', () => {
        if (!msgPopup.isEnabled()) { toast('请先开启消息弹窗'); return; }
        msgPopup.preview();
      });
    }

    await paint();
    root.append(pane);
  }

  // ---------- 提示词预设子页 ----------
  async function presetPanel() {
    barSub('提示词预设');
    root.classList.remove('app-dm');
    root.innerHTML = '';
    const pane = el('div', { class: 'ps-wrap' });

    async function paint() {
      const active = await preset.getActive();
      const s = preset.summary(active);
      const on = preset.isOn();
      const paramChips = Object.entries(s.params).map(([k, v]) => `<span class="ps-chip">${escapeHtml(k)} <b>${escapeHtml(String(v))}</b></span>`).join('') || '<span class="ps-chip">（默认）</span>';
      pane.innerHTML = `
        <div class="ps-hero">
          <div class="ps-hero__top">
            <span class="ps-hero__ico">${icon('doc')}</span>
            <div class="ps-hero__id">
              <div class="ps-hero__name">${escapeHtml(s.name)}</div>
              <div class="ps-hero__ver">${s.version ? escapeHtml(s.version) + ' · ' : ''}${s.builtIn ? '内置预设' : '自定义预设'}</div>
            </div>
            <span class="ps-hero__badge ${on ? 'is-on' : ''}">${on ? '已启用' : '已停用'}</span>
          </div>
          <div class="ps-hero__desc">${escapeHtml(s.desc || '微信体沉浸式聊天预设，让对话更贴近真实私聊。')}<br>${on ? '生成参数与微信体沉浸指令已接入聊天。' : '当前聊天不使用预设。'}</div>
        </div>
        <div class="ps-stats">
          <div class="ps-stat"><div class="ps-stat__num">${s.prompts}</div><div class="ps-stat__label">提示词</div></div>
          <div class="ps-stat"><div class="ps-stat__num">${s.groups}</div><div class="ps-stat__label">场景分组</div></div>
          <div class="ps-stat"><div class="ps-stat__num">${on ? 'ON' : 'OFF'}</div><div class="ps-stat__label">注入状态</div></div>
        </div>
        <div class="ps-card">
          <div class="ps-card__title">生成参数 <span class="ps-card__en">PARAMETERS</span></div>
          <div class="ps-params">${paramChips}</div>
        </div>
        <div class="ps-card">
          <div class="ps-card__title">预设操作 <span class="ps-card__en">ACTIONS</span></div>
          <div class="ps-actions">
            <button class="ps-mainbtn" id="ps-toggle">${icon(on ? 'check' : 'sparkle')}<span>${on ? '停用预设' : '启用预设'}</span></button>
            <button class="ps-subbtn" id="ps-export">${icon('download')}<span>导出预设</span></button>
            <button class="ps-subbtn" id="ps-import">${icon('upload')}<span>导入预设</span></button>
            <button class="ps-subbtn" id="ps-reset">${icon('refresh')}<span>恢复内置</span></button>
          </div>
          <input type="file" id="ps-file" accept="application/json,.json" style="display:none" />
        </div>
        <div class="ps-note">预设完整保存在本机。聊天仅注入与微信私聊契合、且可安全解析的提示词片段，并套用上方生成参数；群聊/小红书/查手机等场景条目会保留在预设里，但不会注入普通聊天，以免占位宏污染输出。</div>`;

      pane.querySelector('#ps-toggle').addEventListener('click', async () => {
        preset.setOn(!on);
        toast(on ? '预设已停用' : '预设已启用', 2200);
        await paint();
      });
      pane.querySelector('#ps-export').addEventListener('click', () => {
        try {
          const blob = new Blob([JSON.stringify(active, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = el('a', { href: url, download: `预设-${s.name}-${Date.now()}.json` });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast('预设已导出', 2000);
        } catch (_) { toast('导出失败', 2000); }
      });
      const fileInput = pane.querySelector('#ps-file');
      pane.querySelector('#ps-import').addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async () => {
        const f = fileInput.files && fileInput.files[0];
        if (!f) return;
        try {
          const text = await f.text();
          const obj = preset.parsePreset(text);
          await preset.activate(obj);
          toast('预设已导入并启用', 2400);
          if (!preset.isOn()) preset.setOn(true);
          await paint();
        } catch (err) { toast('导入失败：' + (err.message || err), 3200); }
        fileInput.value = '';
      });
      pane.querySelector('#ps-reset').addEventListener('click', async () => {
        const ok = await ctx.confirm('恢复内置预设？', '当前导入的预设会被内置预设替换。', { okText: '恢复' });
        if (!ok) return;
        await preset.resetBuiltin();
        toast('已恢复内置预设', 2200);
        await paint();
      });
    }

    await paint();
    root.append(pane);
  }

  // ---------- 模型接口子页 ----------
  async function apiPanel() {
    barSub('模型接口');
    root.classList.remove('app-dm');
    const cfg = await getConfig();
    root.innerHTML = '';

    // 新 UI 用自己的细线图标，不用用户的图标包（用户规则 2026-12-21）
    const SV_REFRESH = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/></svg>';
    const SV_TRASH = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>';
    const USD_CNY = 7.2; // 参考汇率，只用于估算
    // ===== Token 花费 v3（照用户 UI 参考：黑色文件夹卡 + 柱状条 + 黑胶囊切换 + 圆石功能行 + 时间线）=====
    const tkCard = el('div', { class: 'tk3' });
    let tkTab = 'feat';
    const FEAT_EN = { '聊天回复': 'CHAT', '群聊': 'GROUP', '心声': 'VOICE', '记忆总结': 'MEMORY', '向量记忆': 'VECTOR', '翻译': 'TRANS', '主动消息': 'PING', '通话': 'CALL', '朋友圈': 'ECHO', '日记日程': 'DIARY', '小 App': 'APPS', '其它': 'OTHER' };
    async function refreshTokenCard() {
      const stats = await getUsageStats();
      const log = await getUsageLog();
      const cost = estimateCost(cfg.model, stats.total.prompt, stats.total.completion);
      const fmtN = (n) => Number(n || 0).toLocaleString('en-US');
      const short = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : fmtN(n);
      const costTxt = cost ? `$${cost.usd < 0.01 && cost.usd > 0 ? cost.usd.toFixed(4) : cost.usd.toFixed(2)}` : '—';
      const total = (stats.total.prompt || 0) + (stats.total.completion || 0);
      const cny = usd => (usd * USD_CNY < 0.01 && usd > 0 ? (usd * USD_CNY).toFixed(4) : (usd * USD_CNY).toFixed(2));
      // 单条/单功能的估算金额（人民币，按该次请求的模型单价；没有单价就不显示）
      const money = (p, c, model, bare) => { const e = estimateCost(model || cfg.model, p, c); if (!e) return ''; return bare ? '¥' + cny(e.usd) : ' · ≈¥' + cny(e.usd); };
      const two = n => String(n).padStart(2, '0');
      const when = t => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
      const day = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
      // 最近 24 次的柱状条（左旧右新）
      const recent = log.slice(0, 24).reverse();
      const peak = Math.max(1, ...recent.map(r => r.p + r.c));
      const bars = recent.length
        ? recent.map((r, i) => `<i style="--h:${Math.max(6, Math.round((r.p + r.c) / peak * 100))}%" class="${i === recent.length - 1 ? 'is-last' : ''}" title="${escapeHtml(r.f)} ${fmtN(r.p + r.c)}"></i>`).join('')
        : '<span class="tk3-nobar">还没有请求</span>';
      const lastOne = log[0];
      // 按功能
      const by = {};
      for (const r of log) { const x = by[r.f] || (by[r.f] = { n: 0, p: 0, c: 0, h: 0 }); x.n++; x.p += r.p; x.c += r.c; x.h += r.h || 0; }
      const feats = Object.entries(by).sort((a, b) => (b[1].p + b[1].c) - (a[1].p + a[1].c));
      const featSum = Math.max(1, feats.reduce((s2, [, x]) => s2 + x.p + x.c, 0));
      const featHtml = feats.length ? feats.map(([f, x]) => {
        const pct = Math.round((x.p + x.c) / featSum * 100);
        return `<div class="tk3-feat"><span class="tk3-stone">${escapeHtml(f.replace(/\s/g, '').slice(0, 1))}</span>
          <div class="tk3-feat__mid"><b>${escapeHtml(f)} <small>${FEAT_EN[f] || ''}</small></b><span class="tk3-track"><i style="width:${Math.max(3, pct)}%"></i></span><em>${x.n} 次 · 入 ${short(x.p)} · 出 ${short(x.c)}${x.h ? ` · 缓存 ${Math.round(x.h / Math.max(1, x.p) * 100)}%` : ''}${money(x.p, x.c, null)}</em></div>
          <span class="tk3-pct">${pct}<small>%</small></span></div>`;
      }).join('') : '<div class="tk3-empty">聊一句，这里就会按功能记下来</div>';
      // 每次请求：按天分组的时间线
      let lastDay = '';
      const reqHtml = log.length ? log.slice(0, 80).map(r => {
        const dd = day(r.t); const head = dd !== lastDay ? `<div class="tk3-day">${dd}</div>` : ''; lastDay = dd;
        return `${head}<div class="tk3-req"><time>${when(r.t)}</time><span class="tk3-dot"></span><span class="tk3-pill">${escapeHtml(r.f)}</span><span class="tk3-io">↑${short(r.p)} <i>↓${short(r.c)}</i></span><b>${short(r.p + r.c)}<small>${money(r.p, r.c, r.model, true)}</small></b></div>`;
      }).join('') : '<div class="tk3-empty">还没有请求记录</div>';
      tkCard.innerHTML = `
        <div class="tk3-hero">
          <div class="tk3-hero__top"><span class="tk3-kick">TOKEN USAGE</span>
            <span class="tk3-ops"><button data-act="refresh" aria-label="刷新">${SV_REFRESH}</button><button data-act="clear" aria-label="清空">${SV_TRASH}</button></span></div>
          <div class="tk3-total"><b>${short(total)}</b><span>tokens</span></div>
          <div class="tk3-money"><span><small>估算花费 EST. COST</small><b>${cost ? '¥' + cny(cost.usd) : '—'}</b></span><span class="tk3-chip">${costTxt}</span></div>
          <div class="tk3-cost"><span>${stats.total.calls || 0} 次请求 · ${escapeHtml(cfg.model || '未配置模型')}${cost ? ` · 输入 $${cost.price.input}/1M · 输出 $${cost.price.output}/1M` : ' · 这个模型没有参考单价'}</span></div>
          <div class="tk3-io2">
            <div><span class="tk3-arrow">↗</span><span><small>INPUT 输入</small><b>${fmtN(stats.total.prompt)}</b></span></div>
            <div><span class="tk3-arrow tk3-arrow--w">↙</span><span><small>OUTPUT 输出</small><b>${fmtN(stats.total.completion)}</b></span></div>
          </div>
        </div>
        <div class="tk3-chart">
          <div class="tk3-chart__h"><span>最近 ${recent.length} 次</span>${lastOne ? `<span class="tk3-bubble">${escapeHtml(lastOne.f)} ${short(lastOne.p + lastOne.c)}</span>` : ''}</div>
          <div class="tk3-bars">${bars}</div>
        </div>
        <div class="tk3-seg" role="tablist"><button data-tab="feat" class="${tkTab === 'feat' ? 'on' : ''}">按功能</button><button data-tab="req" class="${tkTab === 'req' ? 'on' : ''}">每次请求</button></div>
        <div class="tk3-body">${tkTab === 'feat' ? featHtml : `<div class="tk3-tl">${reqHtml}</div>`}</div>
        <div class="tk3-foot">只算接口真实返回的用量 · 金额按参考单价和汇率 1 美元≈7.2 元估算</div>`;
      tkCard.querySelector('[data-act="refresh"]').addEventListener('click', refreshTokenCard);
      tkCard.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tkTab = b.dataset.tab; refreshTokenCard(); }));
      tkCard.querySelector('[data-act="clear"]').addEventListener('click', async () => {
        const ok = await ctx.confirm('清空 token 统计？', '累计的输入/输出 token、请求数和每次明细都会归零，不影响聊天记录。', { okText: '清空', danger: true });
        if (ok) { await clearUsageStats(); await refreshTokenCard(); toast('已清空统计'); }
      });
    }
    await refreshTokenCard();

    // ===== 接口卡（照用户 2026-12-27 给的 Interface Card UI）+ 用量合在一页 =====
    // 多个接口存在 kv apiIfaces；选中哪个就把它写进主配置（baseUrl/apiKey/model），别的功能照旧读主配置。
    // 没有假数据：延迟 = 点「握手」真实测出来的；调用次数/tokens = 真实 usage 按模型累计。
    const SYS_RULES = [
      ['口语短句', '用自然、口语化的中文回复，像真人聊天一样，简短贴合语境。'],
      ['不承认是 AI', '始终以角色身份说话，不提自己是 AI、模型或助手。'],
      ['不写动作描写', '不要用括号或星号写动作、神态、心理描写，只说话。'],
      ['少用表情', '少用 emoji 和颜文字，偶尔用一个就够。'],
      ['不说教', '不讲大道理、不说教、不总结，像朋友一样接话。'],
      ['会主动问', '偶尔主动问我近况或接着上次的话题聊，不要只被动回答。'],
    ];
    const IF_KEY = 'apiIfaces', IF_ACT = 'apiIfaceActive';
    let ifs = kvGet(IF_KEY, null);
    if (!Array.isArray(ifs)) {
      ifs = (cfg.apiKey || cfg.baseUrl) ? [{ id: 'if' + Date.now(), name: '主接口', baseUrl: cfg.baseUrl || '', apiKey: cfg.apiKey || '', model: cfg.model || '' }] : [];
      await kvSet(IF_KEY, ifs); if (ifs[0]) await kvSet(IF_ACT, ifs[0].id);
    }
    let actId = kvGet(IF_ACT, ifs[0]?.id || '');
    const act = () => ifs.find(x => x.id === actId) || ifs[0] || null;
    const no = (i) => String(i + 1).padStart(2, '0');
    const maskKey = (k) => !k ? '未填 Key' : k.length > 10 ? k.slice(0, 4) + '••••••••' + k.slice(-4) : k.slice(0, 2) + '••••';
    const protoOf = (u = '') => /anthropic/i.test(u) ? 'ANTHROPIC' : /googleapis|gemini/i.test(u) ? 'GEMINI' : /deepseek/i.test(u) ? 'DEEPSEEK' : /siliconflow/i.test(u) ? 'SILICONFLOW' : /127\.0\.0\.1|localhost/i.test(u) ? 'LOCAL RELAY' : 'OPENAI-COMPAT';
    const shortN = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n || 0);
    const saveIfs = async () => { await kvSet(IF_KEY, ifs); await kvSet(IF_ACT, actId); };
    const applyActive = async () => { const c = act(); if (!c) return; await setConfig({ baseUrl: c.baseUrl, apiKey: c.apiKey, model: c.model }); cfg.baseUrl = c.baseUrl; cfg.apiKey = c.apiKey; cfg.model = c.model; ctx.emit?.('config-changed'); };

    const wrap = el('div', { class: 'aif' });
    root.append(wrap);
    async function paintIf() {
      const stats = await getUsageStats();
      const c = act(); const i = Math.max(0, ifs.indexOf(c));
      const bm = c ? (stats.byModel[c.model] || { prompt: 0, completion: 0, calls: 0 }) : { prompt: 0, completion: 0, calls: 0 };
      const len = (c?.model || '').length;
      const sz = len >= 22 ? 'xxlong' : len >= 15 ? 'xlong' : len >= 9 ? 'long' : '';
      const ready = c && c.baseUrl && c.apiKey && c.model;
      wrap.innerHTML = `
        <div class="aif-top"><div><div class="aif-k">API INTERFACE · 模型接口</div><h1>Interface Card</h1></div>
          <div class="aif-pill"><i class="aif-led ${ready ? '' : 'off'}"></i><span>${ready ? 'LIVE' : 'STANDBY'}</span></div></div>
        ${c ? `<div class="aif-card" id="aifCard">
          <div class="aif-ctop"><span>INTERFACE <b>${no(i)}</b></span><span>${protoOf(c.baseUrl)}</span></div>
          <div class="aif-row">
            <div class="aif-sq"><span class="aif-corner">API NODE</span><span class="aif-no">${no(i)}</span>
              <span class="aif-model ${sz}">${escapeHtml(c.model || '未填模型')}</span><span class="aif-proto">${escapeHtml(c.name || '')}</span></div>
            <div class="aif-metrics">
              <div class="aif-m"><small>LATENCY 延迟</small><b>${c.lat ? c.lat + ' ms' : '—'}</b></div>
              <div class="aif-m"><small>CALLS 调用</small><b>${bm.calls || 0} 次</b></div>
              <div class="aif-m"><small>TOKENS 用量</small><b>${shortN((bm.prompt || 0) + (bm.completion || 0))}</b></div>
            </div>
          </div>
          <div class="aif-url"><span class="aif-port"></span><span>${escapeHtml(c.baseUrl || '未填地址')}</span></div>
          <div class="aif-key"><small>KEY</small><span>${escapeHtml(maskKey(c.apiKey))}</span>${c.apiKey ? '<button data-a="copy">COPY</button>' : ''}</div>
          <div class="aif-acts"><button class="aif-btn ghost" data-a="edit">编辑 EDIT</button><button class="aif-btn dark" data-a="ping">握手 HANDSHAKE</button></div>
        </div>` : `<div class="aif-card aif-empty">还没有接口。点下面「新建接口」，或用三步配好。</div>`}
        <div class="aif-sec"><h2>Interfaces</h2><span>${ifs.length} 个接口</span></div>
        <div class="aif-list">${ifs.map((x, j) => {
          const u = stats.byModel[x.model] || {};
          return `<div class="aif-slot ${x.id === (c && c.id) ? 'on' : ''}" data-id="${x.id}"><div class="aif-ssq">${no(j)}</div>
            <div class="aif-smain"><div class="aif-sname">${escapeHtml(x.name || '接口 ' + no(j))}</div><div class="aif-ssub">${escapeHtml(x.model || '—')} · ${protoOf(x.baseUrl)}</div></div>
            <div class="aif-sright"><div class="aif-slat">${x.lat ? x.lat + ' ms' : (u.calls ? u.calls + ' 次' : '—')}</div><div class="aif-sstate"><i class="${x.baseUrl && x.apiKey && x.model ? '' : 'off'}"></i>${x.id === (c && c.id) ? 'IN USE' : 'IDLE'}</div></div></div>`;
        }).join('') || '<div class="aif-none">空</div>'}</div>
        <div class="aif-sec"><h2>Parameters</h2><span>生成参数</span></div>
        <div class="aif-pcard">
          <div class="aif-param"><div class="aif-ph"><span>TEMPERATURE 温度</span><b id="vTemp">${Number(cfg.temperature ?? 0.7).toFixed(2)}</b></div><input type="range" min="0" max="1.5" step="0.05" value="${cfg.temperature ?? 0.7}" data-p="temperature"></div>
          <div class="aif-param"><div class="aif-ph"><span>TOP P</span><b id="vTopP">${cfg.top_p != null && cfg.top_p !== '' ? Number(cfg.top_p).toFixed(2) : '默认'}</b></div><input type="range" min="0" max="1" step="0.05" value="${cfg.top_p ?? 1}" data-p="top_p"></div>
          <div class="aif-param"><div class="aif-ph"><span>MAX TOKENS 最长输出</span><b id="vMax">${cfg.openai_max_tokens || '默认'}</b></div><input type="range" min="256" max="4096" step="64" value="${cfg.openai_max_tokens || 1200}" data-p="openai_max_tokens"></div>
          <div class="aif-param"><div class="aif-ph"><span>RULES 所有角色的共同规矩</span><button class="aif-reset" data-a="sysreset">恢复默认</button></div>
          <div class="aif-rules">${SYS_RULES.map((r, k) => `<button class="aif-rule ${(kvGet('systemPrompt', '') || API_DEFAULTS.systemPrompt).includes(r[1]) ? 'on' : ''}" data-r="${k}">${r[0]}</button>`).join('')}</div>
          <textarea class="aif-ta" data-p="systemPrompt" placeholder="也可以自己写，比如：叫我宝宝">${escapeHtml(kvGet('systemPrompt', '') || API_DEFAULTS.systemPrompt)}</textarea>
          <div class="aif-note">每个角色聊天时都会先读这几条，再接上 TA 自己的人设、世界书和记忆。点上面的规矩开关，或者自己写。</div></div>
        </div>
        <div class="aif-sec"><h2>Usage</h2><span>用量</span></div>`;
      wrap.append(tkCard);
      wrap.insertAdjacentHTML('beforeend', '<div class="aif-hint">配置只存在本机浏览器。OpenAI 兼容格式。用量只算接口真实返回的 usage。</div>');
      bindIf();
    }
    function bindIf() {
      wrap.querySelectorAll('.aif-slot').forEach(sl => sl.addEventListener('click', async () => {
        if (sl.dataset.id === actId) return;
        actId = sl.dataset.id; await saveIfs(); await applyActive(); await refreshTokenCard(); await paintIf();
        toast('已切换到 ' + (act()?.name || '接口'));
      }));
      wrap.querySelector('[data-a="edit"]')?.addEventListener('click', () => openSheet(act()));
      wrap.querySelector('[data-a="copy"]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(act().apiKey); toast('Key 已复制'); } catch (_) { toast('复制失败'); } });
      wrap.querySelector('[data-a="ping"]')?.addEventListener('click', async (e) => {
        const c = act(); const card = wrap.querySelector('#aifCard'); const btn = e.currentTarget;
        if (!chatReady(c)) { toast('请先填完地址、Key 和模型'); return; }
        if (card.classList.contains('scanning')) return;
        card.classList.add('scanning'); btn.textContent = '握手中…';
        await applyActive();
        const t0 = performance.now(); let got = '';
        try {
          await streamChat([{ role: 'user', content: '只回复两个字：收到' }], t => { got += t; }, new AbortController().signal);
          c.lat = Math.round(performance.now() - t0); await saveIfs();
          toast(`握手成功 · ${c.lat} ms${got ? ' · ' + got.slice(0, 12) : ''}`, 3200);
        } catch (err) { toast('握手失败：' + err.message, 4000); }
        await refreshTokenCard(); await paintIf();
      });
      wrap.querySelectorAll('input[type=range][data-p]').forEach(r => {
        const out = { temperature: 'vTemp', top_p: 'vTopP', openai_max_tokens: 'vMax' }[r.dataset.p];
        r.addEventListener('input', () => { wrap.querySelector('#' + out).textContent = r.dataset.p === 'openai_max_tokens' ? r.value : Number(r.value).toFixed(2); });
        r.addEventListener('change', async () => { const v = Number(r.value); await setConfig({ [r.dataset.p]: v }); cfg[r.dataset.p] = v; toast('已保存'); });
      });
      const ta = wrap.querySelector('textarea[data-p]');
      ta?.addEventListener('change', async () => { await setConfig({ systemPrompt: ta.value.trim() }); toast('基础指令已保存'); });
      const syncRules = () => wrap.querySelectorAll('.aif-rule').forEach(b => b.classList.toggle('on', ta.value.includes(SYS_RULES[b.dataset.r][1])));
      wrap.querySelector('[data-a="sysreset"]')?.addEventListener('click', async () => { await setConfig({ systemPrompt: API_DEFAULTS.systemPrompt }); ta.value = API_DEFAULTS.systemPrompt; syncRules(); toast('已恢复默认'); });
      wrap.querySelectorAll('.aif-rule').forEach(b => b.addEventListener('click', async () => {
        const line = SYS_RULES[b.dataset.r][1];
        ta.value = ta.value.includes(line) ? ta.value.split('\n').filter(x => x.trim() !== line).join('\n').trim() : (ta.value.trim() ? ta.value.trim() + '\n' : '') + line;
        await setConfig({ systemPrompt: ta.value.trim() }); syncRules(); try { window.fhBeep?.('key'); } catch (_) {}
      }));
      ta?.addEventListener('input', syncRules);
    }
    // 新建 / 编辑接口（底部弹层）
    function openSheet(cur) {
      const mask = el('div', { class: 'aif-mask' });
      mask.innerHTML = `<div class="aif-sheet">
        <div class="aif-shead"><b>${cur ? '编辑接口 · ' + no(ifs.indexOf(cur)) : '新建接口'}</b><button class="aif-x" data-a="x">×</button></div>
        <div class="aif-presets">${PRESETS.map(pp => `<button data-b="${escapeHtml(pp.baseUrl)}" data-m="${escapeHtml(pp.model)}">${pp.name}</button>`).join('')}</div>
        <label class="aif-field"><span>名称 NAME</span><input id="fN" placeholder="主接口" value="${escapeHtml(cur?.name || '')}"></label>
        <label class="aif-field"><span>模型 MODEL</span><input id="fM" placeholder="deepseek-chat" value="${escapeHtml(cur?.model || '')}"></label>
        <label class="aif-field"><span>接口地址 BASE URL</span><input id="fU" placeholder="https://api.openai.com/v1" value="${escapeHtml(cur?.baseUrl || '')}"></label>
        <label class="aif-field"><span>API KEY</span><input id="fK" type="password" placeholder="sk-..." value="${escapeHtml(cur?.apiKey || '')}"></label>
        <div class="aif-sbtns">${cur && ifs.length > 1 ? '<button class="aif-sbtn del" data-a="del">删除</button>' : ''}<button class="aif-sbtn cancel" data-a="x">取消</button><button class="aif-sbtn ok" data-a="ok">保存</button></div>
      </div>`;
      root.append(mask); requestAnimationFrame(() => mask.classList.add('on'));
      const close = () => { mask.classList.remove('on'); setTimeout(() => mask.remove(), 240); };
      mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
      mask.querySelectorAll('[data-a="x"]').forEach(b => b.addEventListener('click', close));
      mask.querySelectorAll('.aif-presets button').forEach(b => b.addEventListener('click', () => {
        mask.querySelector('#fU').value = b.dataset.b; mask.querySelector('#fM').value = b.dataset.m;
        if (!mask.querySelector('#fN').value) mask.querySelector('#fN').value = b.textContent.trim();
        toast(`已填入 ${b.textContent.trim()}，再填 Key 即可`);
      }));
      mask.querySelector('[data-a="del"]')?.addEventListener('click', async () => {
        ifs = ifs.filter(x => x !== cur); if (actId === cur.id) { actId = ifs[0].id; await applyActive(); }
        await saveIfs(); close(); await refreshTokenCard(); await paintIf(); toast('已删除');
      });
      mask.querySelector('[data-a="ok"]').addEventListener('click', async () => {
        const v = { name: mask.querySelector('#fN').value.trim(), model: mask.querySelector('#fM').value.trim(), baseUrl: mask.querySelector('#fU').value.trim(), apiKey: mask.querySelector('#fK').value.trim() };
        if (!v.model || !v.baseUrl) { toast('模型和地址要填'); return; }
        if (cur) Object.assign(cur, v, (cur.baseUrl !== v.baseUrl || cur.model !== v.model) ? { lat: null } : {});
        else { const n = { id: 'if' + Date.now(), ...v }; ifs.push(n); actId = n.id; }
        await saveIfs(); if (!cur || cur.id === actId) await applyActive();
        close(); await refreshTokenCard(); await paintIf(); toast(cur ? '接口已更新' : '已新建并切换');
      });
    }
    const fab = el('button', { class: 'aif-fab', text: '＋ 新建接口 NEW INTERFACE' });
    fab.addEventListener('click', () => openSheet(null));
    await paintIf();
    root.append(fab);

    // ===== 所有消耗 Token 的功能，集中列在 API 地址页 =====
    const tokenFuncs = el('div', { class: 'tk-func-card' });
    tokenFuncs.innerHTML = `
      <div class="tk-func-head"><span class="tk-kicker">TOKEN COST BY FEATURE</span><span class="tk-title">会消耗 Token 的功能</span></div>
      <p class="tk-func-lead">下列功能都会发起请求、计入用量统计。聊天类走上面的主接口（输入 = 系统提示 + 人设 + 世界书 + 记忆 + 最近聊天）；向量记忆走「向量记忆接口」里单独配置的 Embedding 接口。</p>
      <div class="tk-func-list">
        <div class="tk-func-row"><span class="tk-func-ico">chat</span><div><b>聊天回复</b><small>每发一条消息生成一次，分段条数越多输出 token 越多</small></div><em>高</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>重新回复</b><small>长按 AI 气泡重新生成，等同一次聊天回复</small></div><em>高</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>调取情绪 / 字数</b><small>聊天设置里分析当前对话，额外一次请求</small></div><em>中</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>测试连接</b><small>本页「测试连接」按钮，一次极短请求</small></div><em>低</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">translate</span><div><b>双语翻译</b><small>开启自动翻译后，每条外文回复/用户输入各一次请求</small></div><em>中</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>主动发信息</b><small>长时间不回复时角色主动来信，每次一条</small></div><em>中</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>焦虑连发</b><small>刚回复完没回，连发 2-3 条追问</small></div><em>中</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>角色状态块</b><small>聊天设置开启后，每轮回复附带 8 行状态（随聊天回复，不单独计费）</small></div><em>附</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>自动总结 / 记忆</b><small>长对话触发摘要时一次请求（走主聊天接口）</small></div><em>中</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">sparkle</span><div><b>向量记忆 / Embedding</b><small>单开接口：新记忆/导入记忆向量化、重建索引时请求，只计输入 token</small></div><em>低</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">sparkle</span><div><b>语义检索（每次聊天）</b><small>开启向量检索后，每发一条消息都会 embed 一次你的输入用于相似度召回（单开接口，只计输入 token）；关闭检索则无此消耗</small></div><em>低</em></div>
        <div class="tk-func-row"><span class="tk-func-ico">regen</span><div><b>模型列表 / 图片识别</b><small>拉取模型为列目录请求（通常不计 token）；图片识别随发送消息增加图像 token</small></div><em>低</em></div>
      </div>
      <div class="tk-func-foot">实际消耗以接口返回的 usage 为准；上方「Usage」统计的是累计真实用量。想省 token：关闭不用的翻译 / 主动发信息 / 焦虑连发，或调小「上下文条数」；向量接口相关用量在「设置 → 向量记忆接口」的统计与上方累计中均可查看。</div>`;
    root.append(tokenFuncs);
  }

  // ---------- 向量记忆接口子页（单开，独立于主聊天 API）----------
  async function vecApiPanel() {
    barSub('向量记忆接口');
    root.classList.remove('app-dm');
    const vc = await getVecConfig();

    async function paintStats() {
      let st = { on: false, ready: false, total: 0, vectorized: 0 };
      try { st = await vectorStats(); } catch (_) {}
      const pct = st.total ? Math.round(st.vectorized / st.total * 100) : 0;
      return `
        <div class="tk-card vmem-stat">
          <div class="tk-head">
            <div class="tk-head__left">
              <span class="tk-kicker">VECTOR MEMORY</span>
              <span class="tk-title">向量记忆状态</span>
            </div>
          </div>
          <div class="vmem-stat__grid">
            <div class="tk-cell"><span class="tk-cell__en">INDEX</span><b class="tk-cell__num">${st.vectorized}/${st.total}</b><span class="tk-cell__label">已向量化 / 记忆</span></div>
            <div class="tk-cell"><span class="tk-cell__en">SEMANTIC</span><b class="tk-cell__num">${st.on ? 'ON' : 'OFF'}</b><span class="tk-cell__label">语义检索</span></div>
            <div class="tk-cell"><span class="tk-cell__en">COVER</span><b class="tk-cell__num">${pct}%</b><span class="tk-cell__label">覆盖率</span></div>
          </div>
          <div class="tk-meta"><span>${st.ready ? '接口已就绪' : '接口未配置'}</span><span>自动总结的新记忆会即时向量化</span></div>
          ${st.dimMismatch ? `<div class="vmem-warn">⚠ 检测到 ${st.mismatchCount || ''} 条向量的模型/维度与当前接口不一致，语义检索可能失效。请点击下方「重建全部记忆向量」。</div>` : ''}
        </div>`;
    }

    async function rerender() {
      root.innerHTML = '';
      const statBox = el('div');
      statBox.innerHTML = await paintStats();
      root.append(statBox);

      const pane = el('div', { class: 'ios-form' });
      pane.innerHTML = `
        <div class="ios-group__title">说明</div>
        <div class="ios-hint" style="margin:0 0 8px">向量记忆使用独立的 Embedding 接口（与主聊天模型分开）。开启后，自动总结 / 手动新增的记忆会转成向量存到本地，聊天时按语义相似度召回相关记忆。未配置时自动回退关键词检索。</div>
        <div class="ios-group__title">接口参数（单开）</div>
        <div class="ios-presets">
          <button class="ios-preset" data-b="https://api.openai.com/v1" data-m="text-embedding-3-small">OpenAI · text-embedding-3-small</button>
          <button class="ios-preset" data-b="https://api.openai.com/v1" data-m="text-embedding-3-large">OpenAI · text-embedding-3-large</button>
          <button class="ios-preset" data-b="https://dashscope.aliyuncs.com/compatible-mode/v1" data-m="text-embedding-v3">通义 · text-embedding-v3</button>
        </div>
        <label class="ios-field"><span>接口地址 Base URL</span><input class="ios-input" id="v-base" placeholder="https://api.openai.com/v1" value="${escapeHtml(vc.vecBaseUrl)}" /></label>
        <label class="ios-field"><span>API Key</span><input class="ios-input" id="v-key" type="password" placeholder="sk-..." value="${escapeHtml(vc.vecApiKey)}" /></label>
        <label class="ios-field"><span>Embedding 模型</span><input class="ios-input" id="v-model" placeholder="text-embedding-3-small" value="${escapeHtml(vc.vecModel)}" /></label>
        <label class="ios-field"><span>向量维度（0 = 模型默认）</span><input class="ios-input" id="v-dim" type="number" min="0" value="${Number(vc.vecDim)||0}" /></label>
        <label class="ios-field" style="flex-direction:row;align-items:center;justify-content:space-between">
          <span>启用向量语义检索</span>
          <button class="mscope__check ${vc.vecOn?'on':''}" id="v-on" style="border-radius:8px;flex:0 0 auto">${icon('check')}</button>
        </label>
        <div class="ios-form__btns">
          <button class="ios-bigbtn" id="v-save">保存配置</button>
          <button class="ios-bigbtn ios-bigbtn--ghost" id="v-test">测试连接</button>
        </div>
        <div class="ios-group__title" style="margin-top:22px">向量索引</div>
        <button class="ios-bigbtn ios-bigbtn--ghost" id="v-rebuild">重建全部记忆向量</button>
        <div class="ios-hint">记忆增删或接口更换后，重建一次可让语义检索覆盖全部记忆。重建会消耗 embedding token（计入用量统计）。</div>`;
      root.append(pane);

      pane.querySelectorAll('.ios-preset').forEach(b => b.addEventListener('click', () => {
        pane.querySelector('#v-base').value = b.dataset.b;
        pane.querySelector('#v-model').value = b.dataset.m;
        toast(`已填入 ${b.textContent.trim()}`);
      }));
      let vecOn = !!vc.vecOn;
      pane.querySelector('#v-on').addEventListener('click', e => {
        vecOn = !vecOn;
        e.currentTarget.classList.toggle('on', vecOn);
      });
      const collect = () => ({
        vecBaseUrl: pane.querySelector('#v-base').value.trim(),
        vecApiKey: pane.querySelector('#v-key').value.trim(),
        vecModel: pane.querySelector('#v-model').value.trim(),
        vecDim: parseInt(pane.querySelector('#v-dim').value, 10) || 0,
        vecOn,
      });
      pane.querySelector('#v-save').addEventListener('click', async () => {
        const c = collect();
        await setVecConfig(c);
        Object.assign(vc, c);
        toast('向量记忆配置已保存');
        ctx.emit?.('config-changed');
        await rerender();
      });
      pane.querySelector('#v-test').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        await setVecConfig(collect()); // 先存再测
        btn.disabled = true; btn.textContent = '测试中…';
        try {
          const r = await testVector();
          toast(`连接成功：维度 ${r.dim} · 耗时 ${r.ms}ms`, 3600);
        } catch (err) { toast('测试失败：' + err.message, 4000); }
        finally { btn.disabled = false; btn.textContent = '测试连接'; }
      });
      pane.querySelector('#v-rebuild').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const c = collect();
        await setVecConfig({ ...c, vecOn: true }); // 重建需要启用
        Object.assign(vc, c, { vecOn: true });
        if (!vecReady(vc)) { toast('请先填好地址、Key 和模型'); return; }
        btn.disabled = true; btn.textContent = '重建中…';
        try {
          const n = await rebuildVectors(null, (done, total) => { btn.textContent = `重建 ${done}/${total}…`; });
          toast(`已向量化 ${n} 条记忆`, 3600);
          await rerender();
        } catch (err) { toast('重建失败：' + err.message, 4000); }
        finally { btn.disabled = false; btn.textContent = '重建全部记忆向量'; }
      });
    }
    await rerender();
  }

  // ---------- 正则规则子页（酒馆风格正则组，独立模块实现） ----------
  async function regexPanel() {
    barFlat();
    root.classList.remove('app-dm');
    await renderRegex(root, ctx, main);
  }

  // ---------- 外观子页 ----------
  function appearancePanel() {
    barSub('外观');
    root.classList.remove('app-dm');
    const wallpaper = kvGet('wallpaper', 'light');
    const pane = el('div', { class: 'ios-form' });
    pane.innerHTML = `
      <div class="ios-group__title">壁纸主题</div>
      <div class="ios-group__card ios-theme-list">
        ${[['light','浅色','#e9eaee'],['dark','深色','#1c1c1e'],['warm','暖色','#efe7dc']].map(([v,label,c])=>`
          <button class="ios-theme-row ${wallpaper===v?'on':''}" data-wp="${v}">
            <span class="ios-theme-dot" style="background:${c}"></span><span>${label}</span>
            <span class="ios-theme-check">${icon('check')}</span>
          </button>`).join('')}
      </div>
      <div class="ios-hint">切换主题会立即生效</div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelectorAll('.ios-theme-row').forEach(b => b.addEventListener('click', async () => {
      await kvSet('wallpaper', b.dataset.wp);
      ctx.applyWallpaper?.(b.dataset.wp);
      pane.querySelectorAll('.ios-theme-row').forEach(x => x.classList.toggle('on', x === b));
      toast('壁纸已切换');
    }));
  }

  // ---------- 用户面具子页（从顶部身份卡进入） ----------
  async function openMasks() {
    // 面具页自带顶栏：整条 appbar 让位，只留页面自己一个返回键，铺平到顶
    barFlat();
    root.classList.remove('app-dm');
    try {
      const { render: renderMasks } = await import('./masks.js?v=20261228122243');
      await renderMasks(root, ctx, () => main());
    } catch (e) {
      toast('面具页加载失败：' + (e.message || e));
    }
  }

  // ---------- 设备名子页 ----------
  function devicePanel() {
    barSub('设备名称');
    root.classList.remove('app-dm');
    const deviceName = kvGet('deviceName', '我的小手机');
    const pane = el('div', { class: 'ios-form' });
    pane.innerHTML = `
      <div class="ios-group__title">设备</div>
      <label class="ios-field"><span>设备名称</span><input class="ios-input" id="d-name" value="${escapeHtml(deviceName)}" /></label>
      <div class="ios-form__btns"><button class="ios-bigbtn" id="d-save">保存名称</button></div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelector('#d-save').addEventListener('click', async () => {
      await kvSet('deviceName', pane.querySelector('#d-name').value.trim() || '我的小手机');
      toast('名称已保存'); main();
    });
  }

  // ---------- 网易云音乐（2026-12-26）：服务地址 + 扫码 / 验证码登录 ----------
  function neteaseLabel() { try { const c = JSON.parse(JSON.stringify(kvGet('neteaseCfg', {}) || {})); return c.profile ? c.profile.name : c.base ? '未登录' : '未连接'; } catch (_) { return ''; } }
  async function neteasePanel() {
    barSub('网易云音乐');
    root.classList.remove('app-dm');
    const N = await import('../system/netease.js?v=20261228122243');
    let poll = 0;
    const stop = () => { clearInterval(poll); poll = 0; };
    const pane = el('div', { class: 'ios-form ne-pane' });
    root.innerHTML = ''; root.append(pane);
    async function paint(mode = '') {
      stop();
      const c = N.cfg();
      pane.innerHTML = `
        <div class="ios-group__title">服务地址</div>
        <label class="ios-field"><span>地址</span><input class="ios-input" id="ne-base" placeholder="https://你的服务.vercel.app" value="${escapeHtml(c.base)}" autocapitalize="off" autocorrect="off" spellcheck="false" /></label>
        <p class="ios-hint">网易云不让网页直接连，需要一个开源的 NeteaseCloudMusicApi 服务做中转（在 Vercel 一键部署，免费）。填好地址点「连接」。</p>
        <div class="ios-form__btns"><button class="ios-bigbtn" id="ne-save">连接</button></div>
        ${c.base ? (c.profile ? `
          <div class="ios-group__title">账号</div>
          <div class="ne-me">${c.profile.avatar ? `<img src="${escapeHtml(c.profile.avatar)}" alt="">` : ''}<span><b>${escapeHtml(c.profile.name)}</b><small>已登录 · 歌单和红心歌曲可以用了</small></span></div>
          <div class="ios-form__btns"><button class="ios-bigbtn ios-bigbtn--ghost" id="ne-out">退出登录</button></div>`
        : mode === 'phone' ? `
          <div class="ios-group__title">手机号登录</div>
          <label class="ios-field"><span>手机号</span><input class="ios-input" id="ne-phone" inputmode="numeric" maxlength="11" /></label>
          <label class="ios-field"><span>验证码</span><input class="ios-input" id="ne-cap" inputmode="numeric" maxlength="6" /><button class="ne-mini" id="ne-send">发送</button></label>
          <div class="ios-form__btns"><button class="ios-bigbtn" id="ne-plogin">登录</button><button class="ios-bigbtn ios-bigbtn--ghost" id="ne-qr">改用扫码</button></div>`
        : `
          <div class="ios-group__title">扫码登录</div>
          <div class="ne-qr"><div class="ne-qr__img" id="ne-qrimg"><small>正在生成二维码…</small></div><p id="ne-qrst">打开网易云音乐 App → 扫一扫。只有这一台手机的话：截图，再在扫一扫里从相册选这张图。</p></div>
          <div class="ios-form__btns"><button class="ios-bigbtn ios-bigbtn--ghost" id="ne-phonebtn">用手机号验证码登录</button></div>`) : ''}`;
      pane.querySelector('#ne-save').onclick = async () => {
        const base = pane.querySelector('#ne-base').value.trim().replace(/\/+$/, '');
        if (!/^https?:\/\//.test(base)) return toast('地址要以 https:// 开头');
        toast('正在连接…');
        if (!await N.ping(base)) return toast('连不上这个地址，检查一下服务有没有部署好', 3200);
        N.setCfg({ base }); toast('连上了', 1800, 'success'); paint();
      };
      pane.querySelector('#ne-out')?.addEventListener('click', async () => { await N.logout(); toast('已退出'); paint(); });
      pane.querySelector('#ne-phonebtn')?.addEventListener('click', () => paint('phone'));
      pane.querySelector('#ne-qr')?.addEventListener('click', () => paint());
      pane.querySelector('#ne-send')?.addEventListener('click', async () => {
        const ph = pane.querySelector('#ne-phone').value.trim(); if (!/^1\d{10}$/.test(ph)) return toast('手机号不对');
        const j = await N.sendCaptcha(ph).catch(() => ({})); toast(j.code === 200 ? '验证码发出去了' : (j.message || '发送失败'));
      });
      pane.querySelector('#ne-plogin')?.addEventListener('click', async () => {
        const r = await N.phoneLogin(pane.querySelector('#ne-phone').value.trim(), pane.querySelector('#ne-cap').value.trim()).catch(e => ({ ok: false, msg: e.message }));
        if (r.ok) { toast('登录成功', 1800, 'success'); paint(); } else toast(r.msg || '登录失败', 3000);
      });
      if (c.base && !c.profile && mode !== 'phone') {
        try {
          const q = await N.qrStart();
          const box = pane.querySelector('#ne-qrimg'); if (!box) return;
          box.innerHTML = q.img ? `<img src="${q.img}" alt="二维码">` : '<small>二维码生成失败</small>';
          const st = pane.querySelector('#ne-qrst');
          poll = setInterval(async () => {
            if (!pane.isConnected) return stop();
            const code = await N.qrCheck(q.key).catch(() => 0);
            if (code === 802 && st) st.textContent = '扫到了，在手机上点「确认登录」';
            else if (code === 800) { stop(); if (st) st.textContent = '二维码过期了'; box.innerHTML = '<button class="ne-mini" id="ne-re">刷新二维码</button>'; box.querySelector('#ne-re').onclick = () => paint(); }
            else if (code === 803) { stop(); toast('登录成功', 1800, 'success'); paint(); }
          }, 2000);
        } catch (e) { const box = pane.querySelector('#ne-qrimg'); if (box) box.innerHTML = '<small>拿不到二维码：' + escapeHtml(e.message || '') + '</small>'; }
      }
    }
    paint();
  }

  // ---------- QQ 音乐（2026-12-26）：服务地址 + 手机 QQ / 微信 / QQ 音乐 App 扫码 ----------
  function qqLabel() { const c = kvGet('qqmusicCfg', {}) || {}; return c.token ? (c.profile?.name || '已登录') : c.base ? '未登录' : '未连接'; }
  async function qqPanel() {
    barSub('QQ 音乐');
    root.classList.remove('app-dm');
    const Q = await import('../system/qqmusic.js?v=20261228122243');
    let poll = 0, chs = null;
    const stop = () => { clearInterval(poll); poll = 0; };
    const pane = el('div', { class: 'ios-form ne-pane' });
    root.innerHTML = ''; root.append(pane);
    async function paint() {
      stop();
      const c = Q.cfg();
      if (c.base && !c.token && !chs) chs = await Q.channels();
      const ch = c.channel && chs?.some(x => x[0] === c.channel) ? c.channel : (chs?.[0]?.[0] || 'qq');
      const appName = { qq: '手机 QQ', wechat: '微信', qqmusic: 'QQ 音乐 App' }[ch];
      pane.innerHTML = `
        <div class="ios-group__title">服务地址</div>
        <label class="ios-field"><span>地址</span><input class="ios-input" id="qq-base" placeholder="https://你的服务.vercel.app" value="${escapeHtml(c.base)}" autocapitalize="off" autocorrect="off" spellcheck="false" /></label>
        <p class="ios-hint">QQ 音乐也不让网页直接连，要部署一个开源的 qq-music-api 服务做中转（Node、Docker 或 Vercel 都行）。填好地址点「连接」。</p>
        <div class="ios-form__btns"><button class="ios-bigbtn" id="qq-save">连接</button></div>
        ${c.base ? (c.token ? `
          <div class="ios-group__title">账号</div>
          <div class="ne-me">${c.profile?.avatar ? `<img src="${escapeHtml(c.profile.avatar)}" alt="">` : ''}<span><b>${escapeHtml(c.profile?.name || 'QQ 音乐用户')}</b><small>已登录 · 部署在 Vercel 上的话 30 天后要重新扫</small></span></div>
          <div class="ios-form__btns"><button class="ios-bigbtn ios-bigbtn--ghost" id="qq-out">退出登录</button></div>`
        : `
          <div class="ios-group__title">扫码登录</div>
          <div class="ne-chs">${(chs || []).map(([id, t]) => `<button class="${id === ch ? 'on' : ''}" data-ch="${id}">${t}</button>`).join('')}</div>
          <div class="ne-qr"><div class="ne-qr__img" id="qq-qrimg"><small>正在生成二维码…</small></div><p id="qq-qrst">打开${appName} → 扫一扫。只有这一台手机的话：截图，再在扫一扫里从相册选这张图。</p></div>`) : ''}`;
      pane.querySelector('#qq-save').onclick = async () => {
        const base = pane.querySelector('#qq-base').value.trim().replace(/\/+$/, '');
        if (!/^https?:\/\//.test(base)) return toast('地址要以 https:// 开头');
        toast('正在连接…');
        const ok = await Q.ping(base);
        if (!ok) return toast('连不上这个地址，检查一下服务有没有部署好', 3200);
        Q.setCfg({ base }); chs = null; toast('连上了', 1800, 'success'); paint();
      };
      pane.querySelector('#qq-out')?.addEventListener('click', async () => { await Q.logout(); toast('已退出'); paint(); });
      pane.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { Q.setCfg({ channel: b.dataset.ch }); paint(); });
      if (c.base && !c.token) {
        try {
          const q = await Q.qrStart(ch);
          const box = pane.querySelector('#qq-qrimg'); if (!box) return;
          box.innerHTML = q.img ? `<img src="${q.img}" alt="二维码">` : '<small>二维码生成失败</small>';
          const st = pane.querySelector('#qq-qrst');
          poll = setInterval(async () => {
            if (!pane.isConnected) return stop();
            const r = await Q.qrCheck(q.key).catch(() => ({ code: 0 }));
            if (r.code === 802 && st) st.textContent = '扫到了，在手机上点「确认登录」';
            else if (r.code === 800) { stop(); if (st) st.textContent = r.hint ? '没登上：' + r.hint : '二维码过期了'; box.innerHTML = '<button class="ne-mini" id="qq-re">刷新二维码</button>'; box.querySelector('#qq-re').onclick = () => paint(); }
            else if (r.code === 803) { stop(); toast('登录成功', 1800, 'success'); paint(); }
          }, 2000);
        } catch (e) { const box = pane.querySelector('#qq-qrimg'); if (box) box.innerHTML = '<small>拿不到二维码：' + escapeHtml(e.message || '') + '</small>'; }
      }
    }
    paint();
  }

  // ---------- 数据管理子页（固定深色 iOS 作用域） ----------
  async function dataPage() {
    win.classList.add('win-ios');
    barSub('数据管理');
    await renderDataManage(root, ctx, () => main());
  }

  await main();
}
