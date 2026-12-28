/* ============================================================
   小手机「仓库」后端 · Cloudflare Worker
   ------------------------------------------------------------
   功能：两种登录并存——昵称+头像+密码注册/登录（密码 PBKDF2
   加盐哈希存储，不存明文；昵称唯一；分享显示自设昵称头像）与
   GitHub 登录；分享/浏览/搜索、点赞、评论（含楼中楼回复）、
   导入计数、内容更新（版本号递增，导入过的人能收到更新提醒；
   更新时可改分类，内容包和摘录跟着新分类走）。
   通知：别人点赞/评论你分享的内容、回复你的评论时，都会在
   notifications 表里留一条，仓库里显示未读数并可点进详情；
   自己对自己的操作不发通知。
   一个帖子可带多个文件（如同一主题几个颜色）：多文件打在
   同一个内容包里（顶层是第一个文件，其余在 variants），
   后端照常存整包，不用为多文件改接口或重新部署。
   预览图最多 9 张、顺序即展示顺序，第一张是主图（列表卡片
   显示主图，详情页可逐张看）；主图存在旧的 preview:<id> 键上，
   其余存在 preview:<id>:<序号>，旧前端和旧分享不受影响。
   分享者可设置下载条件（直接下载 / 点赞后 / 评论后 /
   点赞+评论后）：未满足时后端不下发内容包（表情包预览也一样），
   作者本人和已导入过的人更新不受限制（靠 imports 导入记录和
   导入时下发的签名回执校验，不是前端说了算）。
   文档类（人设/世界书/预设/三类主题）一律自动摘录内容前约
   300 字当预览随列表/详情下发，存 items.excerpt；写了简介的
   简介和摘录都显示。已有分享首次被浏览时读内容包自动补。
   下载条件未满足时不下发摘录，和内容包同一条线。
   已部署的旧后端把本文件整段换成新版重新部署，昵称登录、
   表情包、预设、线下主题分类、下载条件、内容预览摘录、
   评论回复、点赞/评论通知、多张预览图和更新改分类即可用：
   users 表缺的 nickname/password_hash 列会在首次注册/登录时
   自动补上，items 表缺的 download_gate/excerpt/preview_count
   列和 imports 表会在首次用到时自动补上，comments 表缺的
   回复列和 notifications 表也一样，不用手动改表（手动 SQL 见
   schema.sql 注释）；新分类不用改表，category 是文本列。
   分类：character 人设 / world 世界书 / preset 预设 /
         sticker 表情包 / desktop-theme 桌面主题 /
         chat-theme 聊天主题 / offline-theme 线下主题 /
         app 应用 / widget 小组件

   需要的绑定（在 Cloudflare 控制台或 wrangler.toml 里配）：
     D1 数据库绑定名：DB        （表结构见 schema.sql）
     KV 命名空间绑定名：FILES   （存内容包与预览图）
   需要的环境变量 / 密钥：
     GITHUB_CLIENT_ID      GitHub OAuth App 的 Client ID
     GITHUB_CLIENT_SECRET  GitHub OAuth App 的 Client Secret（密钥）
     SESSION_SECRET        任意一长串随机字符（密钥），用来签登录令牌
   可选变量：
     ALLOWED_ORIGINS  允许调用接口的小手机网址，逗号分隔，
                      如 https://zgfanfan.github.io
                      必填：不填时除本机调试外一律拒绝登录与接口调用
     ADMIN_LOGINS     管理员 GitHub 用户名，逗号分隔，可删任意内容/评论
   ============================================================ */

const CATEGORIES = ["character", "world", "preset", "sticker", "desktop-theme", "chat-theme", "offline-theme", "app", "widget"];
/* 下载条件四选一，分享/编辑时选，默认 free 直接下载 */
const DOWNLOAD_GATES = ["free", "like", "comment", "like_comment"];
const GATE_LABELS = { free: "直接下载", like: "点赞后下载",
  comment: "评论后下载", like_comment: "点赞+评论后下载" };
/* 文档类内容预览摘录：人设/世界书/预设/三类主题一律摘内容
   前约 300 字，简介和摘录都显示；表情包有整包预览、应用/
   小组件简介取作品描述，都不摘录。算法和前端保持一致 */
const DOC_CATEGORIES = ["character", "world", "preset",
  "desktop-theme", "chat-theme", "offline-theme"];
const EXCERPT_MAX = 300;
const MAX_PAYLOAD_BYTES = 6 * 1024 * 1024;   // 内容包上限 6MB
const MAX_PREVIEW_BYTES = 1536 * 1024;       // 每张预览图上限 1.5MB
const MAX_PREVIEWS = 9;                      // 预览图最多 9 张，第一张是主图
const MAX_AVATAR_BYTES = 512 * 1024;         // 头像上限 512KB（前端会先压缩）
const TOKEN_TTL = 30 * 24 * 3600;            // 登录令牌 30 天
const PBKDF2_ITERATIONS = 100000;            // 密码哈希迭代次数（存进哈希串，可调）

/* ---------- 基础工具 ---------- */
function b64urlEncode(bytes) {
  let s = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(str) {
  str = String(str).replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function textBytes(s) { return new TextEncoder().encode(s); }
function bytesText(b) { return new TextDecoder().decode(b); }

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw", textBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, textBytes(data));
  return b64urlEncode(new Uint8Array(sig));
}
async function signToken(env, payload) {
  const body = b64urlEncode(textBytes(JSON.stringify(payload)));
  const sig = await hmac(env.SESSION_SECRET, body);
  return body + "." + sig;
}
async function verifyToken(env, token) {
  if (!token || typeof token !== "string") return null;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const body = token.slice(0, dot), sig = token.slice(dot + 1);
  const expect = await hmac(env.SESSION_SECRET, body);
  if (expect.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expect.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const payload = JSON.parse(bytesText(b64urlDecode(body)));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}
function uid(prefix) {
  return prefix + "_" + Date.now().toString(36) +
    b64urlEncode(crypto.getRandomValues(new Uint8Array(9))).slice(0, 12);
}
function nowSec() { return Math.floor(Date.now() / 1000); }
function clampStr(v, n) { return String(v == null ? "" : v).slice(0, n); }

/* ---------- CORS ---------- */
function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "").split(",")
    .map(s => s.trim().replace(/\/$/, "")).filter(Boolean);
}
function isLocalOrigin(origin) {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
}
function corsHeaders(env, request) {
  const origin = request.headers.get("Origin") || "";
  const list = allowedOrigins(env);
  let allow = "";
  if (list.indexOf(origin) >= 0 || isLocalOrigin(origin)) allow = origin;
  const h = {
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Repo-Receipt",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (allow) h["Access-Control-Allow-Origin"] = allow;
  return h;
}
function originAllowed(env, origin) {
  /* 默认拒绝：ALLOWED_ORIGINS 没配时只放行本机调试来源。
     登录令牌会发回这个来源，放行任意网站等于谁都能骗走令牌。 */
  const list = allowedOrigins(env);
  const clean = String(origin || "").replace(/\/$/, "");
  return list.indexOf(clean) >= 0 || isLocalOrigin(clean);
}
function json(env, request, data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" },
      corsHeaders(env, request))
  });
}
function fail(env, request, status, message) {
  return json(env, request, { error: message }, status);
}

async function currentUser(env, request) {
  const auth = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+(.+)$/.exec(auth);
  if (!m) return null;
  const payload = await verifyToken(env, m[1]);
  if (!payload || !payload.sub) return null;
  return {
    id: payload.sub, login: payload.login || "",
    name: payload.name || payload.login || "",
    avatar: payload.avatar || "",
    provider: payload.provider || "github"
  };
}
function isAdmin(env, user) {
  /* 管理员只认 GitHub 账号：昵称账号 login 为空、provider 为 local，
     就算昵称和管理员 GitHub 用户名一样也拿不到管理权限。 */
  if (!user || user.provider === "local" || !user.login) return false;
  return String(env.ADMIN_LOGINS || "").split(",")
    .map(s => s.trim().toLowerCase()).filter(Boolean)
    .indexOf(String(user.login).toLowerCase()) >= 0;
}

/* ---------- 数据整形 ---------- */
function validGate(v) {
  return DOWNLOAD_GATES.indexOf(v) >= 0 ? v : "free";
}
/* ---------- 文档类内容预览摘录 ----------
   正文是【字段】分段格式时跳过名字/作用域/顺序这类元信息，
   直接摘描述/条目内容/系统提示；主题摘自由 CSS（去掉聊天
   主题第一行的结构声明）；没结构的纯文本摘开头。 */
