# 用户空间与数据

关卡：`js/store.js`（唯一出入口）、`js/apps/datamanage.js`（占用/备份/清理）、`sw.js`（通知）。

- 数据都在浏览器本机：IndexedDB 为主存档，localStorage 只放少量开关与轻量偏好
- 媒体按 Blob 存 `media` 仓库，文字记录留关联编号；`exportModules()` 的
  `includeMedia` 控制是否把媒体转成 dataUrl 一起导出
- 备份导出为 `.json`，导入为 merge 模式，入口与导出放在同一处
- 换设备/换浏览器/换网址靠导出备份带走记录；保存失败或空间不足需在界面提示
- Service Worker 只负责系统通知弹出与点击唤起，**不缓存资源**，页面始终走网络
