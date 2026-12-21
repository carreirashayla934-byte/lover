// 聊天插件 App —— 对方 chat-plugin-runtime / manager 口径：安装、免刷新启停、设置、变量、错误日志、开发文档。
import { el, icon } from '../ui.js?v=20261221174000';
import { V, fmt, esc, actions, addBtn, sec, line, chip, toast, SYS } from './sys-common.js?v=20261221174000';

export const id = 'plugins';
export const name = '插件';
export const iconName = 'sparkle';

export async function render(root, ctx) {
  root.classList.add('app-plugins');
  const P = SYS()?.plugin;
  if (!P) { root.innerHTML = sec('聊天插件') + '<div class="sy-hint">体系层未就绪</div>'; return; }
  addBtn(root, 'plus', '安装插件', () => install());

  async function paint() {
    const list = P.loadChatPlugins();
    const logs = await P.loadChatPluginErrors();
    const frags = P.buildChatPluginPromptFragments();
    const rows = list.length ? list.map(p => `
      <div class="sy-card yyk-plug" data-id="${esc(p.id)}">
        <div class="yyk-plug__h"><b>${esc(p.name)}</b>${chip('v' + esc(p.version || '1'))}${p.enabled ? chip('已启用') : chip('已停用')}</div>
        <p>${esc(p.description || '—')}</p>
        <div class="sy-card__m">${fmt(p.createdAt)}${p.failures ? ' · 失败 ' + p.failures + ' 次' : ''}</div>
        <div class="sy-card__ops">
          <button data-toggle="${esc(p.id)}">${p.enabled ? '停用' : '启用'}</button>
          <button data-set="${esc(p.id)}">设置</button>
          <button data-doc="${esc(p.id)}">源码</button>
          <button data-del="${esc(p.id)}">卸载</button>
        </div>
      </div>`).join('') : '<div class="sy-hint">还没有插件。点右上 + 贴一段 ES Module 源码。</div>';
    const logRows = logs.length ? logs.slice(0, 12).map(l =>
      `<div class="yyk-log"><span>${esc(l.phase)}</span><b>${esc(l.pluginId)}</b><p>${esc(l.message)}</p><small>${fmt(l.createdAt)}</small></div>`).join('')
      : '<div class="sy-hint">无异常记录</div>';
    root.innerHTML = `${sec('聊天插件', 'apiVersion 1 · 与宿主同环境执行，无沙盒，只装你信任的代码')}
      ${line('已安装', list.length)}${line('安全模式', P.isChatPluginSafeMode() ? '开（只读 event）' : '关')}${line('提示词片段', frags ? frags.length + ' 字' : '无')}
      <div class="yyk-plug__bar">
        <button id="pl-safe">${P.isChatPluginSafeMode() ? '关闭安全模式' : '开启安全模式'}</button>
        <button id="pl-doc">复制开发文档</button><button id="pl-vars">共享变量</button>
      </div>
      <div class="sy-grid">${rows}</div>
      ${sec('错误日志', '插件异常一律归因计数，连续 3 次自动禁用，不打断聊天')}${logRows}
      <div class="yyk-plug__bar"><button id="pl-clear">清空日志</button></div>`;

    root.querySelector('#pl-safe')?.addEventListener('click', () => { P.setChatPluginSafeMode(!P.isChatPluginSafeMode()); paint(); });
    root.querySelector('#pl-doc')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(P.CHAT_PLUGIN_FULL_DOC); toast('开发文档已复制，可发给 AI 代写插件'); }
      catch (_) { toast('复制失败', 2200, 'error'); }
    });
    root.querySelector('#pl-clear')?.addEventListener('click', async () => { await P.clearChatPluginErrors(); paint(); });
    root.querySelector('#pl-vars')?.addEventListener('click', () => vars());
    root.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => { P.setChatPluginEnabled(b.dataset.toggle, !P.loadChatPlugins().find(x => x.id === b.dataset.toggle).enabled); paint(); }));
    root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => { await P.uninstallChatPlugin(b.dataset.del); toast('已卸载'); paint(); }));
    root.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => settings(b.dataset.set)));
    root.querySelectorAll('[data-doc]').forEach(b => b.addEventListener('click', () => source(b.dataset.doc)));
  }

  function form(title, body, onOk, okText = '保存') {
    const pane = el('div', { class: 'sy-form' });
    pane.innerHTML = `${sec(title)}${body}<div class="row" style="gap:10px;margin-top:12px">
      <button class="btn btn--primary" id="yyk-ok" style="flex:1">${esc(okText)}</button><button class="btn" id="yyk-x">返回</button></div>`;
    root.innerHTML = ''; root.append(pane);
    pane.querySelector('#yyk-ok').addEventListener('click', () => onOk(pane));
    pane.querySelector('#yyk-x').addEventListener('click', paint);
    return pane;
  }
  function install() {
    const pane = form('安装插件', `<label class="field"><span class="field__label">ES Module 源码</span>
      <textarea class="textarea" id="pl-code" style="min-height:260px;font-family:ui-monospace,monospace;font-size:11.5px" placeholder="export default { manifest: {...}, hooks: {...} }"></textarea></label>
      <div class="yyk-plug__bar"><button id="pl-example">填入示例</button></div>`, async (p) => {
      const code = p.querySelector('#pl-code').value.trim();
      if (!code) { toast('先贴源码'); return; }
      try { const r = await P.installChatPluginFromCode(code); toast('已安装「' + r.name + '」'); paint(); }
      catch (e) { toast('安装失败：' + (e?.message || e), 3000, 'error'); }
    }, '安装');
    pane.querySelector('#pl-example').addEventListener('click', () => { pane.querySelector('#pl-code').value = P.CHAT_PLUGIN_EXAMPLE_MOOD; });
  }
  function settings(id) {
    const p = P.loadChatPlugins().find(x => x.id === id); if (!p) return;
    const fields = (p.manifest?.settings || []);
    const body = fields.length ? fields.map(f =>
      `<label class="field"><span class="field__label">${esc(f.label || f.key)}</span><input class="input" data-k="${esc(f.key)}" value="${esc(p.settings?.[f.key] ?? f.default ?? '')}"></label>`).join('')
      : '<div class="sy-hint">这个插件没有声明设置项</div>';
    form(p.name + ' · 设置', body, (pane) => {
      const o = {}; pane.querySelectorAll('[data-k]').forEach(i => o[i.dataset.k] = i.value);
      P.updateChatPluginSettings(id, o); toast('设置已存'); paint();
    });
  }
  function source(id) {
    const p = P.loadChatPlugins().find(x => x.id === id); if (!p) return;
    form(p.name + ' · 源码', `<textarea class="textarea" id="pl-src" style="min-height:300px;font-family:ui-monospace,monospace;font-size:11.5px">${esc(p.code)}</textarea>`, async (pane) => {
      try { await P.installChatPluginFromCode(pane.querySelector('#pl-src').value); toast('已重新载入'); paint(); }
      catch (e) { toast('载入失败：' + (e?.message || e), 3000, 'error'); }
    }, '重新载入');
  }
  function vars() {
    const o = JSON.parse(localStorage.getItem('ai_phone_chat_plugin_vars_v1') || '{}');
    form('共享变量', `<label class="field"><span class="field__label">键</span><input class="input" id="pl-vk"></label>
      <label class="field"><span class="field__label">值</span><input class="input" id="pl-vv"></label>
      <div class="sy-hint">当前：${esc(Object.keys(o).join('、') || '（空）')}</div>`, (pane) => {
      const k = pane.querySelector('#pl-vk').value.trim(); if (!k) { paint(); return; }
      P.setChatPluginVar(k, pane.querySelector('#pl-vv').value); toast('已写入'); paint();
    });
  }
  await paint();
}
