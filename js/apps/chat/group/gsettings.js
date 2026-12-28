// 群聊设置：头部（编辑群资料）/ 设定 / 美化 / 会话；成员管理与角色名片
import * as store from '../../../store.js?v=20261228123621';
import {
  ME, loadGroup, saveGroup, deleteGroup, personasAll, memberOf, roleOf, ROLE_LABEL, groupMessages, resolveMask,
  presenceOf, scheduleEditorHtml, wireScheduleEditor, readScheduleEditor, stickerGroups,
} from './gdata.js?v=20261228123621';
import { buildContext, estimateTokens, summarize, DEFAULT_SUMMARY_PROMPT, presenceMap } from './gengine.js?v=20261228123621';
import { esc, avatar, groupAvatar, IC, pickFile, compressToBlob } from './gview.js?v=20261228123621';

const LANGS = [['zh', '中文'], ['en', 'English'], ['ja', '日本語'], ['ko', '한국어'], ['fr', 'Français'], ['es', 'Español'], ['de', 'Deutsch']];
const BUBBLES = [['mono', '黑白'], ['soft', '浅灰'], ['ink', '全黑'], ['paper', '纸感'], ['line', '描边']];
const PENDANTS = [['none', '无'], ['ring', '细圈'], ['dot', '在线点'], ['crown', '小皇冠']];
const TS = [['outside', '气泡外'], ['avatar', '头像下'], ['hidden', '隐藏']];

