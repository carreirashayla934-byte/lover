// 共享功能面板：把原「功能一览」里的子页集中实现，供总设置 App 与聊天三点设置调用。
// 每个函数返回一个 DOM 节点；标题与返回由宿主 App 负责。
import { el, icon, toast, escapeHtml } from './ui.js?v=20261226162609';
import * as store from './store.js?v=20261226162609';
import { getConfig, setConfig } from './api.js?v=20261226162609';
import * as sound from './sound.js?v=20261226162609';

const kvGet = (k, d) => store.kvGet(k, d);
const kvSet = (k, v) => store.kvSet(k, v);

const EMOJI_PRESETS = [
  { e: '🥹', d: '委屈但可爱' }, { e: '😌', d: '安心' }, { e: '🥰', d: '喜欢你' },
  { e: '😴', d: '困了' }, { e: '😎', d: '酷' }, { e: '🥺', d: '求你了' },
  { e: '😭', d: '哭了' }, { e: '🤔', d: '思考中' }, { e: '😏', d: '坏笑' },
  { e: '🫣', d: '偷看' }, { e: '😇', d: '无辜' }, { e: '🤗', d: '抱抱' },
];

// ---------- 时间设置（聊天相关）----------
export function timePanel() {
  const wrap = el('div', { class: 'fh-card-static' });
  const showTime = kvGet('fhShowTime', true);
  const senseDate = kvGet('fhSenseDate', true);
  wrap.innerHTML = `
    <div class="fh-row"><span class="fh-row__ico">${icon('clock')}</span>
      <div class="fh-row__txt"><b>显示消息时间</b><span>在气泡下显示发送时间</span></div>
      <input class="switch" type="checkbox" id="t-show" ${showTime ? 'checked' : ''}/></div>
    <div class="fh-row"><span class="fh-row__ico">${icon('calendar')}</span>
      <div class="fh-row__txt"><b>角色感知日期时间</b><span>关闭后角色不会读取设备日期</span></div>
      <input class="switch" type="checkbox" id="t-sense" ${senseDate ? 'checked' : ''}/></div>
    <p class="fh-hint">「角色感知日期时间」会在每轮对话把当前日期注入提示词；关闭后角色不知道今天几号，适合不限定现实时间的剧本。</p>`;
  wrap.querySelector('#t-show').addEventListener('change', e => { kvSet('fhShowTime', e.target.checked); toast(e.target.checked ? '已开启时间显示' : '已隐藏时间'); });
  wrap.querySelector('#t-sense').addEventListener('change', e => { kvSet('fhSenseDate', e.target.checked); toast(e.target.checked ? '角色将感知日期' : '角色不再感知日期'); });
  return wrap;
}

// ---------- 图片识别（聊天相关）----------
export function visionPanel() {
  const wrap = el('div', { class: 'fh-card-static' });
  const on = kvGet('fhVision', true);
  wrap.innerHTML = `
    <div class="fh-row"><span class="fh-row__ico">${icon('camera')}</span>
      <div class="fh-row__txt"><b>图片理解能力</b><span>发送图片时一并交给模型识别</span></div>
      <input class="switch" type="checkbox" id="v-on" ${on ? 'checked' : ''}/></div>
    <label class="fh-sec" style="display:block"><h4>识图提示词</h4>
      <input class="fh-input" id="v-prompt" placeholder="例如：描述这张图片的内容" value="${escapeHtml(kvGet('fhVisionPrompt', '请描述这张图片的内容，并结合我们的对话给出回应。'))}"/></label>
    <p class="fh-hint">开启后，通过聊天「+」发送的图片会以 base64 数据 URL 附带在消息里；是否真正支持识图取决于模型是否具备视觉能力。</p>`;
  wrap.querySelector('#v-on').addEventListener('change', e => { kvSet('fhVision', e.target.checked); toast(e.target.checked ? '图片识别已开启' : '图片识别已关闭'); });
  wrap.querySelector('#v-prompt').addEventListener('change', e => { kvSet('fhVisionPrompt', e.target.value.trim()); toast('提示词已保存'); });
  return wrap;
}

