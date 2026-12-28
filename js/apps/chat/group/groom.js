// 群聊聊天页：气泡流 + 功能面板（表情包/语音/图片/OOC/位置/转账/红包/投票/接龙）+ 围观模式（OOC/推动/意见）
import * as store from '../../../store.js?v=20261228181807';
import {
  ME, loadGroup, saveGroup, personasAll, memberOf, roleOf, ROLE_LABEL, resolveMask, groupMessages, addMsg, putMsg,
  rpState, RP_TTL, splitLucky, walletPay, walletCredit, walletBalance, money, stickersFor,
} from './gdata.js?v=20261228181807';
import { runTurn, grabPacket, presenceMap, translateMsg } from './gengine.js?v=20261228181807';
import * as STT from '../../../system/stt.js?v=20261228181807';
import { esc, avatar, groupAvatar, sheet, IC, fmtMsgTime, compressToBlob, pickFile } from './gview.js?v=20261228181807';

export function createGroupRoom(D) {
  const page = D.roomPage;
  let G = null, PS = [], MASK = null, gid = '', busy = false, autoTimer = 0, mediaUrls = [];

  const meView = () => ({ name: MASK?.name || '我', avatar: MASK?.avatar || '' });
  const who = (id) => id === ME ? { id: ME, ...meView() } : memberOf(G, PS, id);
  const B = () => G.settings.beauty;

  async function open(id) {
    G = await loadGroup(id); if (!G) { D.toast('群不存在'); return; }
    gid = id; PS = await personasAll(); MASK = G.includeMe ? await resolveMask(G) : null;
    if (G.unread) { G.unread = 0; G = await saveGroup(G); }
    mediaUrls.forEach(u => URL.revokeObjectURL(u)); mediaUrls = [];
    page.innerHTML = '';
    page.className = 'page page-chat gc-room active';
    page.dataset.bubble = B().bubble; page.dataset.ts = B().ts; page.dataset.avShape = B().avatarShape; page.dataset.pendant = B().pendant;
    page.style.setProperty('--gc-font', B().fontSize + 'px');
    page.style.setProperty('--gc-avs', B().avatarSize + 'px');
    const ms = G.memberIds.map(who);
    const pres = presenceMap(G, PS);
    const online = G.memberIds.filter(i => pres[i]?.state !== 'offline').length;
    page.innerHTML = `
      <div class="gc-head">
        <button class="gc-ib" data-r="back" aria-label="返回">${IC.back}</button>
        <div class="gc-head__c" data-r="settings">${groupAvatar(G, ms, 34)}<div><b>${esc(G.name)}</b><small>${G.memberIds.length + (G.includeMe ? 1 : 0)} 人 · ${online} 在线${G.includeMe ? '' : ' · 围观中'}</small></div></div>
        <button class="gc-ib" data-r="settings" aria-label="群聊设置">${IC.more}</button>
      </div>
      <div class="gc-wrap" data-wrap></div>
      <div class="gc-typing" data-typing hidden></div>
      ${G.includeMe ? `<div class="gc-input">
          <button class="gc-ib" data-r="plus" aria-label="更多功能">${IC.plus}</button>
          <textarea rows="1" data-ta placeholder="发消息，@名字 点人"></textarea>
          <button class="gc-ib gc-ib--dark" data-r="send" aria-label="发送">${IC.send}</button>
        </div>` : `<div class="gc-watch">
          <button data-r="ooc">${IC.ooc}<span>OOC 修正</span></button>
          <button data-r="push" class="primary">${IC.push}<span>推动</span></button>
          <button data-r="opinion">${IC.idea}<span>意见</span></button>
        </div>`}
      <style data-gc-css>${scopeCss(B().css)}</style>`;
    await applyBg();
    const wrap = page.querySelector('[data-wrap]');
    const all = await groupMessages(gid);
    wrap.innerHTML = '';
    let lastT = 0;
    for (const m of all) { if (m.createdAt - lastT > 10 * 60000) wrap.append(divider(m.createdAt)); lastT = m.createdAt; wrap.append(await node(m)); }
    scroll(true);
    wireOnce();
  }

  function scopeCss(css) { return String(css || '').replace(/<\/?style>/gi, ''); }
  async function applyBg() {
    const wrap = page;
    wrap.style.removeProperty('--gc-bg');
    const id = B().bgMedia; if (!id) return;
    try { const m = await store.getMedia(id); if (m?.blob) { const u = URL.createObjectURL(m.blob); mediaUrls.push(u); wrap.style.setProperty('--gc-bg', `url("${u}")`); } } catch (_) {}
  }
  const divider = (t) => Object.assign(document.createElement('div'), { className: 'gc-divider', textContent: new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) });
  const scroll = (force) => { const w = page.querySelector('[data-wrap]'); if (!w) return; if (force || w.scrollHeight - w.scrollTop - w.clientHeight < 220) w.scrollTop = w.scrollHeight; };

  // ---------- 气泡 ----------
  async function node(m) {
    const d = document.createElement('div');
    d.dataset.mid = m.id;
    if (['notice', 'system', 'ooc', 'opinion', 'dm-note'].includes(m.type)) {
      d.className = 'gc-sys gc-sys--' + m.type;
      const ic = m.type === 'ooc' ? IC.ooc : m.type === 'opinion' ? IC.idea : m.type === 'dm-note' ? IC.lock : '';
      const extra = m.type === 'dm-note' ? `<button data-dm="${esc(m.speakerId)}">去看看</button>` : '';
      d.innerHTML = `${ic}<span>${esc(m.type === 'ooc' ? 'OOC：' + m.content : m.type === 'opinion' ? '下轮剧情：' + m.content : m.content)}</span>${extra}`;
      return d;
    }
    const mine = m.speakerId === ME;
    const w = who(m.speakerId);
    const role = mine ? '' : ROLE_LABEL[roleOf(G, m.speakerId)];
    const title = G.titles[m.speakerId] || '';
    d.className = 'gc-msg ' + (mine ? 'self' : 'other');
    const tsText = fmtMsgTime(m.createdAt);
    const nameRow = mine ? '' : `<div class="gc-name">${esc(w.name)}${role ? `<em class="gc-role gc-role--${roleOf(G, m.speakerId)}">${role}</em>` : ''}${title ? `<em class="gc-title">${esc(title)}</em>` : ''}</div>`;
    d.innerHTML = `<div class="gc-msg__av" data-who="${esc(m.speakerId)}">${avatar(w, B().avatarSize, B().avatarShape)}<span class="gc-ts gc-ts--av">${tsText}</span></div>
      <div class="gc-msg__col">${nameRow}<div class="gc-msg__body">${await bodyHtml(m)}</div><span class="gc-ts gc-ts--out">${tsText}</span></div>`;
    return d;
  }

  async function bodyHtml(m) {
    const x = m.extra || {};
    const tr = x.tr ? (G.settings.translate.display === 'outside' ? '' : `<div class="gc-tr">${esc(x.tr)}</div>`) : '';
    const trOut = x.tr && G.settings.translate.display === 'outside' ? `<div class="gc-tr-out">${esc(x.tr)}</div>` : '';
    switch (m.type) {
      case 'sticker': return `<div class="gc-sticker">${esc(m.content)}</div>`;
      case 'voice': return `<button class="gc-bubble gc-voice" data-voice><span class="gc-voice__p">${IC.play}</span><span class="gc-voice__w">${'<i></i>'.repeat(Math.min(14, 4 + Math.round((x.sec || 3) / 3)))}</span><b>${x.sec || 3}″</b></button><div class="gc-voice__t" hidden>${esc(m.content)}</div>${trOut}`;
      case 'image': {
        if (x.mediaId) {
          let src = '';
          try { const md = await store.getMedia(x.mediaId); if (md?.blob) { src = URL.createObjectURL(md.blob); mediaUrls.push(src); } } catch (_) {}
          return src ? `<img class="gc-img" src="${src}" alt="图片">` : '<div class="gc-bubble gc-muted">[图片已清理]</div>';
        }
        return `<div class="gc-photo">${IC.image}<span>${esc(x.desc || '一张照片')}</span></div>`;
      }
      case 'location': return `<div class="gc-card gc-loc">${IC.pin}<div><b>${esc(m.content)}</b><small>位置</small></div></div>`;
      case 'transfer': {
        const st = x.status === 'accepted' ? '已收款' : x.status === 'returned' ? '已退回' : '待收款';
        return `<button class="gc-card gc-tf ${x.status !== 'pending' ? 'done' : ''}" data-tf>${IC.transfer}<div><b>${money(x.amount)}</b><small>转账给 ${esc(x.toName || '')}${x.note ? ' · ' + esc(x.note) : ''}</small></div><em>${st}</em></button>`;
      }
      case 'redpacket': {
        const st = rpState(m);
        if (x.kind === 'voice') {
          const mg = (x.grabs || []).find(g => g.who === ME);
          const ft = mg ? `已领 ${money(mg.amount)}` : st === 'open' ? `${(x.grabs || []).length}/${x.count} 已领` : st === 'empty' ? '已领完' : '已过期';
          return `<button class="gc-vrp ${st !== 'open' || mg ? 'done' : ''}" data-rp><span class="gc-vrp__mic">${IC.mic}</span><span class="gc-vrp__body"><small>语音红包</small><b>“${esc(x.password)}”</b><span class="gc-vrp__wave">${'<i></i>'.repeat(18)}</span></span><em>${ft}</em></button>`;
        }
        const kind = x.kind === 'exclusive' ? `给 ${esc(x.toName)} 的专属红包` : x.kind === 'password' ? '口令红包' : '拼手气红包';
        const mineGrab = (x.grabs || []).find(g => g.who === ME);
        const foot = mineGrab ? `已领 ${money(mineGrab.amount)}` : st === 'open' ? `${(x.grabs || []).length}/${x.count} 已领` : st === 'empty' ? '已领完' : '已过期';
        return `<button class="gc-rp ${st !== 'open' || mineGrab ? 'done' : ''}" data-rp><span class="gc-rp__ic">${IC.packet}</span><div><b>${esc(x.kind === 'password' ? '口令：' + x.password : (x.greeting || '恭喜发财'))}</b><small>${kind}</small></div><em>${foot}</em></button>`;
      }
      case 'vote': {
        const tot = (x.options || []).reduce((s, o) => s + (o.voters || []).length, 0) || 0;
        const mineV = (x.options || []).findIndex(o => (o.voters || []).includes(ME));
        return `<div class="gc-card gc-vote"><div class="gc-card__h">${IC.vote}<b>${esc(x.title)}</b></div>
          ${(x.options || []).map((o, i) => { const n = (o.voters || []).length; const pct = tot ? Math.round(n * 100 / tot) : 0;
            return `<button class="gc-vote__o ${mineV === i ? 'on' : ''}" data-vote="${i}" ${G.includeMe && mineV < 0 ? '' : 'disabled'}><i style="width:${pct}%"></i><span>${esc(o.text)}</span><em>${n} 票</em></button>`; }).join('')}
          <small class="gc-card__f">${tot} 人参与${(x.options || []).some(o => o.voters?.length) ? ' · ' + esc((x.options || []).flatMap(o => (o.voters || []).map(v => who(v).name)).slice(0, 6).join('、')) : ''}</small></div>`;
      }
      case 'relay': {
        const joined = (x.entries || []).some(e => e.who === ME);
        return `<div class="gc-card gc-relay"><div class="gc-card__h">${IC.relay}<b>${esc(x.title)}</b></div>
          <ol>${(x.entries || []).map(e => `<li><b>${esc(e.name)}</b> ${esc(e.text)}</li>`).join('')}</ol>
          ${G.includeMe && !joined ? '<button class="gc-btn gc-btn--sm" data-relay>参与接龙</button>' : ''}</div>`;
      }
      default: {
        // 线下动作（2026-12-28 用户）：（…）/*…* 不放气泡里，灰色宋体单独一行，台词照常是气泡
        const src = String(m.content || ''); const acts = [];
        const speech = src.replace(/[（(]([^（）()]{2,})[）)]|[*＊]([^*＊]{2,})[*＊]/g, (_, a, b2) => { acts.push(String(a || b2).trim()); return ' '; }).replace(/\s+/g, ' ').trim();
        if (!acts.length) return `<div class="gc-bubble">${esc(m.content)}${tr}</div>${trOut}`;
        return acts.map(a => `<div class="gc-act">${esc(a)}</div>`).join('') + (speech ? `<div class="gc-bubble">${esc(speech)}${tr}</div>${trOut}` : '');
      }
    }
  }

  async function append(m) {
    const wrap = page.querySelector('[data-wrap]'); if (!wrap) return;
    const old = wrap.querySelector(`[data-mid="${m.id}"]`);
    const n = await node(m);
    if (old) old.replaceWith(n); else { wrap.append(n); n.classList.add('gc-in'); }
    scroll(!old);
  }
  async function refreshMsg(id) {
    const m = (await groupMessages(gid)).find(x => x.id === id); if (m) await append(m);
  }

  // ---------- 发送 ----------
  async function sendMine(patch) {
    if (!G.includeMe) return null;
    if (G.mutedIds.includes(ME)) { D.toast('你被禁言了'); return null; }
    const rec = await addMsg(gid, { role: 'user', speakerId: ME, speaker: meView().name, ...patch });
    G = await saveGroup({ ...(await loadGroup(gid)), lastPreview: rec }, { touch: true });
    await append(rec);
    if (G.settings?.autoReply !== false) scheduleAuto();
    return rec;
  }
  function scheduleAuto() { clearTimeout(autoTimer); autoTimer = setTimeout(() => turn('reply'), 1600); }

  async function turn(mode = 'reply', hint = '') {
    if (busy) { scheduleAuto(); return; }
    busy = true;
    const ty = page.querySelector('[data-typing]');
    if (ty) { ty.hidden = false; ty.innerHTML = '<span class="gc-dots"><i></i><i></i><i></i></span> 有人正在输入…'; }
    let r;
    try { r = await runTurn(gid, { mode, hint }); } catch (e) { r = { ok: false, error: String(e?.message || e) }; }
    if (!r.ok) {
      if (ty) ty.hidden = true; busy = false;
      if (r.error && r.error !== 'aborted') D.toast(r.error);
      return;
    }
    G = await loadGroup(gid);
    for (const m of r.messages) {
      if (!page.classList.contains('active') || gid !== m.groupId) break;
      if (m.role === 'assistant' && ty) ty.innerHTML = `<span class="gc-dots"><i></i><i></i><i></i></span> ${esc(m.speaker)} 正在输入…`;
      await new Promise(res => setTimeout(res, m.role === 'assistant' ? 500 + Math.min(1400, String(m.content || '').length * 45) : 250));
      await append(m);
    }
    if (ty) ty.hidden = true;
    G.unread = 0; G = await saveGroup(G);
    busy = false;
    // 自动翻译
    if (G.settings.translate.on) {
      for (const m of r.messages) {
        const tr = await translateMsg(m, G.settings.translate.lang);
        if (tr) { m.extra = { ...(m.extra || {}), tr }; await putMsg(m); await append(m); }
      }
    }
  }

  // ---------- 事件 ----------
  function wireOnce() {
    if (page.__gcWired) return; page.__gcWired = true;
    page.addEventListener('click', async (e) => {
      const r = e.target.closest('[data-r]')?.dataset.r;
      if (r === 'back') { close(); return; }
      if (r === 'settings') { D.openSettings(gid); return; }
      if (r === 'send') { await sendText(); return; }
      if (r === 'plus') { openPlus(); return; }
      if (r === 'ooc') { askText('OOC 修正', '告诉他们哪里跑偏了，下一轮会按人设纠正', async (t) => { const m = await addMsg(gid, { role: 'system', type: 'ooc', speakerId: ME, content: t }); await append(m); if (G.includeMe) scheduleAuto(); }); return; }
      if (r === 'push') { await turn('push', await takeHint()); return; }
      if (r === 'opinion') { askText('剧情意见', '写下一轮你想看到的剧情，点「推动」时生效', async (t) => { const m = await addMsg(gid, { role: 'system', type: 'opinion', speakerId: ME, content: t, extra: { pending: true } }); await append(m); }); return; }
      const av = e.target.closest('[data-who]');
      if (av && av.dataset.who !== ME) { D.openMember(gid, av.dataset.who); return; }
      const dm = e.target.closest('[data-dm]'); if (dm) { D.openPrivate(dm.dataset.dm); return; }
      const mEl = e.target.closest('[data-mid]'); if (!mEl) return;
      const m = (await groupMessages(gid)).find(x => x.id === mEl.dataset.mid); if (!m) return;
      if (e.target.closest('[data-voice]')) { const t = mEl.querySelector('.gc-voice__t'); if (t) t.hidden = !t.hidden; return; }
      if (e.target.closest('[data-rp]')) { openPacket(m); return; }
      if (e.target.closest('[data-tf]')) { openTransfer(m); return; }
      const v = e.target.closest('[data-vote]');
      if (v && !v.disabled) { const i = Number(v.dataset.vote); m.extra.options[i].voters = [...(m.extra.options[i].voters || []), ME]; await putMsg(m); await append(m); scheduleAuto(); return; }
      if (e.target.closest('[data-relay]')) { askText('参与接龙', m.extra.title, async (t) => { m.extra.entries = [...(m.extra.entries || []), { who: ME, name: meView().name, text: t }]; await putMsg(m); await append(m); scheduleAuto(); }); return; }
    });
    page.addEventListener('keydown', (e) => {
      if (e.target.matches('[data-ta]') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); }
    });
    page.addEventListener('input', (e) => { if (e.target.matches('[data-ta]')) { e.target.style.height = 'auto'; e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px'; } });
    // 长按删除一条
    let lp = 0;
    page.addEventListener('pointerdown', (e) => {
      const mEl = e.target.closest('[data-mid]'); if (!mEl) return;
      lp = setTimeout(async () => {
        if (!await D.confirm('删除这条消息？', '只从这个群里删掉', { okText: '删除', danger: true })) return;
        await store.del('groupMessages', mEl.dataset.mid); mEl.remove();
      }, 650);
    });
    ['pointerup', 'pointercancel', 'pointermove'].forEach(t => page.addEventListener(t, () => clearTimeout(lp)));
  }
  async function takeHint() {
    const all = await groupMessages(gid);
    const ops = all.filter(m => m.type === 'opinion' && m.extra?.pending);
    for (const m of ops) { m.extra.pending = false; await putMsg(m); }
    return ops.map(m => m.content).join('；');
  }

  async function sendText() {
    const ta = page.querySelector('[data-ta]'); if (!ta) return;
    const t = ta.value.trim(); if (!t) { await turn('nudge'); return; }   // 空着点发送 = 让大家说话（不用点推进）
    ta.value = ''; ta.style.height = '';
    // 口令红包：发出口令即视为领取
    await sendMine({ content: t });
    const all = await groupMessages(gid);
    const pw = all.find(m => m.type === 'redpacket' && m.extra?.kind === 'password' && m.extra.password === t && rpState(m) === 'open' && !(m.extra.grabs || []).some(g => g.who === ME));
    if (pw) await doGrab(pw);
  }
  // 语音红包：发出的语音条里说对了那句话就领
  const normP = v => String(v || '').replace(/[\s，。！？、,.!?~～…'"“”‘’]/g, '').toLowerCase();
  function phraseOk(said, want) {
    const a = normP(said), b = normP(want); if (!a || !b) return false;
    if (a.includes(b)) return true;
    let hit = 0; for (const ch of b) if (a.includes(ch)) hit++;
    return hit / b.length >= 0.8; // 语音识别有误差：八成字对上就算
  }
  async function tryPhraseGrab(said, isVoice) {
    if (!isVoice) return false;
    const all = await groupMessages(gid);
    const rp = all.find(m => m.type === 'redpacket' && m.extra?.kind === 'voice' && rpState(m) === 'open' && phraseOk(said, m.extra.password) && !(m.extra.grabs || []).some(g => g.who === ME));
    if (rp) { await doGrab(rp); return true; }
    return false;
  }
  // 真·说话：浏览器支持语音识别就用麦克风听（js/system/stt.js 绕开 iOS 27「第一次之后就聋」的 bug）。
  // 听不到 / 超时 / 报错 → 自动回退：直接把这句话作为语音条发出去领取。
  function voiceGrabSheet(m) {
    const x = m.extra || {};
    const canSR = STT.hasSTT() && !STT.sttDeafNow();
    sheet(page, '语音红包', `<div class="gc-vrpd"><span class="gc-vrp__mic big">${IC.mic}</span>
        <small>对着麦克风说出</small><b>“${esc(x.password)}”</b>
        <button class="gc-vrpd__rec" data-rec>${canSR ? '点一下，开始说' : '发送这句语音'}</button>
        <p class="gc-hint" data-st>${canSR ? '说完会自动识别，八成字对上就能领；听不到会自动改成发语音条' : '语音识别现在用不了，会直接以语音条发出这句话'}</p></div>`, (s, close) => {
      const btn = s.querySelector('[data-rec]'), st = s.querySelector('[data-st]');
      let ctl = null;
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        let said = x.password, fellBack = !canSR;
        if (canSR) {
          btn.disabled = true; btn.classList.add('on'); btn.textContent = '正在听…'; st.textContent = '说吧';
          ctl = new AbortController();
          const r = await STT.listen({ lang: 'zh-CN', maxMs: 8000, signal: ctl.signal, interim: t => { st.textContent = '听到：' + t; } });
          ctl = null;
          btn.disabled = false; btn.classList.remove('on'); btn.textContent = '再说一次';
          if (r.reason === 'cancel') return;
          if (r.reason === 'ok' && r.text) {
            if (!phraseOk(r.text, x.password)) { st.textContent = `听到的是“${r.text}”，不太对，再说一次`; return; }
            said = r.text;
          } else { fellBack = true; } // 聋了 / 超时 / 报错 / 没结果：回退成语音条
        }
        close();
        if (fellBack && canSR) D.toast('语音识别没反应，已改成发语音条领取');
        await sendMine({ type: 'voice', content: said, extra: { sec: Math.max(1, Math.min(60, Math.ceil(said.length / 4))), ...(fellBack ? { typed: true } : {}) } });
        if (await tryPhraseGrab(said, true)) scheduleAuto();
      });
    });
  }

  function askText(title, hint, done, { value = '', rows = 3, allowEmpty = false } = {}) {
    sheet(page, title, `<p class="gc-hint">${esc(hint)}</p><textarea class="gc-ta" rows="${rows}" data-in>${esc(value)}</textarea><button class="gc-btn gc-btn--primary" data-ok>确定</button>`, (s, close) => {
      setTimeout(() => s.querySelector('[data-in]')?.focus(), 80);
      s.querySelector('[data-ok]').addEventListener('click', async () => { const v = s.querySelector('[data-in]').value.trim(); if (!v && !allowEmpty) return; close(); await done(v); });
    });
  }

  // ---------- 功能面板 ----------
  function openPlus() {
    const items = [['sticker', IC.smile, '表情包'], ['voice', IC.mic, '语音'], ['image', IC.image, '图片'], ['ooc', IC.ooc, 'OOC 修正'],
      ['location', IC.pin, '位置'], ['transfer', IC.transfer, '转账'], ['packet', IC.packet, '红包'], ['vote', IC.vote, '投票'],
      ['relay', IC.relay, '接龙'], ['push', IC.push, '推动剧情']];
    sheet(page, '功能', `<div class="gc-grid">${items.map(([k, ic, t]) => `<button data-p="${k}"><span>${ic}</span><small>${t}</small></button>`).join('')}</div>`, (s, close) => {
      s.addEventListener('click', async (e) => {
        const k = e.target.closest('[data-p]')?.dataset.p; if (!k) return;
        close();
        if (k === 'sticker') openStickers();
        else if (k === 'voice') askText('语音', '输入要说的话，会以语音条发出', async (t) => { await sendMine({ type: 'voice', content: t, extra: { sec: Math.max(1, Math.min(60, Math.ceil(t.length / 4))) } }); await tryPhraseGrab(t, true); });
        else if (k === 'image') pickImage();
        else if (k === 'ooc') { askText('OOC 修正', '告诉他们哪里跑偏了，下一轮会按人设纠正', async (t) => { const r = await addMsg(gid, { role: 'system', type: 'ooc', speakerId: ME, content: t }); await append(r); scheduleAuto(); }); }
        else if (k === 'location') askText('发送位置', '写一个地点', (t) => sendMine({ type: 'location', content: t }), { rows: 1 });
        else if (k === 'transfer') sendTransfer();
        else if (k === 'packet') sendPacket();
        else if (k === 'vote') sendVote();
        else if (k === 'relay') askText('发起接龙', '接龙主题，例：周末去哪吃', (t) => sendMine({ type: 'relay', content: '', extra: { title: t, entries: [] } }), { rows: 2 });
        else if (k === 'push') turn('push', await takeHint());
      });
    });
  }
  function openStickers() {
    const list = stickersFor(G.settings.stickerGroup);
    sheet(page, '表情包', `<div class="gc-stickers">${list.map((s, i) => `<button data-i="${i}" title="${esc(s.d || '')}">${esc(s.e)}</button>`).join('')}</div>`, (s, close) => {
      s.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const x = list[Number(b.dataset.i)]; close(); sendMine({ type: 'sticker', content: x.e, extra: { d: x.d || '' } }); });
    });
  }
  async function pickImage() {
    const f = await pickFile('image/*'); if (!f) return;
    const blob = await compressToBlob(f);
    const mediaId = await store.saveMedia(blob, 'group-image', blob.type || 'image/jpeg');
    askText('图片说明', '给 TA 们描述一下这张图（模型看不到图片本身，可留空）', async (t) => sendMine({ type: 'image', content: '', extra: { mediaId, desc: t } }), { rows: 2, allowEmpty: true });
  }
  const memberOptions = (incl = []) => G.memberIds.filter(i => !incl.includes(i)).map(i => `<option value="${esc(i)}">${esc(who(i).name)}</option>`).join('');
  async function sendTransfer() {
    const bal = await walletBalance();
    sheet(page, '转账', `<label class="gc-field"><span>转给</span><select data-to>${memberOptions()}</select></label>
      <label class="gc-field"><span>金额 <small>零钱 ${money(bal)}</small></span><input data-amt type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00"></label>
      <label class="gc-field"><span>备注</span><input data-note maxlength="20"></label>
      <button class="gc-btn gc-btn--primary" data-ok>转账</button>`, (s, close) => {
      s.querySelector('[data-ok]').addEventListener('click', async () => {
        const amt = Math.round(parseFloat(s.querySelector('[data-amt]').value) * 100) / 100;
        if (!(amt > 0)) { D.toast('请输入金额'); return; }
        const to = s.querySelector('[data-to]').value;
        const pay = await walletPay(amt, `群转账给 ${who(to).name}`, G.name);
        if (!pay.ok) { D.toast(pay.error === '余额不足' ? '零钱不足，先去钱包充值' : (pay.error || '支付失败')); return; }
        close();
        await sendMine({ type: 'transfer', content: '', extra: { amount: amt, to, toName: who(to).name, note: s.querySelector('[data-note]').value.trim(), status: 'pending' } });
      });
    });
  }
  async function sendPacket() {
    const bal = await walletBalance();
    let kind = 'lucky';
    sheet(page, '发红包', `<div class="gc-chips" data-kinds><button class="gc-chip on" data-k="lucky">拼手气</button><button class="gc-chip" data-k="exclusive">专属</button><button class="gc-chip" data-k="password">口令</button><button class="gc-chip" data-k="voice">语音</button></div>
      <label class="gc-field" data-for="exclusive" hidden><span>给谁</span><select data-to>${memberOptions()}</select></label>
      <label class="gc-field" data-for="count"><span>个数</span><input data-count type="number" min="1" max="20" value="${Math.min(5, G.memberIds.length + 1)}"></label>
      <label class="gc-field"><span>总金额 <small>零钱 ${money(bal)}</small></span><input data-amt type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00"></label>
      <label class="gc-field" data-for="password" hidden><span data-pwlabel>口令</span><input data-pw maxlength="20" placeholder="例：八百标兵奔北坡"></label>
      <label class="gc-field" data-for="greet"><span>留言</span><input data-greet maxlength="24" placeholder="恭喜发财，大吉大利"></label>
      <p class="gc-hint">24 小时内没领完的自动退回零钱。</p>
      <button class="gc-btn gc-btn--red" data-ok>塞钱进红包</button>`, (s, close) => {
      const sync = () => {
        s.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
        s.querySelector('[data-for="exclusive"]').hidden = kind !== 'exclusive';
        s.querySelector('[data-for="count"]').hidden = kind === 'exclusive';
        const pwKind = kind === 'password' || kind === 'voice';
        s.querySelector('[data-for="password"]').hidden = !pwKind;
        s.querySelector('[data-pwlabel]').textContent = kind === 'voice' ? '要大家说的话' : '口令';
        s.querySelector('[data-for="greet"]').hidden = pwKind;
      };
      s.querySelector('[data-kinds]').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { kind = b.dataset.k; sync(); } });
      s.querySelector('[data-ok]').addEventListener('click', async () => {
        const total = Math.round(parseFloat(s.querySelector('[data-amt]').value) * 100) / 100;
        if (!(total > 0)) { D.toast('请输入金额'); return; }
        const count = kind === 'exclusive' ? 1 : Math.max(1, Math.min(20, parseInt(s.querySelector('[data-count]').value, 10) || 1));
        if (total < count * 0.01) { D.toast('每个红包至少 0.01'); return; }
        const pw = s.querySelector('[data-pw]').value.trim();
        if ((kind === 'password' || kind === 'voice') && !pw) { D.toast(kind === 'voice' ? '填一句要大家说的话' : '填一个口令'); return; }
        const to = kind === 'exclusive' ? s.querySelector('[data-to]').value : '';
        const pay = await walletPay(total, '群红包', G.name);
        if (!pay.ok) { D.toast(pay.error === '余额不足' ? '零钱不足，先去钱包充值' : (pay.error || '支付失败')); return; }
        close();
        await sendMine({ type: 'redpacket', content: '', extra: { kind, total, count, to, toName: to ? who(to).name : '', password: (kind === 'password' || kind === 'voice') ? pw : '',
          greeting: kind === 'password' ? '口令红包' : kind === 'voice' ? '语音红包' : (s.querySelector('[data-greet]').value.trim() || '恭喜发财，大吉大利'),
          amounts: kind === 'exclusive' ? [total] : splitLucky(total, count), grabs: [], expiresAt: Date.now() + RP_TTL } });
      });
    });
  }
  function sendVote() {
    sheet(page, '发起投票', `<label class="gc-field"><span>投票主题</span><input data-title maxlength="40"></label>
      <div data-opts>${[1, 2].map(i => `<label class="gc-field"><span>选项 ${i}</span><input data-opt maxlength="30"></label>`).join('')}</div>
      <button class="gc-btn" data-add>+ 加一个选项</button><button class="gc-btn gc-btn--primary" data-ok>发起</button>`, (s, close) => {
      s.querySelector('[data-add]').addEventListener('click', () => {
        const box = s.querySelector('[data-opts]'); const n = box.children.length + 1; if (n > 8) return;
        box.insertAdjacentHTML('beforeend', `<label class="gc-field"><span>选项 ${n}</span><input data-opt maxlength="30"></label>`);
      });
      s.querySelector('[data-ok]').addEventListener('click', () => {
        const title = s.querySelector('[data-title]').value.trim();
        const opts = [...s.querySelectorAll('[data-opt]')].map(i => i.value.trim()).filter(Boolean);
        if (!title || opts.length < 2) { D.toast('主题和至少 2 个选项'); return; }
        close(); sendMine({ type: 'vote', content: '', extra: { title, options: opts.map(t => ({ text: t, voters: [] })) } });
      });
    });
  }

  // ---------- 红包 / 转账 详情 ----------
  async function refundIfExpired(m) {
    const x = m.extra || {};
    if (m.speakerId === ME && rpState(m) === 'expired' && !x.refunded) {
      const got = (x.grabs || []).reduce((s, g) => s + g.amount, 0);
      const left = Math.round((x.total - got) * 100) / 100;
      x.refunded = true; m.extra = x; await putMsg(m);
      if (left > 0) { await walletCredit(left, '群红包过期退回', G.name); D.toast(`红包过期，${money(left)} 已退回零钱`); }
    }
  }
  async function doGrab(m) {
    const r = grabPacket(m, ME, meView().name);
    if (!r.ok) { D.toast(r.error); return false; }
    await putMsg(m);
    await walletCredit(r.amount, `领取 ${m.speaker} 的红包`, G.name);
    const n = await addMsg(gid, { role: 'system', type: 'notice', speakerId: ME, speaker: meView().name, content: `你领取了 ${m.speaker} 的红包 ${money(r.amount)}`, extra: { rp: m.id } });
    await append(m); await append(n);
    return true;
  }
  async function openPacket(m) {
    await refundIfExpired(m);
    const x = m.extra || {}; const st = rpState(m);
    const mine = (x.grabs || []).find(g => g.who === ME);
    const canGrab = G.includeMe && st === 'open' && !mine && (x.kind !== 'exclusive' || x.to === ME);
    if (x.kind === 'voice' && canGrab) { voiceGrabSheet(m); return; }
    const best = (x.grabs || []).length === x.count && x.kind === 'lucky' ? [...x.grabs].sort((a, b) => b.amount - a.amount)[0] : null;
    sheet(page, `${m.speaker} 的红包`, `<div class="gc-rpd"><span class="gc-rp__ic big">${IC.packet}</span>
        <b>${esc(x.kind === 'password' ? '口令：' + x.password : x.kind === 'voice' ? '“' + x.password + '”' : (x.greeting || '恭喜发财'))}</b>
        <small>${x.kind === 'exclusive' ? '专属红包 · 给 ' + esc(x.toName) : x.kind === 'password' ? '口令红包 · 在群里发出口令就能领' : x.kind === 'voice' ? '语音红包 · 说出这句话就能领' : '拼手气红包'} · 共 ${money(x.total)} / ${x.count} 个</small>
        ${mine ? `<div class="gc-rpd__amt">${money(mine.amount)}</div><small>已存入零钱</small>` : ''}
        ${canGrab ? `<button class="gc-btn gc-btn--red" data-grab>${x.kind === 'password' ? '发送口令并领取' : '開'}</button>` : `<p class="gc-hint">${st === 'expired' ? '已过期' : st === 'empty' ? '已被领完' : !G.includeMe ? '围观中，不能领' : x.kind === 'exclusive' && x.to !== ME ? '这是给别人的专属红包' : ''}</p>`}
      </div>
      <ul class="gc-rpl">${(x.grabs || []).map(g => `<li><span>${esc(g.name)}</span><small>${new Date(g.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}</small><b>${money(g.amount)}</b>${best && best.who === g.who ? '<em>手气最佳</em>' : ''}</li>`).join('') || '<li class="gc-muted">还没人领</li>'}</ul>`, (s, close) => {
      s.querySelector('[data-grab]')?.addEventListener('click', async () => {
        close();
        if (x.kind === 'password') { await sendMine({ content: x.password }); }
        const fresh = (await groupMessages(gid)).find(y => y.id === m.id);
        if (fresh && await doGrab(fresh)) scheduleAuto();
      });
    });
  }
  async function openTransfer(m) {
    const x = m.extra || {};
    const toMe = x.to === ME && x.status === 'pending' && m.speakerId !== ME;
    sheet(page, '转账', `<div class="gc-rpd"><span class="gc-rp__ic big dark">${IC.transfer}</span><div class="gc-rpd__amt">${money(x.amount)}</div>
      <small>${esc(m.speaker)} → ${esc(x.toName)}${x.note ? ' · ' + esc(x.note) : ''}</small>
      <p class="gc-hint">${x.status === 'accepted' ? '已收款' : x.status === 'returned' ? '已退回' : '待收款'}</p>
      ${toMe ? '<div class="gc-btnrow"><button class="gc-btn" data-ret>退回</button><button class="gc-btn gc-btn--primary" data-acc>收款</button></div>' : ''}</div>`, (s, close) => {
      s.querySelector('[data-acc]')?.addEventListener('click', async () => {
        x.status = 'accepted'; m.extra = x; await putMsg(m); await walletCredit(x.amount, `${m.speaker} 的群转账`, G.name);
        close(); await append(m); await append(await addMsg(gid, { role: 'system', type: 'notice', speakerId: ME, content: `你已收款 ${money(x.amount)}` })); scheduleAuto();
      });
      s.querySelector('[data-ret]')?.addEventListener('click', async () => {
        x.status = 'returned'; m.extra = x; await putMsg(m); close(); await append(m);
        await append(await addMsg(gid, { role: 'system', type: 'notice', speakerId: ME, content: `你退回了 ${m.speaker} 的转账` })); scheduleAuto();
      });
    });
  }

  function close() {
    clearTimeout(autoTimer);
    page.classList.remove('active');
    mediaUrls.forEach(u => URL.revokeObjectURL(u)); mediaUrls = [];
    D.onClose?.();
  }
  const isOpen = (id) => page.classList.contains('active') && (!id || id === gid);
  return { open, close, isOpen, reload: () => gid && open(gid), currentId: () => gid };
}
