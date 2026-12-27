# 开工必读 · 小手机 Mini Phone

每次动手改代码前先读这一页。规则写短，遇到反复出现的坑就补一条。

## 这是什么
纯前端 PWA，模拟一部手机，和 AI 角色（多个）聊天、生活。用用户自己的 API Key（`js/api.js`）。
线上：https://carreirashayla934-byte.github.io/lover/ （GitHub Pages，main 分支根目录，推送后约 30 秒生效）

## 文档地图
| 主题 | 文件 |
|---|---|
| 视觉语言（黑白极简） | docs/ui-language.md，变量在 css/tokens.css |
| 记忆系统 | docs/memory-system-overview.md |
| 世界书管线 | docs/worldbook-management.md |
| 用户空间（身份） | docs/user-spaces.md |
| 部署 | 部署说明.md |

## 目录分工
- `index.html` 入口；`js/main.js` 启动；`js/registry.js` 注册 App；`js/router.js` 开窗
- `js/apps/*.js` 每个 App 一个文件，只管界面和交互
- `js/store.js` **唯一**的数据出入口（IndexedDB + kv）；别的文件不直接碰 indexedDB / localStorage
- `js/api.js` 调模型；`js/system/prompt-assembler.js` 拼提示词；`js/system/app-engine.js` 的 `generateForApp` 给各 App 生成内容
- `js/system/*` 跨 App 的系统能力（音乐播放 music-player、好友申请、日记、一起听、zip…）
- `js/yyk-engines/*` 后台引擎；`js/event-bridge.js` 横幅与桌面角标
- `js/apps/chat.js` 消息 App 主体（讯息列表 renderMsg、单聊 showThread、加号菜单/转账/图片）；拆出去的部分在 `js/apps/chat/`：
  - `view-base.js` 贴底滚动、键盘适配、时间格式、头像
  - `settings-panel.js` 「···」聊天设置的 DOM 和接线
  - `solo-settings.js` 单聊设置 + 测试与诊断（`createSoloSettings(D)` 注入依赖）
  - `profile-page.js` Myself 个人页（`createProfilePage(D)`）
  - `segments.js` AI 分段气泡播放、翻译条、会话排序
  - `group/` 群聊整套：`gdata.js` 数据（群记录 groupChats、消息 groupMessages、作息 persona.schedule、红包/钱包）、`gengine.js` 一轮 AI（JSON 动作：text/sticker/voice/image/location/transfer/redpacket/grab/accept/return/vote/poll/relay/dm）、`glist.js` 列表+建群+编辑资料、`groom.js` 聊天页、`gsettings.js` 设置+成员、`index.js` 入口（叠层页 `D.page`）。样式 `css/group-chat.css`。
    - 只有在线（按作息）且没被禁言的角色发言；没配 API 不写任何内容。角色私信写进 TA 的单聊，群里只留「X 私信了你」。
- `css/` 按 App 分文件；新组件优先用 tokens 变量

## 硬规则
1. **多 AI**：所有功能按角色走。角色名单来自 Chats（`listRoster`）。聊天用 `chat.personaId`，其他 App 跟 `window.pbSystemCtx.roleId`，顶栏放角色胶囊。不要只认「当前人设」。
2. **没有 API 不造假**：后台引擎和生成按钮在没配 Key 时只提示，不写占位内容。
3. **存储**：聊天、角色、记忆、各 App 存档进 IndexedDB；localStorage 只放少量开关（kv 会双写）。图片、音频存 Blob 进 `media`，记录里只存 media id，显示时再读。别把 base64 塞进记录。
4. **新增仓库**：在 `store.js` 的 schema 和 `DATA_STORES` 里都加上；`datamanage.js` 的 MODULES 归个类（漏了会自动进「其他」，但最好手动归）。
5. **用户能创建的东西，一起做编辑和删除；能开启的功能，一起做关闭。**
6. **版本戳**：改了任何 js/css，全局替换 `?v=YYYYMMDDHHMMSS`（`grep -rl` + `sed`），不然手机缓存不更新。
7. **iOS 注意**：文件选择器 `accept` 要带扩展名（.mp3 .m4a…）；File 存 IndexedDB 前先 `arrayBuffer()` 再包成 Blob；下载优先走 `navigator.share`。
8. **音乐 App** 用自己那套细线图标（music.js 里的 MI），不跟全局图标包。
9. 文件太长就按功能拆，拆完检查原功能。闭包里的代码拆出去用 `createX(D)` 传依赖，被拆出的函数在原处留一个同名转发函数（避免先用后定义）。拆完用 eslint `no-undef` 查一遍漏掉的变量。
10. 改完先 `node --check`，再用 playwright 跑对应测试截图看一眼。