// ---------- 表情包（聊天相关）----------
export function stickerPanel() {
  const wrap = el('div', {});
  const custom = kvGet('fhStickers', []);
  const sec = el('div', { class: 'fh-sec' });
  sec.innerHTML = `<h4>表情与释义 <span class="fh-badge">点按复制</span></h4><p>点一个表情即可复制，可自定义表情与释义。</p>`;
  const grid = el('div', { class: 'fh-sticker-grid' });
  [...custom, ...EMOJI_PRESETS].forEach(s => {
    const b = el('button', { class: 'fh-sticker', title: s.d });
    b.innerHTML = `<span class="fh-sticker__emo">${escapeHtml(s.e)}</span><span class="fh-sticker__def">${escapeHtml(s.d || '')}</span>`;
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(s.e); toast('已复制 ' + s.e); }
      catch (_) { toast(s.e + ' · ' + (s.d || '')); }
    });
    grid.append(b);
  });
  const add = el('button', { class: 'fh-sticker fh-sticker-add' });
  add.innerHTML = `<span class="fh-sticker__emo">＋</span><span class="fh-sticker__def">自定义</span>`;
  add.addEventListener('click', () => {
    const pane = el('div', { class: 'fh-card-static' });
    pane.innerHTML = `<input class="fh-input" id="se" placeholder="表情符号，如 🦊" style="margin-bottom:10px"/>
      <input class="fh-input" id="sd" placeholder="释义，如 小狐狸" style="margin-bottom:10px"/>
      <button class="fh-btn" id="ssave" style="width:100%">保存表情</button>`;
    add.before(pane);
    pane.querySelector('#ssave').addEventListener('click', () => {
      const e = pane.querySelector('#se').value.trim();
      const d = pane.querySelector('#sd').value.trim();
      if (!e) { toast('请填表情符号'); return; }
      const all = kvGet('fhStickers', []);
      all.unshift({ e, d });
      kvSet('fhStickers', all);
      toast('已保存');
      wrap.replaceWith(stickerPanel());
    });
  });
  grid.append(add);
  wrap.append(sec, grid);
  return wrap;
}

