---
description: 群雄志（Godot 4 原生离线桌面版 · 对标三国志11威力加强版）开发、验证与 GitHub 自动推送约束
---

# 项目约束与协作规范

## 1. Git 提交与 GitHub 推送规范（强制）

- 每次完成功能迭代、版本更新或问题修复，并在通过全部自动化测试与构建验证后，不仅要在本地执行 `git commit`，**还必须执行 `git push origin main` 推送到 GitHub 远程仓库（`https://github.com/myjame/sanguo.git`）**。
- 当用户要求“提交”、“提交仓库”或“每次更新后记得提交”时，默认均指 **完成本地 `git commit` 并推送至 GitHub 远程仓库**。
- 严禁未经用户明确许可执行 `git push --force` 或改写已推送到远端的历史；如因网络、代理或认证原因推送失败，必须立即如实报告具体错误，不得伪称已推送。
- 严禁将 `release/`、`saves/`、`tools/`、`verify_shots/`、`.godot/` 或导出模板/二进制大文件提交进 Git 仓库。

## 2. 核心产品与玩法约束

- **原生离线桌面便携版**：采用 **Godot 4.8-stable（纯 GDScript，`gl_compatibility` 渲染后端）** 原生开发，导出单文件可执行程序 `release/群雄志/群雄志.exe`（`embed_pck=true`），所有运行所需文档、存档均集中于 `release/群雄志/` 单一目录；存档采用 `.tmp` → 原子 `rename` 便携模式（优先 `<exe目录>/saves/`，仅在只读时回退 `user://saves/`）。
- **水墨画视觉风格**：坚持中国传统水墨山水卷轴、宣纸肌理、青绿远山淡墨、朱砂印鉴与古典衬线中文字体（`SystemFont` 回退链保证 Windows 全中文清晰无方块字）。
- **全面对标《三国志11 威力加强版》**：围绕 `96×64` 无缝六角格中国大地图、42 座都市 + 10 座雄关 + 12 座港口、城周内政用地格与 Lv.1–3 **吸收合并**、1 主 2 副部队编成、六系兵种相克与 18 种战法、68 种唯一特技钩子、风向蔓延火海与火球连环引爆、野外军事设施、8 系 32 级技巧树、PK 4 系 60 节点锁链能力研究、交互式单挑与舌战、外交俘虏与多军团委任、三档 AI、8 关决战称霸及 9 大历史剧本（含 251 英雄集结）持续演进。
- **PK 内置编辑器与三层作弊体系**：持续维护局内 `F2` / `` ` `` 神策秘籍与 PK 内置全能编辑器、选中部队快捷神策栏以及调试命令控制台接口；任何秘籍或编辑器修改后的数据均须通过严格存档校验。

## 3. 工程与验证门禁

- **纯规则内核分层**：`scripts/core/` 下全部脚本继承 `RefCounted` 且不得引用 `Node` / `CanvasItem` / `RenderingServer`，确保 `--headless` 单测与 AI 压测秒级运行。
- **全量自动化测试门禁**：每次 `git commit` 与 `git push` 前，均须通过：
  `& "$env:LOCALAPPDATA\Godot4\Godot_v4.8-stable_win64_console.exe" --headless --path . -s res://tests/run_tests.gd`
- **Windows `.exe` 导出与构建门禁**：每次发布迭代须运行 `scripts/build_release.ps1` 成功产出 `release/群雄志/群雄志.exe`、`saves/`、`docs/` 与 `README.txt`。
- **实机视觉验收约定**：验证界面时须实际启动导出的 `release/群雄志/群雄志.exe`（支持 `--capture-verify` 实机截图模式）检查中文显示、六角格地图可读性、弹窗布局无越界及便携存档读写闭环。