## 备份
设置 › 数据管理：「整合导出」出一个 .zip（data.json + media/ 原文件），导入同时认 .zip 和旧 .json。换设备、换浏览器、换网址都靠它。

## 2026-12-21
- 单聊回复默认走 js/apps/chat/reply-lean.js（剧本体上下文，一轮只打 1 次 API）。新增注入内容先想清楚 token，不要在 lean 路径里重复塞聊天记录。
- 玻璃质感是全局的：#phone[data-glass-tex]（css/glass-tex.css）。新 UI 的卡片/开关沿用 --lg-* 变量即可自动跟随。
- applyChatPage 会被实时总线高频调用：里面不许做「先清空再异步重建」的 DOM/背景操作。

- 图标规则（用户 2026-12-21）：新 UI 用自己的细线内联 SVG，不用用户的图标包 icon()/ui-icons-58，除非用户点名要用。

## 2026-12-26 新增
- 消息撤回/编辑：消息 `extra.recalled {at,text,seen}` / `extra.edited {at,from,seen}`；reply-lean 的 lineOf 按 seen 告诉 TA 看没看到原文。
- 记忆：memories 新字段 `certain`（false=推测）、`promise {due,who,done}`；memory-engine 的 `openPromises / promiseWhen / memLine`；formatInjection 先出【你们的约定】。
- 节日：persona-rituals `festivalsToday`（农历节 2026–2030 用表，Intl 中国历在朔日贴近午夜时会差一天）；buildTimeBlock 带上节日。
- TA 过日子：`js/system/char-life.js`，表 lifeEvents（DB_VER 14），proactive 每分钟 tick；开关 soloSet:<chatId>:charLife。
- 热搜：`js/system/hot-topics.js`，60s API v3 `?format=text`，kv hotCache 两小时；开关 soloSet:<chatId>:hotTopics。
- 人设码：`js/system/persona-share.js`（deflate-raw + base64url，前缀「小手机人设码:」，sid 用来识别同一角色）。
- 云端备份：cloud-backup.js `type` = rest / github / webdav；备份前删掉 kv cloudBackupCfg。
- 音色：`js/system/tts.js`（system / minimax / openai 兼容），语音消息和通话都走 `TTS.speak`；iOS 要在点击里先 `TTS.unlock()`。
- 首次引导：`js/system/quick-setup.js`（kv quickSetupShown）；聊天「还没配置 API」提示里也能打开。
- 后台推送：`server/push-pages/_worker.js`（Cloudflare Pages 高级模式，KV 绑定 PUSH + 密钥 SECRET；不带内容的 VAPID 推送，SW 去 /pending 取文字）；Pages 没有 Cron，由 `server/push-cron/worker.js`（只管定时的 Worker，变量 PAGES_URL/SECRET）每 10 分钟 POST /tick，也可用外部定时服务 POST /tick?s=SECRET。客户端 `js/system/push-client.js`（kv pushCfg，只填项目名自动补 .pages.dev；SW 读 Cache Storage「pb-push-cfg」）。网页在线时不发（aliveAt）。2026-12-27 从 workers.dev 迁走：国内连不上。
- 识图接口：`js/system/vision.js`（kv visionApis 多个按顺序试、Key 空用聊天 Key；visionDescPrompt）。发图后后台描述写进 extra.caption/captionBy，回复前 waitPending。设置在功能中心/总设置「图片识别」。
- 小组件库：`desk-widgets.js` openAddSheet = 仿 iOS 深色抽屉（实时预览、搜索、下拉关闭、逐个浮现、选中后新组件 dw-w--new 弹出、删除 is-gone 缩没），样式 css/desk-widgets.css「dwg-」。尊重 prefers-reduced-motion。
- 音效库：`assets/sfx/*.mp3`（Kenney CC0，许可证在同目录）；`sound.js` LIBRARY + 每种场景可选（kv fhSoundPick_<kind>），场景 send/receive/key/sheetOpen/sheetClose/widgetAdd/widgetDel，调用 window.fhBeep(kind)。
- 转场手势：`js/motion-gestures.js`（window.pbMotion）：左边缘侧滑返回（子页点它的返回按钮，否则 closeApp，底层 0.3× 视差+由暗变亮）、景深弹层 depthOpen/depthClose/depth(p,{drag})（背景 0.92×、压暗 34%，样式在 motion.css）、launchFrom(el) 让下一次 openApp 从小组件卡片放大。新弹层记得调 depthOpen/depthClose 并加进 OPEN_SHEETS。转账/亲属卡新卡片 cc-flip-in 3D 翻转。
- 混排：deskWidgets item 带 page/row/col 时放在 App 页（main.js renderPlacedWidgets、capOf/startOf 分页按格子扣容量；DW.freeSpot/moveTo/removeItem/itemHtml）。小 2×2、整行 4×2，一页 3 行。

