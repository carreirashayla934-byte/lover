// js/system/inner-system.js —— 体系层总装配
// 以对方完整功能体系为基础：6 层内心逻辑 + 记忆体系 + 提示词组装 + 真群聊 +
// 查手机逐页心声 + 通话复用 + 推送服务 + 正则分派。UI 保持不动，只做数据/引擎层。
import * as chain from './state-chain.js?v=20261228122454';
import * as phone from './phone-inner.js?v=20261228122454';
import * as mem from './memory-system.js?v=20261228122454';
import * as group from './group-runtime.js?v=20261228122454';
import * as prompt from './prompt-assembler.js?v=20261228122454';
import * as links from './runtime-links.js?v=20261228122454';
import { kvGet, kvSet, all, put, emit, cleanText, now, uid } from './base.js?v=20261228122454';
import { initAutoSummary, runSummary, gather } from '../auto-summary.js?v=20261228122454';
import * as store from '../store.js?v=20261228122454';
import { archiveDay, archiveMonth } from '../memory-engine.js?v=20261228122454';
import * as plugin from './plugin-system.js?v=20261228122454';
import * as fx from './screen-fx.js?v=20261228122454';
import * as colors from './bubble-colors.js?v=20261228122454';
import * as drawing from './drawing.js?v=20261228122454';
import * as screenshot from './screenshot.js?v=20261228122454';
import * as forward from './forward-protocol.js?v=20261228122454';
import * as retry from './retry-versions.js?v=20261228122454';
import * as merge from './session-merge.js?v=20261228122454';
import * as timeline from './timeline.js?v=20261228122454';
import * as widgets from './widgets-system.js?v=20261228122454';
import * as calendar from './calendar-system.js?v=20261228122454';
import * as appEngine from './app-engine.js?v=20261228122454';

import * as momentsEngine from './moments-engine.js?v=20261228122454';
import * as friendReq from './friend-request.js?v=20261228122454';
import * as wallet from './wallet.js?v=20261228122454';
import * as callScreens from './call-screens.js?v=20261228122454';
import * as mascot from './mascot.js?v=20261228122454';
import * as listening from './listen-together.js?v=20261228122454';
import * as shortcut from './shortcut-commands.js?v=20261228122454';
import * as themePkg from './theme-package.js?v=20261228122454';
import * as diary from './diary-entry.js?v=20261228122454';
import * as customApp from './custom-app.js?v=20261228122454';

import * as cpEngine from '../yyk-engines/checkphone-engine.js?v=20261228122454';
import * as chatEngine from '../yyk-engines/chat-engine.js?v=20261228122454';
import * as xhsEngine from '../yyk-engines/xiaohongshu-engine.js?v=20261228122454';
import * as extEngines from '../yyk-engines/extended-engines.js?v=20261228122454';
import * as contracts from '../yyk-engines/contracts.js?v=20261228122454';

const MIG = 'sysMigrated_v9';
let ready = false;

/** 一次性迁移：旧数据结构折进新表，之后弃用老路径（可重建数据结构口径）。 */
export async function migrate() {
  if (kvGet(MIG, false)) return { done: false, why: 'already' };
  const r = { states: 0, memories: 0, groups: 0, pages: 0 };
  try {
    // 旧 8 字段状态面板 → 任意自定义名状态链
    const oldStates = (await all('characterStates')) || [];
    for (const s of oldStates) {
      if (!s?.roleId) continue;
      const values = [
        { name: '好感度', value: s.affection ?? 30 }, { name: '焦虑值', value: s.anxiety ?? 10 },
        { name: '占有欲', value: s.possession ?? 10 }, { name: '性欲值', value: s.desire ?? 15 },
      ];
      await put('stateChains', { id: `chain_${s.roleId}_default`, roleId: s.roleId, sessionId: '',
        values, fresh: [], metaNote: cleanText(s.monologue || ''), updatedAt: now() });
      r.states++;
    }
  } catch (_) {}
  try { r.memories = await mem.migrateLegacyMemories(); } catch (_) {}
  try { r.groups = await group.migrateLegacyGroups(); } catch (_) {}
  try {
    // 旧心声归档折成「小红书 NOTE」页，保证逐页心声立刻有内容
    const arch = kvGet('innerAppArchive', []) || [];
    for (const a of arch.slice(-12)) {
      if (!a?.text) continue;
      await phone.writePage(a.roleId || '', 'note', a.text, { legacy: true });
      r.pages++;
    }
  } catch (_) {}
  kvSet(MIG, { at: now(), ...r });
  emit('sys-migrated', r);
  return { done: true, ...r };
}