function cleanExcerptText(text) {
  return String(text || "").replace(/\r\n?/g, "\n")
    .replace(/data:[^\s"')]+/g, "[图片数据]")
    .replace(/[A-Za-z0-9+/=]{160,}/g, "…")
    .replace(/^\s*-{3,}\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n").trim();
}
function excerptSections(text) {
  const parts = String(text || "").split(/【([^】]{1,20})】/);
  const out = [];
  if (parts[0] && parts[0].trim())
    out.push({ label: "", body: parts[0].trim() });
  for (let i = 1; i + 1 < parts.length; i += 2)
    out.push({ label: parts[i].trim(), body: (parts[i + 1] || "").trim() });
  return out;
}
function makeExcerpt(category, text) {
  const raw = cleanExcerptText(text);
  if (!raw) return "";
  let body = "";
  if (category.indexOf("-theme") > 0) {
    body = raw.replace(/\/\*\s*小手机结构[^*]*\*\//, "").trim();
  } else {
    const secs = excerptSections(raw);
    if (secs.length > 1 || (secs.length && secs[0].label)) {
      if (category === "character") {
        const want = ["描述", "人设", "角色描述", "角色设定", "人物设定",
          "设定", "外貌", "性格", "经历", "背景", "简介", "详细介绍"];
        body = secs.filter(s => want.indexOf(s.label) >= 0 && s.body)
          .map(s => s.body).join("\n\n");
        if (!body) body = secs.filter(s =>
          ["名字", "姓名", "年龄", "性别"].indexOf(s.label) < 0 && s.body)
          .map(s => s.body).join("\n\n");
      } else if (category === "world") {
        let title = "";
        const pairs = [];
        secs.forEach(s => {
          if (s.label === "条目名" || s.label === "标题") title = s.body;
          else if (s.label === "内容" && s.body)
            pairs.push((title ? title + "：" : "") + s.body);
        });
        body = pairs.join("\n\n");
        if (!body) body = secs.filter(s =>
          ["书名", "作用域", "绑定角色"].indexOf(s.label) < 0 && s.body)
          .map(s => s.body).join("\n\n");
      } else if (category === "preset") {
        body = secs.filter(s => (s.label === "系统提示"
          || s.label === "系统提示词" || s.label === "主提示"
          || s.label === "内容") && s.body)
          .map(s => s.body).join("\n\n");
        if (!body) body = secs.filter(s =>
          ["预设名", "名字", "名称", "温度", "top_p", "最大输出",
            "最大输出tokens", "上下文消息数", "上下文", "作用域",
            "绑定角色"].indexOf(s.label) < 0 && s.body)
          .map(s => s.body).join("\n\n");
      }
    }
  }
  body = cleanExcerptText(body) || raw;
  if (body.length > EXCERPT_MAX)
    body = body.slice(0, EXCERPT_MAX).replace(/\s+$/, "") + "…";
  return body;
}
function excerptFromPayload(category, payload) {
  if (DOC_CATEGORIES.indexOf(category) < 0) return "";
  let obj = payload;
  if (typeof obj === "string") {
    try { obj = JSON.parse(obj); } catch (e) { return ""; }
  }
  if (!obj || typeof obj !== "object") return "";
  const text = category.indexOf("-theme") > 0
    ? (obj.theme && typeof obj.theme === "object" ? obj.theme.css : "")
    : obj.text;
  return makeExcerpt(category, text || "");
}
/* 已有分享补摘录：excerpt 为 NULL（旧后端发的、还没算过）的
   文档类，读内容包算好存回；算出来是空串也存，免得每次浏览
   都重读内容包。补失败不挡列表/详情，下次浏览再试。 */
async function backfillExcerpts(env, rows) {
  const need = (rows || []).filter(r => r && r.excerpt == null
    && DOC_CATEGORIES.indexOf(r.category) >= 0);
  if (!need.length) return;
  await Promise.all(need.map(async r => {
    try {
      const payload = await env.FILES.get("payload:" + r.id);
      r.excerpt = payload == null ? ""
        : excerptFromPayload(r.category, payload);
      await env.DB.prepare("UPDATE items SET excerpt = ? WHERE id = ?")
        .bind(r.excerpt, r.id).run();
    } catch (e) { /* 下次浏览再补 */ }
  }));
}
function itemRow(r, liked, commented, imported, userId) {
  const gate = validGate(r.download_gate);
  /* 摘录是内容的一部分：下载条件未满足时不下发，和内容包
     同一条线；作者本人、已导入、已满足点赞/评论的才给 */
  const excerptOk = gate === "free"
    || (userId != null && r.author_id === userId) || !!imported
    || (gate === "like" && !!liked)
    || (gate === "comment" && !!commented)
    || (gate === "like_comment" && !!liked && !!commented);
  return {
    id: r.id, category: r.category, title: r.title, desc: r.desc,
    excerpt: excerptOk ? (r.excerpt || "") : "",
    version: r.version, likeCount: r.like_count, importCount: r.import_count,
    commentCount: r.comment_count, hasPreview: !!r.has_preview,
    /* 旧分享没有 preview_count（多图上线前发的）：有主图就算 1 张 */
    previewCount: r.preview_count > 0 ? Math.min(r.preview_count, MAX_PREVIEWS)
      : (r.has_preview ? 1 : 0),
    downloadGate: validGate(r.download_gate),
    createdAt: r.created_at * 1000, updatedAt: r.updated_at * 1000,
    author: { id: r.author_id, login: r.author_login || "",
      name: r.author_name || r.author_login || "", avatar: r.author_avatar || "" },
    liked: !!liked, commented: !!commented, imported: !!imported
  };
}
const ITEM_SELECT =
  "SELECT i.*, u.login AS author_login, u.name AS author_name, " +
  "u.avatar AS author_avatar FROM items i LEFT JOIN users u ON u.id = i.author_id ";

/* ---------- 下载条件 ----------
   items.download_gate 存四选一；imports 表记谁导入过（登录用户），
   导入成功时还下发一张签名回执存到导入者本机（没登录导入的
   直接下载也发），之后作者再改下载条件，已导入的人凭导入记录
   或回执更新不受限制。未满足时内容包接口直接 403 不下发，
   绕过前端直连接口也拿不到。 */
let gateSchemaReady = null;
function ensureGateSchema(env) {
  /* 旧后端升级：items 表可能还没有 download_gate/excerpt 列、
     也没有 imports 表，首次用到时自动补，站长只需更新 Worker
     代码。新装的表已有列，ALTER 会报错，忽略即可。excerpt
     允许 NULL：NULL 表示还没算过摘录，空串表示算过但没内容 */
  if (!gateSchemaReady) {
    gateSchemaReady = (async () => {
      try {
        await env.DB.prepare(
          "ALTER TABLE items ADD COLUMN download_gate TEXT NOT NULL DEFAULT 'free'"
        ).run();
      } catch (e) { /* 列已存在 */ }
      try {
        await env.DB.prepare(
          "ALTER TABLE items ADD COLUMN excerpt TEXT"
        ).run();
      } catch (e) { /* 列已存在 */ }
      try {
        await env.DB.prepare(
          "ALTER TABLE items ADD COLUMN preview_count INTEGER NOT NULL DEFAULT 0"
        ).run();
      } catch (e) { /* 列已存在 */ }
      await env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS imports (" +
        "item_id TEXT NOT NULL, user_id INTEGER NOT NULL, " +
        "version INTEGER NOT NULL DEFAULT 0, " +
        "created_at INTEGER NOT NULL DEFAULT 0, " +
        "updated_at INTEGER NOT NULL DEFAULT 0, " +
        "PRIMARY KEY (item_id, user_id))").run();
      await env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_imports_user " +
        "ON imports(user_id, updated_at DESC)").run();
    })().catch(err => { gateSchemaReady = null; throw err; });
  }
  return gateSchemaReady;
}
async function issueReceipt(env, itemId, version) {
  if (!env.SESSION_SECRET) return "";
  try {
    return await signToken(env, { typ: "repo-import", item: itemId,
      ver: version, exp: nowSec() + 5 * 365 * 24 * 3600 });
  } catch (e) { return ""; }
}
async function verifyReceipt(env, receipt, itemId) {
  if (!receipt || !env.SESSION_SECRET) return false;
  const payload = await verifyToken(env, receipt);
  return !!(payload && payload.typ === "repo-import" &&
    payload.item === itemId);
}
async function gateCheck(env, row, user, receipt) {
  const gate = validGate(row.download_gate);
  if (gate === "free") return { ok: true, gate: gate, missing: [] };
  if (user && row.author_id === user.id)
    return { ok: true, gate: gate, missing: [] };
  if (await verifyReceipt(env, receipt, row.id))
    return { ok: true, gate: gate, missing: [] };
  const needLike = gate === "like" || gate === "like_comment";
  const needComment = gate === "comment" || gate === "like_comment";
  let liked = false, commented = false;
  if (user) {
    const imp = await env.DB.prepare(
      "SELECT 1 AS x FROM imports WHERE item_id = ? AND user_id = ?"
    ).bind(row.id, user.id).first();
    if (imp) return { ok: true, gate: gate, missing: [] };
    if (needLike) {
      const like = await env.DB.prepare(
        "SELECT 1 AS x FROM likes WHERE item_id = ? AND user_id = ?"
      ).bind(row.id, user.id).first();
      liked = !!like;
    }
    if (needComment) {
      const cmt = await env.DB.prepare(
        "SELECT 1 AS x FROM comments WHERE item_id = ? AND author_id = ? LIMIT 1"
      ).bind(row.id, user.id).first();
      commented = !!cmt;
    }
  }
  const missing = [];
  if (needLike && !liked) missing.push("like");
  if (needComment && !commented) missing.push("comment");
  return { ok: !missing.length, gate: gate, missing: missing };
}
function gateFail(env, request, check, user) {
  const what = check.missing
    .map(m => m === "like" ? "点赞" : "评论").join("和");
  let message = "作者设置了「" + GATE_LABELS[check.gate] +
    "」，还差" + what + "，完成后再来导入";
  if (!user) message += "（点赞和评论需要先登录）";
  return json(env, request, { error: message, code: "download_gate",
    downloadGate: check.gate, missing: check.missing }, 403);
}

/* ---------- 评论回复 + 通知 ----------
   comments.parent_id 指向楼层根评论（根评论为 NULL），
   reply_to_id / reply_to_author_id 记具体回复的是哪条、谁的；
   楼中楼只嵌一层，回复回复也归到同一根评论下面，靠
   「回复 @某人」区分。notifications 记谁对谁的什么做了什么：
   type = like 点赞了你的分享 / comment 评论了你的分享 /
   reply 回复了你的评论。自己操作自己的不发。 */
let notifySchemaReady = null;
function ensureNotifySchema(env) {
  /* 旧后端升级：comments 缺回复列、没有 notifications 表，
     首次用到时自动补，站长只需更新 Worker 代码 */
  if (!notifySchemaReady) {
    notifySchemaReady = (async () => {
      const alters = [
        "ALTER TABLE comments ADD COLUMN parent_id TEXT",
        "ALTER TABLE comments ADD COLUMN reply_to_id TEXT",
        "ALTER TABLE comments ADD COLUMN reply_to_author_id INTEGER"
      ];
      for (const sql of alters) {
        try { await env.DB.prepare(sql).run(); }
        catch (e) { /* 列已存在 */ }
      }
      await env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_comments_parent " +
        "ON comments(parent_id, created_at ASC)").run();
      await env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS notifications (" +
        "id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, " +
        "actor_id INTEGER NOT NULL, type TEXT NOT NULL, " +
        "item_id TEXT NOT NULL, item_title TEXT NOT NULL DEFAULT '', " +
        "comment_id TEXT, text TEXT NOT NULL DEFAULT '', " +
        "is_read INTEGER NOT NULL DEFAULT 0, " +
        "created_at INTEGER NOT NULL DEFAULT 0)").run();
      await env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_notifications_user " +
        "ON notifications(user_id, created_at DESC)").run();
      await env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_notifications_unread " +
        "ON notifications(user_id, is_read)").run();
    })().catch(err => { notifySchemaReady = null; throw err; });
  }
  return notifySchemaReady;
}
async function notifyUser(env, recipientId, actorId, type, item,
    commentId, text) {
  if (!recipientId || recipientId === actorId) return;
  await env.DB.prepare(
    "INSERT INTO notifications (id, user_id, actor_id, type, " +
    "item_id, item_title, comment_id, text, is_read, created_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"
  ).bind(uid("ntf"), recipientId, actorId, type, item.id,
    clampStr(item.title, 60), commentId || null,
    clampStr(text, 120), nowSec()).run();
}
function commentRow(r) {
  return {
    id: r.id, text: r.text, createdAt: r.created_at * 1000,
    parentId: r.parent_id || null,
    replyToId: r.reply_to_id || null,
    replyToAuthor: r.reply_to_author_id ? {
      id: r.reply_to_author_id,
      login: r.reply_login || "",
      name: r.reply_name || r.reply_login || "",
      avatar: r.reply_avatar || ""
    } : null,
    author: { id: r.author_id, login: r.author_login || "",
      name: r.author_name || r.author_login || "",
      avatar: r.author_avatar || "" }
  };
}
const COMMENT_SELECT =
  "SELECT c.*, u.login AS author_login, u.name AS author_name, " +
  "u.avatar AS author_avatar, ru.login AS reply_login, " +
  "ru.name AS reply_name, ru.avatar AS reply_avatar " +
  "FROM comments c LEFT JOIN users u ON u.id = c.author_id " +
  "LEFT JOIN users ru ON ru.id = c.reply_to_author_id ";

