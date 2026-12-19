// 访谈杂志 —— 对照 float-yyk/components/interview-magazine/interview-magazine-app.tsx
import { fmt, esc, sec, line, chip, toast } from './sys-common.js?v=20261220054000';
import { uid, now, put, all, del, cleanText, emit } from '../system/base.js?v=20261220054000';
export const id = 'interview'; export const name = '访谈杂志'; export const iconName = 'document';
const AID = 'interview';
const SEED = [{title:'第 01 期 · 关于慢',body:'问：你最近在等什么？',meta:'期号'}];
async function items(){ return ((await all('yykAppItems'))||[]).filter(x=>x.appId===AID).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)); }
async function seed(){ const cur=await items(); if(cur.length) return; for(const s of SEED) await put('yykAppItems',{id:uid(AID),appId:AID,...s,createdAt:now()}); }
export async function render(root, ctx){
  root.classList.add('app-'+AID);
  await seed();
  async function paint(){
    const list=await items();
    root.innerHTML = sec('访谈杂志','问答稿 · 记忆引用 · 期号')
      + line('条目',list.length) + ''
      + '<div class="sy-grid">' + (list.map(x=>`<div class="sy-card"><div class="yyk-plug__h"><b>${esc(x.title)}</b>${chip(x.meta||'')}</div><p>${esc(x.body||'')}</p><div class="sy-card__m">${fmt(x.createdAt)}</div><div class="sy-card__ops">${(`<button data-act="gen" data-id="${x.id}">下一问</button><button data-act="del" data-id="${x.id}">删除</button>`)}</div></div>`).join('') || '<div class="sy-hint">还没有条目</div>') + '</div>';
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
    
    paint();
  }
  async function generate(cur){
    const sys='【访谈杂志】用第一人称写一句 40 字内的短内容，不要旁白、不要解释系统。主题：'+cur.title;
    try{ const { generateForApp }=await import('../system/app-engine.js?v=20261220054000');
      return (await generateForApp({system:sys,userText:cur.title,expect:'text'})).raw||''; }
    catch(_){ return '我把它记下来了。'; }
  }
  await paint();
}
