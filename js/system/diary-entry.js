// 手记条目定时生成（对照 diary-entry-engine / timer-service / generating-tracker / diary-entry-utils）
import { uid, now, kvGet, kvSet, put, all, cleanText, emit } from './base.js?v=20261220033714';
let timer=null, _generating=false;
export const DIARY_ENTRY_TYPES = ['随手记','今天','关于她','夜里'];
export const isGenerating = () => _generating;
export function previewDiaryEntryPromptPayload(characterId, msgs=[]) {
  return { characterId, system:'【手记】用角色第一人称写一条 60 字内的手记，只写自己的感受，不写旁白与数值。',
    userText:(msgs||[]).slice(-8).map(m=>m.content||'').join('\n').slice(-600), expect:'text', len: 0 };
}
/** generateDiaryEntryForCharacter：真发 API；失败静默本地降级，不阻塞。 */
export async function generateDiaryEntryForCharacter(characterId, { title='', msgs=[] }={}) {
  if (_generating) return { skipped:'generating' };
  _generating=true; emit('yyk-diary-generating', { characterId, on:true });
  let text='';
  const payload = previewDiaryEntryPromptPayload(characterId, msgs);
  try { const { generateForApp } = await import('./app-engine.js?v=20261220033714');
    text = cleanText((await generateForApp({ system:payload.system, userText:payload.userText||'写一条', expect:'text' })).raw||''); }
  catch (_) {}
  if (!text) text = '今天也没什么大事，只是把那句话又想了一遍。';
  const rec = { id:uid('de'), characterId, title:cleanText(title)||DIARY_ENTRY_TYPES[0],
    type:DIARY_ENTRY_TYPES[0], content:text.slice(0,200), innerThought:'我把它收进本子里了。',
    createdAt:now(), updatedAt:now(), source:'timer' };
  await put('diaryEntries', rec); _generating=false;
  emit('yyk-diary-generating', { characterId, on:false }); emit('yyk-diary-entry', rec);
  return rec;
}
export function startDiaryTimer(intervalMs=30*60000) {
  stopDiaryTimer();
  timer=setInterval(async()=>{ try { const ps=(await all('personas'))||[]; const p=ps.find(x=>x.active)||ps[0];
    await generateDiaryEntryForCharacter(p?.id||''); } catch(_){} }, intervalMs);
  emit('yyk-diary-timer', { started:true, intervalMs }); return timer;
}
export function stopDiaryTimer(){ if(timer)clearInterval(timer); timer=null; return true; }
export const listDiaryEntries = async (characterId) => ((await all('diaryEntries'))||[])
  .filter(x=>!characterId||x.characterId===characterId).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