export function createGroupSettings(D) {
  const sw = (on) => `<span class="ui-toggle" ${on ? 'data-checked' : ''}><i class="ui-toggle-knob"></i></span>`;
  const row = (k, label, { desc = '', right = '', type = 'nav', danger = false } = {}) => `<button class="menu-item" data-gs="${type}" data-k="${k}">
    <div class="menu-label-group"><span class="menu-label ${danger ? 'menu-label-danger' : ''}">${esc(label)}</span>${desc ? `<span class="menu-desc">${esc(desc)}</span>` : ''}</div>
    <div class="menu-right">${type === 'sw' ? sw(right) : (right ? `<span class="menu-desc">${esc(right)}</span>` : '<span class="menu-desc">›</span>')}</div></button>`;
  const section = (en, zh, items) => `<section class="chat-settings-section"><h2><em>${en}</em><span>${zh}</span></h2><div class="menu-group">${items.join('')}</div></section>`;

  async function open(gid) {
    const g = await loadGroup(gid); if (!g) return;
    const ps = await personasAll();
    const S = g.settings, Bt = S.beauty;
    const ms = g.memberIds.map(id => memberOf(g, ps, id));
    const mask = g.includeMe ? await resolveMask(g) : null;
    const books = ((await store.getAll('worldbooks')) || []).filter(b => S.worldbookIds.includes(b.id));
    const pg = D.page('群聊设置', 'GROUP SETTINGS');
    const body = pg.body;
    body.classList.add('more-body', 'has-chat-settings', 'gc-settings');
    const strip = [...(g.includeMe ? [{ name: mask?.name || '我', avatar: mask?.avatar || '' }] : []), ...ms].slice(0, 9);
    body.innerHTML = `
      <button class="gc-ghead" data-gs="edit">${groupAvatar(g, ms, 64)}<div><b>${esc(g.name)}</b><small>${esc([g.type, `${g.memberIds.length + (g.includeMe ? 1 : 0)} 人`, g.includeMe ? '' : '仅角色·围观'].filter(Boolean).join(' · '))}</small>
        ${g.intro ? `<p>${esc(g.intro.slice(0, 60))}</p>` : ''}</div><span class="gc-ghead__go">编辑群资料 ›</span></button>
      <div class="chat-info-menu">
      ${section('SETTING', '设定', [
        `<div class="menu-item gc-mstrip" data-gs="nav" data-k="members"><div class="gc-mstrip__l">${strip.map(m => `<span>${avatar(m, 38)}<small>${esc(m.name)}</small></span>`).join('')}
          <span><button class="gc-mbtn" data-gs="nav" data-k="add" aria-label="添加成员">${IC.plus}</button><small>添加</small></span>
          <span><button class="gc-mbtn" data-gs="nav" data-k="members" aria-label="移除成员">−</button><small>移除</small></span></div></div>`,
        row('members', '成员管理', { desc: '在线状态 · 名片 · 头衔 · 管理员 · 群主 · 禁言' }),
        row('worldbook', '关联世界书', { right: books.length ? books.map(b => b.name).join('、').slice(0, 14) : '未绑定' }),
        row('history', '记忆注入', { right: S.historyN + ' 条', desc: '送进模型的最近聊天条数（1-200）' }),
        row('summary', '对话总结', { right: S.summary.auto ? (S.summary.mode === 'day' ? `每 ${S.summary.days} 天` : `每 ${S.summary.every} 条`) : '手动', desc: `已有 ${g.summaries.length} 段` }),
        row('memsync', '记忆同步管理', { desc: '成员记忆注入群聊 · 群聊记忆同步给角色' }),
        g.includeMe ? row('mask', '我的身份（面具）', { right: mask?.name || '默认' }) : '',
        row('followState', '跟随状态与作息', { type: 'sw', right: S.followState, desc: '按每个角色的作息决定谁在线' }),
        row('autoReply', '发完自动接话', { type: 'sw', right: S.autoReply !== false, desc: '关掉后你发了大家不一定回；输入框空着点发送才让大家说话' }),
        row('offline', '线下模式', { type: 'sw', right: !!S.offline, desc: '大家面对面：角色写（动作、神态）再说话' }),
        row('allowDM', '允许角色私聊', { type: 'sw', right: S.allowDM, desc: '角色可能私信你，群里其他人不知道' }),
        row('timeAware', '时间感知', { type: 'sw', right: S.timeAware }),
        row('sticker', '表情包绑定', { right: S.stickerGroup || '全部' }),
        row('translate', '自动翻译', { right: S.translate.on ? (LANGS.find(l => l[0] === S.translate.lang)?.[1] || '') + ' · ' + (S.translate.display === 'outside' ? '气泡外' : '气泡内') : '关闭' }),
        row('tokens', '上下文 Token 预估'),
        row('search', '群聊消息历史搜索'),
      ])}
      ${section('LOOK & FEEL', '美化', [
        row('bg', '聊天背景', { right: Bt.bgMedia ? '已设置' : '默认' }),
        row('font', '字体大小', { right: Bt.fontSize + 'px' }),
        row('bubble', '气泡样式', { right: (BUBBLES.find(b => b[0] === Bt.bubble) || [])[1] || '', desc: '预设配色，支持自定义 CSS' }),
        row('avatar', '头像设置', { right: `${Bt.avatarShape === 'square' ? '方形' : '圆形'} · ${Bt.avatarSize}px` }),
        row('ts', '时间戳样式', { right: (TS.find(t => t[0] === Bt.ts) || [])[1] || '' }),
      ])}
      ${section('SESSION', '会话', [
        row('pinned', '置顶群聊', { type: 'sw', right: S.pinned }),
        row('clear', '清空聊天记录', { desc: '全部消息 / 仅媒体缓存' }),
        row('dissolve', '解散群聊', { type: 'danger', danger: true }),
      ])}
      </div>
      <div class="mono-foot">THIS GROUP LIVES ONLY ON THIS DEVICE<br>这个群只存在这台小手机</div>`;
    body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-gs]'); if (!b) return;
      e.stopPropagation();
      const a = b.dataset.gs, k = b.dataset.k;
      if (a === 'edit') { D.openEdit(g, () => { pg.close(); open(gid); D.reloadRoom(); }); return; }
      if (a === 'sw') {
        const t = b.querySelector('.ui-toggle'); const on = !t.hasAttribute('data-checked'); t.toggleAttribute('data-checked', on);
        const fresh = await loadGroup(gid); fresh.settings[k] = on; await saveGroup(fresh); D.reloadRoom(); return;
      }
      if (a === 'danger' && k === 'dissolve') {
        if (!await D.confirm(`解散「${g.name}」？`, '群聊记录会一起删除，无法恢复', { okText: '解散', danger: true })) return;
        await deleteGroup(gid); D.closeAllPages(); D.closeRoom(); D.toast('已解散'); return;
      }
      if (a === 'nav') await nav(gid, k, () => { pg.close(); open(gid); });
    });
  }

  async function patchSettings(gid, fn) { const g = await loadGroup(gid); fn(g.settings, g); await saveGroup(g); D.reloadRoom(); return g; }

  async function nav(gid, k, reopen) {
    const g = await loadGroup(gid); const S = g.settings;
    if (k === 'members') return openMembers(gid, reopen);
    if (k === 'add') return openAdd(gid, reopen);
    if (k === 'worldbook') {
      const books = (await store.getAll('worldbooks')) || [];
      const pg = D.page('关联世界书');
      pg.body.innerHTML = `<section class="gc-form"><p class="gc-hint">选中的世界书会作为群聊背景一起发给模型。</p>
        ${books.length ? books.map(b => `<label class="gc-check"><input type="checkbox" value="${esc(b.id)}" ${S.worldbookIds.includes(b.id) ? 'checked' : ''}><span><b>${esc(b.name || '未命名')}</b><small>${(b.entries || []).length} 条${b.enabled === false ? ' · 已停用' : ''}</small></span></label>`).join('') : '<p class="gc-hint">还没有世界书。</p>'}
        <button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => {
        const ids = [...pg.body.querySelectorAll('input:checked')].map(i => i.value);
        await patchSettings(gid, s => { s.worldbookIds = ids; }); pg.close(); reopen();
      });
      return;
    }
    if (k === 'history') {
      const pg = D.page('记忆注入');
      pg.body.innerHTML = `<section class="gc-form"><p class="gc-hint">每轮把最近多少条群消息送进模型。越多越连贯，也越费 Token。</p>
        <div class="gc-range"><input type="range" min="1" max="200" value="${S.historyN}" data-r><b data-v>${S.historyN}</b> 条</div>
        <button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      const r = pg.body.querySelector('[data-r]'); r.addEventListener('input', () => { pg.body.querySelector('[data-v]').textContent = r.value; });
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => { await patchSettings(gid, s => { s.historyN = Number(r.value); }); pg.close(); reopen(); });
      return;
    }
    if (k === 'summary') return openSummary(gid, reopen);
    if (k === 'memsync') {
      const pg = D.page('记忆同步管理');
      pg.body.innerHTML = `<section class="gc-form">
        <label class="gc-check"><input type="checkbox" data-a ${S.memSync.inject ? 'checked' : ''}><span><b>成员记忆注入</b><small>把每个成员自己的核心记忆、摘要带进群聊，TA 在群里也记得和你的事</small></span></label>
        <label class="gc-check"><input type="checkbox" data-b ${S.memSync.syncToRole ? 'checked' : ''}><span><b>群聊记忆同步给角色</b><small>每次群聊总结后，给每个成员记一条场景记忆，私聊时 TA 也知道群里发生过什么</small></span></label>
        <button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => {
        await patchSettings(gid, s => { s.memSync = { inject: pg.body.querySelector('[data-a]').checked, syncToRole: pg.body.querySelector('[data-b]').checked }; }); pg.close(); reopen();
      });
      return;
    }
    if (k === 'mask') {
      const masks = (await store.getAll('masks')) || [];
      const cur = (await resolveMask(g)).id;
      const pg = D.page('我的身份');
      pg.body.innerHTML = `<section class="gc-form"><p class="gc-hint">只改你在这个群里展示的身份，不影响私聊。</p>
        <div class="gc-pick">${masks.map(m => `<button class="gc-pick__i ${m.id === cur ? 'on' : ''}" data-m="${esc(m.id)}">${avatar(m, 44)}<span>${esc(m.name || '未命名')}</span><i class="gc-check"></i></button>`).join('') || '<p class="gc-hint">还没有面具。</p>'}</div></section>`;
      pg.body.addEventListener('click', async (e) => { const b = e.target.closest('[data-m]'); if (!b) return; await patchSettings(gid, s => { s.maskId = b.dataset.m; }); pg.close(); reopen(); });
      return;
    }
    if (k === 'sticker') {
      const gs = stickerGroups();
      const pg = D.page('表情包绑定');
      pg.body.innerHTML = `<section class="gc-form"><p class="gc-hint">绑定后，群里的角色只用这一组表情包。</p>
        <div class="gc-chips">${['', ...gs].map(x => `<button class="gc-chip ${S.stickerGroup === x ? 'on' : ''}" data-s="${esc(x)}">${esc(x || '全部')}</button>`).join('')}</div></section>`;
      pg.body.addEventListener('click', async (e) => { const b = e.target.closest('[data-s]'); if (!b) return; await patchSettings(gid, s => { s.stickerGroup = b.dataset.s; }); pg.close(); reopen(); });
      return;
    }
    if (k === 'translate') {
      const T = S.translate;
      const pg = D.page('自动翻译');
      pg.body.innerHTML = `<section class="gc-form">
        <label class="gc-check"><input type="checkbox" data-on ${T.on ? 'checked' : ''}><span><b>开启自动翻译</b><small>角色的消息自动翻成下面的语言</small></span></label>
        <div class="gc-field"><span>翻成</span><div class="gc-chips" data-lang>${LANGS.map(([c, n]) => `<button class="gc-chip ${T.lang === c ? 'on' : ''}" data-v="${c}">${n}</button>`).join('')}</div></div>
        <div class="gc-field"><span>显示位置</span><div class="gc-chips" data-disp><button class="gc-chip ${T.display !== 'outside' ? 'on' : ''}" data-v="inside">气泡内</button><button class="gc-chip ${T.display === 'outside' ? 'on' : ''}" data-v="outside">气泡外</button></div></div>
        <button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      chipGroup(pg.body, '[data-lang]'); chipGroup(pg.body, '[data-disp]');
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => {
        await patchSettings(gid, s => { s.translate = { on: pg.body.querySelector('[data-on]').checked, lang: pick(pg.body, '[data-lang]') || 'zh', display: pick(pg.body, '[data-disp]') || 'inside' }; });
        pg.close(); reopen();
      });
      return;
    }
    if (k === 'tokens') {
      const ctx = await buildContext(g, { mode: 'reply' });
      const sysT = estimateTokens(ctx.system), histT = estimateTokens(ctx.user);
      const pg = D.page('上下文 Token 预估');
      pg.body.innerHTML = `<section class="gc-form"><div class="gc-stat"><b>${(sysT + histT).toLocaleString()}</b><small>每轮大约消耗的输入 Token（估算）</small></div>
        <div class="gc-kv"><span>人设 / 世界书 / 规则</span><b>${sysT.toLocaleString()}</b></div>
        <div class="gc-kv"><span>聊天记录（最近 ${S.historyN} 条）</span><b>${histT.toLocaleString()}</b></div>
        <div class="gc-kv"><span>成员</span><b>${g.memberIds.length}</b></div>
        <p class="gc-hint">中文按约 1.1 Token/字、英文按约 3.6 字符/Token 估算，实际以模型计费为准。少注入几条记录、少绑世界书能省不少。</p></section>`;
      return;
    }
    if (k === 'search') {
      const all = (await groupMessages(gid)).filter(m => m.content || m.extra?.desc || m.extra?.title);
      const pg = D.page('历史搜索');
      pg.body.innerHTML = `<section class="gc-form"><label class="gc-search">${IC.search}<input data-q placeholder="搜群里说过的话"></label><div class="gc-hits" data-hits></div></section>`;
      const q = pg.body.querySelector('[data-q]'); setTimeout(() => q.focus(), 60);
      q.addEventListener('input', () => {
        const v = q.value.trim(); const box = pg.body.querySelector('[data-hits]');
        if (!v) { box.innerHTML = ''; return; }
        const hits = all.filter(m => [m.content, m.extra?.desc, m.extra?.title, m.speaker].join(' ').includes(v)).slice(-50).reverse();
        box.innerHTML = hits.map(m => `<button class="gc-hit" data-mid="${esc(m.id)}"><b>${esc(m.speaker || '系统')}</b><span>${esc(String(m.content || m.extra?.desc || m.extra?.title || '')).replaceAll(esc(v), `<mark>${esc(v)}</mark>`)}</span><small>${new Date(m.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</small></button>`).join('') || '<p class="gc-hint">没找到</p>';
      });
      pg.body.addEventListener('click', (e) => { const h = e.target.closest('[data-mid]'); if (!h) return; D.closeAllPages(); D.locate(h.dataset.mid); });
      return;
    }
    if (k === 'bg') {
      const pg = D.page('聊天背景');
      pg.body.innerHTML = `<section class="gc-form"><button class="gc-btn gc-btn--primary" data-up>选一张图片</button>${S.beauty.bgMedia ? '<button class="gc-btn" data-rm>恢复默认</button>' : ''}</section>`;
      pg.body.querySelector('[data-up]').addEventListener('click', async () => {
        const f = await pickFile(); if (!f) return;
        const blob = await compressToBlob(f, 1600, 0.85);
        const id = await store.saveMedia(blob, 'group-bg', blob.type || 'image/jpeg');
        await patchSettings(gid, s => { s.beauty.bgMedia = id; }); pg.close(); reopen();
      });
      pg.body.querySelector('[data-rm]')?.addEventListener('click', async () => { await patchSettings(gid, s => { s.beauty.bgMedia = ''; }); pg.close(); reopen(); });
      return;
    }
    if (k === 'font') {
      const pg = D.page('字体大小');
      pg.body.innerHTML = `<section class="gc-form"><div class="gc-range"><input type="range" min="12" max="22" value="${S.beauty.fontSize}" data-r><b data-v>${S.beauty.fontSize}</b>px</div>
        <div class="gc-preview" data-pv style="font-size:${S.beauty.fontSize}px">今天晚上谁有空？</div><button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      const r = pg.body.querySelector('[data-r]'); r.addEventListener('input', () => { pg.body.querySelector('[data-v]').textContent = r.value; pg.body.querySelector('[data-pv]').style.fontSize = r.value + 'px'; });
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => { await patchSettings(gid, s => { s.beauty.fontSize = Number(r.value); }); pg.close(); reopen(); });
      return;
    }
    if (k === 'bubble') {
      const pg = D.page('气泡样式');
      pg.body.innerHTML = `<section class="gc-form"><div class="gc-bubbles" data-b>${BUBBLES.map(([v, n]) => `<button class="${S.beauty.bubble === v ? 'on' : ''}" data-v="${v}" data-bubble="${v}"><i class="o"></i><i class="s"></i><span>${n}</span></button>`).join('')}</div>
        <label class="gc-field"><span>自定义 CSS <small>只作用于这个群的聊天页，选择器用 .gc-room 开头</small></span><textarea data-css rows="6" placeholder=".gc-room .gc-msg.self .gc-bubble { background:#222; }">${esc(S.beauty.css || '')}</textarea></label>
        <button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      chipGroup(pg.body, '[data-b]');
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => { await patchSettings(gid, s => { s.beauty.bubble = pick(pg.body, '[data-b]') || 'mono'; s.beauty.css = pg.body.querySelector('[data-css]').value; }); pg.close(); reopen(); });
      return;
    }
    if (k === 'avatar') {
      const Bt = S.beauty;
      const pg = D.page('头像设置');
      pg.body.innerHTML = `<section class="gc-form">
        <div class="gc-field"><span>形状</span><div class="gc-chips" data-shape><button class="gc-chip ${Bt.avatarShape !== 'square' ? 'on' : ''}" data-v="circle">圆形</button><button class="gc-chip ${Bt.avatarShape === 'square' ? 'on' : ''}" data-v="square">方形</button></div></div>
        <div class="gc-field"><span>大小</span><div class="gc-range"><input type="range" min="26" max="52" value="${Bt.avatarSize}" data-r><b data-v>${Bt.avatarSize}</b>px</div></div>
        <div class="gc-field"><span>头像挂件</span><div class="gc-chips" data-pend>${PENDANTS.map(([v, n]) => `<button class="gc-chip ${Bt.pendant === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div></div>
        <button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
      chipGroup(pg.body, '[data-shape]'); chipGroup(pg.body, '[data-pend]');
      const r = pg.body.querySelector('[data-r]'); r.addEventListener('input', () => { pg.body.querySelector('[data-v]').textContent = r.value; });
      pg.body.querySelector('[data-ok]').addEventListener('click', async () => {
        await patchSettings(gid, s => { s.beauty.avatarShape = pick(pg.body, '[data-shape]') || 'circle'; s.beauty.avatarSize = Number(r.value); s.beauty.pendant = pick(pg.body, '[data-pend]') || 'none'; });
        pg.close(); reopen();
      });
      return;
    }
    if (k === 'ts') {
      const pg = D.page('时间戳样式');
      pg.body.innerHTML = `<section class="gc-form"><div class="gc-chips" data-t>${TS.map(([v, n]) => `<button class="gc-chip ${S.beauty.ts === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div></section>`;
      pg.body.addEventListener('click', async (e) => { const b = e.target.closest('[data-v]'); if (!b) return; await patchSettings(gid, s => { s.beauty.ts = b.dataset.v; }); pg.close(); reopen(); });
      return;
    }
    if (k === 'clear') {
      const pg = D.page('清空聊天记录');
      pg.body.innerHTML = `<section class="gc-form"><button class="gc-btn" data-media>仅清理媒体缓存消息</button><p class="gc-hint">删掉图片消息和它们占用的存储，文字记录保留。</p>
        <button class="gc-btn gc-btn--danger" data-all>清空全部群聊消息</button><p class="gc-hint">总结和设置保留。</p></section>`;
      pg.body.querySelector('[data-media]').addEventListener('click', async () => {
        const rows = (await groupMessages(gid)).filter(m => m.extra?.mediaId);
        for (const m of rows) { try { await store.del('media', m.extra.mediaId); } catch (_) {} await store.del('groupMessages', m.id); }
        D.toast(`已清理 ${rows.length} 条`); D.reloadRoom();
      });
      pg.body.querySelector('[data-all]').addEventListener('click', async () => {
        if (!await D.confirm('清空全部群聊消息？', '无法恢复', { okText: '清空', danger: true })) return;
        const rows = await groupMessages(gid);
        for (const m of rows) { if (m.extra?.mediaId) { try { await store.del('media', m.extra.mediaId); } catch (_) {} } await store.del('groupMessages', m.id); }
        const fresh = await loadGroup(gid); fresh.lastPreview = null; fresh.settings.summary.lastCount = 0; await saveGroup(fresh);
        D.toast('已清空'); pg.close(); D.reloadRoom();
      });
      return;
    }
  }
  const chipGroup = (root, sel) => root.querySelector(sel)?.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; root.querySelector(sel).querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); });
  const pick = (root, sel) => root.querySelector(sel)?.querySelector('.on')?.dataset.v || '';

  // ---------- 对话总结 ----------
  async function openSummary(gid, reopen) {
    const g = await loadGroup(gid); const S = g.settings.summary;
    const pg = D.page('对话总结');
    const draw = (g2) => {
      const s = g2.settings.summary;
      pg.body.innerHTML = `<section class="gc-form">
        <label class="gc-check"><input type="checkbox" data-auto ${s.auto ? 'checked' : ''}><span><b>自动总结</b><small>到点自动把新的聊天压成一段前情</small></span></label>
        <div class="gc-field"><span>频率</span><div class="gc-chips" data-mode><button class="gc-chip ${s.mode !== 'day' ? 'on' : ''}" data-v="count">按条数</button><button class="gc-chip ${s.mode === 'day' ? 'on' : ''}" data-v="day">按天数</button></div></div>
        <label class="gc-field"><span>每多少条 / 每几天</span><div class="gc-btnrow"><input data-every type="number" min="10" max="500" value="${s.every}"><input data-days type="number" min="1" max="30" value="${s.days}"></div></label>
        <label class="gc-field"><span>总结提示词 <small>留空用默认</small></span><textarea data-prompt rows="4" placeholder="${esc(DEFAULT_SUMMARY_PROMPT)}">${esc(s.prompt || '')}</textarea></label>
        <div class="gc-btnrow"><button class="gc-btn" data-now>现在手动总结</button><button class="gc-btn gc-btn--primary" data-ok>保存设置</button></div>
        <h4>已有总结 <small>${g2.summaries.length} 段 · 点开可改</small></h4>
        ${[...g2.summaries].reverse().map(x => `<div class="gc-sum" data-sid="${esc(x.id)}"><small>${new Date(x.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}${x.manual ? ' · 手动' : ''}</small>
          <textarea rows="3">${esc(x.text)}</textarea><div class="gc-btnrow"><button class="gc-btn gc-btn--sm" data-sv>保存</button><button class="gc-btn gc-btn--sm gc-btn--danger" data-del>删除</button></div></div>`).join('') || '<p class="gc-hint">还没有总结。</p>'}
      </section>`;
      chipGroup(pg.body, '[data-mode]');
    };
    draw(g);
    pg.body.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ok]')) {
        await patchSettings(gid, s => { s.summary = { ...s.summary, auto: pg.body.querySelector('[data-auto]').checked, mode: pick(pg.body, '[data-mode]') || 'count',
          every: Math.max(10, Number(pg.body.querySelector('[data-every]').value) || 60), days: Math.max(1, Number(pg.body.querySelector('[data-days]').value) || 1), prompt: pg.body.querySelector('[data-prompt]').value.trim() }; });
        D.toast('已保存'); pg.close(); reopen(); return;
      }
      if (e.target.closest('[data-now]')) {
        e.target.closest('[data-now]').textContent = '总结中…';
        const r = await summarize(gid, { manual: true });
        D.toast(r.ok ? '已生成一段总结' : (r.error || '失败')); draw(await loadGroup(gid)); return;
      }
      const box = e.target.closest('[data-sid]'); if (!box) return;
      const g2 = await loadGroup(gid);
      if (e.target.closest('[data-sv]')) { g2.summaries = g2.summaries.map(x => x.id === box.dataset.sid ? { ...x, text: box.querySelector('textarea').value.trim() } : x); await saveGroup(g2); D.toast('已保存'); }
      if (e.target.closest('[data-del]')) { g2.summaries = g2.summaries.filter(x => x.id !== box.dataset.sid); await saveGroup(g2); draw(g2); }
    });
  }

  // ---------- 成员 ----------
  async function openMembers(gid, reopen) {
    const pg = D.page('成员管理');
    const draw = async () => {
      const g = await loadGroup(gid); const ps = await personasAll(); const pres = presenceMap(g, ps);
      const mask = g.includeMe ? await resolveMask(g) : null;
      const rowsHtml = [
        ...(g.includeMe ? [`<div class="gc-mrow"><span class="gc-mrow__av">${avatar({ name: mask?.name || '我', avatar: mask?.avatar || '' }, 40)}</span><div><b>${esc(mask?.name || '我')}${roleTag(g, ME)}</b><small>你自己${g.titles[ME] ? ' · ' + esc(g.titles[ME]) : ''}</small></div></div>`] : []),
        ...g.memberIds.map(id => { const m = memberOf(g, ps, id); const p = pres[id] || {};
          return `<button class="gc-mrow" data-mem="${esc(id)}"><span class="gc-mrow__av">${avatar(m, 40)}<i class="gc-dot gc-dot--${p.state}"></i></span>
            <div><b>${esc(m.name)}${roleTag(g, id)}${g.titles[id] ? `<em class="gc-title">${esc(g.titles[id])}</em>` : ''}${g.mutedIds.includes(id) ? '<em class="gc-muted-tag">禁言中</em>' : ''}</b><small>${esc(p.label || '')}</small></div><span class="menu-desc">›</span></button>`; }),
      ].join('');
      pg.body.innerHTML = `<section class="gc-form"><button class="gc-btn" data-add>+ 添加成员</button><div class="gc-mlist">${rowsHtml}</div></section>`;
    };
    await draw();
    pg.body.addEventListener('click', async (e) => {
      if (e.target.closest('[data-add]')) { openAdd(gid, async () => { await draw(); }); return; }
      const r = e.target.closest('[data-mem]'); if (r) openMember(gid, r.dataset.mem, draw);
    });
    pg.onClose = reopen;
  }
  const roleTag = (g, id) => { const r = roleOf(g, id); return r !== 'member' ? `<em class="gc-role gc-role--${r}">${ROLE_LABEL[r]}</em>` : ''; };

  async function openAdd(gid, after) {
    const g = await loadGroup(gid); const ps = await personasAll();
    const rest = ps.filter(p => !g.memberIds.includes(p.id));
    const pg = D.page('添加成员');
    const picked = new Set();
    pg.body.innerHTML = `<section class="gc-form">${rest.length ? `<div class="gc-pick">${rest.map(p => `<button class="gc-pick__i" data-pick="${esc(p.id)}">${avatar(p, 44)}<span>${esc(p.name || '未命名')}</span><i class="gc-check"></i></button>`).join('')}</div>
      <button class="gc-btn gc-btn--primary" data-ok>拉进群</button>` : '<p class="gc-hint">人设卡里的角色都已经在群里了。</p>'}</section>`;
    pg.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) { const id = b.dataset.pick; picked.has(id) ? picked.delete(id) : picked.add(id); b.classList.toggle('on', picked.has(id)); return; }
      if (e.target.closest('[data-ok]')) {
        if (!picked.size) { D.toast('先选人'); return; }
        const fresh = await loadGroup(gid); fresh.memberIds = [...fresh.memberIds, ...picked]; await saveGroup(fresh);
        const names = [...picked].map(id => memberOf(fresh, ps, id).name).join('、');
        await store.put('groupMessages', { id: store.uid(), groupId: gid, role: 'system', type: 'notice', speakerId: ME, content: `${fresh.includeMe ? '你' : '有人'}邀请 ${names} 加入了群聊`, createdAt: Date.now(), extra: {} });
        D.toast('已加入'); pg.close(); D.reloadRoom(); after?.();
      }
    });
  }

  async function openMember(gid, pid, after) {
    const g = await loadGroup(gid); const ps = await personasAll();
    const m = memberOf(g, ps, pid); const p = m.persona || {};
    const pres = g.settings.followState ? presenceOf(p) : { state: 'online', label: '在线（未跟随作息）' };
    const iAmOwner = g.ownerId === ME || !g.includeMe;
    const isAdmin = (g.admins || []).includes(pid), isOwner = g.ownerId === pid, muted = g.mutedIds.includes(pid);
    const pg = D.page(m.name);
    pg.body.innerHTML = `<section class="gc-form">
      <div class="gc-card-p">${avatar(m, 64)}<div><b>${esc(m.name)}${roleTag(g, pid)}</b><small><i class="gc-dot gc-dot--${pres.state}"></i>${esc(pres.label)}${g.titles[pid] ? ' · 头衔「' + esc(g.titles[pid]) + '」' : ''}</small>
        ${p.description ? `<p>${esc(String(p.description).slice(0, 120))}</p>` : ''}</div></div>
      <div class="gc-jump"><button data-j="persona">${IC.edit}<small>设置人设</small></button><button data-j="echo">${IC.image}<small>朋友圈</small></button><button data-j="dm">${IC.send}<small>私信</small></button></div>
      <h4>状态与作息</h4>${scheduleEditorHtml(p.schedule)}<button class="gc-btn gc-btn--sm" data-sch-save>保存作息</button>
      <h4>群内管理</h4>
      <div class="menu-group">
        <button class="menu-item" data-op="title"><div class="menu-label-group"><span class="menu-label">设置专属头衔</span></div><div class="menu-right"><span class="menu-desc">${esc(g.titles[pid] || '无')}</span></div></button>
        ${!isOwner && iAmOwner ? `<button class="menu-item" data-op="admin"><div class="menu-label-group"><span class="menu-label">${isAdmin ? '取消管理员' : '设为管理员'}</span></div><div class="menu-right"><span class="menu-desc">›</span></div></button>` : ''}
        ${!isOwner && iAmOwner ? `<button class="menu-item" data-op="owner"><div class="menu-label-group"><span class="menu-label">转让群主给 TA</span></div><div class="menu-right"><span class="menu-desc">›</span></div></button>` : ''}
        ${!isOwner ? `<button class="menu-item" data-op="mute"><div class="menu-label-group"><span class="menu-label">${muted ? '解除禁言' : '禁言'}</span><span class="menu-desc">禁言后 TA 不会在群里说话</span></div><div class="menu-right"><span class="menu-desc">›</span></div></button>` : ''}
        ${!isOwner ? `<button class="menu-item" data-op="kick"><div class="menu-label-group"><span class="menu-label menu-label-danger">移出群聊</span></div></button>` : ''}
      </div></section>`;
    wireScheduleEditor(pg.body);
    const notice = (text) => store.put('groupMessages', { id: store.uid(), groupId: gid, role: 'system', type: 'notice', speakerId: ME, content: text, createdAt: Date.now(), extra: {} });
    const mutate = async (fn, text) => { const f = await loadGroup(gid); fn(f); await saveGroup(f); if (text) await notice(text); D.reloadRoom(); pg.close(); after?.(); };
    pg.body.addEventListener('click', async (e) => {
      const j = e.target.closest('[data-j]')?.dataset.j;
      if (j === 'persona') { D.openApp('persona'); return; }
      if (j === 'echo') { D.closeAllPages(); D.closeRoom(); D.gotoEcho(); return; }
      if (j === 'dm') { D.openPrivate(pid); return; }
      if (e.target.closest('[data-sch-save]')) {
        const per = await store.get('personas', pid); if (!per) return;
        await store.put('personas', { ...per, schedule: readScheduleEditor(pg.body), updatedAt: Date.now() });
        D.toast('作息已保存'); D.reloadRoom(); return;
      }
      const op = e.target.closest('[data-op]')?.dataset.op; if (!op) return;
      if (op === 'title') {
        const tp = D.page('专属头衔');
        tp.body.innerHTML = `<section class="gc-form"><label class="gc-field"><span>给 ${esc(m.name)} 的头衔 <small>最多 8 个字，留空=取消</small></span><input data-t maxlength="8" value="${esc(g.titles[pid] || '')}"></label><button class="gc-btn gc-btn--primary" data-ok>保存</button></section>`;
        tp.body.querySelector('[data-ok]').addEventListener('click', async () => {
          const v = tp.body.querySelector('[data-t]').value.trim(); tp.close();
          await mutate(f => { if (v) f.titles[pid] = v; else delete f.titles[pid]; }, v ? `${m.name} 获得了专属头衔「${v}」` : '');
        });
      }
      if (op === 'admin') await mutate(f => { f.admins = isAdmin ? f.admins.filter(x => x !== pid) : [...f.admins, pid]; }, isAdmin ? `${m.name} 不再是管理员` : `${m.name} 成为了管理员`);
      if (op === 'owner') {
        if (!await D.confirm(`把群主转让给 ${m.name}？`, '转让后你会变成普通成员', { okText: '转让' })) return;
        await mutate(f => { f.ownerId = pid; f.admins = f.admins.filter(x => x !== pid); }, `${m.name} 成为了新群主`);
      }
      if (op === 'mute') await mutate(f => { f.mutedIds = muted ? f.mutedIds.filter(x => x !== pid) : [...f.mutedIds, pid]; }, muted ? `${m.name} 被解除禁言` : `${m.name} 被禁言了`);
      if (op === 'kick') {
        if (!await D.confirm(`把 ${m.name} 移出群聊？`, '', { okText: '移出', danger: true })) return;
        const f = await loadGroup(gid);
        if (f.memberIds.length - 1 < (f.includeMe ? 1 : 2)) { D.toast('群里人太少了，不能再移'); return; }
        await mutate(x => { x.memberIds = x.memberIds.filter(y => y !== pid); x.admins = x.admins.filter(y => y !== pid); x.mutedIds = x.mutedIds.filter(y => y !== pid); delete x.titles[pid]; }, `${m.name} 被移出了群聊`);
      }
    });
  }

  return { open, openMember, openMembers };
}
