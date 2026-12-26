// App 注册表 —— 新增功能只需在 APPS 数组里加一行。
// 每个 App 模块导出 { id, name, icon, render(root, ctx) }。
// 顺序对应文档截图里的功能标配：消息/朋友圈/相册/通话/音乐/备忘/名片/记忆/人设卡/世界书/设置
// 外加必须的「提醒事项」。

import * as chat from './apps/chat.js?v=20261226133109';
import * as album from './apps/album.js?v=20261226133109';
import * as call from './apps/call.js?v=20261226133109';
import * as music from './apps/music.js?v=20261226133109';
import * as notes from './apps/notes.js?v=20261226133109';
import * as namecard from './apps/namecard.js?v=20261226133109';
import * as memory from './apps/memory.js?v=20261226133109';
import * as persona from './apps/persona.js?v=20261226133109';
import * as worldbook from './apps/worldbook.js?v=20261226133109';
import * as reminder from './apps/reminder.js?v=20261226133109';
import * as settings from './apps/settings.js?v=20261226133109';
import * as beautify from './apps/beautify.js?v=20261226133109';
// 体系层新增 App（完全复制对方功能清单）
import * as journal from './apps/journal.js?v=20261226133109';
import * as calendar from './apps/calendar.js?v=20261226133109';
import * as phoneinspect from './apps/phoneinspect.js?v=20261226133109';
import * as shop from './apps/shop.js?v=20261226133109';
import * as reading from './apps/reading.js?v=20261226133109';
import * as presence from './apps/presence.js?v=20261226133109';
import * as outbox from './apps/outbox.js?v=20261226133109';
import * as stickywall from './apps/stickywall.js?v=20261226133109';
// 按 float-yyk 源码补齐的可扩展体系与特色 App
import * as plugins from './apps/plugins.js?v=20261226133109';
import * as drawing from './apps/drawing.js?v=20261226133109';
import * as screenfx from './apps/screenfx.js?v=20261226133109';
import * as blackmarket from './apps/blackmarket.js?v=20261226133109';
import * as gamehall from './apps/gamehall.js?v=20261226133109';

// 按 float-yyk 源码补齐的功能 App（第二批：应用市场 / 创作 / 故事 / 生活）
import * as appmarket from './apps/appmarket.js?v=20261226133109';
import * as cocreate from './apps/cocreate.js?v=20261226133109';
import * as xiaohongshu from './apps/xiaohongshu.js?v=20261226133109';
import * as mapapp from './apps/mapapp.js?v=20261226133109';
import * as vnapp from './apps/vnapp.js?v=20261226133109';
import * as storyapp from './apps/storyapp.js?v=20261226133109';
import * as mixology from './apps/mixology.js?v=20261226133109';
import * as interview from './apps/interview.js?v=20261226133109';
import * as resourcehub from './apps/resourcehub.js?v=20261226133109';
import * as realitybridge from './apps/realitybridge.js?v=20261226133109';
import * as wallet from './apps/wallet.js?v=20261226133109';
import * as letters from './apps/letters.js?v=20261226133109';

// 覆盖 chat 的显示名为「消息」（功能不变）
const messages = { ...chat, name: '消息' };

export const APPS = [
  messages,
  album,
  call,
  music,
  notes,
  namecard,
  memory,
  persona,
  worldbook,
  reminder,
  settings,
  beautify,
  // ===== 对方完整功能清单补齐（9 个）=====
  journal,       // 手记（API 自动总结一次对话）
  calendar,      // 日历
  phoneinspect,  // 查手机（逐页 innerThought）
  shop,          // 购物（购物车/收藏/订单/外卖）
  wallet,        // 钱包（零钱/亲属卡/银行卡/账单）
  letters,       // 慢递（2026-12-26：信隔一段时间送到，TA 回信）
  reading,       // 阅读
  presence,      // 在场（线下模式）
  outbox,        // 发件箱 / 云端个人推送
  stickywall,    // 便签墙记忆
  // ===== 按 yyk 源码补齐 =====
  plugins,       // 聊天插件系统（apiVersion 1）
  drawing,       // 共同画板
  screenfx,      // 全屏特效规则
  blackmarket,   // 小剧场（原黑市剧场）
  gamehall,      // 游戏大厅
  // ===== 按 yyk 源码补齐的第二批功能 App =====
  appmarket, cocreate, xiaohongshu, mapapp, vnapp,
  storyapp, mixology, interview, resourcehub, realitybridge,
];

// 应用市场里「放到桌面」的自定义 App（启动时和变动时由 main.js 填）
export const EXTRA_APPS = [];
export const getApp = (id) => APPS.find(a => a.id === id) || EXTRA_APPS.find(a => a.id === id);

// Dock 常驻 App
export const DOCK_IDS = ['chat', 'reminder', 'journal', 'settings'];  // 朋友圈并入 Chats › Echo
