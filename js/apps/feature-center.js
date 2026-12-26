// 功能中心 —— 把散落在「功能一览 / 聊天工具 / 内心档案 / 各配置弹层」的入口
// 统一合并进「设置」App。数据一份、入口一处；点行直达原功能，不复制实现、不改任何 App 内部。
// 清单与 apps/featurehub.js 共用 FEATURE_LIST，避免两份文案漂移。
import { el, icon, escapeHtml } from '../ui.js?v=20261226130000';
import { FEATURE_LIST } from './featurehub.js?v=20261226130000';

export const id = 'featurecenter';
export const name = '全部功能';

// 分组：ico 沿用设置里那套 58 图标调用名；act 由调用方（settings）分派
export const CENTER_GROUPS = [
  { title: '聊天与角色', en: 'CHAT & CHARACTER', rows: [
    { ico:'chat',   label:'消息',       sub:'单聊 · 群聊 · 聊天设置',           act:{ t:'app', v:'chat' } },
    { ico:'users',  label:'群聊',       sub:'在消息 › 群聊里建群、围观',         act:{ t:'app', v:'chat' } },
    { ico:'user',   label:'人设卡',     sub:'角色字段 · 面具 · 激活',           act:{ t:'app', v:'persona' } },
    { ico:'memory', label:'世界书',     sub:'条目与开场白',                     act:{ t:'app', v:'world' } },
    { ico:'user',   label:'名片',       sub:'我的名片与资料',                   act:{ t:'app', v:'namecard' } },
    { ico:'phone',  label:'通话',       sub:'拨号 · 通话屏状态复用',             act:{ t:'app', v:'call' } },
    { ico:'camera', label:'回声',       sub:'Chats › Echo · TA 发帖 / 评论 / 回复', act:{ t:'app', v:'chat' } },
    { ico:'memory', label:'记忆',       sub:'主 UI · 记忆体系子页',             act:{ t:'app', v:'memory' } },
    { ico:'bell',   label:'提醒事项',   sub:'通知与循环提醒',                   act:{ t:'app', v:'reminder' } },
  ]},
  { title: '内容 App', en: 'CONTENT APPS', rows: [
    { ico:'document', label:'手记',     sub:'API 自动总结一次对话',       act:{ t:'app', v:'journal' } },
    { ico:'calendar', label:'日历',     sub:'周计划',                     act:{ t:'app', v:'calendar' } },
    { ico:'search',   label:'查手机',   sub:'逐页 innerThought',          act:{ t:'app', v:'phoneinspect' } },
    { ico:'bag',      label:'购物',     sub:'购物车 · 收藏 · 订单 · 外卖', act:{ t:'app', v:'shop' } },
    { ico:'book',     label:'阅读',     sub:'书架与阅读记录',             act:{ t:'app', v:'reading' } },
    { ico:'cloud',    label:'在场',     sub:'线下模式与场景记忆',         act:{ t:'app', v:'presence' } },
    { ico:'send',     label:'发件箱',   sub:'预览拆分 · 云端个人推送',     act:{ t:'app', v:'outbox' } },
    { ico:'bookmark', label:'便签墙',   sub:'便签墙记忆',                 act:{ t:'app', v:'stickywall' } },
    { ico:'heart',    label:'小红书',   sub:'NOTE 页与 NPC 反应',         act:{ t:'app', v:'xiaohongshu' } },
    { ico:'pin',      label:'地图',     sub:'RPG 跑团',                   act:{ t:'app', v:'mapapp' } },
    { ico:'play',     label:'视觉小说', sub:'章节与总结',                 act:{ t:'app', v:'vnapp' } },
    { ico:'layers',   label:'故事',     sub:'渲染缓存与分节',             act:{ t:'app', v:'storyapp' } },
    { ico:'star',     label:'调酒',     sub:'酒单与评论',                 act:{ t:'app', v:'mixology' } },
    { ico:'monitor',  label:'访谈杂志', sub:'主持 · 嘉宾 · 成稿',         act:{ t:'app', v:'interview' } },
    { ico:'cart',     label:'资源集市', sub:'原始资源',                   act:{ t:'app', v:'resourcehub' } },
    { ico:'edit',     label:'共同创作', sub:'章节自动归档',               act:{ t:'app', v:'cocreate' } },
    { ico:'grid',     label:'应用市场', sub:'自定义 App',                 act:{ t:'app', v:'appmarket' } },
    { ico:'share',    label:'现实桥接', sub:'外部通道',                   act:{ t:'app', v:'realitybridge' } },
    { ico:'music',    label:'音乐',     sub:'一起听',                     act:{ t:'app', v:'music' } },
    { ico:'camera',   label:'相册',     sub:'图片与头像',                 act:{ t:'app', v:'album' } },
    { ico:'notes',    label:'备忘',     sub:'随手记',                     act:{ t:'app', v:'notes' } },
  ]},
  { title: '玩法与工具', en: 'PLAY & TOOLS', rows: [
    { ico:'gear',    label:'插件系统',   sub:'apiVersion 1 · hook 总线',   act:{ t:'app', v:'plugins' } },
    { ico:'pen',     label:'共同画板',   sub:'快照与协作',                 act:{ t:'app', v:'drawing' } },
    { ico:'sun',     label:'全屏特效',   sub:'规则 · 内置 5 种 · 试播',     act:{ t:'app', v:'screenfx' } },
    { ico:'skull',   label:'小剧场',   sub:'和 TA 演一出戏',                 act:{ t:'app', v:'blackmarket' } },
    { ico:'trophy',  label:'游戏厅',     sub:'游戏与存档',                 act:{ t:'app', v:'gamehall' } },
    { ico:'sparkle', label:'美化',       sub:'背景 · 图标 · 玻璃质感',      act:{ t:'app', v:'beautify' } },
  ]},
  { title: '配置与诊断', en: 'CONFIG & DIAGNOSE', rows: [
    { ico:'link',    label:'模型接口',       sub:'Base URL · Key · 模型',     act:{ t:'sub', v:'api' } },
    { ico:'sparkle', label:'向量记忆接口',   sub:'单开 · Embedding',          act:{ t:'sub', v:'vec' } },
    { ico:'doc',     label:'提示词预设',     sub:'微信体与生成参数',          act:{ t:'sub', v:'preset' } },
    { ico:'hash',    label:'正则规则',       sub:'回复清洗 · 环节分派',       act:{ t:'sub', v:'regex' } },
    { ico:'backup',  label:'数据管理',       sub:'占用 · 备份 · 云端恢复',    act:{ t:'sub', v:'data' } },
    { ico:'bell',    label:'浏览器通知',     sub:'权限与弹窗',                act:{ t:'sub', v:'notify' } },
    { ico:'sun',     label:'外观主题',       sub:'浅 / 深 / 暖',              act:{ t:'sub', v:'appearance' } },
    { ico:'user',    label:'个人信息',       sub:'设备名',                    act:{ t:'sub', v:'device' } },
    { ico:'link',    label:'显示模式自检',   sub:'栏 · 版本 · 容器',          act:{ t:'fn',  v:'diag' } },
    { ico:'music',   label:'音效设置',       sub:'提示音开关',                act:{ t:'panel', v:'sound' } },
    { ico:'hash',    label:'模型列表',       sub:'拉取 / 选用',               act:{ t:'panel', v:'model' } },
    { ico:'home',    label:'桌面快捷方式',   sub:'添加到主屏',                act:{ t:'panel', v:'shortcut' } },
    { ico:'sparkle', label:'新手引导',       sub:'四步认识',                  act:{ t:'panel', v:'guide' } },
    { ico:'doc',     label:'功能教程',       sub:'玩法说明',                  act:{ t:'panel', v:'tutorial' } },
    { ico:'play',    label:'API 教程',       sub:'快速获取 Key',              act:{ t:'panel', v:'apiTutorial' } },
    { ico:'clock',   label:'时间设置',       sub:'显示时间 · 日期感知',        act:{ t:'panel', v:'time' } },
    { ico:'smile',   label:'表情包',         sub:'自定义表情与释义',          act:{ t:'panel', v:'sticker' } },
    { ico:'users',   label:'群聊 / @成员',   sub:'聊天工具面板',              act:{ t:'panel', v:'group' } },
    { ico:'camera',  label:'图片识别',       sub:'视觉提示词上限',            act:{ t:'panel', v:'vision' } },
    { ico:'memory',  label:'内心档案',       sub:'状态链 · 心声流 · 状态区 · 联动', act:{ t:'fn', v:'archive' } },
    { ico:'gear',    label:'联动总览',       sub:'引擎 / 路由 / 服务状态',     act:{ t:'fn', v:'linkage' } },
  ]},
];