// ---------- 群聊（聊天相关）----------
export function groupPanel(ctx) {
  const wrap = el('div', {});
  const groups = kvGet('fhGroups', []);
  const box = el('div', { class: 'fh-sec' });
  box.innerHTML = `<h4>创建群组</h4><p>设置群名与世界观，让角色们在同一个群里互动。</p>`;
  const form = el('div', { class: 'fh-card-static' });
  form.innerHTML = `
    <input class="fh-input" id="g-name" placeholder="群名，例如：深夜聊天室" style="margin-bottom:10px" />
    <input class="fh-input" id="g-world" placeholder="群世界观 / 设定（可选）" style="margin-bottom:10px" />
    <input class="fh-input" id="g-members" placeholder="@成员，用逗号分隔（可选）" style="margin-bottom:12px" />
    <button class="fh-btn" id="g-add" style="width:100%">创建群组</button>`;
  box.append(form);
  const listBox = el('div', { class: 'fh-sec' });
  listBox.innerHTML = `<h4>我的群组 <span class="fh-badge">${groups.length}</span></h4>`;
  groups.forEach((g, idx) => {
    const row = el('div', { class: 'fh-card-static' });
    row.innerHTML = `<div class="fh-row"><span class="fh-row__ico">${icon('chat')}</span>
      <div class="fh-row__txt"><b>${escapeHtml(g.name || '未命名群')}</b><span>${escapeHtml((g.world || '暂无群设定').slice(0, 30))} · ${(g.members || []).length} 位成员</span></div></div>`;
    const del = el('button', { class: 'fh-btn fh-btn--ghost', text: '删除' });
    del.addEventListener('click', async () => {
      const ok = await ctx.confirm('删除群组？', `「${g.name}」将被移除。`, { okText: '删除', danger: true });
      if (ok) { const all = kvGet('fhGroups', []); all.splice(idx, 1); kvSet('fhGroups', all); toast('已删除'); wrap.replaceWith(groupPanel(ctx)); }
    });
    row.append(del);
    listBox.append(row);
  });
  if (!groups.length) listBox.append(el('p', { class: 'fh-hint', text: '还没有群组，先在上面创建一个吧。' }));
  form.querySelector('#g-add').addEventListener('click', () => {
    const name = form.querySelector('#g-name').value.trim();
    if (!name) { toast('请填写群名'); return; }
    const world = form.querySelector('#g-world').value.trim();
    const members = form.querySelector('#g-members').value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
    const all = kvGet('fhGroups', []);
    all.unshift({ id: store.uid(), name, world, members, createdAt: Date.now() });
    kvSet('fhGroups', all);
    toast('群组已创建');
    wrap.replaceWith(groupPanel(ctx));
  });
  const eng = el('div', { class: 'fh-sec' });
  eng.innerHTML = `<h4>对话流调度 <span class="fh-badge">引擎</span></h4><p>@成员优先发言，其余按成员轮转；导演提示规定谁发言、不发言的不出。</p>`;
  const engCard = el('div', { class: 'fh-card-static' });
  engCard.innerHTML = `<div class="fh-row"><span class="fh-row__ico">${icon('sparkle')}</span>
      <div class="fh-row__txt"><b>试跑一轮（不发请求）</b><span>选群组、填一句带 @ 的话，看本轮发言与导演提示</span></div></div>
    <select class="fh-input" data-ge-sel style="margin:8px 0">${groups.map(g => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join('') || '<option value="">（先创建群组）</option>'}</select>
    <input class="fh-input" data-ge-text placeholder="例：@林澈 你怎么看" style="margin-bottom:10px" />
    <button class="fh-btn" data-ge-run style="width:100%">试跑一轮</button>
    <pre class="fh-code" data-ge-out style="display:none;white-space:pre-wrap;font-size:11px;line-height:1.55;margin:10px 0 0;color:#555"></pre>`;
  engCard.querySelector('[data-ge-run]').addEventListener('click', () => {
    const gid = engCard.querySelector('[data-ge-sel]').value;
    const txt = engCard.querySelector('[data-ge-text]').value;
    const r = window.pbGroup?.previewTurn?.(gid, { userText: txt });
    const out = engCard.querySelector('[data-ge-out]');
    out.style.display = 'block';
    out.textContent = r ? `本轮发言：${r.speakers.join('、') || '（空）'}｜识别 @：${r.mentioned.join('、') || '（无）'}\n\n${r.prompt}` : '先创建一个群组';
    if (r) toast('已排程一轮');
  });
  eng.append(engCard);
  wrap.append(box, listBox, eng);
  return wrap;
}

