// 现实桥接（多 AI）：内容按角色分开，生成带角色人设 —— 逻辑见 yyk-mini.js
import { makeMiniApp, CONFIGS } from './yyk-mini.js?v=20261224032500';
const app = makeMiniApp(CONFIGS.realitybridge);
export const id = app.id; export const name = app.name; export const iconName = app.iconName;
export const render = app.render;
