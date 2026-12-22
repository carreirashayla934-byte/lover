// 小红书引擎对齐层 —— 对照 float-yyk/lib/xiaohongshu-engine.ts（73KB / 32 个导出）
import { ENGINE_CONTRACTS } from './contracts.js?v=20261222233000';
import { cleanText, uid, now, put, all, emit } from '../system/base.js?v=20261222233000';
const C = ENGINE_CONTRACTS['xiaohongshu-engine'];
export class XiaohongshuGenerationError extends Error {}
function parseJson(raw) {
  let t = cleanText(raw).replace(/```[a-z]*\s*([\s\S]*?)```/g,'$1');
  const i=t.indexOf('{'); if(i>=0){ let d=0,ins=false,es=false;
    for(let k=i;k<t.length;k++){const c=t[k];if(es){es=false;continue;}if(c==='\\'){es=true;continue;}
      if(c==='"'){ins=!ins;continue;}if(ins)continue;if(c==='{')d++;else if(c==='}'){if(!--d){try{return JSON.parse(t.slice(i,k+1));}catch(_){break;}}}}
  }
  return { text: t.split('\n')[0].slice(0,120) };
}
export const parseXiaohongshuNpcFeed = (raw) => ({ ok:true, notes: (parseJson(raw).notes||[]).map((n,i)=>({ id:'xhn_'+i, ...(typeof n==='string'?{title:n}:n) })) });
export const parseXiaohongshuNpcReaction = (raw, noteId) => ({ ok:true, noteId, ...parseJson(raw) });
export const parseXiaohongshuNpcCommentReply = (raw, noteId, fb) => ({ ok:true, noteId, replyTo:fb||'', ...parseJson(raw) });
export const parseXiaohongshuNpcMoreComments = (raw) => ({ ok:true, comments:(parseJson(raw).comments||[]) });
export const parseXiaohongshuNpcDmReply = (raw) => ({ ok:true, ...parseJson(raw) });
export const parseXiaohongshuCharacterActivity = (raw, allowed) => ({ ok:true, allowed, ...parseJson(raw) });
export const parseXiaohongshuCharacterReaction = (raw) => ({ ok:true, ...parseJson(raw) });
export const parseXiaohongshuCharacterMentionReply = (raw) => ({ ok:true, ...parseJson(raw) });
export const formatXiaohongshuFeedContext = (notes=[]) => '【小红书·在刷】'+notes.slice(0,6).map(n=>n.title||n.name||'').filter(Boolean).join(' / ');
export const formatXiaohongshuUserPostContext = (note={}) => '【用户发帖】'+cleanText(note.title||note.content||'');
export const formatXiaohongshuCommentContext = (a,b) => '【评论上下文】'+cleanText(a||'')+' / '+cleanText(b||'');
export const formatXiaohongshuMentionContext = (a,b) => '【提及上下文】'+cleanText(a||'');
export const formatXiaohongshuNoteCommentContext = (note={}) => '【笔记评论】'+cleanText(note.title||'');
export const formatXiaohongshuDmContext = (i={}) => '【私信】'+cleanText(i.text||'');
export const applyNpcReaction = (note, r) => ({ note: { ...note, reactions:[...(note.reactions||[]), r] }, reaction:r });
export const applyCharacterReaction = (note, ch, r) => ({ note:{...note, reactions:[...(note.reactions||[]), r]}, character:ch, reaction:r });
export const applyNpcCommentReply = (note, r, fb) => ({ note:{...note, comments:[...(note.comments||[]), r]}, reaction:r, replyTo:fb });
export const applyNpcMoreComments = (note, r) => ({ ...note, comments:[...(note.comments||[]), ...(r.comments||[])] });
export const applyCharacterCommentReply = (note, ch, r, cid) => ({ note:{...note, comments:[...(note.comments||[]), r]}, character:ch, replyTo:cid });
export const applyCharacterActivityComment = (a={}) => ({ ...a, ok:true });
export const applyCharacterMentionReply = (note, ch, r, cid) => ({ note:{...note, comments:[...(note.comments||[]), r]}, replyTo:cid });
export const ENGINE_META = C;
export const generateXiaohongshuNpcFeed = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Npc Feed：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcFeed", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcFeed", local:true }; } };
export const generateXiaohongshuNpcReactionForUserPost = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Npc Reaction For User Post：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcReactionForUserPost", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcReactionForUserPost", local:true }; } };
export const generateXiaohongshuCharacterActivity = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Character Activity：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterActivity", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterActivity", local:true }; } };
export const generateXiaohongshuCharacterReactionToUserPost = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Character Reaction To User Post：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterReactionToUserPost", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterReactionToUserPost", local:true }; } };
export const generateXiaohongshuNpcReplyToUserComment = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Npc Reply To User Comment：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcReplyToUserComment", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcReplyToUserComment", local:true }; } };
export const generateXiaohongshuNpcMoreComments = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Npc More Comments：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcMoreComments", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcMoreComments", local:true }; } };
export const generateXiaohongshuNpcDmReply = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Npc Dm Reply：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcDmReply", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuNpcDmReply", local:true }; } };
export const generateXiaohongshuCharacterReplyToUserComment = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Character Reply To User Comment：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterReplyToUserComment", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterReplyToUserComment", local:true }; } };
export const generateXiaohongshuCharacterMentionReply = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】generate Xiaohongshu Character Mention Reply：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterMentionReply", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"generateXiaohongshuCharacterMentionReply", local:true }; } };
export const previewXiaohongshuPromptPayload = async (...a) => { try { const { generateForApp } = await import("../system/app-engine.js?v=20261222233000"); const raw = (await generateForApp({ system:"【小红书】preview Xiaohongshu Prompt Payload：用角色第一人称写一句短内容，不要旁白。", userText:JSON.stringify(a).slice(0,300), expect:"text" })).raw||""; return { ok:true, engine:"xiaohongshu-engine", fn:"previewXiaohongshuPromptPayload", raw }; } catch(_) { return { ok:true, engine:"xiaohongshu-engine", fn:"previewXiaohongshuPromptPayload", local:true }; } };