## 2026-12-27 开屏
- 开屏两种：白色（默认，照用户参考图：纸白细点 + 黑色星空画框 + 灰色颗粒月亮 + 墨框铺开动画）/ 黑色（原星空壁纸 + 照片）。kv `bootStyle`（'white'|'black'），美化 › 开屏动画切换。
- 风格必须首帧前定：index.html 里 #booting 开头的内联脚本只读 localStorage `mp:bootStyle` 写到 `data-boot`（store.js 还没加载，这是唯一例外，写入仍走 kvSet）。白色样式全在 css/booting.css 末尾 `.booting[data-boot="white"]`，额外层在 booting.js 的 paintWhiteExtras。
- 2026-12-27 开屏月亮改用 NASA SVS 真实月面照片（assets/moon/moon-real.webp，公有领域）按月相裁切；开屏文字统一宋体（assets/fonts/boot-song.woff2，思源宋体子集，OFL）
- 2026-12-27 液态玻璃动效 js/liquid-glass.js + css/liquid-glass.css：04 玻璃开关（全局 switch 类）、01 分段/导航栏拖动镜片、02 聊天 + 菜单改 iOS 信息式玻璃列表（自绘彩色圆图标，window.lgPlusMenu）。美化开关 kv lgMotion。
- 2026-12-27 桌面改固定格子（kv deskSlots {appId:{p,r,c}}），不自动排序；行数按屏幕高度自适应（DW.setRows）；拖到空格放下、落到图标上互换、拖出左右边缘去相邻页。角标按图标深浅自适应（event-bridge toneDot）。线条图标跟随全局玻璃。
- 2026-12-27 设置›模型接口 改成 Interface Card（用户给的 UI）+ 用量合页：多接口 kv apiIfaces/apiIfaceActive（选中写回主配置 baseUrl/apiKey/model），握手=真实测延迟，调用/tokens=真实 usage 按模型，参数 temperature/top_p/openai_max_tokens/systemPrompt，下方 Usage 用原 tk3 卡。样式 css/api-iface.css。
- 2026-12-27 钱包 App 改 iOS Wallet 深色叠卡（css/wallet-v.css）：零钱/亲属卡/送出的亲属卡/银行卡一张张叠，点开单卡、下滑或点底部那摞收回，下方按卡筛收支明细；数据仍走 system/wallet.js。
- 2026-12-27 glass-icons.js 补 creditcards/coin/bill/walletc（npm nucleo-glass 1.4.1，React 组件转 SVG 字符串），钱包卡角与明细用。
- 2026-12-27 后台保活 js/system/keepalive.js（kv keepAlive/keepAwake）：循环无声音频 + mediaSession 让浏览器后台不冻结，可选屏幕常亮；开关在 设置 › 通知。
- 2026-12-27 锁屏照用户截图重做（css/lock-ios.css + lockscreen.js）：白色大时间、日期+kv lockCaption、两格组件（未读/提醒）、深色通知卡、上滑出输入密码（kv lockPasscode，空=任意6位）。美化页可设。
- 2026-12-27 全局液态玻璃 js/system/global-glass.js：按用户发的 liquid-glass-note 指南思路，用 vendor/liquid-glass V2 材质给 Dock + .dw-card 做壁纸折射（共用壁纸坐标），kv optics 开关（美化）。指南仓库无授权，未抄代码。
- 2026-12-27 玻璃质感「深玻璃」= WebGL 液态玻璃（global-glass.js initDeep）：桌面强制开，设置页 .g-surf 按桌面壁纸折射；其它档位仍 CSS。
- 2026-12-27 设置页背景=桌面壁纸原图不磨砂(glass-tex.css 末尾)；LiquidGlass dom.js 补丁：targets 为空时不画（否则整屏折射）；glass.js 窗口直接子层恒为 g-page；聊天设置›外观›玻璃气泡开关 kv chatGlass。
