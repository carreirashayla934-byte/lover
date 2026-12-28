// 单聊「聊天设置」+ 测试与诊断 + 人物测试（从 chat.js 拆出）
// 依赖 chat.js render 里的几样东西，通过 createSoloSettings(D) 传进来。
import { el, icon64 as icon, escapeHtml, toast } from '../../ui.js?v=20261228182608';
import * as store from '../../store.js?v=20261228182608';

import { splitBubbleLines } from '../../bubble-reply.js?v=20261228182608';
import { getTransConfig, setTransConfig } from '../../translation.js?v=20261228182608';
import * as proactive from '../../proactive.js?v=20261228182608';
import * as characterState from '../../character-state.js?v=20261228182608';

import * as chatPrefs from '../../chat-prefs.js?v=20261228182608';
import * as anxiety from '../../anxiety.js?v=20261228182608';
const normalizeSegments = (arr) => (Array.isArray(arr) ? arr : [arr]).flatMap(splitBubbleLines);

export function createSoloSettings(D) {
  const { ctx, chatPage, morePage, renderMsg, reattachKeyboard } = D;
  // ===== 单聊「聊天设置」：按 float-yyk chat-settings-panel 单聊分支重写主要功能 =====
  // iOS 分组列表版式（与群聊设置同语汇）；开关直接落真实管线，子页真做事。
  // 老「左侧实时预览 + 右侧改动即存」整页保留为「经典设置」，功能一个不丢。
  const SOLO_SECTIONS = [
    { title: '功能设置', items: [
      { k: 'pin', label: '置顶聊天', type: 'sw', desc: '把这段对话固定在列表最前' },
      { k: 'testOffline', label: '线下模式', type: 'sw', desc: '见面模式：TA 用动作、神态、旁白写，不再是发消息（12-20 删测试项时被一起删掉了，补回来）' },
      { k: 'search', label: '查找聊天记录', type: 'nav' },
      { k: 'innerArchive', label: '内心档案', type: 'nav', desc: '状态链 · 心声流 · 状态区 · 联动' },
    ]},
    { title: 'AI 设置', items: [
      { k: 'replyTrigger', label: '回复方式', type: 'quick', desc: '发出生成：每发一条就回；自主生成：连发几条，空着再点一下发送键才回' },
      { k: 'replyEngine', label: '回复引擎', type: 'quick', desc: '精简：省 token、分清谁说的；完整：旧版全量注入' },
      { k: 'bilingual', label: '双语翻译', type: 'sw', desc: '外语回复自动附中文译文' },
      { k: 'quoteTrans', label: '引文翻译', type: 'sw', desc: '角色复述你的话时，自然转为当前使用的语言' },
      { k: 'collapseTrans', label: '折叠中文译文', type: 'sw', desc: '关闭后默认直接展开中文' },
      { k: 'bilingualPrompt', label: '双语提示词', type: 'nav' },
      { k: 'streamOnline', label: '线上流式生成', type: 'sw', desc: '仅当前会话：线上 AI 回复边生成边显示' },
      { k: 'streamOffline', label: '线下流式生成', type: 'sw', desc: '仅当前会话：线下 AI 回复边生成边显示' },
      { k: 'imageCount', label: '传入最近图片数', type: 'quick', desc: '把最近几张你发的图片原图一起给模型看（模型要支持识图）' },
    ]},
    { title: '外观与体验', items: [
      { k: 'chatBg', label: '聊天背景', type: 'quick', desc: '点一下直接选图，不进下一层' },
      { k: 'videoBg', label: '视频通话背景', type: 'quick', desc: '视频通话里 TA 的画面' },
      { k: 'voiceBg', label: '语音通话背景', type: 'quick', desc: '语音通话的虚化背景' },
      { k: 'darkBubble', label: '深色气泡', type: 'sw', desc: '黑白极简配色' },
      { k: 'glassBubble', label: '玻璃气泡', type: 'sw', desc: '有聊天背景图时，文字气泡变液态玻璃（所有聊天通用）' },
      { k: 'bubbleShape', label: '气泡样式', type: 'quick', desc: '大圆角 / 方角 / 极简' },
      { k: 'fontSize', label: '聊天字号', type: 'quick', desc: '预览与气泡同步' },
      { k: 'wallpaper', label: '聊天壁纸', type: 'quick', desc: '网格 / 圆点 / 纯黑' },
      { k: 'contextCount', label: '上下文条数', type: 'quick', desc: '送入模型的最近消息数' },
      { k: 'dropSticker', label: '丢弃无效表情包', type: 'sw', desc: 'TA 会用你的表情包；发了你没有的那个就整条丢掉（关=按文字显示）' },
      { k: 'screenFx', label: '全屏特效', type: 'nav', desc: '消息包含触发词时播放表情雨/礼花' },
      { k: 'customCSS', label: '自定义 CSS 样式', type: 'nav' },
    ]},
    { title: '角色状态', items: [
      { k: 'stateEnabled', label: '状态面板总开关', type: 'sw', desc: '关掉后不再要求 AI 输出状态块', on: 1 },
      { k: 'stateShowValues', label: '显示具体数值', type: 'sw', desc: '关=只看情绪和内心独白', on: 1 },
      { k: 'stateRoleCard', label: '本角色显示状态卡', type: 'sw', on: 1 },
      { k: 'charTz', label: '角色所在地 · 时区', type: 'nav', desc: 'TA 在国外就设这里；时间线、时差按它算，不让 AI 自己猜' },
      { k: 'schedule', label: '状态与作息', type: 'nav', desc: '在线 / 忙碌 / 离线，或按起床睡觉时间自动；群聊按这个决定 TA 在不在' },
    ]},
    { title: '主动发信息', items: [
      { k: 'proactiveGlobal', label: '主动发信息总开关', type: 'sw' },
      { k: 'bgPush', label: '后台推送', type: 'nav', desc: '关掉网页 TA 也能找你，手机弹通知；要先在 Cloudflare Pages 部署一个免费的推送接口' },
      { k: 'proactiveCall', label: 'TA 会主动打电话', type: 'sw', desc: '太久没回、想你了的时候打来；黏人的常打，高冷的少打' },
      { k: 'ritualCall', label: '早安 / 晚安电话', type: 'sw', desc: '打不打、几点打，由 AI 按 TA 的人设决定' },
      { k: 'anniMention', label: '纪念日 TA 会提起', type: 'sw', desc: '在一起的整百天、周年和日历里的纪念日；在不在意看人设' },
      { k: 'charLife', label: 'TA 自己过日子', type: 'sw', desc: '没聊天时 TA 也在过自己的一天，过后会自然跟你提起' },
      { k: 'hotTopics', label: 'TA 会刷热搜', type: 'sw', desc: '微博、B站、知乎的真实热榜当背景，TA 感兴趣的会跟你聊' },
      { k: 'hotSource', label: '热搜接口', type: 'nav', desc: '测试能不能拉到热榜；拉不到可以换成自己部署的地址' },
      { k: 'charLifeList', label: 'TA 最近在干嘛', type: 'nav', desc: '看 TA 这几天自己经历的小事' },
      { k: 'ttsVoice', label: 'TA 的声音（音色）', type: 'nav', desc: '接上语音接口后，语音消息和电话都用 TA 自己的音色' },
      { k: 'rituals', label: 'TA 的习惯', type: 'nav', desc: '看 AI 按人设定下的早晚电话、纪念日态度和说话声音' },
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
      { k: 'deleteFriend', label: '删除好友', type: 'danger', desc: '从列表移除；聊天记录和记忆都留着，重新加回来 TA 还认得你（删人设档案才是彻底删除）' },
      { k: 'deleteChat', label: '删除会话', type: 'danger', desc: '线上与线下记录一并删除' },
    ]},
  ];
  // MONO / HALFTONE 版分组英文小标：只作用于视觉，不改分组与条目语义
  const SOLO_EN = ['FUNCTION','AI','LOOK & FEEL','CHARACTER STATE','PROACTIVE',
    'PROMPT & STYLE','SESSION'];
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
    replyTrigger: { vals:['send','manual'],                labels:['发出生成','自主生成'],              pref:'replyTrigger' },
    replyEngine:  { vals:['lean','legacy'],                 labels:['精简','完整'],                      pref:'replyEngine' },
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
      case 'proactiveCall': case 'ritualCall': case 'anniMention': case 'charLife': case 'hotTopics': return store.kvGet(soloKey(cid, k), 1) ? true : false;
      case 'pin': { const v = store.kvGet(soloKey(cid, k), null); return v === null ? !!chat.pinned : v === 1; }
      case 'nativeStatus': return (window.__pbInner?.getRegionConfig?.(cid)?.mode || 'native') === 'native';
      case 'bilingual': return !!t.transModeB;
      case 'quoteTrans': return !!p.quoteTranslation;
      case 'collapseTrans': return !!p.collapseBilingualTranslation;
      case 'streamOnline': return !!p.streamOnline;
      case 'streamOffline': return !!p.streamOffline;
      case 'dropSticker': return !!p.dropInvalidSticker;
      case 'darkBubble': return !!p.darkBubble;
      case 'glassBubble': return store.kvGet('chatGlass', true) !== false;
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
      case 'glassBubble': {
        await store.kvSet('chatGlass', on);
        const w = chatPage?.querySelector?.('#chatWrap');
        try { const G = await import('../../system/global-glass.js?v=20261228182608'); on ? G.mountChat(w) : G.unmountChat(w); } catch (_) {}
        break;
      }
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
    body.dataset.beauty = 'global';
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

  async function openSoloNav(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    const title = soloFlat().find(x => x.k === k)?.label || k;
    if (k === 'schedule') {
      const pid = chat.personaId; const per = pid ? await store.get('personas', pid) : null;
      if (!per) { toast('这段对话没绑定角色'); return; }
      const { scheduleEditorHtml, readScheduleEditor } = await import('./group/gdata.js?v=20261228182608');
      return soloSubPage(chat, title, scheduleEditorHtml(per.schedule) + soloSaveBtn(), (page) => {
        page.querySelector('[data-solo-save]').addEventListener('click', async () => {
          await store.put('personas', { ...per, schedule: readScheduleEditor(page), updatedAt: Date.now() });
          soloToast('已保存'); openSoloSettings(chat);
        });
      });
    }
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
    if (k === 'bgPush') {
      const P = await import('../../system/push-client.js?v=20261228182608');
      const c = P.getCfg();
      let st = null; if (c.on && c.url) { try { st = await P.status(); } catch (_) {} }
      const fmt = (t) => { if (!t) return '待定'; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      const body = `<span class="menu-desc">网页开着时 TA 照常由网页主动找你；关掉以后由你自己的推送接口接手，到点写一条消息、手机弹通知，下次打开自动进聊天记录。
        需要：① 按仓库里 server/push-pages/README.md 在 Cloudflare Pages 部署推送接口（免费，几分钟）② iPhone 上先把小手机「添加到主屏幕」，从桌面图标打开（iOS 16.4 以上）③ 「主动发信息总开关」开着。
        模型接口的 Key 会同步到你自己的推送接口里用来写消息。</span>
        <div class="tts-fields">
          <input class="ui-input" data-push-url placeholder="推送接口地址：https://你的项目名.pages.dev" value="${escapeHtml(c.url)}" autocapitalize="off">
          <input class="ui-input" data-push-secret type="password" placeholder="口令（Pages 里设的 SECRET）" value="${escapeHtml(c.secret)}" autocapitalize="off">
        </div>
        ${c.on ? `<div class="rt-card"><div class="rt-row"><span>状态</span><b>${st ? '已开启 · ' + st.subs + ' 台设备' : '已开启（连不上推送接口）'}</b></div>${(st?.roles || []).map(r => `<div class="rt-row"><span>${escapeHtml(r.name)}</span><b>下次最早 ${fmt(r.nextAt)} · 今天 ${r.dayCount || 0} 条</b></div>`).join('')}${st?.lastError ? `<div class="rt-row"><span>上次出错</span><b>${escapeHtml(st.lastError)}</b></div>` : ''}</div>` : ''}
        <button class="ui-btn ui-btn--primary" data-push-on>${c.on ? '重新登记这台设备' : '开启后台推送'}</button>
        ${c.on ? '<button class="ui-btn" data-push-test>发一条测试通知</button><button class="ui-btn" data-push-off>关闭</button>' : ''}`;
      return soloSubPage(chat, title, body, (page) => {
        page.querySelector('[data-push-on]')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          P.setCfg({ url: (page.querySelector('[data-push-url]')?.value || '').trim(), secret: (page.querySelector('[data-push-secret]')?.value || '').trim() });
          if (!P.getCfg().url || !P.getCfg().secret) { soloToast('先填推送接口地址和口令'); return; }
          btn.disabled = true; btn.textContent = '开启中…';
          try { await P.enable(); soloToast('开好了'); } catch (err) { soloToast(err?.message || String(err)); }
          openSoloNav(chat, 'bgPush');
        });
        page.querySelector('[data-push-test]')?.addEventListener('click', async () => {
          try { const r = await P.test(); soloToast(r.sent ? '已发出，几秒内会弹通知' : '没有登记的设备，点一下重新登记'); } catch (err) { soloToast(err?.message || String(err)); }
        });
        page.querySelector('[data-push-off]')?.addEventListener('click', async () => { await P.disable(); soloToast('已关闭'); openSoloNav(chat, 'bgPush'); });
      });
    }
    if (k === 'hotSource') {
      const H = await import('../../system/hot-topics.js?v=20261228182608');
      const c = H.cached();
      const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      const body = `<span class="menu-desc">默认用开源的 60s API（vikiboss/60s）。拉不到的话，可以按它的说明部署到自己的 Cloudflare，再把地址填这里。</span>
        <div class="tts-fields"><input class="ui-input" data-hot-base placeholder="${escapeHtml(H.DEFAULT_BASE)}" value="${escapeHtml(store.kvGet('hotBase', '') || '')}" autocapitalize="off"></div>
        <div class="rt-card" data-hot-out>${c?.items ? `<div class="rt-row"><span>上次拉到</span><b>${fmt(c.at)}</b></div>` + Object.entries(c.items).map(([k, l]) => `<div class="rt-row cl-row"><span>${({ weibo: '微博', bili: 'B站', zhihu: '知乎' })[k] || k}</span><b>${escapeHtml(l.slice(0, 3).join('；'))}</b></div>`).join('') : '<span class="menu-desc">还没拉到过</span>'}</div>
        <button class="ui-btn ui-btn--primary" data-hot-test>保存并测试</button>`;
      return soloSubPage(chat, title, body, (page) => {
        page.querySelector('[data-hot-test]')?.addEventListener('click', async (e) => {
          await store.kvSet('hotBase', (page.querySelector('[data-hot-base]')?.value || '').trim());
          e.currentTarget.disabled = true; e.currentTarget.textContent = '拉取中…';
          const before = H.cached()?.at || 0;
          const r = await H.refresh({ force: true });
          if (!r || (r.at || 0) === before) soloToast('没拉到：这个地址连不上，或者不允许网页跨域');
          else soloToast('拉到了');
          openSoloNav(chat, 'hotSource');
        });
      });
    }
    if (k === 'ttsVoice') {
      const T = await import('../../system/tts.js?v=20261228182608');
      const rid = chat.personaId || '';
      const c = T.getCfg();
      const opt = (id) => `<button data-tp="${id}" class="${c.provider === id ? 'on' : ''}">${T.PROVIDERS[id].label}</button>`;
      const ph = T.PROVIDERS[c.provider] || T.PROVIDERS.system;
      const body = `<span class="menu-desc">语音接口是所有角色共用的；音色每个角色单独选。Key 只存在这台设备上。</span>
        <div class="tts-seg">${opt('system')}${opt('minimax')}${opt('openai')}</div>
        <div class="tts-fields" ${c.provider === 'system' ? 'hidden' : ''}>
          <input class="ui-input" data-tts="apiKey" type="password" placeholder="API Key" value="${escapeHtml(c.apiKey)}">
          <input class="ui-input" data-tts="baseUrl" placeholder="接口地址（默认 ${escapeHtml(ph.base || '')}）" value="${escapeHtml(c.baseUrl)}" autocapitalize="off">
          <input class="ui-input" data-tts="model" placeholder="模型（默认 ${escapeHtml(ph.model || '')}）" value="${escapeHtml(c.model)}" autocapitalize="off">
          <input class="ui-input" data-tts-voice placeholder="${escapeHtml(rid ? 'TA 的' + (ph.voiceHint || '音色') : '先绑定角色')}" value="${escapeHtml(rid ? T.getVoice(rid) : '')}" autocapitalize="off">
        </div>
        <span class="menu-desc">${c.provider === 'system' ? '现在用手机自带的朗读，男声女声按人设挑；想要更像真人，选 MiniMax 或 OpenAI 兼容接口。' : '语音接口按字数收费，费用在你自己的账号里。'}</span>
        <button class="ui-btn ui-btn--primary" data-tts-save>保存</button><button class="ui-btn" data-tts-try>试听</button>`;
      return soloSubPage(chat, title, body, (page) => {
        let prov = c.provider;
        page.querySelectorAll('[data-tp]').forEach(b => b.addEventListener('click', () => {
          prov = b.dataset.tp;
          page.querySelectorAll('[data-tp]').forEach(x => x.classList.toggle('on', x === b));
          page.querySelector('.tts-fields').hidden = prov === 'system';
        }));
        const save = () => {
          const patch = { provider: prov };
          page.querySelectorAll('[data-tts]').forEach(i => { patch[i.dataset.tts] = i.value.trim(); });
          T.setCfg(patch);
          if (rid) T.setVoice(rid, page.querySelector('[data-tts-voice]')?.value || '');
        };
        page.querySelector('[data-tts-save]')?.addEventListener('click', () => { save(); soloToast('已保存'); openSoloNav(chat, 'ttsVoice'); });
        page.querySelector('[data-tts-try]')?.addEventListener('click', async () => {
          save(); T.unlock();
          const cfg = T.getCfg();
          if (T.remoteReady(cfg)) {
            try { await T.synth('在干嘛呢，想你了。', T.getVoice(rid), cfg); }
            catch (e) { soloToast('接口没通：' + (e?.message || e)); return; }
          }
          T.speak('在干嘛呢，想你了。', { roleId: rid });
        });
      });
    }
    if (k === 'charLifeList') {
      const L = await import('../../system/char-life.js?v=20261228182608');
      const rid = chat.personaId || '';
      const evs = rid ? await L.listEvents(rid, 30) : [];
      const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      const body = !rid ? '<span class="menu-desc">这段对话没绑角色人设，先在角色里绑定。</span>'
        : evs.length ? `<div class="rt-card">${evs.map(e => `<div class="rt-row cl-row"><span>${fmt(e.at)}${e.mood ? ' · ' + escapeHtml(e.mood) : ''}</span><b>${escapeHtml(e.text)}</b><button class="cl-del" data-cl-del="${escapeHtml(e.id)}" aria-label="删除">×</button></div>`).join('')}</div>`
        : '<span class="menu-desc">还没有。开着「TA 自己过日子」，每隔几个小时 TA 会经历一件小事（要先填好模型接口）。</span>';
      return soloSubPage(chat, title, `<span class="menu-desc">TA 睡觉的时段不会写；删掉的 TA 就不记得了</span>${body}${rid ? '<button class="ui-btn ui-btn--primary" data-cl-gen>现在让 TA 过一会儿</button>' : ''}`, (page) => {
        page.querySelectorAll('[data-cl-del]').forEach(b => b.addEventListener('click', async () => { await L.removeEvent(b.dataset.clDel); openSoloNav(chat, 'charLifeList'); }));
        page.querySelector('[data-cl-gen]')?.addEventListener('click', async (e) => {
          e.currentTarget.disabled = true; e.currentTarget.textContent = 'TA 在过日子…';
          const r = await L.generateNow(chat);
          if (!r) soloToast('没写成，检查一下模型接口');
          openSoloNav(chat, 'charLifeList');
        });
      });
    }
    if (k === 'rituals') {
      const R = await import('../../system/persona-rituals.js?v=20261228182608');
      const rid = chat.personaId || '';
      const persona = rid ? await store.get('personas', rid).catch(() => null) : null;
      const plan = rid ? R.cachedPlan(rid) : null;
      const row = (a, b) => `<div class="rt-row"><span>${a}</span><b>${escapeHtml(b)}</b></div>`;
      const slot = (s, w) => s?.call ? `${s.time}${s.weekdayOnly ? '（工作日）' : ''}${s.why ? ' · ' + s.why : ''}` : `不会${w}`;
      const careTxt = { high: '很在意', mid: '记得', low: '不太主动提' };
      const body = !persona ? '<span class="menu-desc">这段对话没绑角色人设，先在角色里绑定。</span>'
        : plan ? `<div class="rt-card">${row('早安电话', slot(plan.morning, '打来叫你起床'))}${row('晚安电话', slot(plan.night, '睡前打来'))}${row('纪念日', careTxt[plan.anniversary.care] + (plan.anniversary.monthly ? '，每月那天也会提' : '') + (plan.anniversary.style ? ' · ' + plan.anniversary.style : ''))}${row('声音', ({ male: '男声', female: '女声', neutral: '中性' })[plan.voice.gender] + (plan.voice.tone ? ' · ' + plan.voice.tone : ''))}</div>`
        : '<span class="menu-desc">还没生成。需要先在设置里填好模型接口。</span>';
      return soloSubPage(chat, title, `<span class="menu-desc">AI 读 ${escapeHtml(persona?.name || 'TA')} 的人设定下的；改了人设会自动重来</span>${body}
        ${persona ? `<button class="ui-btn ui-btn--primary" data-rt-gen>${plan ? '按人设重新生成' : '按人设生成'}</button>${plan ? '<button class="ui-btn" data-rt-try>试听 TA 的声音</button>' : ''}` : ''}`, (page) => {
        page.querySelector('[data-rt-gen]')?.addEventListener('click', async (e) => {
          e.currentTarget.disabled = true; e.currentTarget.textContent = '生成中…';
          const p2 = await R.ritualPlan(rid, persona, { force: true });
          if (!p2) { soloToast('生成失败，检查一下模型接口'); }
          openSoloNav(chat, 'rituals');
        });
        page.querySelector('[data-rt-try]')?.addEventListener('click', () => {
          import('../../system/tts.js?v=20261228182608').then(T => { T.unlock(); T.speak('在干嘛呢，想你了。', { roleId: rid }); }).catch(() => {});
        });
      });
    }
    if (k === 'charTz') {
      const { TZ_LIST, tzOffsetH } = await import('./reply-lean.js?v=20261228182608');
      const cur = p.charTz || '';
      const opts = ['<option value="">和我同一时区</option>'].concat(TZ_LIST.map(([z, n]) => {
        const d = tzOffsetH(z); return `<option value="${z}"${z === cur ? ' selected' : ''}>${n}（${d === 0 ? '与我相同' : (d > 0 ? '比我早 ' : '比我晚 ') + Math.abs(d) + ' 小时'}）</option>`;
      })).join('');
      return soloSubPage(chat, title, `<span class="menu-desc">TA 所在的时区 · 按你手机时间自动换算</span>
        <select class="ui-input" data-solo-tz>${opts}</select>
        <span class="menu-desc">TA 所在城市（可空，只写进提示词）</span><input class="ui-input" data-solo-city maxlength="20" placeholder="如 伦敦" value="${escapeHtml(p.charCity || '')}">
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { charTz: page.querySelector('[data-solo-tz]').value, charCity: page.querySelector('[data-solo-city]').value.trim() }); openSoloSettings(chat);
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
    body.dataset.beauty = 'global';
    // 头像跟随角色（2026-12-24）：会话头像 > 人设卡头像 > 名字首字
    let avSrc = chat.avatar || '';
    if (!avSrc && chat.personaId) { try { const per = await store.get('personas', chat.personaId); avSrc = per?.avatar || ''; } catch (_) {} }
    const soloAvatarHtml = avSrc
      ? `<div class="chat-settings-avatar has-img" style="background-image:url('${escapeHtml(avSrc)}')"></div>`
      : `<div class="chat-settings-avatar is-letter">${escapeHtml(String(chat.title || '?').slice(0, 1))}</div>`;
    const bits = ['BOUND · POCKET OS'];
    if (soloSwState(chat, 'pin')) bits.push('PINNED');
    body.innerHTML = `<div class="mono-title" data-solo-exit role="button" aria-label="聊天设置 · 点此退出"><div><h1>聊天设置</h1><small>CHAT SETTINGS / 01</small></div><span class="mk">«</span></div>
      <div class="chat-settings-profile">
        ${soloAvatarHtml}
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
        const ok = await ctx.confirm(map[k] || '确认操作？', k === 'deleteFriend' ? '记录和记忆会保留，重新加好友就回来' : '清空或删除后无法恢复', { okText: '确定', danger: true });
        if (!ok) return;
        if (k === 'clearOnline' || k === 'clearOffline' || k === 'deleteChat') {
          const rows = (await store.getByIndex('messages', 'chatId', chat.id)) || [];
          // 2026-12-28 用户：清空聊天记录没有用 → 以前「清空线下」把线上也删光，且清完聊天页和列表预览都不刷新，看起来像没清。
          // 线下记录从这天起带 offline 标记（旧的线下记录没标记，算在线上里）。
          const isOff = m => m.offline || m.type === 'narration';
          const hit = k === 'deleteChat' ? rows : rows.filter(m => k === 'clearOffline' ? isOff(m) : !isOff(m));
          for (const m of hit) await store.del('messages', m.id);
          if (k !== 'deleteChat') {
            const left = rows.filter(m => !hit.includes(m)).sort((a, b) => a.createdAt - b.createdAt).pop();
            const fresh = (await store.get('chats', chat.id)) || chat;
            const nc = { ...fresh, preview: left ? String(left.content || '').slice(0, 40) : '开始新的对话' };
            await store.put('chats', nc); Object.assign(chat, nc);
            try { await D.reloadThread?.(chat.id); } catch (_) {}   // 聊天页重新从库里读，清掉的气泡和内存里的上下文一起没了
            soloToast(hit.length ? `已清空 ${hit.length} 条` : '没有可清的记录'); await openSoloSettings(chat); return;
          }
        }
        // 2026-12-28 用户：删好友再加回来要留着记录和记忆；删人设档案才算真删 → 删好友只把会话收进 friendArchive
        if (k === 'deleteFriend' && chat.personaId) {
          const arc = store.kvGet('friendArchive', {}) || {}; arc[chat.personaId] = { ...chat, archivedAt: Date.now() };
          await store.kvSet('friendArchive', arc);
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
