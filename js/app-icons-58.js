// 新加 App 的桌面图标 —— 按用户给的「58 Icons · 反着来版」出图。
// 老 App 桌面图标（四件套线稿 / 功能图标雪碧 / 原线性表）保持原样，不动。
import { ICONS58 } from './ui-icons-58.js?v=20261226131500';
import { glassSvg, hasGlass } from './glass-icons.js?v=20261226131500';

// 25 个后加 App → 58 库 key，全部互不重复、语义贴合。
export const APP_ICON58 = {
  // 体系层 10 个
  journal:      'document',
  calendar:     'calendar',
  phoneinspect: 'search',
  shop:         'bag',
  reading:      'book',
  presence:     'cloud',
  groups:       'users',
  outbox:       'send',
  stickywall:   'bookmark',
  // 源码补齐第一批 5 个
  plugins:      'gear',
  drawing:      'pen',
  screenfx:     'sun',
  blackmarket:  'curtain',
  gamehall:     'trophy',
  // 源码补齐第二批 10 个
  appmarket:    'grid',
  cocreate:     'edit',
  xiaohongshu:  'heart',
  mapapp:       'pin',
  vnapp:        'play',
  storyapp:     'layers',
  mixology:     'star',
  interview:    'monitor',
  resourcehub:  'cart',
  realitybridge:'share',
  wallet:       'wallet',
  letters:      'send',
};

export const APP_ICON58_IDS = Object.keys(APP_ICON58);
export const APP_ICON58_KEYS = Object.values(APP_ICON58);

/** 命中返回 58 库 svg 字符串；老 App 返回 null，由原分支接手。 */
export function appIcon58(id) {
  const k = APP_ICON58[id];
  return k ? (ICONS58[k] || null) : null;
}

if (typeof window !== 'undefined') {
  window.pbAppIcons58 = { map: APP_ICON58, ids: APP_ICON58_IDS, fn: appIcon58 };
}

// 2026-12-24 用户要求全局换 Nucleo Glass 图标：桌面每个 App 一个玻璃图标（自定义图片图标仍优先）。
export const APP_GLASS = {
  chat: 'msgs', outbox: 'paperPlane', call: 'phone', album: 'image', appmarket: 'appStack', beautify: 'starSparkle',
  calendar: 'calendar', cocreate: 'featherSparkle', drawing: 'palette', featurecenter: 'grid', featurehub: 'squareGrid',
  gamehall: 'joystick', interview: 'webcam', journal: 'feather', mapapp: 'location', memory: 'clipboard', mixology: 'beverage',
  music: 'headphones', namecard: 'user', notes: 'file', persona: 'cardFav', groups: 'team', phoneinspect: 'magnifier',
  plugins: 'connect', presence: 'cloudMoon', reading: 'bookOpen', realitybridge: 'link', reminder: 'bulletList',
  resourcehub: 'box', screenfx: 'sparkle', settings: 'gear', shop: 'shopping', stickywall: 'note', storyapp: 'layers',
  blackmarket: 'stackPlay', vnapp: 'video', wallet: 'wallet', letters: 'envelope', world: 'earth', xiaohongshu: 'heart',
};
export function appGlass(id) { const k = APP_GLASS[id]; return k && hasGlass(k) ? glassSvg(k) : ''; }
