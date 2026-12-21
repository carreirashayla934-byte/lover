// 语音识别（2026-12-22）：绕开 iOS 27 Safari 的「第一次之后就聋了」。
// WebKit bug 326069 / 321436：第一次识别后，新的会话只触发 start / audiostart，
// 永远收不到 soundstart / result（麦克风开着但收到的是静音），播过 <audio> / 朗读后也会这样。
// 上游 2026-12-14 已修（WebKit PR 84786），但还没进正式版 iOS。社区验证过的绕法：
//   1. 每次都新建实例，不复用；结束时先拆掉所有回调，再 abort() 释放麦克风（bug 331689：自然结束后麦克风可能不关）。
//   2. 第一次用之前用 getUserMedia 预热一次麦克风，立刻关掉轨道（只做一次）。
//   3. 识别「聋了」要自己判：audiostart 之后一段时间没有 soundstart / result 就算聋，按递增间隔重试。
//   4. 还不行就交给调用方回退（发语音条 / 打字）。聋了之后约 30 秒内再开也大概率是聋的，期间直接回退。

const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
export const hasSTT = () => !!SR();

let warmed = false;
let deafUntil = 0;          // 这个时间之前判定为「暂时聋」，直接回退
export const sttDeafNow = () => Date.now() < deafUntil;

async function warmMic() {
  if (warmed) return; warmed = true;
  try {
    const s = await navigator.mediaDevices?.getUserMedia?.({ audio: true });
    s?.getTracks?.().forEach(t => t.stop());
  } catch (_) { /* 没给权限：识别那边自会报错 */ }
}

/**
 * 听一次。永远 resolve：{ text, reason }，reason ∈ ok | empty | deaf | error | unsupported | timeout | cancel
 * @param {{lang?:string, maxMs?:number, deafMs?:number, interim?:(t:string)=>void, signal?:AbortSignal}} o
 */
export function listenOnceRaw({ lang = 'zh-CN', maxMs = 8000, deafMs = 2500, interim, signal } = {}) {
  const C = SR();
  if (!C) return Promise.resolve({ text: '', reason: 'unsupported' });
  return new Promise((resolve) => {
    let done = false, heard = false, finalText = '', lastText = '';
    const r = new C();
    r.lang = lang; r.continuous = false; r.interimResults = true; r.maxAlternatives = 1;
    const timers = [];
    const finish = (reason) => {
      if (done) return; done = true;
      timers.forEach(clearTimeout);
      // 先拆回调，再 abort：避免迟到的 end/error 写进已经结束的流程，同时释放麦克风
      r.onresult = r.onerror = r.onend = r.onstart = r.onaudiostart = r.onsoundstart = r.onspeechstart = null;
      try { r.abort(); } catch (_) {}
      const text = (finalText || lastText).trim();
      if (reason === 'deaf') deafUntil = Date.now() + 30000;
      resolve({ text, reason: text ? 'ok' : reason });
    };
    const markHeard = () => { heard = true; };
    r.onsoundstart = markHeard; r.onspeechstart = markHeard;
    r.onaudiostart = () => { timers.push(setTimeout(() => { if (!heard) finish('deaf'); }, deafMs)); };
    r.onresult = (e) => {
      heard = true;
      let fin = '', all = '';
      for (let i = 0; i < e.results.length; i++) { const t = e.results[i][0]?.transcript || ''; all += t; if (e.results[i].isFinal) fin += t; }
      lastText = all; if (fin) finalText = fin;
      try { interim?.(all); } catch (_) {}
      if (fin) finish('ok');
    };
    r.onerror = (e) => finish(e?.error === 'no-speech' ? (heard ? 'empty' : 'deaf') : e?.error === 'aborted' && !heard ? 'deaf' : 'error');
    r.onend = () => finish(heard ? 'empty' : 'deaf');
    timers.push(setTimeout(() => finish('timeout'), maxMs));
    signal?.addEventListener?.('abort', () => finish('cancel'), { once: true });
    try { r.start(); } catch (_) { finish('error'); }
  });
}

/** 带预热和递增重试的「听一次」。聋了会重试（300ms、1s），再不行返回 reason 'deaf' 交给调用方回退。 */
export async function listen(o = {}) {
  if (!hasSTT()) return { text: '', reason: 'unsupported' };
  if (sttDeafNow()) return { text: '', reason: 'deaf' };
  await warmMic();
  const delays = o.retries === 0 ? [] : [400]; // 一次重试就够判断；再多用户要干等
  let res = await listenOnceRaw(o);
  for (const d of delays) {
    if (res.reason !== 'deaf' || o.signal?.aborted) break;
    deafUntil = 0;
    await new Promise(r => setTimeout(r, d));
    res = await listenOnceRaw(o);
  }
  return res;
}
