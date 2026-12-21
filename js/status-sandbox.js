// js/status-sandbox.js
// ④ 状态区宏层补齐：custom 档的「渲染 HTML 沙盒 iframe」。
// 用 iframe[srcdoc] + 空 sandbox 属性（禁脚本/禁同源），纯 HTML 展示，
// 契约作者可用 {{statusPanel}} {{state}} {{内心}} 等占位符，渲染层只做替换。
import * as store from './store.js?v=20261221131500';

const A = () => window.__pbInner;
const KV = 'statusSandboxHtml';

export function getSandboxHtml(sessionId = '') {
  const all = store.kvGet(KV, {}) || {};
  return all[sessionId] || all['__default__'] || '';
}
export function setSandboxHtml(sessionId, html) {
  const all = store.kvGet(KV, {}) || {};
  const key = sessionId || '__default__';
  if (!String(html || '').trim()) delete all[key];
  else all[key] = String(html);
  store.kvSet(KV, all);
  return all[key] || '';
}

export const DEFAULT_SANDBOX_HTML = `<div style="font:13px/1.6 -apple-system,sans-serif;color:#222">
  <div style="opacity:.5;font-size:11px;letter-spacing:1px;margin-bottom:6px">STATUS REGION</div>
  <div style="padding:10px 12px;background:#f4f4f6;border-radius:10px">{{statusPanel}}</div>
  <div style="margin-top:8px;opacity:.6;font-size:11px">{{state}}</div>
</div>`;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 生成 iframe 的 srcdoc：模板替换 + 安全兜底（无脚本、无外部请求）。 */
export function buildSandboxDoc({ html = '', statusPanel = '', state = '', innerMonologue = '', title = '状态栏' } = {}) {
  const tpl = String(html || '').trim() || DEFAULT_SANDBOX_HTML;
  // 对方「宏引擎」统一解析，不再自己手写零散 replace；未知宏原样保留，值一律转义防注入
  const M = window.pbPromptAssembler;
  const ctx = {
    statusPanel: esc(statusPanel || '（本轮无状态栏）'), previewRaw: esc(statusPanel || '（本轮无状态栏）'),
    state: esc(state), stateSnapshot: esc(state), stateValues: esc(state),
    innerMonologue: esc(innerMonologue), monologue: esc(innerMonologue),
    title: esc(title), charName: '', userName: '我',
  };
  const fill = M?.resolveMacros ? M.resolveMacros(tpl, ctx)
    : tpl.replace(/\{\{statusPanel\}\}/g, ctx.statusPanel).replace(/\{\{state\}\}/g, ctx.state);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>*{box-sizing:border-box}html,body{margin:0;padding:10px;background:transparent;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#1e1e22;-webkit-text-size-adjust:100%}img{max-width:100%}a{color:inherit}</style>
</head><body>${fill}</body></html>`;
}

/** 造一个沙盒 iframe 元素（sandbox 空属性 = 禁脚本/禁表单/禁同源/禁弹窗）。 */
export function makeSandboxFrame(opts = {}, height = 132) {
  const f = document.createElement('iframe');
  f.className = 'sr-sandbox';
  f.setAttribute('sandbox', '');
  f.setAttribute('loading', 'lazy');
  f.setAttribute('title', '状态栏沙盒');
  f.style.cssText = `width:100%;height:${height}px;border:0;background:transparent;display:block;border-radius:10px`;
  f.srcdoc = buildSandboxDoc(opts);
  return f;
}

/** 当前会话 custom 档是否启用沙盒渲染。 */
export function sandboxActive(sessionId = '') {
  const cfg = A()?.getRegionConfig?.(sessionId);
  return !!(cfg && cfg.mode === 'custom' && (cfg.renderHtml || getSandboxHtml(sessionId)));
}

/** 给心声状态栏面板追加沙盒区块（自创 UI，不动已有结构）。 */
export function mountPanelSandbox(panelEl, { sessionId = '', roleId = '' } = {}) {
  if (!panelEl || !sandboxActive(sessionId)) return null;
  if (panelEl.querySelector('.sp-sandbox')) return panelEl.querySelector('.sp-sandbox');
  const cfg = A().getRegionConfig(sessionId);
  const chain = A().getStateChain(roleId);
  const box = document.createElement('div');
  box.className = 'sp-sandbox';
  const h = document.createElement('div');
  h.className = 'sp-sandbox__t';
  h.textContent = '状态栏 · 沙盒渲染';
  box.append(h);
  box.append(makeSandboxFrame({
    html: cfg.renderHtml || getSandboxHtml(sessionId),
    statusPanel: cfg.previewRaw || '（本轮状态栏内容）',
    state: A().buildStatePrompt(roleId),
    title: '状态栏',
  }, 128));
  const foot = panelEl.querySelector('.state-panel__foot');
  if (foot) foot.before(box); else panelEl.append(box);
  return box;
}

export function initStatusSandbox() {
  window.pbStatusSandbox = { buildSandboxDoc, makeSandboxFrame, getSandboxHtml, setSandboxHtml, sandboxActive, mountPanelSandbox, DEFAULT_SANDBOX_HTML };
  return window.pbStatusSandbox;
}
