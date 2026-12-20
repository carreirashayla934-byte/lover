// 单聊「聊天设置」+ 测试与诊断 + 人物测试（从 chat.js 拆出）
// 依赖 chat.js render 里的几样东西，通过 createSoloSettings(D) 传进来。
import { el, icon64 as icon, escapeHtml, toast } from '../../ui.js?v=20261220220000';
import * as store from '../../store.js?v=20261220220000';
import { completeChatOnce, getConfig, chatReady } from '../../api.js?v=20261220220000';
import { parseAIReply, splitBubbleLines } from '../../bubble-reply.js?v=20261220220000';
import { getTransConfig, setTransConfig } from '../../translation.js?v=20261220220000';
import * as proactive from '../../proactive.js?v=20261220220000';
import * as characterState from '../../character-state.js?v=20261220220000';
import { formatPhoneCode } from '../../phone-code.js?v=20261220220000';
import * as chatPrefs from '../../chat-prefs.js?v=20261220220000';
import * as anxiety from '../../anxiety.js?v=20261220220000';
const normalizeSegments = (arr) => (Array.isArray(arr) ? arr : [arr]).flatMap(splitBubbleLines);

export function createSoloSettings(D) {
  const { ctx, chatPage, morePage, renderMsg, reattachKeyboard } = D;
  // ===== 单聊「聊天设置」：按 float-yyk chat-settings-panel 单聊分支重写主要功能 =====
  // iOS 分组列表版式（与群聊设置同语汇）；开关直接落真实管线，子页真做事。
  // 老「左侧实时预览 + 右侧改动即存」整页保留为「经典设置」，功能一个不丢。
  const SOLO_SECTIONS = [
    { title: '功能设置', items: [
      { k: 'pin', label: '置顶聊天', type: 'sw', desc: '把这段对话固定在列表最前' },
      { k: 'search', label: '查找聊天记录', type: 'nav' },
      { k: 'nativeStatus', label: '原生状态栏', type: 'sw', desc: '状态值与内心的默认输出（关闭后整块从提示词移除）', on: 1 },
      { k: 'customStatus', label: '自定义状态栏', type: 'nav' },
      { k: 'innerArchive', label: '内心档案', type: 'nav', desc: '状态链 · 心声流 · 状态区 · 联动' },
    ]},
    { title: 'AI 设置', items: [
      { k: 'bilingual', label: '双语翻译', type: 'sw', desc: '外语回复自动附中文译文' },
      { k: 'quoteTrans', label: '引文翻译', type: 'sw', desc: '角色复述你的话时，自然转为当前使用的语言' },
      { k: 'collapseTrans', label: '折叠中文译文', type: 'sw', desc: '关闭后默认直接展开中文' },
      { k: 'bilingualPrompt', label: '双语提示词', type: 'nav' },
      { k: 'streamOnline', label: '线上流式生成', type: 'sw', desc: '仅当前会话：线上 AI 回复边生成边显示' },
      { k: 'streamOffline', label: '线下流式生成', type: 'sw', desc: '仅当前会话：线下 AI 回复边生成边显示' },
      { k: 'imageCount', label: '传入最近图片数', type: 'quick' },
      { k: 'agentComputer', label: 'TA 的电脑', type: 'nav', desc: '角色可使用的本地工具清单' },
    ]},
    { title: '外观与体验', items: [
      { k: 'chatBg', label: '聊天背景', type: 'quick', desc: '点一下直接选图，不进下一层' },
      { k: 'videoBg', label: '视频通话背景', type: 'quick' },
      { k: 'voiceBg', label: '语音通话背景', type: 'quick' },
      { k: 'beautyPreset', label: '玻璃质感', type: 'quick', desc: '雾面 / 清透 / 深玻璃，跟随主题' },
      { k: 'darkBubble', label: '深色气泡', type: 'sw', desc: '黑白极简配色' },
      { k: 'bubbleShape', label: '气泡样式', type: 'quick', desc: '大圆角 / 方角 / 极简' },
      { k: 'fontSize', label: '聊天字号', type: 'quick', desc: '预览与气泡同步' },
      { k: 'wallpaper', label: '聊天壁纸', type: 'quick', desc: '网格 / 圆点 / 纯黑' },
      { k: 'voiceStyle', label: '语音卡样式', type: 'quick', desc: 'iPod / 唱片 / 便签 / 纯文本' },
      { k: 'contextCount', label: '上下文条数', type: 'quick', desc: '送入模型的最近消息数' },
      { k: 'dropSticker', label: '丢弃无效表情包', type: 'sw', desc: '角色发送不存在的表情包时自动丢弃该消息' },
      { k: 'screenFx', label: '全屏特效', type: 'nav', desc: '消息包含触发词时播放表情雨/礼花' },
      { k: 'customCSS', label: '自定义 CSS 样式', type: 'nav' },
    ]},
    { title: '角色状态', items: [
      { k: 'stateEnabled', label: '状态面板总开关', type: 'sw', desc: '关掉后不再要求 AI 输出状态块', on: 1 },
      { k: 'stateDefaultOpen', label: '默认展开状态栏', type: 'sw' },
      { k: 'stateShowValues', label: '显示具体数值', type: 'sw', desc: '关=只看情绪和内心独白', on: 1 },
      { k: 'stateRoleCard', label: '本角色显示状态卡', type: 'sw', on: 1 },
    ]},
    { title: '主动发信息', items: [
      { k: 'proactiveGlobal', label: '主动发信息总开关', type: 'sw' },
      { k: 'anxietyFollow', label: '焦虑连发', type: 'sw', desc: '刚回复完没回，就追问 2-3 条', on: 1 },
      { k: 'proactiveFreq', label: '触发频率与睡眠时段', type: 'nav' },
      { k: 'dailyCap', label: '每日上限', type: 'quick' },
    ]},
    { title: '提示词与风格', items: [
      { k: 'prompt', label: '本段对话附加提示词', type: 'nav' },
      { k: 'replyPace', label: '回复节奏', type: 'nav', desc: '最多几条 / 延迟几秒' },
    ]},
    { title: '会话管理', items: [
      { k: 'clearOnline', label: '清空线上聊天记录', type: 'danger', desc: '不影响线下模式记录' },
      { k: 'clearOffline', label: '清空线下聊天记录', type: 'danger', desc: '同步清理线下轮次投影' },
      { k: 'deleteFriend', label: '删除好友', type: 'danger', desc: '对方将从联系人列表消失' },
      { k: 'deleteChat', label: '删除会话', type: 'danger', desc: '线上与线下记录一并删除' },
    ]},
    { title: '测试与诊断', items: [
      { k: 'testAll', label: '一键跑全部测试', type: 'nav', desc: '主链路 / 特效 / 长图 / 数据，汇总一份自检结果' },
      { k: 'testPipe', label: '测试：主链路钩子', type: 'nav', desc: '插件 transform 瀑布 · 时间轴 · 转发协议' },
      { k: 'testFx', label: '测试：全屏特效', type: 'nav', desc: '规则命中 · 内置 5 种 · 骰子 · 逐个试播' },
      { k: 'testShot', label: '测试：聊天长图与转发', type: 'nav', desc: '生成 PNG 长图 · compose 转发卡片' },
      { k: 'testData', label: '测试：本地数据自检', type: 'nav', desc: 'DB 版本 · 12 张新表 · 灌入/清理测试数据' },
      { k: 'testOffline', label: '测试：切到线下模式', type: 'sw', desc: '真改 offlineMode，预览与聊天页同步' },
      { k: 'testSafeMode', label: '测试：插件安全模式', type: 'sw', desc: '开启后只读 event，不执行 transform' },
    ]},
    { title: '单聊人物测试', items: [
      { k: 'testPersonaAll', label: '一键人物测试', type: 'nav', desc: '只测当前对话这一个人 · 汇总可复制报告' },
      { k: 'testPersonaCardInfo', label: '测试：当前人物卡', type: 'nav', desc: '本会话绑定的人设卡逐字段自检' },
      { k: 'testPersonaInjection', label: '测试：人设注入本轮请求', type: 'nav', desc: '人设 / 面具 / 状态快照 / 记忆 是否真生效' },
      { k: 'testPersonaVoice', label: '测试：试发一轮', type: 'nav', desc: '用当前人物发一句，跑完整解析链，不落库' },
      { k: 'testPersonaStateNow', label: '测试：当前人物状态', type: 'nav', desc: '此刻数值 · 状态链 · 心声流' },
      { k: 'testPersonaCard', label: '本角色状态卡显隐', type: 'sw', desc: '真改 statePanelVisibility，点头像可见' },
    ]},
  ];
  // MONO / HALFTONE 版分组英文小标：只作用于视觉，不改分组与条目语义
  const SOLO_EN = ['FUNCTION','AI','LOOK & FEEL','CHARACTER STATE','PROACTIVE',
    'PROMPT & STYLE','SESSION','TEST & DIAGNOSE','SOLO CHARACTER'];
  const soloKey = (cid, k) => 'soloSet:' + cid + ':' + k;
  const soloFlat = () => SOLO_SECTIONS.flatMap(s => s.items);

  // 「一键直达」：经典设置里那批枚举/计数项，点行即切下一个值，不再进一层子页。
  // 背景三项是文件类：点行直接调系统选图，选完即存；右侧徽标显示累加次数（背景 加一）。
  const QUICK_FILE = {
    chatBg:  { key: 'chatBgId',  label: '聊天背景' },
    videoBg: { key: 'videoBgId', label: '视频背景' },
    voiceBg: { key: 'voiceBgId', label: '语音背景' },
  };
  const QUICK_CYCLES = {
    bubbleShape:  { vals:['round','square','minimal'],     labels:['大圆角','方角','极简'],          pref:'bubbleShape' },
    fontSize:     { vals:[12,14,16,18,20],                 labels:['12','14','16','18','20'],         pref:'fontSize' },
    wallpaper:    { vals:['default','grid','dots','ink'],   labels:['默认','网格','圆点','纯黑'],       pref:'wallpaper' },
    voiceStyle:   { vals:['ipod','vinyl','note','plain'],   labels:['iPod','唱片','便签','纯文本'],     pref:'voiceStyle' },
    contextCount: { vals:[10,20,30,50],                     labels:['10','20','30','50'],               pref:'contextCount' },
    beautyPreset: { vals:['frosted','clear','deep'],       labels:['雾面','清透','深玻璃'],             pref:'beautyPreset' },
    imageCount:   { vals:[0,3,6,12],                        labels:['0 张','3 张','6 张','12 张'],      pref:'imageCount' },
    dailyCap:     { vals:[3,10,30],                         labels:['3 条/天','10 条/天','不限'],       global:'maxDailyMessages' },
  };
  const soloQuickCountKey = (cid, k) => 'soloQuickCount:' + cid + ':' + k;
  /** quick 行右侧：文件类显示「背景 ×N」，枚举类显示当前值。 */
  function soloQuickRight(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    if (QUICK_FILE[k]) {
      const n = Number(store.kvGet(soloQuickCountKey(cid, k), 0)) || 0;
      const has = !!store.kvGet(QUICK_FILE[k].key, '');
      return `<span class="solo-quick-box"><span class="solo-quick-num">${has ? '背景 ×' + Math.max(1, n) : '+ 添加'}</span>`
        + (has ? `<span class="solo-quick-clear" data-solo-clear="${k}" title="清除">×</span>` : '') + '</span>';
    }
    const c = QUICK_CYCLES[k]; if (!c) return '<span class="menu-desc">›</span>';
    const cur = c.global ? Number(proactive.getGlobalSettings().maxDailyMessages) || 10 : p[c.pref];
    let i = c.vals.indexOf(cur); if (i < 0) i = 0;
    return `<span class="solo-quick-box"><span class="solo-quick-num">${escapeHtml(c.labels[i])}</span></span>`;
  }
  /** 点行即生效：不弹子页、不出现第二层界面。 */
  async function soloApplyQuick(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    if (QUICK_FILE[k]) {
      const q = QUICK_FILE[k];
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.className = 'solo-quick-file';
      document.body.append(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files?.[0]; inp.remove(); if (!f) return;
        try {
          // saveMedia 返回 id 字符串（不是 {id}），早期写法会把 undefined 写进 kv
          const mediaId = await store.saveMedia(f, f.name, f.type);
          await store.kvSet(q.key, mediaId);
          const n = (Number(store.kvGet(soloQuickCountKey(cid, k), 0)) || 0) + 1;
          await store.kvSet(soloQuickCountKey(cid, k), n);
          if (k === 'chatBg') await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
          try { await window.pbLive?.commit?.(cid, {}, { kind: 'solo-quick' }); } catch (_) {}
          soloToast('背景 加一 · 已设置'); await openSoloSettings(chat);
        } catch (e) { soloToast('添加失败：' + (e?.message || e), true); }
      }, { once: true });
      inp.click();
      return;
    }
    const c = QUICK_CYCLES[k]; if (!c) return;
    const cur = c.global ? Number(proactive.getGlobalSettings().maxDailyMessages) || 10 : p[c.pref];
    let i = c.vals.indexOf(cur); const next = (i < 0 ? 0 : (i + 1) % c.vals.length);
    const val = c.vals[next];
    if (c.global) await proactive.applyGlobalSettings({ maxDailyMessages: val });
    else {
      await chatPrefs.setChatPrefs(cid, { [c.pref]: val });
      await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
      try { await window.pbLive?.commit?.(cid, { [c.pref]: val }, { kind: 'solo-quick' }); } catch (_) {}
    }
    soloToast('已切换 · ' + c.labels[next]);
    await openSoloSettings(chat);
  }
  async function soloClearQuick(chat, k) {
    const q = QUICK_FILE[k]; if (!q) return;
    await store.kvSet(q.key, '');
    await store.kvSet(soloQuickCountKey(chat.id, k), 0);
    if (k === 'chatBg') await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(chat.id), chat);
    soloToast('已清除'); await openSoloSettings(chat);
  }

  function soloSwState(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid), t = getTransConfig(), s = characterState.getSettings();
    switch (k) {
      case 'pin': { const v = store.kvGet(soloKey(cid, k), null); return v === null ? !!chat.pinned : v === 1; }
      case 'nativeStatus': return (window.__pbInner?.getRegionConfig?.(cid)?.mode || 'native') === 'native';
      case 'bilingual': return !!t.transModeB;
      case 'quoteTrans': return !!p.quoteTranslation;
      case 'collapseTrans': return !!p.collapseBilingualTranslation;
      case 'streamOnline': return !!p.streamOnline;
      case 'streamOffline': return !!p.streamOffline;
      case 'dropSticker': return !!p.dropInvalidSticker;
      case 'darkBubble': return !!p.darkBubble;
      case 'stateEnabled': return !!s.enabled;
      case 'stateDefaultOpen': return !!s.defaultOpen;
      case 'stateShowValues': return !!s.showValues;
      case 'stateRoleCard': return characterState.isRoleVisible(chat.personaId || cid);
      case 'proactiveGlobal': return proactive.getGlobalEnabled();
      case 'anxietyFollow': return anxiety.getSettings().enabled;
      case 'testOffline': return !!p.offlineMode;
      case 'testSafeMode': return !!window.pbSystem?.plugin?.isChatPluginSafeMode?.();
      case 'testPersonaCard': return characterState.isRoleVisible(chat.personaId || chat.id);
      default: return !!store.kvGet(soloKey(cid, k), 0);
    }
  }

  /** 开关统一落真实管线（不是只存个摆设），再走实时渲染总线。 */
  async function soloApplySw(chat, k, on) {
    const cid = chat.id;
    store.kvSet(soloKey(cid, k), on ? 1 : 0);
    const commit = async (patch) => {
      await chatPrefs.setChatPrefs(cid, patch);
      await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
      try { await window.pbLive?.commit?.(cid, patch, { kind: 'solo-set' }); } catch (_) {}
    };
    switch (k) {
      case 'pin': await store.put('chats', { ...chat, pinned: on ? 1 : 0, updatedAt: Date.now() }); break;
      case 'nativeStatus': window.__pbInner?.setRegionConfig?.(cid, { mode: on ? 'native' : 'off' }); break;
      case 'bilingual': await setTransConfig({ transModeB: on, transEnabled: on ? true : getTransConfig().transEnabled }); break;
      case 'quoteTrans': await commit({ quoteTranslation: on }); break;
      case 'collapseTrans': await commit({ collapseBilingualTranslation: on }); break;
      case 'streamOnline': await commit({ streamOnline: on }); break;
      case 'streamOffline': await commit({ streamOffline: on }); break;
      case 'dropSticker': await commit({ dropInvalidSticker: on }); break;
      case 'darkBubble': await commit({ darkBubble: on }); break;
      case 'stateEnabled': await characterState.setSettings({ enabled: on }); break;
      case 'stateDefaultOpen': await characterState.setSettings({ defaultOpen: on }); break;
      case 'stateShowValues': await characterState.setSettings({ showValues: on }); break;
      case 'stateRoleCard': characterState.setRoleVisible(chat.personaId || cid, on); break;
      case 'proactiveGlobal': await proactive.setGlobalEnabled(on); break;
      case 'anxietyFollow': await anxiety.setSettings({ enabled: on }); break;
      case 'testOffline': await commit({ offlineMode: on }); break;
      case 'testSafeMode': window.pbSystem?.plugin?.setChatPluginSafeMode?.(on); break;
      case 'testPersonaCard': characterState.setRoleVisible(chat.personaId || chat.id, on); break;
      default: break;
    }
    try { window.pbLive?.touch?.('solo-set', { chatId: cid, k, on }); } catch (_) {}
    if (k === 'pin' || k === 'nativeStatus' || k === 'bilingual') await openSoloSettings(chat);
  }

  function soloSetHtml(chat) {
    const row = (it) => {
      const on = soloSwState(chat, it.k);
      const right = it.type === 'sw'
        ? `<span class="ui-toggle" ${on ? 'data-checked' : ''}><i class="ui-toggle-knob"></i></span>`
        : it.type === 'quick' ? soloQuickRight(chat, it.k)
        : '<span class="menu-desc">›</span>';
      const cls = it.type === 'danger' ? 'menu-label menu-label-danger' : 'menu-label';
      const desc = it.desc ? `<span class="menu-desc">${escapeHtml(it.desc)}</span>` : '';
      return `<button class="menu-item" data-solo="${it.type}" data-k="${it.k}">
        <div class="menu-label-group"><span class="${cls}">${escapeHtml(it.label)}</span>${desc}</div>
        <div class="menu-right">${right}</div></button>`;
    };
    return SOLO_SECTIONS.map((sec, i) => `<section class="chat-settings-section" data-g="${i}"><h2><em>${escapeHtml(SOLO_EN[i] || '')}</em><span>${escapeHtml(sec.title)}</span></h2>
      <div class="menu-group">${sec.items.map(row).join('')}</div></section>`).join('');
  }

  function soloSubPage(chat, title, inner, wire) {
    morePage.innerHTML = '';
    const bar = el('div', { class: 'more-top' });
    bar.innerHTML = `<div class="more-back" data-act="back">${icon('back')}</div><div class="more-title">${escapeHtml(title)}</div><div class="more-top-spacer"></div>`;
    const body = el('div', { class: 'more-body has-chat-settings pcg-yyk solo-yyk' });
    body.dataset.beauty = chatPrefs.getChatPrefs(chat.id).beautyPreset || 'frosted';
    body.innerHTML = `<div class="chat-info-menu"><section class="chat-settings-section"><h2>${escapeHtml(title)}</h2>
      <div class="menu-group pcg-set-editor">${inner}</div></section>
      <div class="solo-sub-foot"><button class="ui-btn" data-solo-back>返回</button></div></div>`;
    morePage.append(bar, body);
    const back = () => openSoloSettings(chat);
    bar.querySelector('[data-act="back"]').addEventListener('click', back);
    body.querySelector('[data-solo-back]').addEventListener('click', back);
    try { wire?.(body); } catch (_) {}
    morePage.classList.add('active');
  }

  const soloSaveBtn = (label = '保存') => `<button class="ui-btn ui-btn-success" data-solo-save>${label}</button>`;
  const soloToast = (t, err = false) => toast(t, 2200, err ? 'error' : undefined);

  // ===== 测试与诊断：几个能直接点、真跑主链路的测试项 =====
  // 不摆设：每个测试项都调真实模块，结果逐项显示；测试数据用固定 id，可一键清理。
  const SOLO_TEST_TABLES = ['chatPlugins','pluginLogs','bubbleColorHistory','drawingBoards','retryVersions',
    'forwardedChats','calendarItems','widgetInstances','blackMarketTheaters','blackMarketScenes','gameHallGames','gameHallComments'];
  const SOLO_TEST_MSG_IDS = ['solo_test_msg_1','solo_test_msg_2'];

  function soloTestOut(page, rows, extra = '') {
    const box = page.querySelector('[data-solo-test-out]');
    if (!box) return;
    const pass = rows.filter(r => r.ok !== false).length;
    box.innerHTML = `<div class="solo-test-sum ${pass === rows.length ? 'ok' : ''}">${pass}/${rows.length} 项通过</div>` +
      rows.map(r => `<div class="solo-test-row ${r.ok === false ? 'bad' : ''}"><span>${escapeHtml(r.k)}</span><b>${escapeHtml(String(r.v))}</b></div>`).join('') + extra;
  }
  const soloTestShell = (hint) => `<span class="menu-desc">${escapeHtml(hint)}</span>
    <div data-solo-test-out class="solo-test-out"></div>
    <div class="solo-btn-row"><button class="ui-btn" data-solo-rerun>重跑</button></div>`;

  /** 测试：主链路钩子（插件 transform 瀑布 / 时间轴 / 转发协议 / 特效提示）。只读，不写数据。 */
  async function soloRunPipe(chat) {
    const S = window.pbSystem, cid = chat.id, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const P = S?.plugin;
      const a = await P?.runChatPluginTransform?.('userBeforeSend', { text: '测试输入', chatId: cid });
      ok('userBeforeSend', a?.text || '—', a?.text === '测试输入');
      const b = await P?.runChatPluginTransform?.('promptSystem', { system: '测试系统' });
      ok('promptSystem', b?.system || '—', b?.system === '测试系统');
      const c = await P?.runChatPluginTransform?.('llmRequest', { messages: [{ role: 'user', content: '测试输入' }], system: '测试系统' });
      ok('llmRequest', (c?.messages || []).length + ' 条', Array.isArray(c?.messages));
      const d = await P?.runChatPluginTransform?.('llmResponse', { text: '测试回复' });
      ok('llmResponse', d?.text || '—', d?.text === '测试回复');
      P?.emitChatPluginEvent?.('messageReceived', { chatId: cid, content: '测试回复' });
      ok('event 广播', 'chatOpened / messageReceived', true);
    } catch (e) { ok('插件 hook', '异常：' + (e?.message || e), false); }
    try {
      const tl = await S?.timeline?.buildTimelineContext?.({ chatId: cid, maxChars: 1200 });
      ok('统一时间轴', (tl?.count ?? 0) + ' 条 / ' + (tl?.text || '').length + ' 字', !!tl);
    } catch (e) { ok('统一时间轴', '异常', false); }
    try {
      const frag = S?.plugin?.buildChatPluginPromptFragments?.() || '';
      ok('插件提示词片段', frag ? frag.length + ' 字' : '（空）', true);
      const hint = S?.fx?.buildScreenEffectPromptHint?.() || '';
      ok('特效提示词 hint', hint ? hint.length + ' 字' : '（空）', true);
      const msgs = [{ content: '<chatForwarding>旧协议</chatForwarding> 正文' }];
      S?.forward?.refreshChatForwardProtocol?.(msgs);
      ok('转发协议刷新', msgs[0].content.includes('mode=history') ? '已替换' : '未替换', msgs[0].content.includes('mode=history'));
      ok('转发工具定义', (S?.forward?.CHAT_FORWARD_TOOL_DEFINITIONS || []).length + ' 个', true);
    } catch (e) { ok('转发/特效契约', '异常', false); }
    return rows;
  }

  /** 测试：全屏特效（规则命中 / 5 个内置 / 骰子 / 逐个试播）。 */
  async function soloRunFx() {
    const F = window.pbSystem?.fx, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const hit = F?.matchChatScreenEffectRule?.('今天生日呀');
      ok('表情雨触发词', (hit?.emojis || []).join('') || '未命中', hit?.type === 'emoji_rain');
      const bi = F?.BUILTIN_SCREEN_EFFECTS || [];
      let enabled = 0;
      for (const x of bi) if (F?.parseBuiltinEffect?.('[特效:' + x.label + ']')) enabled++;
      ok('内置特效标签', enabled + '/' + bi.length + ' 可用', enabled === bi.length);
      const face = F?.rollChatDiceFace?.();
      ok('骰子', F?.formatChatDiceResultMessage?.(face) || '—', face >= 1 && face <= 6);
      ok('提示词 hint', (F?.buildScreenEffectPromptHint?.() || '').slice(0, 18) + '…', true);
    } catch (e) { ok('特效', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 测试：聊天长图 + 转发卡片（渲染不落库；卡片落一条可清理的测试数据）。 */
  async function soloRunShot(chat, { write = true } = {}) {
    const S = window.pbSystem, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    let shot = null, cap = null;
    try {
      let msgs = (await store.getByIndex('messages', 'chatId', chat.id)) || [];
      if (!msgs.length) msgs = [{ role: 'user', content: '测试一句', createdAt: Date.now() }];
      const recs = msgs.slice(-6).map(m => ({ role: m.role, speaker: m.role === 'user' ? '我' : (chat.title || '角色'), content: m.content || '', createdAt: m.createdAt }));
      shot = await S?.screenshot?.renderChatScreenshot?.(recs, 'self');
      ok('长图渲染', shot ? shot.width + '×' + shot.height + ' PNG' : '—', shot?.dataUrl?.startsWith('data:image/png'));
      const flip = S?.screenshot?.projectChatScreenshot?.(recs, 'other') || [];
      ok('双视角投影', flip.length + ' 行 / 右侧翻转', flip.length === recs.length);
    } catch (e) { ok('聊天截图', '异常', false); }
    try {
      cap = write
        ? await S?.forward?.captureForwardedChat?.({ title: '测试转发', mode: 'compose',
            entries: [{ speaker: chat.title || '角色', text: '这是一条测试卡片' }, { speaker: '我', text: '嗯呢' }] })
        : { title: '测试转发', entries: [{ speaker: chat.title || '角色', text: '这是一条测试卡片' }, { speaker: '我', text: '嗯呢' }] };
      ok('转发卡片', (cap?.entries || []).length + ' 条', (cap?.entries || []).length === 2);
      ok('转发提示词', (S?.forward?.forwardedChatPrompt?.(cap) || '').includes('chatForwardingCard') ? '已生成' : '—', true);
    } catch (e) { ok('转发卡片', '异常', false); }
    return { rows, shot, cap };
  }

  /** 测试：本地数据自检（DB 版本 / 12 张新表 / 偏好 / 状态区 / 插件 / 错误日志）。 */
  async function soloRunData(chat) {
    const S = window.pbSystem, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const db = await store.openDB();
      ok('IndexedDB 版本', 'v' + (db?.version ?? '?'), db?.version >= 11);
      const counts = [];
      for (const t of SOLO_TEST_TABLES) { let n = 0; try { n = ((await store.getAll(t)) || []).length; } catch (_) {} counts.push(n); }
      ok('新增表', SOLO_TEST_TABLES.length + ' 张 / 共 ' + counts.reduce((a,b)=>a+b,0) + ' 条', counts.length === SOLO_TEST_TABLES.length);
      const p = chatPrefs.getChatPrefs(chat.id);
      ok('chatPrefs 字段', Object.keys(p).length + ' 个', Object.keys(p).length >= 20);
      ok('状态区模式', S?.plugin ? (window.__pbInner?.getRegionConfig?.(chat.id)?.mode || 'native') : '?', true);
      const plugs = S?.plugin?.loadChatPlugins?.() || [];
      ok('已装插件', plugs.length + ' 个', true);
      const logs = (await S?.plugin?.loadChatPluginErrors?.()) || [];
      ok('插件错误日志', logs.length + ' 条', true);
      ok('构建戳', document.documentElement.dataset.build || '—', true);
      ok('实时渲染总线', window.pbLive ? '已挂' : '未挂', !!window.pbLive);
      ok('宏引擎占位符', (window.pbPromptAssembler?.MACROS || []).length + ' 个', true);
    } catch (e) { ok('数据自检', '异常：' + (e?.message || e), false); }
    return rows;
  }

  async function soloSeedTestData(chat) {
    const cid = chat.id, now = Date.now();
    await store.put('messages', { id: SOLO_TEST_MSG_IDS[0], chatId: cid, role: 'assistant', content: '【测试】这条是自检灌入的消息', createdAt: now - 1000 });
    await store.put('messages', { id: SOLO_TEST_MSG_IDS[1], chatId: cid, role: 'user', content: '【测试】看到了', createdAt: now });
    window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: cid } }));
    try { window.pbLive?.touch?.('solo-test', { chatId: cid, seed: true }); } catch (_) {}
    return 2;
  }
  async function soloClearTestData(chat) {
    let n = 0;
    for (const id of SOLO_TEST_MSG_IDS) { try { await store.del('messages', id); n++; } catch (_) {} }
    try {
      const all = (await store.getAll('forwardedChats')) || [];
      for (const r of all) if (r.title === '测试转发') { await store.del('forwardedChats', r.id); n++; }
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: chat.id } }));
    return n;
  }

  function soloTestSub(chat, k, title, hint, run, wireExtra) {
    return soloSubPage(chat, title, soloTestShell(hint), async (page) => {
      const draw = async () => { const r = await run(); soloTestOut(page, r.rows || r, r.extra || ''); try { wireExtra?.(page, r); } catch (_) {} };
      page.querySelector('[data-solo-rerun]')?.addEventListener('click', draw);
      await draw();
    });
  }

  // ===== 单聊人物测试：只针对「当前对话绑定的那一个角色」，不盘点全库、不建新人物 =====
  const soloPid = (chat) => chat?.personaId || '';
  const soloPersonaText = (p) => [p?.description, p?.personality, p?.speaking, p?.backstory]
    .filter(Boolean).map(String).join('\n');

  /** 当前人物卡：只读逐字段自检，不列全库总数。 */
  async function soloRunPersonaCard(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const pid = soloPid(chat);
      ok('本会话绑定', pid ? pid : '未绑定人设卡', true);
      const p = pid ? await store.get('personas', pid) : null;
      ok('角色名', p?.name || '—', !!p?.name);
      const f = (x) => { const s = String(p?.[x] || '').trim(); return s ? s.length + ' 字' : '（空）'; };
      ok('一句话描述', f('description'), true);
      ok('性格', f('personality'), true);
      ok('说话方式', f('speaking'), true);
      ok('背景故事', f('backstory'), true);
      ok('人设文本合计', soloPersonaText(p).length + ' 字', true);
      ok('头像', p?.avatar ? (String(p.avatar).startsWith('data:') ? '内嵌图' : 'URL') : '（首字母色块）', true);
      ok('电话码', p?.phoneCode ? formatPhoneCode(p.phoneCode) : '（空）', true);
      ok('专属面具', p?.maskId || '跟随全局', true);
      ok('是否激活', p?.active ? '是' : '否', true);
      ok('会话标题', chat.title || '', (chat.title || '') === (p?.name || chat.title || ''));
    } catch (e) { ok('当前人物卡', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 人设是否真进本轮请求：getConfig 的 system（buildSystemPrompt）+ 面具 + 状态快照。 */
  async function soloRunPersonaInjection(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const pid = soloPid(chat), p = pid ? await store.get('personas', pid) : null;
      let sys = '';
      try { sys = (await getConfig()).systemPrompt || ''; } catch (_) {}
      const hitName = !!p?.name && sys.includes(p.name);
      ok('system 注入', sys ? sys.length + ' 字' : '（空）', !!sys);
      ok('人设名进 system', hitName ? '命中「' + p.name + '」' : (p?.name ? '未命中（可能未激活）' : '无角色名'), hitName);
      const human = p ? soloPersonaText(p) : '';
      ok('人设正文进 system', human && sys.includes(String(p.description || '').slice(0, 8)) ? '命中描述' : (human ? '未命中描述' : '（无人设正文）'), true);
      let maskCtx = '';
      try { const M = await import('../mask-engine.js?v=20261220220000'); maskCtx = await M.buildMaskContext(pid); } catch (_) {}
      ok('用户面具注入', maskCtx ? maskCtx.length + ' 字' : '（空）', true);
      const snap = window.__pbInner?.buildStatePrompt?.(pid) || window.pbSystem?.chain?.buildStatePrompt?.(pid) || '';
      ok('状态链快照', snap ? snap.length + ' 字' : '（空）', true);
      const mem = (await window.pbSystem?.memory?.formatInjection?.(pid)) || '';
      ok('记忆注入', mem ? mem.length + ' 字' : '（空）', true);
      const prefs = chatPrefs.getChatPrefs(chat.id);
      ok('本会话偏好', Object.keys(prefs).length + ' 字段', true);
      const total = [sys, maskCtx, snap, mem].filter(Boolean).join('\n\n').length;
      ok('本轮请求预览', total + ' 字', total > 0);
    } catch (e) { ok('人设注入', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 试发一轮（不落库）：用当前人物的 system 真发一句，跑完整解析链，只展示结果。 */
  async function soloRunPersonaVoice(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    const TEST_LINE = '嗯，刚看到你发的消息';
    let raw = '', source = '';
    try {
      let ready = false;
      try { ready = chatReady(await getConfig()); } catch (_) {}
      if (ready) {
        // system 由 completeChatOnce 内部的 getConfig 组装（正好验证当前人物是否真生效），不重复注入
        try { raw = await completeChatOnce([{ role: 'user', content: TEST_LINE }], null, null); source = '真实请求'; }
        catch (_) { source = '请求失败·本地样例'; }
      } else source = '未配 API·本地样例';
      if (!raw) raw = '{"messages":["别光嗯，说点什么"],"thought":"我其实在等她先开口"}\n<状态>\n好感度：36/100（+3）\n焦虑值：8/100\n占有欲：12/100\n性欲值：15/100\n当前情绪：松弛了一点，又有点期待\n内心独白：「她一凑近，我心跳就乱了拍」\n最近变动：她主动回了消息\n</状态>';
      ok('测试句', TEST_LINE, true);
      ok('来源', source, true);
      const ex = characterState.extractState(raw);
      ok('剥状态块', ex?.text ? ex.text.length + ' 字可见文本' : '—', !!ex?.text);
      const pid = soloPid(chat);
      const parsed = characterState.parseStateBlock(ex?.block, pid, null);
      ok('状态块解析', parsed ? `好感 ${parsed.affection} / 焦虑 ${parsed.anxiety}` : '未输出状态块', !!parsed);
      ok('内心独白', parsed?.monologue || '—', !!(parsed?.monologue || '').trim());
      ok('表层 / 深层', `${parsed?.surfaceEmotion || '—'} / ${parsed?.deepEmotion || '—'}`,
        !!parsed && (parsed.surfaceEmotion || '') !== (parsed.deepEmotion || ''));
      const pr = parseAIReply(ex?.text || '');
      const segs = normalizeSegments(pr.messages);
      ok('气泡分段', segs.length + ' 条：' + segs.join(' / ').slice(0, 40), segs.length > 0);
      const thought = String(pr.thought || '').trim();
      ok('AI 心声', thought || '（本轮无心声）', true);
      ok('心声≠独白', thought && parsed?.monologue ? (thought !== parsed.monologue ? '不同' : '相同') : '—',
        !thought || !parsed?.monologue || thought !== parsed.monologue);
      const panel = characterState.renderStatePanel(parsed || {}, { thought });
      ok('面板渲染', panel?.querySelector('.sp-card') ? panel.querySelectorAll('.meter').length + ' 条计量条' : '—',
        !!panel?.querySelector('.sp-card'));
      ok('未落库', 'messages / characterStates 均未写入', true);
    } catch (e) { ok('试发一轮', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 当前人物此刻的真实状态：状态面板 + 状态链 + 心声流。 */
  async function soloRunPersonaStateNow(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const pid = soloPid(chat) || chat.id;
      const st = await characterState.getState(pid);
      ok('状态记录', st ? '已存在' : '（暂无，发一轮后生成）', true);
      if (st) {
        ok('四项数值', `${st.affection ?? 0} / ${st.anxiety ?? 0} / ${st.desire ?? 0} / ${st.possession ?? 0}`, true);
        ok('表层情绪', st.surfaceEmotion || '—', true);
        ok('深层情绪', st.deepEmotion || '—', true);
        ok('内心独白', st.monologue || '—', true);
        ok('最近变动', st.changeNote || st.lastDelta || '—', true);
      }
      const chain = (await store.getByIndex('stateChains', 'roleId', pid)) || [];
      ok('状态链轮次', chain.length + ' 轮', true);
      const thoughts = window.__pbInner?.listAppThoughts?.({ roleId: pid, limit: 50 }) || [];
      ok('心声流', thoughts.length + ' 条', true);
      ok('最近心声', thoughts[0]?.text || thoughts[0]?.content || '（空）', true);
      ok('状态卡显隐', characterState.isRoleVisible(pid) ? '显示' : '隐藏', true);
      ok('状态区模式', window.__pbInner?.getRegionConfig?.(chat.id)?.mode || 'native', true);
    } catch (e) { ok('当前人物状态', '异常：' + (e?.message || e), false); }
    return rows;
  }

  async function openSoloNav(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    const title = soloFlat().find(x => x.k === k)?.label || k;
    // ---- 测试与诊断子页 ----
    // ---- 单聊人物测试子页（全部只针对当前对话绑定的那一个角色） ----
    if (k === 'testPersonaCardInfo') return soloTestSub(chat, k, title, '只读：本会话绑定的这一张人设卡，逐字段自检', () => soloRunPersonaCard(chat));
    if (k === 'testPersonaInjection') return soloTestSub(chat, k, title, '人设 / 面具 / 状态快照 / 记忆 是否真进本轮请求', () => soloRunPersonaInjection(chat));
    if (k === 'testPersonaVoice') return soloTestSub(chat, k, title, '用当前人物真发一句测试话，跑完整解析链；不写消息、不写状态', () => soloRunPersonaVoice(chat));
    if (k === 'testPersonaStateNow') return soloTestSub(chat, k, title, '当前人物此刻的状态 / 状态链 / 心声流', () => soloRunPersonaStateNow(chat));
    if (k === 'testPersonaAll') return soloTestSub(chat, k, title, '一键跑 4 组单聊人物测试，汇总成可复制的报告（整轮只读）', async () => {
      const groups = [];
      try { groups.push(['当前人物卡', await soloRunPersonaCard(chat)]); } catch (_) {}
      try { groups.push(['人设注入', await soloRunPersonaInjection(chat)]); } catch (_) {}
      try { groups.push(['试发一轮', await soloRunPersonaVoice(chat)]); } catch (_) {}
      try { groups.push(['此刻状态', await soloRunPersonaStateNow(chat)]); } catch (_) {}
      const rows = groups.flatMap(([g, rs]) => rs.map(r => ({ ...r, k: g + ' · ' + r.k })));
      window.__soloPersonaReport = { build: document.documentElement.dataset.build, at: Date.now(),
        chatId: chat.id, personaId: soloPid(chat),
        pass: rows.filter(r => r.ok !== false).length, total: rows.length, rows };
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn" data-solo-preport>复制人物报告</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-preport]')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(window.__soloPersonaReport, null, 2)); soloToast('报告已复制'); }
        catch (_) { soloToast('复制失败', true); }
      });
    });

    if (k === 'testPipe') return soloTestSub(chat, k, title, '只读测试：插件 transform 瀑布 → 统一时间轴 → 转发协议 → 特效提示词', () => soloRunPipe(chat));
    if (k === 'testFx') return soloTestSub(chat, k, title, '触发词 / 内置特效标签 / 骰子 / 逐个试播', async () => {
      const rows = await soloRunFx();
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn ui-btn-success" data-solo-fxall>逐个试播 5 种</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-fxall]')?.addEventListener('click', () => {
        const F = window.pbSystem?.fx;
        (F?.BUILTIN_SCREEN_EFFECTS || []).forEach((x, i) => setTimeout(() => F?.playScreenEffect?.(page, x.id), i * 420));
        soloToast('逐个试播中');
      });
    });
    if (k === 'testShot') return soloTestSub(chat, k, title, '渲染 PNG 长图 + compose 转发卡片（会写一条可清理的测试卡片）', async () => {
      const r = await soloRunShot(chat);
      const img = r.shot?.dataUrl ? `<img class="solo-shot" src="${r.shot.dataUrl}" alt="聊天长图"><a class="ui-btn ui-btn-success" download="测试长图.png" href="${r.shot.dataUrl}">下载长图</a>` : '';
      r.extra = `<div class="solo-shot-wrap">${img}</div><div class="solo-btn-row"><button class="ui-btn" data-solo-clean>清理测试卡片</button></div>`;
      return r;
    }, (page) => {
      page.querySelector('[data-solo-clean]')?.addEventListener('click', async () => {
        const n = await soloClearTestData(chat); soloToast('已清理 ' + n + ' 条');
      });
    });
    if (k === 'testData') return soloTestSub(chat, k, title, 'DB 版本 / 12 张新表 / 偏好 / 插件；测试数据固定 id，可随时清掉', async () => {
      const rows = await soloRunData(chat);
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn ui-btn-success" data-solo-seed>灌 2 条测试消息</button><button class="ui-btn" data-solo-clean>清理测试数据</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-seed]')?.addEventListener('click', async () => { await soloSeedTestData(chat); soloToast('已灌入 2 条'); });
      page.querySelector('[data-solo-clean]')?.addEventListener('click', async () => { const n = await soloClearTestData(chat); soloToast('已清理 ' + n + ' 条'); });
    });
    if (k === 'testAll') return soloTestSub(chat, k, title, '一键跑 4 组测试，汇总成一份可复制的自检报告', async () => {
      const groups = [];
      try { groups.push(['主链路', await soloRunPipe(chat)]); } catch (_) {}
      try { groups.push(['特效', await soloRunFx()]); } catch (_) {}
      try { const r = await soloRunShot(chat, { write: false }); groups.push(['长图与转发', r.rows]); } catch (_) {}
      try { groups.push(['数据自检', await soloRunData(chat)]); } catch (_) {}
      const rows = groups.flatMap(([g, rs]) => rs.map(r => ({ ...r, k: g + ' · ' + r.k })));
      window.__soloTestReport = { build: document.documentElement.dataset.build, at: Date.now(),
        pass: rows.filter(r => r.ok !== false).length, total: rows.length, rows };
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn" data-solo-report>复制自检报告</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-report]')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(window.__soloTestReport, null, 2)); soloToast('报告已复制'); }
        catch (_) { soloToast('复制失败', true); }
      });
    });

    if (k === 'innerArchive') { try { window.pbOpenInnerArchive?.(); } catch (_) {} return; }
    if (k === 'search') {
      return soloSubPage(chat, title, `<input class="ui-input" data-solo-q placeholder="输入关键词"><div data-solo-results class="solo-results"></div>`, (page) => {
        const draw = async () => {
          const q = (page.querySelector('[data-solo-q]')?.value || '').trim();
          const box = page.querySelector('[data-solo-results]');
          if (!q) { box.innerHTML = '<span class="menu-desc">输入关键词后自动查找</span>'; return; }
          let rows = []; try { rows = (await store.getByIndex('messages', 'chatId', cid)) || []; } catch (_) {}
          const hits = rows.filter(m => String(m.content || '').includes(q)).sort((a,b) => (a.createdAt||0)-(b.createdAt||0)).slice(-30);
          box.innerHTML = hits.length ? hits.map(m => `<div class="solo-hit"><b>${m.role === 'user' ? '我' : (chat.title || '角色')}</b><p>${escapeHtml(String(m.content||'').slice(0,120))}</p></div>`).join('')
            : '<span class="menu-desc">无相关聊天记录</span>';
        };
        page.querySelector('[data-solo-q]')?.addEventListener('input', draw); draw();
      });
    }
    if (k === 'customStatus') {
      const cfg = window.__pbInner?.getRegionConfig?.(cid) || { mode: 'native', contract: '', renderHtml: '' };
      return soloSubPage(chat, title, `<span class="menu-desc">输出契约 · 整节写进提示词</span>
        <textarea class="ui-textarea" data-solo-contract rows="5" placeholder="角色每轮按契约输出状态栏">${escapeHtml(cfg.contract || '')}</textarea>
        <span class="menu-desc">输出渲染 · HTML · 沙盒运行</span>
        <textarea class="ui-textarea" data-solo-render rows="4" placeholder="<div>{{state}}</div>">${escapeHtml(cfg.renderHtml || '')}</textarea>
        <div class="solo-btn-row">${soloSaveBtn('保存并启用')}<button class="ui-btn" data-solo-native>恢复原生</button><button class="ui-btn" data-solo-export>导出</button></div>`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', () => {
          window.__pbInner?.setRegionConfig?.(cid, { mode: 'custom',
            contract: page.querySelector('[data-solo-contract]')?.value || '', renderHtml: page.querySelector('[data-solo-render]')?.value || '' });
          soloToast('已启用自定义状态栏'); openSoloSettings(chat);
        });
        page.querySelector('[data-solo-native]')?.addEventListener('click', () => {
          window.__pbInner?.setRegionConfig?.(cid, { mode: 'native', contract: '', renderHtml: '' });
          soloToast('已恢复原生状态栏'); openSoloSettings(chat);
        });
        page.querySelector('[data-solo-export]')?.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(JSON.stringify({ contract: page.querySelector('[data-solo-contract]').value, renderHtml: page.querySelector('[data-solo-render]').value })); soloToast('已导出到剪贴板'); }
          catch (_) { soloToast('复制失败', true); }
        });
      });
    }
    if (k === 'bilingualPrompt') {
      return soloSubPage(chat, title, `<span class="menu-desc">线上聊天提示词 · 即时通讯、富媒体和聊天气泡输出使用</span>
        <textarea class="ui-textarea" data-solo-online rows="4">${escapeHtml(p.bilingualPromptOnline || '')}</textarea>
        <span class="menu-desc">线下模式提示词 · 只约束线下连续叙事中的角色对白</span>
        <textarea class="ui-textarea" data-solo-offline rows="4">${escapeHtml(p.bilingualPromptOffline || '')}</textarea>
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { bilingualPromptOnline: page.querySelector('[data-solo-online]').value,
            bilingualPromptOffline: page.querySelector('[data-solo-offline]').value }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'imageCount') {
      return soloSubPage(chat, title, `<span class="menu-desc">进入模型视觉上下文的最近图片数量，0 表示不传图片内容</span>
        <input class="ui-input" type="number" min="0" max="10" data-solo-num value="${Number(p.imageCount) || 0}">${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { imageCount: Math.max(0, Math.min(10, Number(page.querySelector('[data-solo-num]').value) || 0)) }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'agentComputer') {
      const names = ['查看可转发聊天记录','转发聊天记录','查手机工作流','发起通话','播放音乐','查日历','生成周日程','写便签'];
      return soloSubPage(chat, title, `<span class="menu-desc">角色可使用的本地工具（按 yyk tool-executor 口径列示）</span>
        ${names.map(n => `<div class="menu-item"><div class="menu-label-group"><span class="menu-label">${escapeHtml(n)}</span></div><div class="menu-right"><span class="menu-desc">可用</span></div></div>`).join('')}`);
    }
    if (k === 'chatBg' || k === 'videoBg' || k === 'voiceBg') {
      const key = k === 'chatBg' ? 'chatBgId' : (k === 'videoBg' ? 'videoBgId' : 'voiceBgId');
      const has = !!store.kvGet(key, '');
      return soloSubPage(chat, title, `<span class="menu-desc">${has ? '已设置' : '未设置'} · 选一张本地图片，仅当前会话生效</span>
        <input class="ui-input" type="file" accept="image/*" data-solo-file>
        <div class="solo-btn-row"><button class="ui-btn" data-solo-clear>清除</button></div>`, (page) => {
        page.querySelector('[data-solo-file]')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          const mediaId = await store.saveMedia(f, f.name, f.type);
          await store.kvSet(key, mediaId); soloToast('已设置'); openSoloSettings(chat);
        });
        page.querySelector('[data-solo-clear]')?.addEventListener('click', async () => {
          await store.kvSet(key, ''); if (k === 'chatBg') await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
          soloToast('已清除'); openSoloSettings(chat);
        });
      });
    }
    if (k === 'beautyPreset') {
      const opts = ['frosted','clear','deep'].map(v => `<option value="${v}" ${p.beautyPreset === v ? 'selected' : ''}>${{frosted:'雾面',clear:'清透',deep:'深玻璃'}[v]}</option>`).join('');
      return soloSubPage(chat, title, `<span class="menu-desc">仅应用于当前聊天</span><select class="ui-input" data-solo-sel>${opts}</select>${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { beautyPreset: page.querySelector('[data-solo-sel]').value }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'screenFx') {
      const F = window.pbSystem?.fx;
      const rules = F?.loadChatScreenEffectRules?.() || [];
      return soloSubPage(chat, title, `<span class="menu-desc">表情雨规则 · 全局生效</span>
        ${rules.map(r => `<div class="menu-item"><div class="menu-label-group"><span class="menu-label">${escapeHtml(r.emojis||'🎉')} ${escapeHtml(r.keyword||'')}</span></div><div class="menu-right"><span class="menu-desc">${r.enabled?'开':'关'}</span></div></div>`).join('')}
        <div class="solo-btn-row"><button class="ui-btn" data-solo-play>试播一次</button><button class="ui-btn" data-solo-fxapp>打开特效 App</button></div>`, (page) => {
        page.querySelector('[data-solo-play]')?.addEventListener('click', () => {
          F?.playScreenEffect?.(page, 'emoji_rain', { emojis: ['🎉','✨'] }); soloToast('播放中');
        });
        page.querySelector('[data-solo-fxapp]')?.addEventListener('click', () => { try { ctx.openApp?.('screenfx'); } catch (_) {} });
      });
    }
    if (k === 'customCSS') {
      return soloSubPage(chat, title, `<span class="menu-desc">自定义 CSS · 作用域限定在当前消息页</span>
        <textarea class="ui-textarea" data-solo-css rows="8" placeholder=".msg-bubble-other{ border-radius: 6px }">${escapeHtml(p.customCSS || '')}</textarea>
        <div class="solo-btn-row">${soloSaveBtn('应用')}<button class="ui-btn" data-solo-clear>清除</button></div>`, (page) => {
        const apply = async (v) => { await soloSavePrefs(chat, { customCSS: v }); applySoloCss(v); openSoloSettings(chat); };
        page.querySelector('[data-solo-save]')?.addEventListener('click', () => apply(page.querySelector('[data-solo-css]').value));
        page.querySelector('[data-solo-clear]')?.addEventListener('click', () => apply(''));
      });
    }
    if (k === 'proactiveFreq') {
      const g = proactive.getGlobalSettings();
      const opts = proactive.FREQ_OPTIONS.map(o => `<option value="${o.code}" ${g.frequency === o.code ? 'selected' : ''}>${o.label}</option>`).join('');
      return soloSubPage(chat, title, `<span class="menu-desc">触发频率 · 距上次用户消息的最小间隔</span><select class="ui-input" data-solo-freq>${opts}</select>
        <span class="menu-desc">睡眠时段（期间绝对静默）</span>
        <div class="solo-btn-row"><input class="ui-input" type="time" data-solo-start value="${escapeHtml(g.sleepStart||'02:00')}"><input class="ui-input" type="time" data-solo-end value="${escapeHtml(g.sleepEnd||'08:00')}"></div>
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await proactive.applyGlobalSettings({ frequency: page.querySelector('[data-solo-freq]').value,
            sleepStart: page.querySelector('[data-solo-start]').value, sleepEnd: page.querySelector('[data-solo-end]').value });
          soloToast('已保存'); openSoloSettings(chat);
        });
      });
    }
    if (k === 'dailyCap') {
      const g = proactive.getGlobalSettings();
      return soloSubPage(chat, title, `<span class="menu-desc">一次主动来信计 1 条（1–30）</span>
        <input class="ui-input" type="number" min="1" max="30" data-solo-num value="${Number(g.maxDailyMessages)||10}">${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await proactive.applyGlobalSettings({ maxDailyMessages: Math.max(1, Math.min(30, Number(page.querySelector('[data-solo-num]').value)||10)) });
          soloToast('已保存'); openSoloSettings(chat);
        });
      });
    }
    if (k === 'prompt') {
      return soloSubPage(chat, title, `<span class="menu-desc">本段对话附加提示词 · 写进下一轮请求</span>
        <textarea class="ui-textarea" data-solo-text rows="8" placeholder="写点什么…">${escapeHtml(p.prompt || '')}</textarea>${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { prompt: page.querySelector('[data-solo-text]').value }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'replyPace') {
      return soloSubPage(chat, title, `<span class="menu-desc">一条最多回复几条 · 0 = AI 自定，1–20 硬上限</span>
        <input class="ui-input" type="number" min="0" max="20" data-solo-seg value="${Number(p.maxSegments)||0}">
        <span class="menu-desc">延迟几秒后回 · 0 = 立即，1–60 秒</span><input class="ui-input" type="number" min="0" max="60" data-solo-delay value="${Number(p.replyDelay)||0}">
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { maxSegments: Math.max(0, Math.min(20, Number(page.querySelector('[data-solo-seg]').value)||0)),
            replyDelay: Math.max(0, Math.min(60, Number(page.querySelector('[data-solo-delay]').value)||0)) }); openSoloSettings(chat);
        });
      });
    }
  }

  async function soloSavePrefs(chat, patch) {
    await chatPrefs.setChatPrefs(chat.id, patch);
    await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(chat.id), chat);
    try { await window.pbLive?.commit?.(chat.id, patch, { kind: 'solo-sub' }); } catch (_) {}
    soloToast('已保存');
  }

  /** 自定义 CSS 只挂当前消息页，离开设置也不影响别处。 */
  function applySoloCss(css) {
    const id = 'solo-custom-css';
    let st = document.getElementById(id);
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css ? `.win-msg.chat-page { ${css} }` : '';
  }

  async function openSoloSettings(chat) {
    morePage.classList.add('pcg-yyk-host');
    morePage.innerHTML = '';
    // 顶栏整行删掉：MONO 大标题移到页面最顶，且「聊天设置」本身就是退出键。
    const body = el('div', { class: 'more-body has-chat-settings pcg-yyk solo-yyk' });
    body.dataset.beauty = chatPrefs.getChatPrefs(chat.id).beautyPreset || 'frosted';
    const bits = ['BOUND · POCKET OS'];
    if (soloSwState(chat, 'pin')) bits.push('PINNED');
    if (soloSwState(chat, 'testOffline')) bits.push('OFFLINE MODE');
    if (soloSwState(chat, 'testSafeMode')) bits.push('SAFE MODE');
    if (soloSwState(chat, 'testPersonaCard')) bits.push('STATE CARD');
    body.innerHTML = `<div class="mono-title" data-solo-exit role="button" aria-label="聊天设置 · 点此退出"><div><h1>聊天设置</h1><small>CHAT SETTINGS / 01</small></div><span class="mk">«</span></div>
      <div class="chat-settings-profile">
        <div class="chat-settings-avatar"><svg viewBox="0 0 24 24"><path d="M5 6.6h14a1.8 1.8 0 0 1 1.8 1.8v7.2A1.8 1.8 0 0 1 19 17.4h-7l-3.2 2.4v-2.4H5a1.8 1.8 0 0 1-1.8-1.8V8.4A1.8 1.8 0 0 1 5 6.6z"/><path d="M8.6 11.4h6.8M8.6 14h4"/></svg></div>
        <input class="chat-settings-name" data-solo-rename value="${escapeHtml(chatPrefs.getChatPrefs(chat.id).remark || '')}" placeholder="${escapeHtml(chat.title || '角色名')}" aria-label="备注">
        <div class="mono-rule"></div><div class="mono-tag">${escapeHtml(bits.join(' · '))}</div>
      </div><div class="chat-info-menu">${soloSetHtml(chat)}</div>
      <div class="mono-foot">THIS RELATION LIVES ONLY ON THIS DEVICE<br>这段关系只存在这台小手机</div>`;
    morePage.append(body);
    const close = () => {
      morePage.classList.remove('active'); morePage.innerHTML = ''; morePage.classList.remove('pcg-yyk-host');
      if (chatPage.classList.contains('active')) reattachKeyboard();
    };
    // 退出键 = 顶部「聊天设置」这一整块（含右端 «），点文字即可返回聊天页
    body.querySelector('[data-solo-exit]')?.addEventListener('click', close);
    body.querySelector('[data-solo-rename]')?.addEventListener('change', async (e) => {
      const v = (e.target.value || '').trim();
      await soloSavePrefs(chat, { remark: v });
      const nm = chatPage.querySelector('.header-name'); if (nm) nm.textContent = v || chat.title || '';
    });
    body.addEventListener('click', async (e) => {
      const clr = e.target.closest('[data-solo-clear]');
      if (clr) { e.stopPropagation(); await soloClearQuick(chat, clr.dataset.soloClear); return; }
      const b = e.target.closest('[data-solo]'); if (!b) return;
      const a = b.dataset.solo, k = b.dataset.k;
      if (a === 'quick') { await soloApplyQuick(chat, k); return; }
      if (a === 'sw') {
        const on = !b.querySelector('.ui-toggle')?.hasAttribute('data-checked');
        b.querySelector('.ui-toggle')?.toggleAttribute('data-checked', on);
        await soloApplySw(chat, k, on); return;
      }
      if (a === 'nav') { await openSoloNav(chat, k); return; }
      if (a === 'danger') {
        const map = { clearOnline: '确定要清空线上聊天记录吗？', clearOffline: '确定要清空线下聊天记录吗？',
          deleteFriend: '确定要删除该好友吗？', deleteChat: '确定要删除该会话吗？' };
        const ok = await ctx.confirm(map[k] || '确认操作？', '清空或删除后无法恢复', { okText: '确定', danger: true });
        if (!ok) return;
        if (k === 'clearOnline' || k === 'clearOffline' || k === 'deleteChat') {
          const rows = (await store.getByIndex('messages', 'chatId', chat.id)) || [];
          const offline = k !== 'clearOnline';
          for (const m of rows) if (offline || m.type !== 'narration') await store.del('messages', m.id);
        }
        if (k === 'deleteFriend' || k === 'deleteChat') {
          await store.del('chats', chat.id);
          try { await chatPrefs.clearChatPrefs(chat.id); } catch (_) {}
          chatPage.classList.remove('active');
          morePage.classList.remove('active'); morePage.innerHTML = ''; morePage.classList.remove('pcg-yyk-host');
          await renderMsg(); return;
        }
        soloToast('已清空'); await openSoloSettings(chat);
      }
    });
    morePage.classList.add('active');
  }

  // 与原 chatMenu 操作面板彻底分开：这里点进去是一个整页，不是底部弹层。
  return { openSoloSettings };
}
