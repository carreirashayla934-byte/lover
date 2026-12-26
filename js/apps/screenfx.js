// 全屏特效 App —— 对方 chat-screen-effects 口径：表情雨规则 + 内置特效开关 + 骰子 + 试播。
import { el, icon } from '../ui.js?v=20261226141500';
import { esc, sec, line, chip, toast, SYS } from './sys-common.js?v=20261226141500';
export const id = 'screenfx'; export const name = '特效'; export const iconName = 'sparkle';
export async function render(root, ctx) {
  root.classList.add('app-screenfx');
  const F = SYS()?.fx; if (!F) { root.innerHTML = sec('全屏特效') + '<div class="sy-hint">体系层未就绪</div>'; return; }
  async function paint() {
    const rules = F.loadChatScreenEffectRules(), builtin = F.loadBuiltinScreenEffectSettings();
    root.innerHTML = `${sec('全屏特效', '全局生效；表情雨靠触发词，内置特效只认单独发送的标签')}
      ${line('表情雨规则', rules.length)}${line('内置特效', F.BUILTIN_SCREEN_EFFECTS.filter(x=>builtin[x.id]?.enabled).length + '/' + F.BUILTIN_SCREEN_EFFECTS.length)}
      <div class="yyk-plug__bar"><button id="fx-add">加一条规则</button><button id="fx-reset">恢复默认</button><button id="fx-dice">掷骰子</button></div>
      ${sec('表情雨规则')}
      <div class="sy-grid">${rules.map(r=>`<div class="sy-card" data-r="${esc(r.id)}">
        <div class="yyk-plug__h"><b>${esc(r.emojis || '🎉')}</b>${chip(r.enabled?'开':'关')}</div>
        <p>${esc(r.keyword || '（无触发词）')}</p>
        <div class="sy-card__ops"><button data-kw="${esc(r.id)}">改触发词</button><button data-emo="${esc(r.id)}">改表情</button><button data-sw="${esc(r.id)}">${r.enabled?'停用':'启用'}</button><button data-del="${esc(r.id)}">删除</button></div>
      </div>`).join('')}</div>
      ${sec('内置特效', '点「试播」看动画，发消息时写 [特效:名称] 触发')}
      <div class="sy-grid">${F.BUILTIN_SCREEN_EFFECTS.map(x=>`<div class="sy-card">
        <div class="yyk-plug__h"><b>${esc(x.emoji)} ${esc(x.label)}</b>${chip(builtin[x.id]?.enabled?'开':'关')}</div>
        <div class="sy-card__ops"><button data-bi="${esc(x.id)}">切换</button><button data-play="${esc(x.id)}">试播</button></div>
      </div>`).join('')}</div>
      <div id="yyk-fx-host"></div>`;
    const host = root.querySelector('#yyk-fx-host');
    root.querySelector('#fx-add')?.addEventListener('click', () => { F.createChatScreenEffectRule('关键词', '✨'); paint(); });
    root.querySelector('#fx-reset')?.addEventListener('click', () => { F.resetChatScreenEffectRules(); F.resetBuiltinScreenEffectSettings(); paint(); });
    root.querySelector('#fx-dice')?.addEventListener('click', () => { toast(F.formatChatDiceResultMessage(F.rollChatDiceFace())); });
    root.querySelectorAll('[data-sw]').forEach(b=>b.addEventListener('click',()=>{ const rs=F.loadChatScreenEffectRules(); const r=rs.find(x=>x.id===b.dataset.sw); r.enabled=!r.enabled; F.saveChatScreenEffectRules(rs); paint(); }));
    root.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',()=>{ F.saveChatScreenEffectRules(F.loadChatScreenEffectRules().filter(x=>x.id!==b.dataset.del)); paint(); }));
    root.querySelectorAll('[data-kw]').forEach(b=>b.addEventListener('click',()=>{ const rs=F.loadChatScreenEffectRules(); const r=rs.find(x=>x.id===b.dataset.kw); const v=prompt('触发词（逗号分隔）',r.keyword); if(v!=null){r.keyword=v;F.saveChatScreenEffectRules(rs);paint();} }));
    root.querySelectorAll('[data-emo]').forEach(b=>b.addEventListener('click',()=>{ const rs=F.loadChatScreenEffectRules(); const r=rs.find(x=>x.id===b.dataset.emo); const v=prompt('表情',r.emojis); if(v!=null){r.emojis=v;F.saveChatScreenEffectRules(rs);paint();} }));
    root.querySelectorAll('[data-bi]').forEach(b=>b.addEventListener('click',()=>{ const s=F.loadBuiltinScreenEffectSettings(); (s[b.dataset.bi]||={}).enabled=!s[b.dataset.bi]?.enabled; F.saveBuiltinScreenEffectSettings(s); paint(); }));
    root.querySelectorAll('[data-play]').forEach(b=>b.addEventListener('click',()=>{ F.playScreenEffect(host,b.dataset.play,{emojis:['🎉','✨']}); toast('播放中'); }));
  }
  await paint();
}
