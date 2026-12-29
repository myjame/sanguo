---
description: 群雄志（三国策略战役）项目开发、设计、质量验证与 GitHub 自动推送约束
---

# 项目约束与协作规范

## 1. Git 提交与 GitHub 推送规范（强制）

- 每次完成功能迭代、版本更新或问题修复，并在通过全部测试与构建验证后，不仅要在本地执行 `git commit`，**还必须执行 `git push origin main` 推送到 GitHub 远程仓库（`https://github.com/myjame/sanguo.git`）**。
- 当用户要求“提交”、“提交仓库”或“每次更新后记得提交”时，默认均指 **完成本地 `git commit` 并推送至 GitHub 远程仓库**。
- 严禁未经用户明确许可执行 `git push --force` 或改写已推送到远端的历史；如因网络、代理或认证原因推送失败，必须立即如实报告具体错误，不得伪称已推送。

## 2. 核心产品与玩法约束

- **水墨画视觉风格**：坚持中国传统水墨山水卷轴、宣纸肌理、青绿远山淡墨、朱砂印鉴与古典衬线排版风格。
- **Web 交互与交换玩法**：保持纯前端无后端依赖，确保 `dist/play.html` 单文件可直接离线游玩；维护 `QXZ1:` 战局交换码、`QXA1:` 方略分享码与 JSON 存档导出/导入双向互通。
- **对齐/超越《三国志 11 威力加强版》**：围绕五系兵种相克、单挑架势、地形战场奇策、3 级建筑合建唯一督府、秘传特技研习与授印、武将专精历练、军资换俘、三局文臣舌战及 96 季自动方略推演持续迭代。
- **三层预留作弊体系**：持续维护战略阶段 `CheatModal`（含 `F2` / `` ` `` 快捷键）、手动战斗「神策秘籍」快捷栏以及开发者控制台全局接口 `window.__SANGUO_CHEAT__`；每次新增核心资源、战力或成长机制时，须同步预留可用作弊方法，并确保秘籍修改后的战局仍可通过存档校验。

## 3. 工程与验证门禁

- 每次 `git commit` 与 `git push` 前，均须通过全量自动化测试（`pnpm test` / `npm.cmd test`）与 TypeScript + 离线打包构建（`pnpm build` / `npm.cmd run build`）。
- 禁止使用动态 `import()` 拆分多个 JS chunk（`scripts/package-offline.mjs` 要求单一内联 JS bundle 以生成 `dist/play.html`）。
- 修改或扩展 `GameState` 结构时，必须与 `src/engine/storage.ts` 的严格字段白名单及上下界校验保持兼容；新增自动推演开关须确保不破坏 `automation.campaign.test.ts` 的 96 季确定性基线；修改 `src/styles.css` 时不得破坏 `src/styles.readability.test.ts` 中的原有规则断言、对比度要求和 `44px` 最小触控目标尺寸。

## 4. 实机测试约定（强制）

- 需要做实机测试、界面走查或游玩验证时，必须使用本机已安装的 ego（`ego-browser` 驱动本机 ego lite）。在真实浏览器中打开可玩页面：开发服务，或根目录 / `dist/play.html`。通过页面快照、点击、键盘和截图观察结果。
- 禁止把仅调用引擎函数、Vitest，或直接请求接口当作实机测试。第 3 节的自动化测试与构建仍然是提交门禁，但不能代替实机验证。
- 操作遵循 ego-browser：先执行 `ego-browser skill`，再用 TaskSpace 脚本驱动本机浏览器。不要改用 Playwright、Computer Use、桌面控制或其他浏览器来完成这项实机测试。
