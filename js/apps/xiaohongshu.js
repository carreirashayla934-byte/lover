// 小红书 —— 对照 float-yyk/components/xiaohongshu/xiaohongshu-app.tsx
import { fmt, esc, sec, line, chip, toast } from './sys-common.js?v=20261220033714';
import { uid, now, put, all, del, cleanText, emit } from '../system/base.js?v=20261220033714';
export const id = 'xiaohongshu'; export const name = '小红书'; export const iconName = 'heart';
const AID = 'xiaohongshu';
const SEED = [{title:'NOTE · 今晚的云',body:'我拍下来，又删掉了。',meta:'感受'}];
async function items(){ return ((await all('yykAppItems'))||[]).filter(x=>x.appId===AID).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)); }
async function seed(){ const cur=await items(); if(cur.length) return; for(const s of SEED) await put('yykAppItems',{id:uid(AID),appId:AID,...s,createdAt:now()}); }
export async function render(root, ctx){
  root.classList.add('app-'+AID);
  await seed();
  async function paint(){
    const list=await items();
    root.innerHTML = sec('小红书','NOTE 笔记 · 感受 · 收藏')
      + line('条目',list.length) + "<div class=\\\"solo-btn-row\\\"><button class=\\\"ui-btn\\\" data-act=\\\"notes\\\">同步 NOTE 页</button></div>"
      + '<div class="sy-grid">' + (list.map(x=>`<div class="sy-card"><div class="yyk-plug__h"><b>${esc(x.title)}</b>${chip(x.meta||'')}</div><p>${esc(x.body||'')}</p><div class="sy-card__m">${fmt(x.createdAt)}</div><div class="sy-card__ops">${(`<button data-act="gen" data-id="${x.id}">写感受</button><button data-act="del" data-id="${x.id}">删除</button>`)}</div></div>`).join('') || '<div class="sy-hint">还没有条目</div>') + '</div>';
    wire();
  }
  function wire(){
    root.querySelectorAll('[data-act]').forEach(b=>b.addEventListener('click',()=>act(b.dataset.act,b.dataset.id)));
  }
  async function act(a,id){
    const list=await items(); const cur=list.find(x=>x.id===id);
    if(a==='add'){ const t=prompt('标题'); if(!t)return; await put('yykAppItems',{id:uid(AID),appId:AID,title:cleanText(t).slice(0,40),body:'',meta:'手动',createdAt:now()}); toast('已添加'); }
    else if(a==='del'&&cur){ await del('yykAppItems',id); toast('已删除'); }
    else if(a==='gen'&&cur){ const text=await generate(cur); await put('yykAppItems',{...cur,body:cleanText(text).slice(0,200),meta:'AI',updatedAt:now()}); toast('生成完成'); }
    else if(a==='tap'&&cur){ emit('yyk-app-tap',{appId:AID,id,title:cur.title}); toast(cur.title); }
    else if(a==='notes'){ const X=window.pbSystem?.yykEngines?.xiaohongshu;
      if (X) { const f=X.parseXiaohongshuNpcFeed('{"notes":[{"title":"NOTE · 今晚的云"}]}');
        for(const n of f.notes) await put('yykAppItems',{id:uid(AID),appId:AID,title:n.title,body:'我拍下来，又删掉了。',meta:'引擎',createdAt:now()}); }
      const P=await import('../system/phone-inner.js?v=20261220033714');
      const pages=await P.listPages('', 'note'); for(const p of (pages||[]).slice(0,6)) await put('yykAppItems',{id:uid(AID),appId:AID,title:'NOTE · '+fmt(p.updatedAt||p.createdAt),body:p.text||p.innerThought||'',meta:'心声',createdAt:now()}); toast('同步 '+(pages||[]).length+' 页'); }
    
    paint();
  }
  async function generate(cur){
    const sys='【小红书】用第一人称写一句 40 字内的短内容，不要旁白、不要解释系统。主题：'+cur.title;
    try{ const { generateForApp }=await import('../system/app-engine.js?v=20261220033714');
      return (await generateForApp({system:sys,userText:cur.title,expect:'text'})).raw||''; }
    catch(_){ return '我把它记下来了。'; }
  }
  await paint();
}
