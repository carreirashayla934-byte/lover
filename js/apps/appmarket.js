// 应用市场 —— 对照 float-yyk/components/app-market/app-market-app.tsx
import { fmt, esc, sec, line, chip, toast } from './sys-common.js?v=20261224014000';
import { uid, now, put, all, del, cleanText, emit } from '../system/base.js?v=20261224014000';
export const id = 'appmarket'; export const name = '应用市场'; export const iconName = 'grid';
const AID = 'appmarket';
const SEED = [{title:'本地应用市场',body:'已上架的自定义 App 与主题包',meta:'内置'}];
async function items(){ return ((await all('yykAppItems'))||[]).filter(x=>x.appId===AID).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)); }
async function seed(){ const cur=await items(); if(cur.length) return; for(const s of SEED) await put('yykAppItems',{id:uid(AID),appId:AID,...s,createdAt:now()}); }
export async function render(root, ctx){
  root.classList.add('app-'+AID);
  await seed();
  async function paint(){
    const list=await items();
    root.innerHTML = sec('应用市场','自定义 App 注册 · 包安装 · 权限标签')
      + line('条目',list.length) + "<div class=\\\"solo-btn-row\\\"><button class=\\\"ui-btn\\\" data-act=\\\"market\\\">刷新市场</button><button class=\\\"ui-btn\\\" data-act=\\\"install\\\">导入包</button></div>"
      + '<div class="sy-grid">' + (list.map(x=>`<div class="sy-card"><div class="yyk-plug__h"><b>${esc(x.title)}</b>${chip(x.meta||'')}</div><p>${esc(x.body||'')}</p><div class="sy-card__m">${fmt(x.createdAt)}</div><div class="sy-card__ops">${(`<button data-act="tap" data-id="${x.id}">启动</button><button data-act="del" data-id="${x.id}">删除</button>`)}</div></div>`).join('') || '<div class="sy-hint">还没有条目</div>') + '</div>';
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
    else if(a==='market'){ const C=await import('../system/custom-app.js?v=20261224014000');
      const rows=await C.listCustomApps(); for(const r of rows.slice(0,6)) await put('yykAppItems',{id:uid(AID),appId:AID,title:r.name,body:r.desc||'',meta:r.tag||'市场',createdAt:now()}); toast('市场已刷新 '+rows.length+' 个'); }
    else if(a==='install'){ const C=await import('../system/custom-app.js?v=20261224014000');
      const t=prompt('粘贴 pocket-app/1 JSON'); if(t){ const r=await C.installPackage(t); if(r.ok) await put('yykAppItems',{id:uid(AID),appId:AID,title:r.app.name,body:r.app.desc||'',meta:'已安装',createdAt:now()}); toast(r.ok?'已安装':'包无效'); } }
    
    paint();
  }
  async function generate(cur){
    const sys='【应用市场】用第一人称写一句 40 字内的短内容，不要旁白、不要解释系统。主题：'+cur.title;
    try{ const { generateForApp }=await import('../system/app-engine.js?v=20261224014000');
      return (await generateForApp({system:sys,userText:cur.title,expect:'text'})).raw||''; }
    catch(_){ return '我把它记下来了。'; }
  }
  await paint();
}
