// js/app-thought-bridge.js
// ⑥ 全 App 第一人称心声层：把各 App 的 [详情]/[备注]/[心声]/[内心想法]/[感受]/NOTE
// 统一收进一条档案流。纯逻辑层，不改已有界面结构。
// 模仿对方「查手机每个页面都有 innerThought 字段且校验器强制非空」的做法：
//   - scanAppText  : 容错抽标记（含漏闭合）→ 校验 → 落心声流
//   - localThought : 本地把一条记录折成第一人称一句（不调 API、不额外请求）
//   - pbAppThought : 各 App 保存时 1 行调用即可自动产出心声
import * as store from './store.js?v=20261222024500';

const A = () => window.__pbInner;
const KV_LAST = 'appThoughtLastByApp';

// 标记名 → { app, field }。与 inner-logic.js 的 APP_THOUGHT_FIELDS 对应。
export const THOUGHT_TAGS = {
  '详情': { app: 'namecard', field: '详情' },
  '备注': { app: 'notes', field: '备注' },
  '心声': { app: 'moments', field: '心声' },
  '内心想法': { app: 'moments', field: '内心想法' },
  '感受': { app: 'album', field: '感受' },
  '内心': { app: 'music', field: '内心' },
  'NOTE': { app: 'notes', field: 'NOTE' },
};

const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 容错抽 [标签]...[/标签]，兼容全角/【】/漏闭合（同行 <160 字），返回 {text, hits}。 */
export function extractThoughtTags(src) {
  const text = String(src || '');
  const hits = [];
  let out = text;
  for (const [tag, info] of Object.entries(THOUGHT_TAGS)) {
    const nm = `(?:${esc(tag)}|${esc(tag.toLowerCase())})`;
    const OPEN = `(?:\\[|\\uff3b|\\u3010)\\s*${nm}\\s*(?:\\]|\\uff3d|\\u3011)`;
    const CLOSE = `(?:\\[|\\uff3b|\\u3010)\\s*\\/\\s*${nm}\\s*(?:\\]|\\uff3d|\\u3011)`;
    const closed = new RegExp(`${OPEN}([\\s\\S]*?)${CLOSE}`, 'g');
    out = out.replace(closed, (_, b) => {
      const v = String(b || '').trim();
      if (v) hits.push({ ...info, tag, text: v });
      return '';
    });
    const open = new RegExp(`${OPEN}([^\\n]*)`, 'g');
    out = out.replace(open, (full, b) => {
      const v = String(b || '').trim();
      if (!v || v.length > 160) return full;
      hits.push({ ...info, tag, text: v });
      return '';
    });
  }
  // NOTE: 一句 / NOTE 一句
  out = out.replace(/(?:^|\n)\s*NOTE\s*[:：]\s*([^\n]{1,160})/g, (_, v) => {
    const t = String(v || '').trim();
    if (t) hits.push({ ...THOUGHT_TAGS.NOTE, tag: 'NOTE', text: t });
    return '';
  });
  return { text: out.trim(), hits };
}

/** 扫描一段任意文本（AI 回复 / App 内容），把里面带标记的心声写进档案流。 */
export function scanAppText(raw, { roleId = '', defaultApp = '', meta = {} } = {}) {
  const { text, hits } = extractThoughtTags(raw);
  const recs = [];
  for (const h of hits) {
    const rec = A()?.recordAppThought?.(h.app || defaultApp, roleId, h.text, { ...meta, field: h.field, tag: h.tag });
    if (rec) recs.push(rec);
  }
  return { text, recs };
}

// 本地模板：不调 API，把「一条记录」折成一句第一人称碎碎念，保证各 App 自动有心声。
const TEMPLATES = {
  notes: ['刚把这句写进备忘，自己又看了一遍。', '留着吧，怕哪天就忘了这回事。'],
  moments: ['发出去之后，又偷偷看了两眼。', '其实有点想让他看见这一条。'],
  album: ['翻到这张的时候，停了好一会儿。', '这一张我不太舍得删。'],
  music: ['这首循环到第几遍了，我也没数。', '前奏一响，心思就不在自己这儿了。'],
  call: ['挂断之后，屋里一下子静得有点空。', '其实还想再多听一会儿。'],
  namecard: ['把这个改了，像重新认识自己一遍。', '写在这里的，比说出口的更认真。'],
  reminder: ['设了提醒，还是怕自己到时候不当回事。', '记下来了，心里稍微松一点。'],
};

/** 由记录内容生成一句第一人称心声（本地，不产生请求）；同一句不会连续重复。 */
export function makeLocalThought(app, content = '', roleId = '') {
  const pool = TEMPLATES[app] || TEMPLATES.notes;
  const last = store.kvGet(KV_LAST, {}) || {};
  const label = String(content || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  let pick = pool.find(t => t !== last[app]) || pool[0];
  // 有内容时把关键字带进去，仍保持第一人称、不写成分析报告
  let text = label ? `${pick}${/^[\s\S]{0,4}$/.test(label) ? '' : `「${label}」这几个字，看着有点出神。`}` : pick;
  if (text.length > 160) text = text.slice(0, 160);
  last[app] = pick;
  store.kvSet(KV_LAST, last);
  return A()?.recordAppThought?.(app, roleId, text, { kind: 'local', field: A()?.APP_THOUGHT_FIELDS?.[app] || '心声' }) || null;
}

/** 各 App 保存时调用：先扫标记，没标记就本地折一句；返回落库记录（或 null）。 */
export function appThought(app, content = '', roleId = '', meta = {}) {
  const r = scanAppText(content, { roleId, defaultApp: app, meta });
  if (r.recs.length) return r.recs[0];
  return makeLocalThought(app, r.text || content, roleId);
}

export function initAppThoughtBridge() {
  window.pbScanAppText = scanAppText;
  window.pbAppThought = appThought;
  window.pbMakeLocalThought = makeLocalThought;
  // 通用事件入口：不想直接调函数的 App 只需 dispatch 一个 CustomEvent
  window.addEventListener('pb-app-record', (e) => {
    const d = e.detail || {};
    if (d.app) appThought(d.app, d.content || '', d.roleId || '', d.meta || {});
  });
  return { scanAppText, appThought, makeLocalThought, extractThoughtTags, THOUGHT_TAGS };
}