/* ---------- GitHub 登录 ---------- */
async function authStart(env, request, url) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET)
    return new Response("后端还没配好：缺 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET / SESSION_SECRET。",
      { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const popup = url.searchParams.get("popup") === "1";
  const origin = (url.searchParams.get("origin") || "").replace(/\/$/, "");
  const ret = url.searchParams.get("return") || "";
  if (popup && !originAllowed(env, origin))
    return new Response("这个来源不在允许列表里（检查 ALLOWED_ORIGINS）。",
      { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (!popup) {
    let retOrigin = "";
    try { retOrigin = new URL(ret).origin; } catch (e) { /* 下面统一拒绝 */ }
    if (!retOrigin || !originAllowed(env, retOrigin))
      return new Response("返回地址不在允许列表里（检查 ALLOWED_ORIGINS）。",
        { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const state = await signToken(env, {
    popup: popup, origin: origin, ret: ret,
    nonce: uid("n"), exp: nowSec() + 600
  });
  const cb = url.origin + "/auth/callback";
  const gh = "https://github.com/login/oauth/authorize?client_id=" +
    encodeURIComponent(env.GITHUB_CLIENT_ID) +
    "&redirect_uri=" + encodeURIComponent(cb) +
    "&scope=" + encodeURIComponent("read:user") +
    "&state=" + encodeURIComponent(state);
  return Response.redirect(gh, 302);
}

async function authCallback(env, request, url) {
  const code = url.searchParams.get("code") || "";
  const state = await verifyToken(env, url.searchParams.get("state") || "");
  if (!code || !state)
    return new Response("登录链接已失效，回到小手机重新点登录。",
      { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code: code,
      redirect_uri: url.origin + "/auth/callback"
    })
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenData.access_token)
    return new Response("GitHub 授权失败，回到小手机重新点登录。",
      { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      "Authorization": "Bearer " + tokenData.access_token,
      "Accept": "application/vnd.github+json",
      "User-Agent": "xiaoshouji-repo"
    }
  });
  const gh = await userRes.json().catch(() => null);
  if (!gh || !gh.id)
    return new Response("没读到 GitHub 账号信息，回到小手机重新点登录。",
      { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const user = {
    id: gh.id, login: gh.login || "",
    name: gh.name || gh.login || "", avatar: gh.avatar_url || "",
    provider: "github"
  };
  await env.DB.prepare(
    "INSERT INTO users (id, login, name, avatar, created_at) VALUES (?, ?, ?, ?, ?) " +
    "ON CONFLICT(id) DO UPDATE SET login = excluded.login, name = excluded.name, avatar = excluded.avatar"
  ).bind(user.id, user.login, user.name, user.avatar, nowSec()).run();
  const token = await signToken(env, {
    sub: user.id, login: user.login, name: user.name, avatar: user.avatar,
    provider: "github", exp: nowSec() + TOKEN_TTL
  });
  if (state.popup) {
    const msg = JSON.stringify({ type: "xsj-repo-auth", token: token, user: user });
    const html = "<!doctype html><meta charset=\"utf-8\">" +
      "<title>登录成功</title><body style=\"font-family:sans-serif;padding:32px;text-align:center\">" +
      "<p>登录成功，正在回到小手机…</p><script>" +
      "try{window.opener&&window.opener.postMessage(" + msg + "," +
      JSON.stringify(state.origin) + ");}catch(e){}" +
      "setTimeout(function(){window.close();},300);" +
      "</script></body>";
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  const sep = state.ret.indexOf("#") >= 0 ? "&" : "#";
  return Response.redirect(state.ret + sep + "repo_token=" + encodeURIComponent(token), 302);
}

/* ---------- 昵称 + 头像 + 密码注册/登录 ----------
   与 GitHub 登录并存，写同一张 users 表：name=昵称、avatar=头像地址，
   分享/评论的作者显示直接用这两列，所以显示的是自设昵称头像。
   密码只存 PBKDF2 加盐哈希串 pbkdf2$迭代次数$盐$哈希，不存明文。
   昵称账号 id 用时间戳量级的大整数，和 GitHub 用户 id 不会撞。 */
let authSchemaReady = null;
function ensureAuthSchema(env) {
  /* 旧后端升级：users 表可能还没有这两列，首次注册/登录时自动补，
     站长只需更新 Worker 代码，不用手动改表。新装的表已有列，
     ALTER 会报错，忽略即可。 */
  if (!authSchemaReady) {
    authSchemaReady = (async () => {
      for (const col of ["nickname TEXT", "password_hash TEXT"]) {
        try {
          await env.DB.prepare("ALTER TABLE users ADD COLUMN " + col).run();
        } catch (e) { /* 列已存在 */ }
      }
      try {
        await env.DB.prepare(
          "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname " +
          "ON users(lower(nickname)) WHERE nickname IS NOT NULL").run();
      } catch (e) { /* 已存在或有重复昵称时靠注册前查重兜底 */ }
    })().catch(err => { authSchemaReady = null; throw err; });
  }
  return authSchemaReady;
}
async function pbkdf2(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey(
    "raw", textBytes(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: iterations },
    key, 256);
  return new Uint8Array(bits);
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return "pbkdf2$" + PBKDF2_ITERATIONS + "$" +
    b64urlEncode(salt) + "$" + b64urlEncode(hash);
}
async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = parseInt(parts[1], 10);
  if (!iterations || iterations < 1000 || iterations > 1000000) return false;
  let salt, expect;
  try { salt = b64urlDecode(parts[2]); expect = b64urlDecode(parts[3]); }
  catch (e) { return false; }
  const hash = await pbkdf2(password, salt, iterations);
  if (hash.length !== expect.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) diff |= hash[i] ^ expect[i];
  return diff === 0;
}
/* 昵称不存在时也跑一遍哈希校验，免得靠响应快慢猜出昵称存不存在 */
const DUMMY_PASSWORD_HASH = "pbkdf2$" + PBKDF2_ITERATIONS +
  "$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const RESERVED_NICKNAMES = ["admin", "administrator", "official",
  "官方", "小手机", "系统", "管理员", "站长"];
function validNickname(nickname) {
  const n = String(nickname || "").trim();
  const len = Array.from(n).length;
  if (len < 2 || len > 20) return "";
  if (!/^[\p{L}\p{N}_\-·]+$/u.test(n)) return "";
  if (RESERVED_NICKNAMES.indexOf(n.toLowerCase()) >= 0) return "";
  return n;
}
function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}
/* KV 计数限流：防批量注册和撞密码。KV 读写失败不挡正常登录。 */
async function rateCount(env, key) {
  try { return parseInt(await env.FILES.get(key), 10) || 0; }
  catch (e) { return 0; }
}
async function rateBump(env, key, ttlSec) {
  try {
    const n = (parseInt(await env.FILES.get(key), 10) || 0) + 1;
    await env.FILES.put(key, String(n), { expirationTtl: ttlSec });
  } catch (e) { /* 忽略 */ }
}
async function rateClear(env, key) {
  try { await env.FILES.delete(key); } catch (e) { /* 忽略 */ }
}
async function issueLocalToken(env, user) {
  return await signToken(env, {
    sub: user.id, login: "", name: user.name, avatar: user.avatar,
    provider: "local", exp: nowSec() + TOKEN_TTL
  });
}
async function authRegister(env, request) {
  if (!env.SESSION_SECRET)
    return fail(env, request, 500, "后端还没配好：缺 SESSION_SECRET");
  await ensureAuthSchema(env);
  const regKey = "ratelimit:register:" + clientIp(request);
  if (await rateCount(env, regKey) >= 10)
    return fail(env, request, 429, "注册太频繁了，稍后再试");
  const body = await request.json().catch(() => null);
  if (!body) return fail(env, request, 400, "请求内容解析失败");
  const nickname = validNickname(body.nickname);
  if (!nickname)
    return fail(env, request, 400, "昵称要 2–20 个字，只能用文字、数字、_、-、·");
  const password = String(body.password || "");
  if (password.length < 6 || password.length > 72)
    return fail(env, request, 400, "密码要 6–72 位");
  /* 昵称唯一（不分大小写）；也不能和已有 GitHub 用户名重名，
     免得冒充站长或别人。GitHub 显示名重名不管。 */
  const taken = await env.DB.prepare(
    "SELECT id FROM users WHERE lower(nickname) = lower(?) " +
    "OR (login <> '' AND lower(login) = lower(?)) LIMIT 1"
  ).bind(nickname, nickname).first();
  if (taken) return fail(env, request, 409, "这个昵称已经被用了，换一个");
  let avatar = null;
  if (body.avatarDataUrl) {
    avatar = decodePreview(body.avatarDataUrl);
    if (!avatar) return fail(env, request, 400, "头像格式不对");
    if (avatar.tooBig || avatar.bytes.length > MAX_AVATAR_BYTES)
      return fail(env, request, 413, "头像太大了（上限 512KB）");
  }
  const passwordHash = await hashPassword(password);
  let user = null;
  for (let attempt = 0; attempt < 3 && !user; attempt++) {
    const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const avatarPath = avatar ? "/api/users/" + id + "/avatar?v=1" : "";
    try {
      if (avatar) await env.FILES.put("avatar:" + id, avatar.bytes,
        { metadata: { type: avatar.type } });
      await env.DB.prepare(
        "INSERT INTO users (id, login, name, avatar, nickname, password_hash, created_at) " +
        "VALUES (?, '', ?, ?, ?, ?, ?)"
      ).bind(id, nickname, avatarPath, nickname, passwordHash, nowSec()).run();
      user = { id: id, login: "", name: nickname, avatar: avatarPath,
        provider: "local" };
    } catch (e) {
      if (avatar) await rateClear(env, "avatar:" + id);
      if (/unique|constraint/i.test(String(e && e.message || e))) {
        /* 昵称唯一索引或 id 撞了：先确认是不是昵称被抢注 */
        const again = await env.DB.prepare(
          "SELECT id FROM users WHERE lower(nickname) = lower(?) LIMIT 1"
        ).bind(nickname).first();
        if (again) return fail(env, request, 409, "这个昵称已经被用了，换一个");
        continue;
      }
      throw e;
    }
  }
  if (!user) return fail(env, request, 500, "注册没成功，再试一次");
  await rateBump(env, regKey, 3600);
  const token = await issueLocalToken(env, user);
  return json(env, request, { token: token, user: user }, 201);
}
async function authPasswordLogin(env, request) {
  if (!env.SESSION_SECRET)
    return fail(env, request, 500, "后端还没配好：缺 SESSION_SECRET");
  await ensureAuthSchema(env);
  const body = await request.json().catch(() => null);
  if (!body) return fail(env, request, 400, "请求内容解析失败");
  const nickname = String(body.nickname || "").trim().slice(0, 20);
  const password = String(body.password || "");
  if (!nickname || !password)
    return fail(env, request, 400, "先填昵称和密码");
  const failKey = "ratelimit:login:" + nickname.toLowerCase() +
    ":" + clientIp(request);
  if (await rateCount(env, failKey) >= 10)
    return fail(env, request, 429, "试太多次了，10 分钟后再来");
  const row = await env.DB.prepare(
    "SELECT id, name, avatar, password_hash FROM users " +
    "WHERE lower(nickname) = lower(?) AND password_hash IS NOT NULL LIMIT 1"
  ).bind(nickname).first();
  const ok = await verifyPassword(password,
    row ? row.password_hash : DUMMY_PASSWORD_HASH);
  if (!row || !ok) {
    await rateBump(env, failKey, 600);
    return fail(env, request, 401, "昵称或密码不对");
  }
  await rateClear(env, failKey);
  const user = { id: row.id, login: "", name: row.name,
    avatar: row.avatar || "", provider: "local" };
  const token = await issueLocalToken(env, user);
  return json(env, request, { token: token, user: user });
}
async function userAvatar(env, request, id) {
  const got = await env.FILES.getWithMetadata("avatar:" + id,
    { type: "arrayBuffer" });
  if (!got || !got.value) return fail(env, request, 404, "没有头像");
  return new Response(got.value, {
    headers: Object.assign({
      "Content-Type": (got.metadata && got.metadata.type) || "image/jpeg",
      "Cache-Control": "public, max-age=86400"
    }, corsHeaders(env, request))
  });
}

/* ---------- 内容接口 ---------- */
async function listItems(env, request, url, user) {
  await ensureGateSchema(env);
  const category = url.searchParams.get("category") || "";
  const q = clampStr(url.searchParams.get("q") || "", 60).trim();
  const sort = url.searchParams.get("sort") || "new";
  const limit = Math.min(60, Math.max(1, parseInt(url.searchParams.get("limit"), 10) || 30));
  const cursor = parseInt(url.searchParams.get("cursor"), 10) || 0;
  const where = [], binds = [];
  if (CATEGORIES.indexOf(category) >= 0) { where.push("i.category = ?"); binds.push(category); }
  if (q) {
    where.push("(i.title LIKE ? OR i.desc LIKE ? OR i.excerpt LIKE ? OR u.login LIKE ? OR u.name LIKE ?)");
    const like = "%" + q.replace(/[%_]/g, "") + "%";
    binds.push(like, like, like, like, like);
  }
  let order = "i.created_at DESC";
  if (sort === "hot") order = "(i.import_count * 2 + i.like_count * 3 + i.comment_count) DESC, i.created_at DESC";
  if (sort === "likes") order = "i.like_count DESC, i.created_at DESC";
  const sql = ITEM_SELECT +
    (where.length ? "WHERE " + where.join(" AND ") + " " : "") +
    "ORDER BY " + order + " LIMIT ? OFFSET ?";
  const rows = (await env.DB.prepare(sql).bind(...binds, limit + 1, cursor).all()).results || [];
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  let likedSet = {}, commentedSet = {}, importedSet = {};
  if (user && page.length) {
    const marks = page.map(() => "?").join(",");
    const ids = page.map(r => r.id);
    const sets = await Promise.all([
      env.DB.prepare(
        "SELECT item_id FROM likes WHERE user_id = ? AND item_id IN (" + marks + ")"
      ).bind(user.id, ...ids).all(),
      env.DB.prepare(
        "SELECT DISTINCT item_id FROM comments WHERE author_id = ? " +
        "AND item_id IN (" + marks + ")"
      ).bind(user.id, ...ids).all(),
      env.DB.prepare(
        "SELECT item_id FROM imports WHERE user_id = ? AND item_id IN (" + marks + ")"
      ).bind(user.id, ...ids).all()
    ]);
    (sets[0].results || []).forEach(r => { likedSet[r.item_id] = true; });
    (sets[1].results || []).forEach(r => { commentedSet[r.item_id] = true; });
    (sets[2].results || []).forEach(r => { importedSet[r.item_id] = true; });
  }
  await backfillExcerpts(env, page);
  return json(env, request, {
    items: page.map(r => itemRow(r, likedSet[r.id],
      commentedSet[r.id], importedSet[r.id], user ? user.id : null)),
    nextCursor: hasMore ? cursor + limit : null
  });
}

async function getItem(env, id) {
  return await env.DB.prepare(ITEM_SELECT + "WHERE i.id = ?").bind(id).first();
}

function decodePreview(dataUrl) {
  const m = /^data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=\s]+)$/
    .exec(String(dataUrl || ""));
  if (!m) return null;
  const bytes = b64urlDecode(m[2].replace(/\s/g, "").replace(/\+/g, "-").replace(/\//g, "_"));
  if (bytes.length > MAX_PREVIEW_BYTES) return { tooBig: true };
  return { bytes: bytes, type: "image/" + (m[1] === "jpg" ? "jpeg" : m[1]) };
}
/* 预览图 KV 键：第一张（主图）用旧键 preview:<id>，旧前端、
   旧分享的主图地址不变；第 2 张起 preview:<id>:1、:2…… */
function previewKey(id, index) {
  return index > 0 ? "preview:" + id + ":" + index : "preview:" + id;
}
/* 解析请求里带的预览图，返回：
   null            没带预览字段，更新时保持原样
   { list: [...] } 按顺序排好的图（空数组 = 清空全部预览图）
   { error, status } 格式不对/太大/张数超了
   新前端带 previews 数组，每项二选一：
     { dataUrl } 新上传的图；{ keep: 序号 } 保留原来的第几张
   （更新分享时调顺序/删图不用把旧图重新上传一遍）。
   旧前端的 previewDataUrl（单张）/ clearPreview 照常认。 */
async function resolvePreviews(env, body, itemId) {
  if (Array.isArray(body.previews)) {
    if (body.previews.length > MAX_PREVIEWS)
      return { error: "预览图最多 " + MAX_PREVIEWS + " 张", status: 400 };
    const list = [];
    for (const entry of body.previews) {
      if (entry && entry.dataUrl) {
        const img = decodePreview(entry.dataUrl);
        if (!img) return { error: "预览图格式不对", status: 400 };
        if (img.tooBig)
          return { error: "预览图太大了（每张上限 1.5MB）", status: 413 };
        list.push(img);
      } else if (entry && Number.isInteger(entry.keep) && itemId) {
        if (entry.keep < 0 || entry.keep >= MAX_PREVIEWS)
          return { error: "预览图顺序不对，重新选一下", status: 400 };
        const got = await env.FILES.getWithMetadata(
          previewKey(itemId, entry.keep), { type: "arrayBuffer" });
        if (!got || !got.value)
          return { error: "原来的预览图找不到了，重新上传一下", status: 400 };
        list.push({ bytes: got.value,
          type: (got.metadata && got.metadata.type) || "image/jpeg" });
      } else {
        return { error: "预览图格式不对", status: 400 };
      }
    }
    return { list: list };
  }
  if (body.previewDataUrl) {
    const img = decodePreview(body.previewDataUrl);
    if (!img) return { error: "预览图格式不对", status: 400 };
    if (img.tooBig)
      return { error: "预览图太大了（每张上限 1.5MB）", status: 413 };
    return { list: [img] };
  }
  if (body.clearPreview) return { list: [] };
  return null;
}
/* 按顺序写回全部预览图，并删掉原来多出来的旧图键。
   调用前 resolvePreviews 已把要保留的旧图读进内存，
   这里覆盖写不会把还没读的图冲掉。 */
async function writePreviews(env, id, list, oldCount) {
  for (let i = 0; i < list.length; i++)
    await env.FILES.put(previewKey(id, i), list[i].bytes,
      { metadata: { type: list[i].type } });
  for (let i = list.length; i < Math.max(oldCount || 0, list.length); i++)
    await env.FILES.delete(previewKey(id, i));
}

async function createItem(env, request, user) {
  await ensureGateSchema(env);
  const body = await request.json().catch(() => null);
  if (!body) return fail(env, request, 400, "请求内容解析失败");
  const category = String(body.category || "");
  if (CATEGORIES.indexOf(category) < 0) return fail(env, request, 400, "分类不对");
  if (body.downloadGate != null &&
      DOWNLOAD_GATES.indexOf(body.downloadGate) < 0)
    return fail(env, request, 400, "下载条件不对");
  const downloadGate = validGate(body.downloadGate);
  const title = clampStr(body.title, 60).trim();
  if (!title) return fail(env, request, 400, "先给它起个名字");
  const desc = clampStr(body.desc, 1000).trim();
  const payload = typeof body.payload === "string" ? body.payload
    : JSON.stringify(body.payload || null);
  if (!payload || payload === "null") return fail(env, request, 400, "没有可分享的内容");
  if (textBytes(payload).length > MAX_PAYLOAD_BYTES)
    return fail(env, request, 413, "内容太大了（上限 6MB），大图先压缩一下再分享");
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM items WHERE author_id = ? AND created_at > ?"
  ).bind(user.id, nowSec() - 3600).first();
  if (recent && recent.n >= 30) return fail(env, request, 429, "一小时内分享太多了，稍后再来");
  const previews = await resolvePreviews(env, body, "");
  if (previews && previews.error)
    return fail(env, request, previews.status, previews.error);
  const previewList = previews ? previews.list : [];
  const id = uid("item");
  const t = nowSec();
  await env.FILES.put("payload:" + id, payload);
  await writePreviews(env, id, previewList, 0);
  /* 文档类摘录后端自己从内容包算，不信前端传的，免得摘录和
     实际内容对不上；非文档类存空串 */
  const excerpt = excerptFromPayload(category, body.payload);
  await env.DB.prepare(
    "INSERT INTO items (id, author_id, category, title, desc, excerpt, " +
    "version, like_count, import_count, comment_count, has_preview, " +
    "preview_count, download_gate, created_at, updated_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, 1, 0, 0, 0, ?, ?, ?, ?, ?)"
  ).bind(id, user.id, category, title, desc, excerpt,
    previewList.length ? 1 : 0, previewList.length,
    downloadGate, t, t).run();
  const row = await getItem(env, id);
  return json(env, request,
    { item: itemRow(row, false, false, false, user.id) }, 201);
}

async function updateItem(env, request, user, id) {
  await ensureGateSchema(env);
  const row = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
  if (!row) return fail(env, request, 404, "这个内容不存在了");
  if (row.author_id !== user.id) return fail(env, request, 403, "只能更新自己分享的内容");
  const body = await request.json().catch(() => null);
  if (!body) return fail(env, request, 400, "请求内容解析失败");
  if (body.downloadGate != null &&
      DOWNLOAD_GATES.indexOf(body.downloadGate) < 0)
    return fail(env, request, 400, "下载条件不对");
  /* 更新可改分类：没带 category 保持原分类（旧前端兼容），
     带了就校验并换到新分类，摘录按新分类重算（见下） */
  if (body.category != null &&
      CATEGORIES.indexOf(String(body.category)) < 0)
    return fail(env, request, 400, "分类不对");
  const category = body.category != null
    ? String(body.category) : row.category;
  const downloadGate = body.downloadGate != null
    ? body.downloadGate : validGate(row.download_gate);
  const title = clampStr(body.title != null ? body.title : row.title, 60).trim() || row.title;
  const desc = clampStr(body.desc != null ? body.desc : row.desc, 1000).trim();
  /* 预览图先解析：保留的旧图要先读出来，之后覆盖写才不会冲掉 */
  const previews = await resolvePreviews(env, body, id);
  if (previews && previews.error)
    return fail(env, request, previews.status, previews.error);
  let version = row.version;
  let excerpt = row.excerpt;
  if (body.payload != null) {
    const payload = typeof body.payload === "string" ? body.payload
      : JSON.stringify(body.payload);
    if (!payload || payload === "null") return fail(env, request, 400, "没有可分享的内容");
    if (textBytes(payload).length > MAX_PAYLOAD_BYTES)
      return fail(env, request, 413, "内容太大了（上限 6MB）");
    await env.FILES.put("payload:" + id, payload);
    /* 内容换新摘录跟着重算；没带内容包的更新保留旧摘录，
       旧摘录还是 NULL 的下次浏览自动补 */
    excerpt = excerptFromPayload(category, body.payload);
    version = row.version + 1;
  } else if (category !== row.category) {
    /* 只改分类没带内容包：旧摘录是按旧分类算的，不能留；
       文档类置 NULL 下次浏览读内容包按新分类补，非文档类清空。
       分类变了对导入过的人也是更新，版本号跟着递增 */
    excerpt = DOC_CATEGORIES.indexOf(category) >= 0 ? null : "";
    version = row.version + 1;
  }
  let hasPreview = row.has_preview;
  let previewCount = row.preview_count > 0
    ? row.preview_count : (row.has_preview ? 1 : 0);
  if (previews) {
    await writePreviews(env, id, previews.list, previewCount);
    previewCount = previews.list.length;
    hasPreview = previewCount ? 1 : 0;
  }
  await env.DB.prepare(
    "UPDATE items SET category = ?, title = ?, desc = ?, excerpt = ?, " +
    "version = ?, has_preview = ?, preview_count = ?, " +
    "download_gate = ?, updated_at = ? WHERE id = ?"
  ).bind(category, title, desc, excerpt, version, hasPreview,
    previewCount, downloadGate, nowSec(), id).run();
  const fresh = await getItem(env, id);
  return json(env, request,
    { item: itemRow(fresh, false, false, false, user.id) });
}

async function deleteItem(env, request, user, id) {
  const row = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
  if (!row) return fail(env, request, 404, "这个内容不存在了");
  if (row.author_id !== user.id && !isAdmin(env, user))
    return fail(env, request, 403, "只能删除自己分享的内容");
  await ensureGateSchema(env);
  await ensureNotifySchema(env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM likes WHERE item_id = ?").bind(id),
    env.DB.prepare("DELETE FROM comments WHERE item_id = ?").bind(id),
    env.DB.prepare("DELETE FROM imports WHERE item_id = ?").bind(id),
    env.DB.prepare("DELETE FROM notifications WHERE item_id = ?").bind(id),
    env.DB.prepare("DELETE FROM items WHERE id = ?").bind(id)
  ]);
  await env.FILES.delete("payload:" + id);
  for (let i = 0; i < MAX_PREVIEWS; i++)
    await env.FILES.delete(previewKey(id, i));
  return json(env, request, { ok: true });
}

/* ---------- 路由 ---------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: corsHeaders(env, request) });
    try {
      if (path === "/" || path === "/api/health")
        return json(env, request, { ok: true, name: "xiaoshouji-repo",
          version: 7,
          features: ["github-login", "password-login", "sticker-category",
            "download-gate", "excerpt-preview", "comment-replies",
            "notifications", "multi-preview"] });
      if (path === "/auth/github") return await authStart(env, request, url);
      if (path === "/auth/callback") return await authCallback(env, request, url);
      if (path === "/api/auth/register" && request.method === "POST")
        return await authRegister(env, request);
      if (path === "/api/auth/login" && request.method === "POST")
        return await authPasswordLogin(env, request);
      const av = /^\/api\/users\/([^/]+)\/avatar$/.exec(path);
      if (av && request.method === "GET")
        return await userAvatar(env, request, decodeURIComponent(av[1]));

      const user = await currentUser(env, request);
      if (path === "/api/me") {
        if (!user) return fail(env, request, 401, "还没登录");
        return json(env, request, { user: user, admin: isAdmin(env, user) });
      }
      if (path === "/api/items" && request.method === "GET")
        return await listItems(env, request, url, user);
      if (path === "/api/items" && request.method === "POST") {
        if (!user) return fail(env, request, 401, "登录后才能分享");
        return await createItem(env, request, user);
      }
      if (path === "/api/my/items" && request.method === "GET") {
        if (!user) return fail(env, request, 401, "还没登录");
        await ensureGateSchema(env);
        const rows = (await env.DB.prepare(
          ITEM_SELECT + "WHERE i.author_id = ? ORDER BY i.updated_at DESC LIMIT 200"
        ).bind(user.id).all()).results || [];
        await backfillExcerpts(env, rows);
        return json(env, request, { items: rows.map(r =>
          itemRow(r, false, false, false, user.id)) });
      }
      if (path === "/api/updates/check" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const list = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
        const out = [];
        for (const entry of list) {
          const id = clampStr(entry && entry.id, 80);
          if (!id) continue;
          const row = await env.DB.prepare(
            "SELECT id, version, updated_at, title, category FROM items WHERE id = ?"
          ).bind(id).first();
          out.push(row
            ? { id: id, exists: true, version: row.version,
                updatedAt: row.updated_at * 1000, title: row.title,
                category: row.category,
                hasUpdate: row.version > (parseInt(entry.version, 10) || 0) }
            : { id: id, exists: false, hasUpdate: false });
        }
        return json(env, request, { updates: out });
      }

      /* 通知：未读数（桌面/仓库角标）、列表、标已读 */
      if (path === "/api/notifications/unread-count"
          && request.method === "GET") {
        if (!user) return fail(env, request, 401, "还没登录");
        await ensureNotifySchema(env);
        const row = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM notifications " +
          "WHERE user_id = ? AND is_read = 0").bind(user.id).first();
        return json(env, request,
          { unreadCount: row ? row.n : 0 });
      }
      if (path === "/api/notifications" && request.method === "GET") {
        if (!user) return fail(env, request, 401, "还没登录");
        await ensureNotifySchema(env);
        const limit = Math.min(100, Math.max(1,
          parseInt(url.searchParams.get("limit"), 10) || 50));
        const cursor = parseInt(url.searchParams.get("cursor"), 10) || 0;
        const rows = (await env.DB.prepare(
          "SELECT n.*, u.login AS actor_login, u.name AS actor_name, " +
          "u.avatar AS actor_avatar, i.title AS live_title, " +
          "i.category AS item_category FROM notifications n " +
          "LEFT JOIN users u ON u.id = n.actor_id " +
          "LEFT JOIN items i ON i.id = n.item_id " +
          "WHERE n.user_id = ? ORDER BY n.created_at DESC, n.rowid DESC " +
          "LIMIT ? OFFSET ?"
        ).bind(user.id, limit + 1, cursor).all()).results || [];
        const hasMore = rows.length > limit;
        const unread = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM notifications " +
          "WHERE user_id = ? AND is_read = 0").bind(user.id).first();
        return json(env, request, {
          notifications: rows.slice(0, limit).map(r => ({
            id: r.id, type: r.type, text: r.text,
            read: !!r.is_read, createdAt: r.created_at * 1000,
            commentId: r.comment_id || null,
            actor: { id: r.actor_id, login: r.actor_login || "",
              name: r.actor_name || r.actor_login || "",
              avatar: r.actor_avatar || "" },
            item: r.live_title == null ? null : {
              id: r.item_id, title: r.live_title,
              category: r.item_category || "" },
            itemId: r.item_id, itemTitle: r.item_title || ""
          })),
          nextCursor: hasMore ? cursor + limit : null,
          unreadCount: unread ? unread.n : 0
        });
      }
      if (path === "/api/notifications/read"
          && request.method === "POST") {
        if (!user) return fail(env, request, 401, "还没登录");
        await ensureNotifySchema(env);
        const body = await request.json().catch(() => ({}));
        if (body.all) {
          await env.DB.prepare(
            "UPDATE notifications SET is_read = 1 " +
            "WHERE user_id = ? AND is_read = 0").bind(user.id).run();
        } else {
          const ids = (Array.isArray(body.ids) ? body.ids : [])
            .map(v => clampStr(v, 80)).filter(Boolean).slice(0, 200);
          if (ids.length) {
            const marks = ids.map(() => "?").join(",");
            await env.DB.prepare(
              "UPDATE notifications SET is_read = 1 WHERE user_id = ? " +
              "AND id IN (" + marks + ")"
            ).bind(user.id, ...ids).run();
          }
        }
        const unread = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM notifications " +
          "WHERE user_id = ? AND is_read = 0").bind(user.id).first();
        return json(env, request,
          { ok: true, unreadCount: unread ? unread.n : 0 });
      }

      const m = /^\/api\/items\/([^/]+)(\/(payload|preview|like|import-claim|import|comments)(?:\/(\d+))?)?$/.exec(path);
      if (m) {
        const id = decodeURIComponent(m[1]);
        const sub = m[3] || "";
        /* 只有预览图带序号：/preview 是主图，/preview/1 是第二张…… */
        if (m[4] != null && sub !== "preview")
          return fail(env, request, 404, "接口不存在");
        if (!sub && request.method === "GET") {
          await ensureGateSchema(env);
          const row = await getItem(env, id);
          if (!row) return fail(env, request, 404, "这个内容不存在了");
          let liked = false, commented = false, imported = false;
          if (user) {
            const flags = await Promise.all([
              env.DB.prepare(
                "SELECT 1 AS x FROM likes WHERE item_id = ? AND user_id = ?"
              ).bind(id, user.id).first(),
              env.DB.prepare(
                "SELECT 1 AS x FROM comments WHERE item_id = ? " +
                "AND author_id = ? LIMIT 1"
              ).bind(id, user.id).first(),
              env.DB.prepare(
                "SELECT 1 AS x FROM imports WHERE item_id = ? AND user_id = ?"
              ).bind(id, user.id).first()
            ]);
            liked = !!flags[0]; commented = !!flags[1];
            imported = !!flags[2];
          }
          await backfillExcerpts(env, [row]);
          return json(env, request, { item: itemRow(row, liked,
            commented, imported, user ? user.id : null) });
        }
        if (!sub && request.method === "PUT") {
          if (!user) return fail(env, request, 401, "还没登录");
          return await updateItem(env, request, user, id);
        }
        if (!sub && request.method === "DELETE") {
          if (!user) return fail(env, request, 401, "还没登录");
          return await deleteItem(env, request, user, id);
        }
        if (sub === "payload" && request.method === "GET") {
          await ensureGateSchema(env);
          const row = await env.DB.prepare(
            "SELECT id, author_id, download_gate, version FROM items WHERE id = ?"
          ).bind(id).first();
          if (!row) return fail(env, request, 404, "这个内容不存在了");
          /* 下载条件后端校验：未满足不下发内容，作者本人和
             已导入过的人（导入记录/回执）不受限制 */
          const check = await gateCheck(env, row, user,
            request.headers.get("X-Repo-Receipt") || "");
          if (!check.ok) return gateFail(env, request, check, user);
          const payload = await env.FILES.get("payload:" + id);
          if (payload == null) return fail(env, request, 404, "这个内容不存在了");
          return new Response(payload, {
            headers: Object.assign(
              { "Content-Type": "application/json; charset=utf-8" },
              corsHeaders(env, request))
          });
        }
        if (sub === "preview" && request.method === "GET") {
          const idx = m[4] == null ? 0 : parseInt(m[4], 10);
          if (!(idx >= 0 && idx < MAX_PREVIEWS))
            return fail(env, request, 404, "没有预览图");
          const got = await env.FILES.getWithMetadata(previewKey(id, idx),
            { type: "arrayBuffer" });
          if (!got || !got.value) return fail(env, request, 404, "没有预览图");
          return new Response(got.value, {
            headers: Object.assign({
              "Content-Type": (got.metadata && got.metadata.type) || "image/jpeg",
              "Cache-Control": "public, max-age=300"
            }, corsHeaders(env, request))
          });
        }
        if (sub === "like" && request.method === "POST") {
          if (!user) return fail(env, request, 401, "登录后才能点赞");
          await ensureNotifySchema(env);
          const row = await env.DB.prepare(
            "SELECT id, author_id, title FROM items WHERE id = ?")
            .bind(id).first();
          if (!row) return fail(env, request, 404, "这个内容不存在了");
          const existing = await env.DB.prepare(
            "SELECT 1 AS x FROM likes WHERE item_id = ? AND user_id = ?"
          ).bind(id, user.id).first();
          if (existing) {
            await env.DB.batch([
              env.DB.prepare("DELETE FROM likes WHERE item_id = ? AND user_id = ?")
                .bind(id, user.id),
              env.DB.prepare("UPDATE items SET like_count = MAX(0, like_count - 1) WHERE id = ?")
                .bind(id),
              /* 取消点赞时把还没被看到的点赞通知撤掉，
                 已经看过的留着当记录 */
              env.DB.prepare(
                "DELETE FROM notifications WHERE type = 'like' " +
                "AND item_id = ? AND actor_id = ? AND is_read = 0")
                .bind(id, user.id)
            ]);
          } else {
            await env.DB.batch([
              env.DB.prepare("INSERT INTO likes (item_id, user_id, created_at) VALUES (?, ?, ?)")
                .bind(id, user.id, nowSec()),
              env.DB.prepare("UPDATE items SET like_count = like_count + 1 WHERE id = ?")
                .bind(id)
            ]);
            /* 同一个人对同一条只通知一次：取消后重点赞、
               旧通知已被看过时不重复打扰作者 */
            const seen = await env.DB.prepare(
              "SELECT 1 AS x FROM notifications WHERE type = 'like' " +
              "AND item_id = ? AND actor_id = ? LIMIT 1")
              .bind(id, user.id).first();
            if (!seen)
              await notifyUser(env, row.author_id, user.id,
                "like", row, null, "");
          }
          const fresh = await env.DB.prepare(
            "SELECT like_count FROM items WHERE id = ?").bind(id).first();
          return json(env, request,
            { liked: !existing, likeCount: fresh ? fresh.like_count : 0 });
        }
        if (sub === "import" && request.method === "POST") {
          await ensureGateSchema(env);
          const row = await env.DB.prepare(
            "SELECT id, author_id, download_gate, version FROM items WHERE id = ?"
          ).bind(id).first();
          if (!row) return fail(env, request, 404, "这个内容不存在了");
          /* 计数和记导入记录前同样校验，免得没满足条件的人
             先记一笔导入记录再绕过下载条件 */
          const check = await gateCheck(env, row, user,
            request.headers.get("X-Repo-Receipt") || "");
          if (!check.ok) return gateFail(env, request, check, user);
          const stmts = [
            env.DB.prepare(
              "UPDATE items SET import_count = import_count + 1 WHERE id = ?"
            ).bind(id)
          ];
          if (user) {
            const t = nowSec();
            stmts.push(env.DB.prepare(
              "INSERT INTO imports (item_id, user_id, version, " +
              "created_at, updated_at) VALUES (?, ?, ?, ?, ?) " +
              "ON CONFLICT(item_id, user_id) DO UPDATE SET " +
              "version = excluded.version, updated_at = excluded.updated_at"
            ).bind(id, user.id, row.version, t, t));
          }
          await env.DB.batch(stmts);
          const fresh = await env.DB.prepare(
            "SELECT import_count FROM items WHERE id = ?").bind(id).first();
          return json(env, request, {
            importCount: fresh ? fresh.import_count : 0,
            receipt: await issueReceipt(env, id, row.version)
          });
        }
        if (sub === "import-claim" && request.method === "POST") {
          /* 补记导入：下载条件上线前就导入过的人，本机有记录但
             后端没有。当前能下载（直接下载/已满足/作者本人）才
             补记并下发回执，之后作者改条件更新不受限制；没满足
             的补不了，和直接下载同一个门槛，不构成绕过。 */
          await ensureGateSchema(env);
          const row = await env.DB.prepare(
            "SELECT id, author_id, download_gate, version FROM items WHERE id = ?"
          ).bind(id).first();
          if (!row) return fail(env, request, 404, "这个内容不存在了");
          const check = await gateCheck(env, row, user,
            request.headers.get("X-Repo-Receipt") || "");
          if (!check.ok) return gateFail(env, request, check, user);
          if (user) {
            const t = nowSec();
            await env.DB.prepare(
              "INSERT INTO imports (item_id, user_id, version, " +
              "created_at, updated_at) VALUES (?, ?, ?, ?, ?) " +
              "ON CONFLICT(item_id, user_id) DO UPDATE SET " +
              "updated_at = excluded.updated_at"
            ).bind(id, user.id, row.version, t, t).run();
          }
          return json(env, request, { ok: true,
            receipt: await issueReceipt(env, id, row.version) });
        }
        if (sub === "comments" && request.method === "GET") {
          await ensureNotifySchema(env);
          const limit = Math.min(100, Math.max(1,
            parseInt(url.searchParams.get("limit"), 10) || 50));
          const cursor = parseInt(url.searchParams.get("cursor"), 10) || 0;
          /* 按楼层分页：根评论最新在前，每层下面的回复
             按时间正序整层带回，翻页不会把一层拆开 */
          const roots = (await env.DB.prepare(
            COMMENT_SELECT +
            "WHERE c.item_id = ? AND c.parent_id IS NULL " +
            "ORDER BY c.created_at DESC, c.rowid DESC LIMIT ? OFFSET ?"
          ).bind(id, limit + 1, cursor).all()).results || [];
          const hasMore = roots.length > limit;
          const page = roots.slice(0, limit);
          let replies = [];
          if (page.length) {
            const marks = page.map(() => "?").join(",");
            replies = (await env.DB.prepare(
              COMMENT_SELECT +
              "WHERE c.item_id = ? AND c.parent_id IN (" + marks + ") " +
              "ORDER BY c.created_at ASC, c.rowid ASC"
            ).bind(id, ...page.map(r => r.id)).all()).results || [];
          }
          return json(env, request, {
            comments: page.concat(replies).map(commentRow),
            nextCursor: hasMore ? cursor + limit : null
          });
        }
        if (sub === "comments" && request.method === "POST") {
          if (!user) return fail(env, request, 401, "登录后才能评论");
          await ensureNotifySchema(env);
          const body = await request.json().catch(() => ({}));
          const text = clampStr(body.text, 500).trim();
          if (!text) return fail(env, request, 400, "先写点什么");
          const row = await env.DB.prepare(
            "SELECT id, author_id, title FROM items WHERE id = ?")
            .bind(id).first();
          if (!row) return fail(env, request, 404, "这个内容不存在了");
          /* 回复：replyToId 是具体回复的那条（根评论或楼中楼
             都行），parentId 归到它的楼层根评论下，只嵌一层 */
          let parentId = null, replyTo = null;
          const replyToId = clampStr(body.replyToId, 80);
          if (replyToId) {
            replyTo = await env.DB.prepare(
              "SELECT c.*, u.login AS author_login, " +
              "u.name AS author_name, u.avatar AS author_avatar " +
              "FROM comments c LEFT JOIN users u ON u.id = c.author_id " +
              "WHERE c.id = ? AND c.item_id = ?")
              .bind(replyToId, id).first();
            if (!replyTo)
              return fail(env, request, 404, "回复的那条评论不存在了");
            parentId = replyTo.parent_id || replyTo.id;
          }
          const recent = await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM comments WHERE author_id = ? AND created_at > ?"
          ).bind(user.id, nowSec() - 600).first();
          if (recent && recent.n >= 30)
            return fail(env, request, 429, "评论太频繁了，稍后再来");
          const cid = uid("cmt");
          await env.DB.batch([
            env.DB.prepare(
              "INSERT INTO comments (id, item_id, author_id, text, " +
              "parent_id, reply_to_id, reply_to_author_id, created_at) " +
              "VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
            ).bind(cid, id, user.id, text, parentId,
              replyTo ? replyTo.id : null,
              replyTo ? replyTo.author_id : null, nowSec()),
            env.DB.prepare(
              "UPDATE items SET comment_count = comment_count + 1 WHERE id = ?").bind(id)
          ]);
          /* 通知：回复先通知被回复的人；分享作者不是回复者
             本人、也不是被回复的人时，再通知作者有人评论。
             根评论只通知作者。自己回自己/评自己不发 */
          if (replyTo)
            await notifyUser(env, replyTo.author_id, user.id,
              "reply", row, cid, text);
          if (!replyTo || row.author_id !== replyTo.author_id)
            await notifyUser(env, row.author_id, user.id,
              "comment", row, cid, text);
          return json(env, request, {
            comment: {
              id: cid, text: text, createdAt: Date.now(),
              parentId: parentId,
              replyToId: replyTo ? replyTo.id : null,
              replyToAuthor: replyTo ? {
                id: replyTo.author_id,
                login: replyTo.author_login || "",
                name: replyTo.author_name || replyTo.author_login || "",
                avatar: replyTo.author_avatar || ""
              } : null,
              author: { id: user.id, login: user.login, name: user.name,
                avatar: user.avatar }
            },
            commented: true
          }, 201);
        }
      }
      const cm = /^\/api\/comments\/([^/]+)$/.exec(path);
      if (cm && request.method === "DELETE") {
        if (!user) return fail(env, request, 401, "还没登录");
        await ensureNotifySchema(env);
        const cid = decodeURIComponent(cm[1]);
        const row = await env.DB.prepare("SELECT * FROM comments WHERE id = ?")
          .bind(cid).first();
        if (!row) return fail(env, request, 404, "这条评论不存在了");
        if (row.author_id !== user.id && !isAdmin(env, user))
          return fail(env, request, 403, "只能删除自己的评论");
        /* 删根评论时整层回复一起删，评论数按实际删掉的条数扣；
           指向这些评论的通知也一并清掉，免得点进去扑空 */
        const kids = row.parent_id ? [] : ((await env.DB.prepare(
          "SELECT id FROM comments WHERE parent_id = ?")
          .bind(cid).all()).results || []);
        const goneIds = [cid].concat(kids.map(k => k.id));
        const marks = goneIds.map(() => "?").join(",");
        await env.DB.batch([
          env.DB.prepare(
            "DELETE FROM comments WHERE id IN (" + marks + ")")
            .bind(...goneIds),
          env.DB.prepare(
            "DELETE FROM notifications WHERE comment_id IN (" + marks + ")")
            .bind(...goneIds),
          env.DB.prepare(
            "UPDATE items SET comment_count = MAX(0, comment_count - ?) WHERE id = ?")
            .bind(goneIds.length, row.item_id)
        ]);
        /* 删掉自己最后一条评论后，评论后下载要重新锁定，
           把还剩没剩自己的评论告诉前端 */
        const left = await env.DB.prepare(
          "SELECT 1 AS x FROM comments WHERE item_id = ? AND author_id = ? LIMIT 1"
        ).bind(row.item_id, user.id).first();
        return json(env, request, { ok: true, commented: !!left,
          deletedCount: goneIds.length });
      }
      return fail(env, request, 404, "接口不存在");
    } catch (err) {
      return fail(env, request, 500, "后端出错了：" + (err && err.message || err));
    }
  }
};
