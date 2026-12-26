// js/inner-archive-ui.js
// 「内心档案」弹层：沿用小手机现有 cs-fav-sheet / 圆角令牌风格的新 UI，
// 不改任何已有界面，只在三点聊天设置里新增一行入口。
import { el, icon, toast } from './ui.js?v=20261226133224';
import * as store from './store.js?v=20261226133224';

const A = () => window.__pbInner;   // 延迟取，避免模块执行顺序早于 initInnerLogic

const APP_LABEL = {
  memory: '聊天心声', album: '相册', notes: '备忘', music: '音乐', call: '通话',
  moments: '朋友圈', namecard: '名片', reminder: '提醒事项',
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hue = name => { let h = 0; for (const c of String(name)) h = c.charCodeAt(0) + ((h << 5) - h); return ((h % 360) + 360) % 360; };
const fmt = t => { const d = new Date(Number(t) || Date.now()); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

let layer = null;

export function initInnerArchiveUI() {
  window.pbRepaintArchive = repaintArchive;
  window.pbOpenInnerArchive = openArchive;
  window.pbCloseInnerArchive = closeArchive;
  // 供各 App 未来直接写入第一人称心声（校验不过返回 null）
  window.pbAddThought = (app, text, roleId = '', meta = {}) =>
    window.__pbInner?.recordAppThought?.(app, roleId, text, meta) || null;
  window.addEventListener('inner-round', () => { if (layer?.classList.contains('on')) paint(); });
  window.addEventListener('inner-thought-added', () => { if (layer?.classList.contains('on')) paint(); });
}

function shell() {
  if (layer) return layer;
  layer = el('div', { class: 'ia-layer' });
  layer.innerHTML = `
    <div class="ia-mask" data-ia-close></div>
    <div class="ia-sheet">
      <div class="ia-head">
        <div><h2>内心档案</h2><p data-ia-sub>状态 · 心声 · 状态区</p></div>
        <button class="icon-btn" data-ia-close aria-label="关闭">×</button>
      </div>
      <div class="ia-tabs">
        <button class="on" data-ia-tab="chain">状态链</button>
        <button data-ia-tab="archive">心声流</button>
        <button data-ia-tab="region">状态区</button>
        <button data-ia-tab="links">联动</button>
      </div>
      <div class="ia-body" data-ia-body></div>
    </div>`;
  document.body.append(layer);
  layer.querySelectorAll('[data-ia-close]').forEach(n => n.addEventListener('click', closeArchive));
  layer.querySelectorAll('[data-ia-tab]').forEach(b => b.addEventListener('click', () => {
    layer.querySelectorAll('[data-ia-tab]').forEach(x => x.classList.toggle('on', x === b));
    state.tab = b.dataset.iaTab; paint();
  }));
  layer.querySelector('[data-ia-body]').addEventListener('click', onBodyClick);
  layer.querySelector('[data-ia-body]').addEventListener('change', onBodyChange);
  return layer;
}

const state = { tab: 'chain', roleId: '', sessionId: '', chatName: '' };

export function openArchive(opts = {}) {
  Object.assign(state, { tab: 'chain', ...opts });
  const l = shell();
  l.classList.add('on');
  l.querySelector('[data-ia-sub]').textContent = state.chatName ? `${state.chatName} · 状态 · 心声 · 状态区` : '状态 · 心声 · 状态区';
  l.querySelectorAll('[data-ia-tab]').forEach(x => x.classList.toggle('on', x.dataset.iaTab === state.tab));
  paint();
}

export function closeArchive() { layer?.classList.remove('on'); }
/** 总线 tick 用：弹层打开才重画，不重置 tab、不改变开关状态。 */
export function repaintArchive() { if (layer?.classList.contains('on')) paint(); }

function paint() {
  const body = layer?.querySelector('[data-ia-body]');
  if (!body) return;
  if (state.tab === 'chain') paintChain(body);
  else if (state.tab === 'archive') paintArchive(body);
  else if (state.tab === 'region') { paintRegion(body); mountRegionFrame(body); }
  else paintLinks(body);
}

/** custom 档：用沙盒 iframe 实时预览渲染 HTML（禁脚本、禁外部请求）。 */
function mountRegionFrame(body) {
  const box = body?.querySelector('[data-ia-frame]');
  if (!box) return;
  const S = window.pbStatusSandbox;
  if (!S) { box.innerHTML = '<div class="ia-empty">沙盒未就绪</div>'; return; }
  const cfg = A().getRegionConfig(state.sessionId);
  const html = cfg.renderHtml || S.getSandboxHtml(state.sessionId);
  if (cfg.mode !== 'custom' || !html) { box.innerHTML = '<div class="ia-empty">切到「自定义」并填渲染 HTML 后，这里出现沙盒预览</div>'; return; }
  box.innerHTML = '';
  box.append(S.makeSandboxFrame({ html, statusPanel: cfg.previewRaw || '（本轮状态栏内容）', state: A().buildStatePrompt(state.roleId), title: '状态栏' }, 128));
}

/** 联动 tab：群聊引擎 / 消息效果 / 正则分派 / 推送服务，自创 UI，不动已有界面。 */
function paintLinks(body) {
  const G = window.pbGroup, E = window.pbMsgEffects, R = window.pbRegexScopes, P = window.pbPush;
  const groups = G?.listGroups?.() || [];
  const gOpts = groups.length ? groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}（${(g.members || []).length} 人）</option>`).join('') : '<option value="">（还没有群组，到聊天工具→群聊/@成员创建）</option>';
  const scopes = R ? Object.entries(R.SCOPES).map(([k, n]) => `<span class="ia-chip">[${k}]${esc(n)}</span>`).join(' ') : '';
  const fxs = (E?.TAP_EMOJIS || []).join(' ');
  body.innerHTML = `
    <div class="ia-sec"><div class="ia-sec__t">群聊引擎 · 对话流调度</div>
      <p class="ia-sec__s">@成员优先、其余按成员轮转；导演提示规定谁发言、不发言的不出，每角色各出一份状态值与内心。</p>
      <div class="ia-line"><span>群组</span><select class="ia-sel" data-ia-gsel>${gOpts}</select></div>
      <div class="ia-add"><input data-ia-gtext placeholder="试一句话，例：@林澈 你怎么看"><button data-ia-grun>试跑一轮</button></div>
      <div class="ia-code ia-code--long" data-ia-gout>（点「试跑一轮」看导演提示）</div>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">消息效果</div>
      <p class="ia-sec__s">Tapback 点回 ${esc(fxs)} · [转发]…[/转发] 协议 · [特效:名称] 屏幕特效 · 重试版本保留旧文本。</p>
      <div class="ia-line"><span>点回记录 / 转发 / 重试版本</span><b>${(Object.keys(E?.getTapbacks?.() || {}).length)} / ${(E?.listForwards?.() || []).length} / ${(E ? Object.keys(storeKv('msgRetryVersions')).length : 0)}</b></div>
      <div class="ia-add"><button data-ia-fx>试放特效 heart</button><button data-ia-tap>给自己点个 ❤️</button></div>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">正则分派 · 生效环节</div>
      <p class="ia-sec__s">${scopes}<br>剧情模式下不解析 [状态栏]/[内心]，标签原样留正文。</p>
      <div class="ia-line"><span>剧情模式（标签原样保留）</span><b class="${R?.isOff?.() ? 'ia-ok' : 'ia-off'}">${R?.isOff?.() ? '已开启' : '关闭'}</b></div>
      <button class="ia-btn ia-btn--ghost" data-ia-rswitch>切换剧情模式</button>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">推送服务 · 发件箱</div>
      <p class="ia-sec__s">预览拆分：长文折成一句横幅 + 完整正文；云端个人推送填地址才发，失败静默。</p>
      <div class="ia-line"><span>发件箱 / 未读</span><b>${(P?.outbox?.() || []).length} / ${(P?.outbox?.({ unreadOnly: true }) || []).length}</b></div>
      <div class="ia-add"><input data-ia-cloud placeholder="云端推送地址（可选）" value="${esc(P?.getCfg?.().cloudUrl || '')}"><button data-ia-cloudsave>保存</button></div>
      <div class="ia-code">${esc(P?.splitPreview?.('今天其实有点想早点见到她，又怕显得太急，只好装作顺路提了一句。').preview || '')}</div>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">收尾 · 联动总览</div>
      <div class="ia-line"><span>环节规则表</span><b>${(window.pbSystem?.links?.listScopedRules?.() || []).length} 条（推荐 ${(window.pbSystem?.links?.RECOMMENDED_RULES || []).length} 条）</b></div>
      <div class="ia-line"><span>宏引擎占位符</span><b>${(window.pbPromptAssembler?.MACROS || []).length} 个</b></div>
      <div class="ia-line"><span>云端备份</span><b>${esc(window.pbCloudBackup?.getStatus?.().text || '未加载')}</b></div>
      <div class="ia-line"><span>推送待重试 / 小组件</span><b>${window.pbPush?.pendingCount?.() ?? 0} / ${esc(window.pbExtras?.WIDGET_LABEL?.[window.pbExtras?.getWidgetMode?.()] || '日期时钟')}</b></div>
      <div class="ia-add"><button class="ia-btn" data-ia-rules>载入推荐环节规则</button><button class="ia-btn ia-btn--ghost" data-ia-rulesclear>清空规则表</button></div>
    </div>`;
}

function storeKv(k) { try { return store.kvGet(k, {}) || {}; } catch (_) { return {}; } }

function paintChain(body) {
  const chain = A().getStateChain(state.roleId);
  const cfg = A().getFollowUpConfig();
  const f = A().shouldFollowUp(chain, cfg);
  const bars = chain.length ? chain.map(s => {
    const h = hue(s.name);
    return `<div class="ia-bar">
      <span class="ia-bar__n">${esc(s.name)}</span>
      <span class="ia-bar__t"><i style="width:${Math.max(0, Math.min(100, s.value))}%;background:linear-gradient(90deg,hsl(${h} 45% 72%),hsl(${h} 48% 56%))"></i></span>
      <span class="ia-bar__v">${Math.round(s.value)}</span>
    </div>`;
  }).join('') : '<div class="ia-empty">还没有状态记录<br>发一句，AI 回复里的状态值会自动汇进来</div>';
  body.innerHTML = `
    <div class="ia-sec"><div class="ia-sec__t">状态链 · {{state}}</div><p class="ia-sec__s">任意自定义名数值，本轮未输出的字段继承上一轮。下一轮提示词会带上完整快照。</p>${bars}</div>
    <div class="ia-sec"><div class="ia-sec__t">焦虑驱动追问</div><p class="ia-sec__s">纯焦虑驱动：没有焦虑字段或低于阈值就不排程，不靠定时轮询。</p>
      <div class="ia-line"><span>焦虑字段</span><b>${esc(cfg.anxietyFieldName)}</b></div>
      <div class="ia-line"><span>触发阈值</span><b>${cfg.threshold}</b></div>
      <div class="ia-line"><span>当前判定</span><b class="${f.ok ? 'ia-ok' : 'ia-off'}">${f.ok ? `×2 连发概率（焦虑 ${Math.round(f.anxiety)}）` : esc(f.reason || '不排程')}</b></div>
      <div class="ia-range"><label>阈值</label><input type="range" min="20" max="90" step="5" value="${cfg.threshold}" data-ia-th><span data-ia-th-out>${cfg.threshold}</span></div>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">注入预览</div><div class="ia-code">${esc(A().buildStatePrompt(state.roleId))}</div></div>
    <div class="ia-sec"><div class="ia-sec__t">手动调试状态</div>
      <p class="ia-sec__s">改完立刻同步心声状态栏与下一轮提示词快照，范围 0~100。</p>
      <div class="ia-adjust">
        ${[['affection','好感'],['anxiety','焦虑'],['possession','占有'],['desire','性欲']].map(([k,n]) =>
          `<label><span>${n}</span><input type="number" min="0" max="100" data-ia-adj="${k}" placeholder="—"></label>`).join('')}
      </div>
      <button class="ia-btn" data-ia-adjsave>应用数值</button>
    </div>`;
  // 预填当前状态（异步补，不挡面板渲染）
  (async () => {
    try {
      const { getState } = await import('./character-state.js?v=20261226133224');
      const st = await getState(state.roleId);
      if (!st) return;
      for (const k of ['affection', 'anxiety', 'possession', 'desire']) {
        const n = body.querySelector(`[data-ia-adj="${k}"]`);
        if (n) n.value = Math.round(Number(st[k]) || 0);
      }
    } catch (_) {}
  })();
}

function paintArchive(body) {
  const list = A().listAppThoughts({ roleId: state.roleId, limit: 60 });
  const rows = list.length ? list.map(x => `
    <div class="ia-th">
      <div class="ia-th__m"><span class="ia-chip">${esc(APP_LABEL[x.app] || x.app)}</span><span>${esc(x.field || '心声')}</span><time>${fmt(x.createdAt)}</time></div>
      <p>${esc(x.text)}</p>
    </div>`).join('') : '<div class="ia-empty">还没有心声<br>聊一轮，或到各 App 里留下第一人称心声</div>';
  body.innerHTML = `
    <div class="ia-sec"><div class="ia-sec__t">心声流 · Inner Thoughts</div>
      <p class="ia-sec__s">聊天轮次自动收录；各 App 的 [详情] / [备注] / [心声] / [内心想法] / [感受] 也可通过全局钩子写入。校验器拒绝空值、过长的和像心理分析报告的写法。</p>
      <div class="ia-add"><input data-ia-th-input placeholder="记一句第一人称心声…" maxlength="160"><button data-ia-th-add>记一句</button></div>
      ${rows}
      <button class="ia-btn ia-btn--ghost" data-ia-clear>清空心声流</button>
    </div>`;
}

function paintRegion(body) {
  const c = A().getRegionConfig(state.sessionId);
  const modes = [['native', '原生', '状态数值 + [内心]'], ['off', '关闭', '整节从提示词消失'], ['custom', '自定义', '契约接管状态栏']];
  body.innerHTML = `
    <div class="ia-sec"><div class="ia-sec__t">状态区 · 三态</div>
      <div class="ia-modes">${modes.map(([k, n, s]) => `<button class="ia-mode ${c.mode === k ? 'on' : ''}" data-ia-mode="${k}"><b>${n}</b><small>${s}</small></button>`).join('')}</div>
      <p class="ia-sec__s">按会话独立保存；切换可逆，原生档与历史版本逐字一致。</p>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">输出构成</div><div class="ia-code">${esc(A().resolveRegionSection ? (c.mode === 'off' ? '【输出构成】聊天消息、富媒体动作（可选）' : c.mode === 'custom' ? '【输出构成】状态栏、聊天消息、富媒体动作（可选）' : '【输出构成】状态数值、内心想法、聊天消息、富媒体动作（可选）') : '')}</div></div>
    <div class="ia-sec"><div class="ia-sec__t">自定义契约</div>
      <p class="ia-sec__s">custom 档生效：告诉 AI 在 [状态栏]...[/状态栏] 里输出什么，自带【逻辑】【格式】与包裹要求。</p>
      <textarea class="ia-ta" data-ia-contract rows="5" placeholder="【逻辑】…&#10;【格式】[状态栏]…[/状态栏]">${esc(c.contract)}</textarea>
      <textarea class="ia-ta" data-ia-preview rows="2" placeholder="预览用示例数据（不进提示词）">${esc(c.previewRaw)}</textarea>
      <textarea class="ia-ta" data-ia-render rows="4" placeholder="渲染 HTML 沙盒（可用 {{statusPanel}} {{state}} {{内心}}）">${esc(c.renderHtml || window.pbStatusSandbox?.getSandboxHtml?.(state.sessionId) || '')}</textarea>
      <button class="ia-btn" data-ia-save>保存契约</button>
    </div>
    <div class="ia-sec"><div class="ia-sec__t">沙盒渲染预览</div><p class="ia-sec__s">iframe srcdoc + 空 sandbox：禁脚本、禁同源、禁外部请求。</p><div data-ia-frame></div></div>
    <div class="ia-sec"><div class="ia-sec__t">内心心声契约</div><div class="ia-code ia-code--long">${esc(A().INNER_RULE)}</div></div>`;
}

async function onBodyClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-ia-adjsave')) {
    const patch = {};
    layer.querySelectorAll('[data-ia-adj]').forEach(n => { if (n.value !== '') patch[n.dataset.iaAdj] = n.value; });
    await window.pbExtras?.manualAdjustState?.(state.roleId, patch);
    toast('状态已手动更新'); paint(); return;
  }
  if (b.hasAttribute('data-ia-rules')) {
    const n = window.pbSystem?.links?.loadRecommendedRules?.();
    toast('已载入推荐环节规则：' + (n?.length ?? 0) + ' 条'); paint(); return;
  }
  if (b.hasAttribute('data-ia-rulesclear')) {
    window.pbSystem?.links?.clearScopedRules?.(); toast('环节规则表已清空'); paint(); return;
  }
  if (b.hasAttribute('data-ia-mode')) {
    A().setRegionConfig(state.sessionId, { mode: b.dataset.iaMode });
    toast('状态区：' + ({ native: '原生', off: '关闭', custom: '自定义' })[b.dataset.iaMode]);
    paint(); return;
  }
  if (b.hasAttribute('data-ia-save')) {
    A().setRegionConfig(state.sessionId, {
      mode: 'custom',
      contract: layer.querySelector('[data-ia-contract]')?.value || '',
      previewRaw: layer.querySelector('[data-ia-preview]')?.value || '',
      renderHtml: layer.querySelector('[data-ia-render]')?.value || '',
    });
    window.pbStatusSandbox?.setSandboxHtml?.(state.sessionId, layer.querySelector('[data-ia-render]')?.value || '');
    toast('契约已保存'); paint(); return;
  }
  if (b.hasAttribute('data-ia-th-add')) {
    const inp = layer.querySelector('[data-ia-th-input]');
    const text = String(inp?.value || '').trim();
    const rec = A().recordAppThought('memory', state.roleId, text, { kind: 'manual' });
    if (!rec) { toast('这句不像心声：要第一人称、别写成心理分析报告'); return; }
    inp.value = ''; toast('已记入心声流'); paint(); return;
  }
  if (b.hasAttribute('data-ia-clear')) {
    A().clearAppThoughts(); toast('心声流已清空'); paint();
    return;
  }
  // ---- 联动 tab ----
  if (b.hasAttribute('data-ia-grun')) {
    const gid = layer.querySelector('[data-ia-gsel]')?.value || '';
    const txt = layer.querySelector('[data-ia-gtext]')?.value || '';
    const r = window.pbGroup?.previewTurn?.(gid, { userText: txt, sessionId: state.sessionId });
    const out = layer.querySelector('[data-ia-gout]');
    if (!r) { out.textContent = '先到「聊天工具 → 群聊 / @成员」创建一个群组'; return; }
    out.textContent = `本轮发言：${r.speakers.join('、') || '（空）'}｜识别 @：${r.mentioned.join('、') || '（无）'}\n\n${r.prompt}`;
    return;
  }
  if (b.hasAttribute('data-ia-fx')) { window.pbMsgEffects?.playScreenEffect?.('heart'); toast('特效已播放'); return; }
  if (b.hasAttribute('data-ia-tap')) { window.pbMsgEffects?.tapback?.('__preview__', '❤️'); toast('已点回'); paint(); return; }
  if (b.hasAttribute('data-ia-rswitch')) { const n = !window.pbRegexScopes?.isOff?.(); window.pbRegexScopes?.setOff?.(n); toast('剧情模式：' + (n ? '开' : '关')); paint(); return; }
  if (b.hasAttribute('data-ia-cloudsave')) {
    window.pbPush?.setCfg?.({ cloudUrl: layer.querySelector('[data-ia-cloud]')?.value.trim() || '' });
    toast('推送配置已保存'); return;
  }
}

function onBodyChange(e) {
  const t = e.target;
  if (t.hasAttribute('data-ia-th')) {
    const n = Number(t.value);
    layer.querySelector('[data-ia-th-out]').textContent = n;
    A().setFollowUpConfig({ threshold: n }); paint();
  }
}