export const CENTER_ROW_COUNT = CENTER_GROUPS.reduce((s, g) => s + g.rows.length, 0);

/** 生成 iOS 分组列表 DOM；dispatch 由 settings 提供，保证动作走原有实现。 */
export function renderFeatureCenter(dispatch) {
  const wrap = el('div', { class: 'fc-root' });
  const head = el('div', { class: 'fc-head' });
  head.innerHTML = '<span class="fc-head__kicker">FUNCTION CENTER</span>'
    + '<h2>全部功能</h2><p>原本散在各处的功能，现在都从「设置」进。</p>'
    + `<span class="fc-head__count">${CENTER_ROW_COUNT} 项 · ${CENTER_GROUPS.length} 组 · 清单 ${FEATURE_LIST.reduce((s,g)=>s+g.items.length,0)} 条</span>`;
  wrap.append(head);
  CENTER_GROUPS.forEach(g => {
    wrap.append(el('div', { class: 'iset-group__title', text: g.title + ' · ' + g.en }));
    const card = el('div', { class: 'iset-card' });
    g.rows.forEach(r => {
      const b = el('button', { class: 'iset-line' });
      b.innerHTML = `<span class="iset-row__ico">${icon(r.ico)}</span>`
        + `<span class="iset-row__label">${escapeHtml(r.label)}</span>`
        + `<span class="iset-row__value">${escapeHtml(r.sub)}</span>`
        + `<span class="iset-row__arrow">${icon('chevron')}</span>`;
      b.addEventListener('click', () => dispatch(r.act));
      card.append(b);
    });
    wrap.append(card);
  });
  wrap.append(el('div', { class: 'iset-foot', text: '入口合并 · 功能实现仍在各自模块，数据不变' }));
  return wrap;
}

if (typeof window !== 'undefined') {
  window.pbFeatureCenter = { groups: CENTER_GROUPS, count: CENTER_ROW_COUNT, list: FEATURE_LIST };
}
