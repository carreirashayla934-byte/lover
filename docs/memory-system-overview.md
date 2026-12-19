# 记忆系统概览

关卡：`js/memory-engine.js`（引擎）、`js/vector-api.js`（单开 Embedding 接口）、`js/apps/memory.js`（界面）、`js/apps/settings.js`（向量接口配置页）、`js/store.js`（落库）。

- 主存档在 IndexedDB，轻量开关走 `kvGet/kvSet`（IndexedDB + localStorage 双写）
- 记忆条目不内嵌图片二进制，只留关联编号；显示时经 `getMedia()` 取 Blob
- 人设卡 `js/apps/persona.js`、名片 `js/apps/namecard.js` 与记忆共用头像媒体编号
- 改动记忆结构时，同步检查 `js/apps/datamanage.js` 的导出模块清单（`MODULES`）

## 向量记忆（单开）
- 配置键：`vecBaseUrl / vecApiKey / vecModel / vecDim / vecOn`，与主聊天 API（baseUrl/apiKey/model）完全隔离
- Embedding 走 OpenAI 兼容 `/v1/embeddings`，独立计 `embed:<model>` 用量
- 向量存 `memvec` store（id 同记忆条目 id，vec 浮点数组）；DB_VER=8
- 自动总结（chat.js `maybeAutoSummarize`）达轮数后总结近期对话 → `summarizeChat` 自动给新记忆补向量
- 注入上下文时 `buildMemoryContext` 用余弦相似度（语义命中 0~0.9）与关键词命中叠加排序
- 未配置 / 未启用接口时自动回退关键词检索；手动增删记忆会同步刷新单条向量
- 入口：设置 → 向量记忆接口（配置/测试/重建）；记忆 App → 设置/管理（状态/重建该角色）