// ---------- 模型列表（总设置）----------
export function modelPanel(ctx) {
  const wrap = el('div', { class: 'fh-card-static' });
  const status = el('div', { class: 'fh-hint', text: '从当前 API 地址拉取可用模型（OpenAI 兼容 /v1/models）。' });
  const list = el('div', {});
  const btn = el('button', { class: 'fh-btn', text: '拉取模型列表' });
  btn.style.width = '100%';
  btn.addEventListener('click', async () => {
    const cfg = await getConfig();
    if (!cfg.baseUrl) { toast('请先到「模型接口」填写 Base URL'); return; }
    btn.disabled = true; btn.textContent = '拉取中…'; status.textContent = '正在请求…';
    try {
      const url = cfg.baseUrl.replace(/\/+$/, '') + '/models';
      const res = await fetch(url, { headers: { Authorization: 'Bearer ' + (cfg.apiKey || '') } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const models = (data.data || []).map(m => m.id).filter(Boolean).sort();
      if (!models.length) throw new Error('返回列表为空');
      kvSet('fhModels', models);
      status.textContent = `共 ${models.length} 个模型 · 点选设为当前模型`;
      list.innerHTML = '';
      models.forEach(id => {
        const row = el('div', { class: 'fh-model' + (id === cfg.model ? ' on' : '') });
        row.innerHTML = `<div><b>${escapeHtml(id)}</b><small>${id === cfg.model ? '当前使用' : '点击使用'}</small></div><i></i>`;
        row.addEventListener('click', async () => {
          await setConfig({ model: id });
          kvSet('fhSelectedModel', id);
          ctx.emit?.('config-changed');
          toast('已设为当前模型：' + id);
          list.querySelectorAll('.fh-model').forEach(x => x.classList.toggle('on', x === row));
        });
        list.append(row);
      });
      toast('拉取成功');
    } catch (e) {
      status.textContent = '拉取失败：' + (e.message || e) + '（检查地址与 Key）';
      toast('拉取失败', 3000);
    } finally { btn.disabled = false; btn.textContent = '重新拉取'; }
  });
  wrap.append(status, btn, el('div', { style: { height: '12px' } }), list);
  return wrap;
}

// ---------- 桌面快捷方式（总设置）----------
export function shortcutPanel() {
  const wrap = el('div', { class: 'fh-card-static' });
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  wrap.innerHTML = `
    <div class="fh-sec"><h4>把对话添加到手机桌面</h4>
      <p>${standalone ? '✓ 当前已在独立窗口（PWA）中运行。' : '像 App 一样，从桌面一键打开小手机。'}</p></div>
    <div class="fh-row"><span class="fh-row__ico">${icon('phone')}</span><div class="fh-row__txt"><b>iPhone / iPad（Safari）</b><span>点底部「分享」→「添加到主屏幕」→「添加」</span></div></div>
    <div class="fh-row"><span class="fh-row__ico">${icon('settings')}</span><div class="fh-row__txt"><b>安卓（Chrome）</b><span>点右上角「⋮」→「添加到主屏幕」→「安装」</span></div></div>
    <p class="fh-hint">添加后从桌面图标打开，即可全屏使用、不显示浏览器地址栏。</p>`;
  const btn = el('button', { class: 'fh-btn', text: '安装 / 添加到主屏幕' });
  btn.style.width = '100%';
  btn.addEventListener('click', async () => {
    if (window.__fhInstallPrompt) {
      window.__fhInstallPrompt.prompt();
      const { outcome } = await window.__fhInstallPrompt.userChoice;
      toast(outcome === 'accepted' ? '已添加' : '已取消');
      window.__fhInstallPrompt = null;
    } else toast(standalone ? '已经在桌面模式中' : '请使用浏览器菜单中的「添加到主屏幕」');
  });
  wrap.append(btn);
  return wrap;
}

// ---------- 功能教程（总设置）----------
export function tutorialPanel() {
  const wrap = el('div', { class: 'fh-card-static' });
  wrap.innerHTML = `
    <div class="fh-sec"><h4>① 开始一段聊天</h4><p>打开「消息」→ 从角色库挑选角色，即可开始对话。角色会按你设定的人设、口吻回复。</p></div>
    <div class="fh-sec"><h4>② 输入框「+」能做什么</h4><p>发送图片、转账、表情包、更换聊天背景；长按一条消息可引用、收藏、删除、重新回复。</p></div>
    <div class="fh-sec"><h4>③ 三点菜单 · 聊天设置</h4><p>字号、气泡样式、壁纸、上下文条数、AI 回复节奏、主动发信息、角色状态，都在这里即改即存。</p></div>
    <div class="fh-sec"><h4>④ 让角色更像</h4><p>「人设卡」编辑角色头像与人设；「世界书」写世界观与开场白；「记忆」让角色记住关键信息。</p></div>
    <div class="fh-sec"><h4>⑤ 设置里配好 API</h4><p>「设置 → 模型接口」填 Base URL、Key、模型，点「测试连接」确认可用；「模型列表」可一键拉取模型。</p></div>
    <p class="fh-hint">所有数据只保存在本机浏览器，不会上传。记得在「数据管理」里定期备份。</p>`;
  return wrap;
}

// ---------- API 教程（总设置）----------
export function apiTutorialPanel(ctx) {
  const wrap = el('div', { class: 'fh-card-static' });
  wrap.innerHTML = `
    <div class="fh-sec"><h4>快速获取 API（图文步骤）</h4>
      <p>1. 选择一家兼容 OpenAI 格式的服务商，注册并登录。</p>
      <p>2. 在控制台创建 API Key，复制保存好（通常只显示一次）。</p>
      <p>3. 记下接口地址 Base URL，例如 <b>https://api.openai.com/v1</b>。</p>
      <p>4. 选一个模型名，例如 <b>gpt-4o-mini</b>。</p>
      <p>5. 回到「设置 → 模型接口」填入，点「测试连接」看到回复即成功。</p></div>
    <div class="fh-sec"><h4>常用服务商预设</h4>
      <p>「模型接口」页底部有一键预设按钮，点一下自动填好地址与模型，只剩 Key 需要你填。</p></div>
    <p class="fh-hint">本页为图文教程，不含外部视频资源；按步骤操作即可完成配置。</p>`;
  const btn = el('button', { class: 'fh-btn', text: '去填写 API 配置' });
  btn.style.width = '100%';
  btn.addEventListener('click', () => ctx.openApp('settings') && toast('已在设置里，请打开「模型接口」'));
  wrap.append(btn);
  return wrap;
}

// ---------- 新手引导（总设置）----------
export function guideFlow(force) {
  const phone = document.getElementById('phone');
  if (!phone) { toast('引导不可用'); return; }
  let old = phone.querySelector('.fh-guide');
  if (old) old.remove();
  const steps = [
    { t: '欢迎来到小手机', d: '这是一台装在浏览器里的手机。接下来几步，带你认识它的核心玩法。' },
    { t: '桌面与 Dock', d: '中间是应用网格，底部 Dock 常驻常用 App。长按图标可拖动排序。' },
    { t: '聊天是核心', d: '打开「消息」，挑一个角色开始对话；输入框「+」里有图片、转账等玩法。' },
    { t: '调成你喜欢的样子', d: '「设置」里改外观、配 API、音效与各种功能；找回功能不用再来功能一览页。' },
  ];
  let i = 0;
  const mask = el('div', { class: 'fh-guide' });
  const card = el('div', { class: 'fh-guide__card' });
  mask.append(card);
  const paint = () => {
    const s = steps[i];
    card.innerHTML = `
      <div class="fh-guide__step">新手引导 · ${i + 1} / ${steps.length}</div>
      <h3>${s.t}</h3><p>${s.d}</p>
      <div class="fh-guide__dots">${steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="fh-guide__acts">
        <button class="fh-btn fh-btn--ghost" id="gd-skip">跳过</button>
        <button class="fh-btn" id="gd-next">${i === steps.length - 1 ? '开始体验' : '下一步'}</button>
      </div>`;
    card.querySelector('#gd-skip').addEventListener('click', close);
    card.querySelector('#gd-next').addEventListener('click', () => { if (i === steps.length - 1) close(); else { i++; paint(); } });
  };
  const close = () => { mask.classList.remove('show'); setTimeout(() => mask.remove(), 320); kvSet('fhGuideSeen', true); };
  phone.append(mask);
  requestAnimationFrame(() => mask.classList.add('show'));
  paint();
}
window.fhGuideStart = guideFlow;

export function guidePanel() {
  const wrap = el('div', { class: 'fh-card-static' });
  wrap.innerHTML = `
    <div class="fh-sec"><h4>逐步认识小手机</h4><p>用四步遮罩，带你认识桌面、Dock、聊天与设置的核心玩法。</p></div>
    <p class="fh-hint">引导会以浮层形式覆盖当前界面，点「跳过」或走完四步即可结束。</p>`;
  const btn = el('button', { class: 'fh-btn', text: '开始新手引导' });
  btn.style.width = '100%';
  btn.addEventListener('click', () => guideFlow(true));
  wrap.append(btn);
  return wrap;
}

// ---------- 音效（总设置）----------
export function soundPanel() { return sound.panel(); }

// 注册安装事件（桌面快捷方式使用），只挂一次
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__fhInstallPrompt = e; });
