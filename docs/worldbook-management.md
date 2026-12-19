# 世界书管线

关卡：`js/worldbook-engine.js`（触发/命中）、`js/apps/worldbook.js`（界面）、`js/preset.js`（提示词预设）。

- `assets/preset-default.json` 为内置预设；`preset.js` 只注入可安全解析的
  `chat_immersion_instruction` 条目与生成参数，其余场景条目保留但不注入普通聊天
- 未知 `{{宏}}` 一律清空，避免占位符污染输出
- 世界书条目增删后检查 `buildContext` 类逻辑的命中词与上下文拼装
- 预设导入/导出/恢复入口在设置页，改动预设结构要同步 `parsePreset` 校验
