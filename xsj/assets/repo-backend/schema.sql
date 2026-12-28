-- 小手机「仓库」后端 · D1 表结构
-- 在 Cloudflare 控制台打开你的 D1 数据库 → Console，把这整段粘贴进去执行一次。
-- 两种登录共用 users 表：GitHub 登录写 login/name/avatar；
-- 昵称+头像+密码注册写 nickname/password_hash，name=昵称、avatar=头像地址，
-- 分享和评论显示的就是自设昵称头像。密码只存 PBKDF2 加盐哈希，不存明文。
--
-- 已经部署过旧版后端的：不用重跑这份 SQL，把 Worker 代码更新为新版重新部署即可，
-- nickname/password_hash 两列会在首次注册/登录时自动补上，
-- items.download_gate/excerpt/preview_count 三列和 imports 表会在首次用到时自动补上，
-- comments 的回复列和 notifications 通知表也一样，
-- 已有文档类分享的内容预览摘录会在首次被浏览时自动算好存进 excerpt。
-- 想手动补也可以在 D1 Console 执行下面几句（每句只执行一次，重复执行会报错）：
--   ALTER TABLE users ADD COLUMN nickname TEXT;
--   ALTER TABLE users ADD COLUMN password_hash TEXT;
--   CREATE UNIQUE INDEX idx_users_nickname ON users(lower(nickname)) WHERE nickname IS NOT NULL;
--   ALTER TABLE items ADD COLUMN download_gate TEXT NOT NULL DEFAULT 'free';
--   ALTER TABLE items ADD COLUMN excerpt TEXT;
--   ALTER TABLE items ADD COLUMN preview_count INTEGER NOT NULL DEFAULT 0;
--   CREATE TABLE imports (item_id TEXT NOT NULL, user_id INTEGER NOT NULL,
--     version INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0,
--     updated_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (item_id, user_id));
--   ALTER TABLE comments ADD COLUMN parent_id TEXT;
--   ALTER TABLE comments ADD COLUMN reply_to_id TEXT;
--   ALTER TABLE comments ADD COLUMN reply_to_author_id INTEGER;
--   CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL,
--     actor_id INTEGER NOT NULL, type TEXT NOT NULL, item_id TEXT NOT NULL,
--     item_title TEXT NOT NULL DEFAULT '', comment_id TEXT,
--     text TEXT NOT NULL DEFAULT '', is_read INTEGER NOT NULL DEFAULT 0,
--     created_at INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,          -- GitHub 用户 id；昵称账号是时间戳量级的大整数，不会撞
  login TEXT NOT NULL DEFAULT '',  -- GitHub 用户名；昵称账号为空
  name TEXT NOT NULL DEFAULT '',   -- 显示名：GitHub 名字或自设昵称
  avatar TEXT NOT NULL DEFAULT '', -- 头像地址：GitHub 头像 URL 或 /api/users/<id>/avatar
  nickname TEXT,                   -- 昵称账号的登录昵称（唯一，不分大小写）；GitHub 账号为空
  password_hash TEXT,              -- PBKDF2 加盐哈希串；GitHub 账号为空
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname
  ON users(lower(nickname)) WHERE nickname IS NOT NULL;

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  author_id INTEGER NOT NULL,
  category TEXT NOT NULL,          -- character/world/preset/sticker/desktop-theme/chat-theme/offline-theme/app/widget
  title TEXT NOT NULL DEFAULT '',
  desc TEXT NOT NULL DEFAULT '',
  excerpt TEXT,                    -- 文档类内容预览摘录（前约 300 字）；NULL=还没算过，空串=算过但没内容
  version INTEGER NOT NULL DEFAULT 1,
  like_count INTEGER NOT NULL DEFAULT 0,
  import_count INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  has_preview INTEGER NOT NULL DEFAULT 0,   -- 有没有预览图（第一张是主图，列表显示主图）
  preview_count INTEGER NOT NULL DEFAULT 0, -- 预览图张数（最多 9 张，图存 KV：preview:<id>、preview:<id>:1……；旧分享为 0 但 has_preview=1 时按 1 张算）
  download_gate TEXT NOT NULL DEFAULT 'free', -- 下载条件：free 直接下载/like 点赞后/comment 评论后/like_comment 点赞+评论后
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_author ON items(author_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS likes (
  item_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  author_id INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  parent_id TEXT,                  -- 楼中楼：指向楼层根评论，根评论为空
  reply_to_id TEXT,                -- 具体回复的是哪条评论
  reply_to_author_id INTEGER,      -- 被回复的人
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_comments_item ON comments(item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id, created_at ASC);

-- 通知：别人点赞/评论你分享的内容、回复你的评论时留一条，
-- 仓库里显示未读数，点开列表能进详情。type: like/comment/reply
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,        -- 收通知的人
  actor_id INTEGER NOT NULL,       -- 做动作的人
  type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_title TEXT NOT NULL DEFAULT '',
  comment_id TEXT,                 -- 相关评论（点赞为空）
  text TEXT NOT NULL DEFAULT '',   -- 评论内容摘录
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, is_read);

-- 谁导入过什么：作者后来改下载条件，已导入的人更新不受限制靠这张表
-- （没登录导入的人靠导入时下发的签名回执，存在他们本机）
CREATE TABLE IF NOT EXISTS imports (
  item_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,  -- 导入到的版本号
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_imports_user ON imports(user_id, updated_at DESC);