/** 本轮流水线：现有 consumeRound 派发 inner-round 后，体系层补跑全套。 */
async function onRound(e) {
  const d = e.detail || {};
  let roleId = d.roleId || window.pbSystemCtx?.roleId || '';
  let sessionId = d.sessionId || window.pbSystemCtx?.sessionId || '';
  // consumeRound 派发的 detail 不带 roleId：从活跃人设卡 / 当前会话兜底，保证体系层一定跑得起来
  if (!roleId) {
    try {
      const st = await import('../store.js?v=20261228122454');
      const ps = (await st.getAll('personas')) || [];
      const act = ps.find(x => x.active) || ps[0];
      roleId = act?.id || '';
      if (!sessionId) {
        const cs = (await st.getAll('chats')) || [];
        sessionId = (cs.find(c => c.personaId === roleId) || cs[0])?.id || '';
      }
    } catch (_) {}
  }
  if (!roleId) return;
  try {
    // ① 状态链（对方 mergeStateValues 口径，独立表）
    const chainRes = await chain.commitRound(roleId, sessionId,
      (d.freshStateValues || []).map(x => `[${x.name}:${x.value}]`).join(''));
    // ② 记忆体系：核心记忆构建 + 摘要 + 注入格式化
    let memRes = null;
    try {
      const msgs = (await import('../store.js?v=20261228122454')).getByIndex('messages', 'chatId', sessionId);
      const list = (await msgs) || [];
      const built = await mem.buildCoreMemories(roleId, list);
      // 不再每轮写「轮次」摘要（只是最近几句的截取，聊天记录里本来就有）；日记 / 总结另有入口
      if (!kvGet('memRoundDigestPurged', false)) { await mem.purgeRoundDigests(); kvSet('memRoundDigestPurged', true); }
      memRes = { core: built.length, digest: false, injection: await mem.formatInjection(roleId) };
    } catch (_) {}
    // ③ 提示词组装器产出下一轮可用快照（不覆盖现有请求链路，只挂全局）
    const composed = prompt.assemble({
      shortTerm: prompt.assembleShortTerm([], { charName: d.personaName || '' }),
      macros: { state: chainRes.prompt, charName: d.personaName || '', innerMonologue: d.innerMonologue || '' },
    });
    window.pbSystem.lastRound = { ...(window.pbSystem.lastRound || {}), chain: chainRes, mem: memRes, promptLen: composed.length, at: now() };
    emit('sys-round', { roleId, sessionId, chainLen: chainRes.values.length, core: memRes?.core || 0 });
  } catch (_) { /* 体系层失败绝不拖垮聊天 */ }
}

