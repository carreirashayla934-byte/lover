// 手记条目定时生成（对照 diary-entry-engine / timer-service / generating-tracker / diary-entry-utils）
import { uid, now, kvGet, kvSet, put, all, cleanText, emit } from './base.js?v=20261220052000';
let timer=null, _generating=false;
async function recentMsgs(characterId) {
  try { const store = await import('../store.js?v=20261220052000');
    const chats = ((await store.getAll('chats'))||[]).filter(c=>c.personaId===characterId).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
    if (!chats[0]) return [];
    const ms = (await store.getByIndex('messages','chatId',chats[0].id))||[];
    return ms.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)).slice(-12);
  } catch(_) { return []; }
}
export const DIARY_ENTRY_TYPES = ['随手记','今天','关于她','夜里'];
export const isGenerating = () => _generating;
export function previewDiaryEntryPromptPayload(characterId, msgs=[]) {
  return { characterId, system:'【手记】用你（上面人设里的角色）的第一人称写一条 120 字内的私人日记，写今天和她之间的事与自己的感受；不写旁白、不写数值、不要标题。',
    userText:(msgs||[]).slice(-8).map(m=>m.content||'').join('\n').slice(-600), expect:'text', len: 0 };
}
/** generateDiaryEntryForCharacter：真发 API；失败静默本地降级，不阻塞。 */
export async function generateDiaryEntryForCharacter(characterId, { title='', msgs=null, auto=false }={}) {
  if (_generating) return { skipped:'generating' };
  _generating=true; emit('yyk-diary-generating', { characterId, on:true });
  let text='';
  if (!msgs) msgs = await recentMsgs(characterId);
  const payload = previewDiaryEntryPromptPayload(characterId, msgs);
  try { const { generateForApp } = await import('./app-engine.js?v=20261220052000');
    text = cleanText((await generateForApp({ system:payload.system, userText:payload.userText||'写一条', expect:'text' })).raw||''); }
  catch (_) {}
  // 没连上 API 时不写占位日记（定时器每半小时跑，占位会刷屏）
  if (!text) { _generating=false; emit('yyk-diary-generating', { characterId, on:false }); return { skipped:'no-api' }; }
  const type = DIARY_ENTRY_TYPES[Math.floor(Math.random()*DIARY_ENTRY_TYPES.length)];
  const rec = { id:uid('de'), characterId, title:cleanText(title)||type,
    type, content:text.slice(0,300), innerThought:'',
    createdAt:now(), updatedAt:now(), source: auto ? 'timer' : 'manual' };
  await put('diaryEntries', rec); _generating=false;
  emit('yyk-diary-generating', { characterId, on:false }); emit('yyk-diary-entry', rec);
  return rec;
}
export function startDiaryTimer(intervalMs=30*60000) {
  stopDiaryTimer();
  timer=setInterval(async()=>{ try { const ps=(await all('personas'))||[]; const p=ps.find(x=>x.active)||ps[0];
    if (p) await generateDiaryEntryForCharacter(p.id, { auto:true }); } catch(_){} }, intervalMs);
  emit('yyk-diary-timer', { started:true, intervalMs }); return timer;
}
export function stopDiaryTimer(){ if(timer)clearInterval(timer); timer=null; return true; }
export const listDiaryEntries = async (characterId) => ((await all('diaryEntries'))||[])
  .filter(x=>!characterId||x.characterId===characterId).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