/** 暴露统一全局：不覆盖任何现有全局对象。 */
function expose() {
  window.pbSystem = {
    version: 13,
    chain: { parseStateValues: chain.parseStateValues, mergeStateValues: chain.mergeStateValues,
      getChain: chain.getChain, commitRound: chain.commitRound, buildStatePrompt: chain.buildStatePrompt },
    phone: { PAGE_FIELDS: phone.PAGE_FIELDS, extractPageThought: phone.extractPageThought,
      writePage: phone.writePage, listPages: phone.listPages, seedPages: phone.seedPages, checkNoRepeat: phone.checkNoRepeat },
    memory: { buildCoreMemories: mem.buildCoreMemories, forgetMemory: mem.forgetMemory, formatInjection: mem.formatInjection,
      writeDigest: mem.writeDigest, semanticSearch: mem.semanticSearch, addScene: mem.addScene,
      addSticky: mem.addSticky, listDigests: mem.listDigests, listScenes: mem.listScenes,
      listStickies: mem.listStickies, getCfg: mem.getCfg, setCfg: mem.setCfg,
      extractDigest: mem.extractDigest },
    group: { listGroups: group.listGroups, getGroup: group.getGroup, createGroup: group.createGroup,
      parseMentions: group.parseMentions, scheduleTurn: group.scheduleTurn,
      buildDirectorPrompt: group.buildDirectorPrompt, splitGroupReply: group.splitGroupReply,
      scheduleTurn: group.scheduleTurn, runTurn: group.runTurn, listTurns: group.listTurns },
    prompt: prompt.expose() || window.pbPromptAssembler,
    links,
    // ===== 按 float-yyk 源码补齐的体系命名空间 =====
    plugin, fx, colors, drawing, screenshot, forward, retry, merge, timeline, widgets, calendar, appEngine,
    // v12：按 float-yyk 源码补齐的功能命名空间
    momentsEngine, friendReq, wallet, callScreens, mascot, listening, shortcut, themePkg, diary, customApp,
    // v13：源码引擎对齐层（18 引擎 / 242 导出名 / 真实提示词常量）
    yykEngines: { checkphone: cpEngine, chat: chatEngine, xiaohongshu: xhsEngine,
      extended: extEngines, contracts },
    api: window.pbApi || null,
    migrate,
    inspect: async () => ({
      version: 13, migrated: kvGet(MIG, null),
      tables: await Promise.all(['stateChains','phonePages','coreMemories','sceneMemories','stickyNotes',
        'memoryDigests','groupChats','groupTurns','directorHints','callSessions','pushProfiles',
        'chatPlugins','pluginLogs','bubbleColorHistory','drawingBoards','retryVersions','forwardedChats',
        'calendarItems','widgetInstances','blackMarketTheaters','blackMarketScenes','gameHallGames','gameHallComments',
        'momentsComments','friendRequests','walletTransactions','mascotEvents','listeningRooms',
        'shortcutCommands','themePackages','diaryEntries','customApps','appMarketItems','yykAppItems','yykEngineCalls',
]
        .map(async t => [t, ((await all(t)) || []).length])),
      lastRound: window.pbSystem.lastRound || null,
      engines: { count: contracts.ENGINE_NAMES.length, exports: contracts.ENGINE_EXPORT_COUNT,
        routes: contracts.API_ROUTES.length, api: !!window.pbApi?.available?.() },
    }),
    lastRound: null,
  };
  window.pbSystemCtx = window.pbSystemCtx || { roleId: '', sessionId: '' };
}

export async function initSystem() {
  if (ready) return window.pbSystem;
  prompt.expose();
  initAutoSummary();
  expose();
  window.pbSystem.autoSummary = { run: runSummary, gather };
  window.pbSystem.store = store;
  try { await plugin.bootChatPlugins(); } catch (_) {}
  // v12：按 yyk 源码启动的两条后台服务（可在各自模块里停掉）
  try { if (kvGet('yykAutoServices', true)) {
    momentsEngine.startMomentsService();
    diary.startDiaryTimer(30 * 60000);
  } } catch (_) {}
  // 自有归档只作体系层摘要的投影，统一从这里取，避免单文件/多文件两套调用路径
  window.pbLegacyMemory = { archiveDay, archiveMonth };
  ready = true;
  window.addEventListener('inner-round', onRound);
  const mig = await migrate();
  window.pbSystem.migration = mig;
  emit('sys-ready', { version: 13, migration: mig });
  return window.pbSystem;
}

// 自启动：index.html 与单文件启动器只需 import 一次
initSystem().catch(() => {});
