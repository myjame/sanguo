# 《群雄志》Godot 4 原生离线桌面版改造方案与完成度报告（v4.5.0）

本文档面向玩家与后续开发者，系统说明《群雄志》从旧 Web 原型全面转型为 **Godot 4.8-stable 原生离线桌面便携版**的技术选型、分层架构、便携单目录模式、对标《三国志11 威力加强版》的十大系统落地与验证标准，以及自动化测试、打包和实机视觉验收规程。

> [!NOTE]
> 本文档已更新至 **v4.5.0**（终局全链路端到端回归、天下军政总览、史诗结算竹简卷轴与 `F1` 指引卡版）。全量无头自动化测试已通过 **`PASSED: 449 | FAILED: 0`**（108 旬 AI 确定性压测 4685 ms），覆盖全部 9 大历史剧本与 8 关决战称霸实例化校验及全系统串联存档无损往返验证。
>
> **v4.5.0 核心新增与收官模块**：
> - **天下军政总览**：顶部「情报」按钮打开「势力一览 / 都市一览 / 武将一览 / 大地图部队」4 标签可排序台账，支持排序、筛选检索与地图定位；
> - **史诗通关 / 败北竹简结算卷轴**：统一天下、决战称霸通关或势力覆灭时弹出暗漆朱砂竹简卷轴，汇总终局数据、功勋解锁与名人堂战纪；
> - **`F1` 交互与快捷键指引卡**：对局内随时按 `F1` 唤出暗漆鎏金交互与全快捷键速查卡；
> - **全 9 剧本 + 8 挑战端到端回归与存档无损往返（`tests/run_tests.gd`）**：新增 `_test_v45_full_campaign_regression(data)`，校验全部 9 剧本与 8 关决战称霸实例化合法性，以及 `advisor_id`、`sworn_group_id`、`spouse_id`、`no_lifespan`、`waypoint`、`last_xun_highlights` 跨系统操作经便携存档原子往返后无损保留且通过 `SaveManager.validate_save_payload` 校验。
>
> **v4.4.0 既有核心模块**：
> - `scripts/ui/portrait_view.gd`（`OfficerPortrait` 全面工笔水墨精修：6 层宣纸云山朱砂细金背景、严格凸多边形立体面容/眉目发丝、甲胄/朝服/凤钗服饰及关羽/张飞/吕布/诸葛亮/赵云/马超/周瑜/三君主专属兵器持物）；
> - `scripts/ui/title_screen.gd`（`_ChinaPickerMap` 升级为全分辨率 `96×64` 墨韵中国版图，含城市势力双层晕圈、悬停亮环与防越界暗漆城情浮签）；
> - `scripts/render/ink_map_view.gd`（新增大地图部队暗漆兵力微标、高山宣纸山岚云气与地形/设施/据点暗漆悬停浮签）；
> - `scripts/ui/tactic_cutin_overlay.gd`（新建 `TacticCutInOverlay` 全屏无阻断暗漆朱砂刀锋暴击/特技切入横幅）与 `scripts/ui/turn_summary_bar.gd`（新建 `TurnSummaryBar` 右上角暗漆鎏金旬末军情快报条，点击坐标条目一键跳格）；
> - `scripts/core/combat_engine.gd` 新增 `enter_city`（部队入城休整）、`resupply_unit`（前线补给）与 `destroy_facility`（拆毁设施），并扩展 `execute_attack` 返回 `crit` / `assist_triggered` / `cutin_headline` / `cutin_quote`（含 8 大名将专属台词）；`scripts/core/turn_engine.gd` 新增 `last_xun_highlights` 旬末军情追踪。
>
> **v4.3.0 既有核心模块**：
> - `scripts/core/advisor_engine.gd`（`AdvisorEngine` 军师委任/自动兜底、四档文言进言与 `智力≥100` 100% 精准估算、登庸与都市计略成功率计算）；
> - `scripts/core/domestic_engine.gd` 新增 `employ_officer`（登庸在野/俘虏/低忠敌将）、`dispose_captive`（俘虏释放 +12 好感 / 处决 -25 好感）、`city_plot`（流言/驱虎吞狼/二虎竞食）与 `form_sworn_bond`（义兄弟结义 +15 忠 / 赐婚结缘 +20 忠）；
> - `scripts/ui/advisor_banner.gd`（`AdvisorBanner` 暗漆鎏金军师进言条）、`scripts/ui/employ_dialog.gd`（`EmployDialog` 三类筛选登庸弹窗）、`scripts/ui/city_plot_dialog.gd`（`CityPlotDialog` 都市计略三策弹窗）与 `scripts/ui/event_dialog.gd`（`EventDialog` 暗漆双将肖像史实事件卷轴）；
> - 升级 `DiplomacyCorpsDialog`（顶部军师建言 + 我方关押俘虏三态处置）、`DomesticDialog`（Tab 4 军师任命与结义/赐婚面板）、城市悬浮指令菜单（人事→登庸、一级「计略」菜单）与 **22 项双将史实事件**（校准 17 项旧事件 + 新增桃园结义/三顾茅庐/火烧博望/舌战群儒/白衣渡江共 66 个抉择）。
>
> **v4.2.0 既有核心模块**：
> - `scripts/ui/portrait_view.gd`（`OfficerPortrait` 古典水墨半身武将肖像）与 `scripts/ui/stat_radar_view.gd`（`StatRadarView` 五维雷达与六系适性徽章）；
> - `scripts/ui/hex_command_menu.gd`（`HexCommandMenu` 悬浮暗漆鎏金层级指令菜单）；
> - `scripts/ui/combat_forecast_card.gd`（`CombatForecastCard` 战斗/战法实时预测浮卡，配套纯规则 `CombatEngine.preview_attack` 与多旬远途行军 `set_waypoint`/`clear_waypoint`）；
> - `scripts/ui/on_map_build_bar.gd`（`OnMapBuildBar` 大地图活地块建造与「吸收合并 → Lv.2/3!」箭头预览条）；
> - 三段式 `TitleScreen`（流动水墨主屏 / 交互式中国版图点城选势力 + `no_lifespan` 实时开关 / 决战称霸双将对阵）；
> - 全面升级 `MarchSetupDialog`、`DomesticDialog`、`DiplomacyCorpsDialog`、`DuelDialog`、`DebateDialog`、`SaveLoadDialog`（名将检视器）、`CustomHeroDialog`（实时预览 + 六系适性 + 删除）与 `EditorCheatDialog`（武将编辑实时预览）；
> - `SoundEngine` 新增 16 秒五声音阶古筝循环背景音乐及系统设置独立开关/音量控制。

---

## 一、项目转型目标与技术架构选型

### 1.1 转型目标

旧版采用 HTML/React/Vite/Node 前端工程路线，存在以下制约桌面端体验的问题：

- 依赖浏览器内核或前端构建工具链，难以做到双击即玩与完全离线；
- 浏览器 `localStorage` / `IndexedDB` 受域名、隐私模式与容量限制，无法实现文件夹拷走即迁移存档；
- 大规模六角格实时绘制、粒子动画、视锥裁剪及高频鼠标拖拽缩放性能受 DOM/Canvas2D 限制；
- 核心战棋规则与 UI 耦合，难以脱离界面进行秒级无头自动化压测。

因此项目确定转型目标：**打造零浏览器依赖、零联网需求、存档与文档集中于同一文件夹、全面对标《三国志11 威力加强版》的中国传统水墨风原生离线桌面战略游戏**。

### 1.2 方案对比与选定结论（方案 D）

| 评估维度 | 方案 A：Electron + React | 方案 B：Tauri + WebView2 | 方案 C：Three.js 3D Web | **方案 D：Godot 4.8-stable + GDScript + `gl_compatibility`（已选定）** |
| :--- | :--- | :--- | :--- | :--- |
| 离线独立运行 | 需内置 Chromium（包体 120~200 MB） | 依赖系统 WebView2 运行时 | 仍需浏览器宿主 | **单文件 `.exe`（`embed_pck=true`），零外部运行时依赖** |
| 便携单目录模式 | 需额外封装主进程 I/O | 需写 Rust 桥接读写 exe 目录 | 受浏览器安全沙箱限制 | **原生 `OS.get_executable_path().get_base_dir()` 直接读写 `saves/`** |
| 96×64 六角格渲染性能 | DOM/Canvas2D 开销大 | 仍走 WebView 渲染管线 | WebGL 3D 资产与维护成本高 | **原生 GPU 2D 绘制 + 视锥裁剪 + GLSL 水墨着色器，稳定流畅** |
| 逻辑分层与无头压测 | 需额外构建 Node 测试脚本 | 规则与 Rust/JS 双语言割裂 | 测试需模拟渲染环境 | **`scripts/core/` 纯 `RefCounted`，`--headless` 秒级运行全量测试与 108 旬 AI 压测** |
| 全中文渲染稳定性 | 依赖系统浏览器字体回退 | 受各版本 WebView2 影响 | 需自备大体积字体切片 | **`InkTheme` 统一 `SystemFont` 中文衬线回退链，Windows 下清晰无方块字** |
| 维护与二次开发门槛 | 前端依赖链庞大 | Rust + TS 双栈门槛高 | 3D 建模与着色器成本高 | **纯 GDScript 单语言工程，零 `node_modules`，导入即跑** |

### 1.3 旧 HTML / React / Vite / Node 残留核查结果

在架构切换提交 `6a6f1aa`（`feat(v4.0.0): rebuild as Godot 4 native offline exe benchmarking RTK11 PK`）中，旧 Web 工程文件已被完整清理，当前工作区复核结果如下：

- 已删除：`index.html`、`play.html`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`public/manifest.webmanifest`、`public/sw.js`、`docs/next-iteration.md` 等旧 Web/PWA 工程文件；
- 检索确认：当前仓库不存在 `package.json`、`package-lock.json`、`vite.config.*`、`tsconfig.*`、`index.html`、`node_modules`、`*.tsx`、`*.jsx`；
- 现存资源：`public/icon.svg` 已迁移为根目录 `icon.svg`，全部玩法数据已转换为 Godot 可直接内嵌的 11 份结构化 `data/*.json`。

---

## 二、整体软件分层架构与仓库文件清单

### 2.1 分层架构图

工程严格执行「数据层 → 纯规则内核层 → 渲染与 UI 表现层 → 入口编排与离线服务层」四层隔离。`scripts/core/` 下全部 16 个脚本均继承 `RefCounted`，严禁引用 `Node`、`CanvasItem` 或 `RenderingServer`，以保证无头测试、存档校验与 AI 推演完全确定且毫秒/秒级可执行。

```mermaid
flowchart TD
    subgraph DATA["静态数据层 (data/*.json)"]
        D1["11 份结构化 JSON (剧本/武将/据点/特技/技巧/研究/名宝/功勋/挑战/事件/势力)"]
    end

    subgraph AUTO["全局服务层 (scripts/autoload/)"]
        A1["DataRegistry (数据装载与索引)"]
        A2["SaveManager (便携目录检测 / .tmp 原子写盘 / 校验)"]
        A3["SoundEngine (程序化离线音效)"]
    end

    subgraph CORE["纯规则内核层 (scripts/core/ · 纯 RefCounted)"]
        C1["基础与地图: hex_math / map_generator / pathfinder / game_state"]
        C2["特技与成长: skill_hooks / growth_engine / cheat_editor_engine"]
        C3["内政与外交: domestic_engine / diplomacy_corps_engine"]
        C4["实战与计略: combat_engine / stratagem_fire_engine / facility_engine"]
        C5["演武与推进: duel_engine / debate_engine / turn_engine / ai_controller"]
    end

    subgraph VIEW["渲染与着色器层 (scripts/render/ · shaders/)"]
        R1["InkMapView (96x64 视锥裁剪 / 立体城郭 / 光环连线 / 平滑行军 / 6 类 VFX)"]
        R2["MinimapView (全局缩略水墨导航)"]
        R3["ink_wash.gdshader (宣纸肌理与水墨暗角)"]
    end

    subgraph UI["桌面交互层 (scripts/ui/ · scripts/main.gd)"]
        U1["TitleScreen / DialogBase / InkTheme (古典衬线中文字体)"]
        U2["10 个核心业务弹窗 (内政/出征/技巧与锁链研究/外交与军团/单挑/舌战/存档与宝鉴/检索/自建武将/F2 编辑器)"]
        U3["main.gd 主控制器 (HUD / 快捷键 / 事件派发 / --capture-verify)"]
    end

    subgraph TEST["验证与发布层"]
        T1["tests/run_tests.gd (--headless 单测与 108 旬 AI 压测)"]
        T2["scripts/build_release.ps1 (导出 release/群雄志/ 便携包)"]
    end

    DATA --> A1
    A1 --> U3
    A2 --> U3
    A3 --> U3
    CORE --> U3
    CORE --> T1
    A2 --> T1
    VIEW --> U3
    U1 --> U2
    U2 --> U3
    U3 --> T2
```

### 2.2 完整仓库文件清单

以下清单基于当前仓库实测整理（行数统计为脚本/数据物理行数）：

#### 静态数据（`data/`，11 个文件）

| 文件路径 | 行数 | 条目数与职责 |
| :--- | ---: | :--- |
| `data/ability_research.json` | 917 | 60 项 **PK能力研究** 节点（攻击/防御/计略/内政各 15 项，含 `requires` 锁链与 `max_grants` 授印名额） |
| `data/achievements.json` | 86 | 14 项功勋定义（图标字、名称、达成条件） |
| `data/challenges.json` | 637 | 8 关 **决战称霸** 独立战术关卡配置 |
| `data/factions.json` | 164 | 18 个史实势力初始颜色、相性、首领定义 |
| `data/historical_events.json` | 816 | 22 个史实事件（66 项抉择，均配双名将 `featured_officers` 与精确数值字段） |
| `data/officers.json` | 7441 | 217 位史实武将五维、六系适性、唯一特技、亲爱/厌恶/金兰/夫妻关系网 |
| `data/scenarios.json` | 1074 | 9 大历史剧本（184~221 史实 + 251 英雄集结无寿命全员集结） |
| `data/settlements.json` | 3228 | 64 座据点（42 都市 + 10 雄关 + 12 港口）及 524 格城周内政用地坐标 |
| `data/skills.json` | 643 | 68 种唯一特技及其规则钩子（`hooks` 字典） |
| `data/techs.json` | 386 | 8 系 32 级技巧树（枪/戟/弩/骑/练兵/发明/防卫/火攻） |
| `data/treasures.json` | 164 | 16 件传世名宝（神兵 5 / 名马 4 / 兵书 4 / 传世重宝 3） |

#### 全局 Autoload 服务（`scripts/autoload/`，3 个文件）

| 文件路径 | 行数 | 职责 |
| :--- | ---: | :--- |
| `scripts/autoload/data_registry.gd` | 135 | 懒加载/一次性装载全部 `data/*.json` 并构建 ID 哈希索引 |
| `scripts/autoload/save_manager.gd` | 236 | 便携目录探针与回退、`.tmp → rename` 原子写盘、Schema v4 严格校验、22 槽位、JSON 导入导出、设置/自建武将/功勋与名人堂读写 |
| `scripts/autoload/sound_engine.gd` | 114 | 纯程序化离线音效合成（点击/印鉴/打击/暴击/火焰/单挑/换旬/建设） |

#### 纯规则内核（`scripts/core/`，16 个文件，全部 `RefCounted`）

| 文件路径 | 行数 | 职责 |
| :--- | ---: | :--- |
| `scripts/core/hex_math.gd` | 119 | `96×64` 六角格 odd-r 坐标转换、距离、邻域、环形遍历与字符串键编码 |
| `scripts/core/map_generator.gd` | 192 | 确定性生成 12 种地形、黄河/长江/汉水/东海渤海、山脉、干线官道、蜀道栈道与城周可建用地 |
| `scripts/core/pathfinder.gd` | 164 | 基于 A* / Dijkstra 的可达格与最短路径计算、ZOC 控制区截断、难所行军通行规则 |
| `scripts/core/game_state.gd` | 428 | 剧本与 **决战称霸** 状态构建、6 级汉室官爵表、悔棋栈（16 步）、序列化/还原、隐藏贼兵势力与功勋事件队列 |
| `scripts/core/skill_hooks.gd` | 137 | 聚合 1 主 2 副武将特技钩子、名宝属性加成、有效五维计算 |
| `scripts/core/domestic_engine.gd` | 408 | 18 种内政建筑、Lv.1–3 **吸收合并**、造币厂/谷仓 ×1.5 光环、被动光环、征兵/巡查/训练/搜索/买卖粮/兵装/输送队/赏赐/调将/名宝装卸 |
| `scripts/core/combat_engine.gd` | 501 | 1 主 2 副出征编成、六系兵种相克、18 种战法、推格撞障/拉近/穿透/乱射/霹雳溅射、齐攻包围、应射、援护攻击与俘虏结算 |
| `scripts/core/stratagem_fire_engine.gd` | 229 | 8 大计略（含鬼门落雷）、火神/火攻/秘计/连环/看破/反计/洞察、风向蔓延火海与火球/火焰种/业火球连环爆破 |
| `scripts/core/facility_engine.gd` | 83 | 9 种野外军事设施修筑与每旬自动结算（箭楼/军乐台/石兵八阵等） |
| `scripts/core/growth_engine.gd` | 130 | 8 系 32 级技巧研发与 60 节点 **PK能力研究**、授印名额发放（五维/适性/特技书） |
| `scripts/core/diplomacy_corps_engine.gd` | 103 | 亲善/同盟/停战/破弃/劝降/请援/赎俘、汉室官爵晋升、第 2~4 军团创建与方针管理 |
| `scripts/core/duel_engine.gd` | 155 | 交互式单挑状态机（3 格斗志、4 架势、必杀一击、主副将最多 3 人车轮战） |
| `scripts/core/debate_engine.gd` | 124 | 交互式舌战状态机（3 话题×大中小牌、大喝/诡辩/无视/镇静、愤怒狂暴） |
| `scripts/core/turn_engine.gd` | 204 | 「旬」推进主循环（月金/季粮/祈愿丰年/仁政加忠/毒泉扣兵/低治安贼兵/火海蔓延/设施/科研/历史事件/胜负判定） |
| `scripts/core/ai_controller.gd` | 168 | 初级/上级/超级三档大地图 AI、第 2~4 军团（`develop`/`supply`/`attack`）自治、战场修筑野外设施与计略火攻引爆 |
| `scripts/core/cheat_editor_engine.gd` | 202 | 三层作弊 API、PK 内置编辑器（改武将/据点/部队）与命令控制台解析器 |

#### 渲染与着色器（`scripts/render/`、`shaders/`，3 个文件）

| 文件路径 | 行数 | 职责 |
| :--- | ---: | :--- |
| `scripts/render/ink_map_view.gd` | 373 | 视锥裁剪绘制六角地形、四季变色森林/高山雪冠、水波与栈道、立体城郭/雄关/港口、造币/谷仓金色光环连线、设施射程虚线圈、瞄准箭头、平滑行军与 6 类 VFX |
| `scripts/render/minimap_view.gd` | 63 | 季节底色、水墨边框、势力版图与闪烁部队光点，支持点击跳转镜头 |
| `shaders/ink_wash.gdshader` | 18 | 宣纸纤维肌理与四周柔和淡墨暗角 |

#### 桌面 UI 与入口（`scripts/ui/`、`scenes/`、`scripts/`，16 个文件）

| 文件路径 | 行数 | 职责 |
| :--- | ---: | :--- |
| `scenes/main.tscn` | 10 | 唯一主场景入口，挂载 `scripts/main.gd` |
| `scripts/main.gd` | 634 | 主控制器：顶部 HUD、左下详情与操作栏、底部快捷神策栏、战报栏、快捷键、VFX 与动画编排、功勋消费、`--capture-verify` 截图模式 |
| `scripts/ui/ink_theme.gd` | 118 | 水墨配色、按钮/面板样式与 `SystemFont` 中文衬线回退链 |
| `scripts/ui/dialog_base.gd` | 65 | 统一水墨宣纸弹窗基类（居中、标题印章、关闭按钮） |
| `scripts/ui/title_screen.gd` | 230 | 主菜单：9 大剧本选择、势力选择、三档难度、8 关 **决战称霸**、续档、自建武将、宝鉴、设置 |
| `scripts/ui/domestic_dialog.gd` | 167 | 4 标签内政弹窗：「用地与吸收合并」「城政与兵装」「输送队派发」「人事与名宝」 |
| `scripts/ui/march_setup_dialog.gd` | 123 | 1 主 2 副出征编成、兵种适性预览与带兵/携粮/携金配置 |
| `scripts/ui/tech_research_dialog.gd` | 124 | 8 系 32 级技巧树 + 4 系 60 节点带 `requires` 锁链连线 **PK能力研究** 授印界面 |
| `scripts/ui/diplomacy_corps_dialog.gd` | 166 | 诸侯外交（亲善/结盟/舌战结盟/停战/劝降/请援/破弃/赎俘）与第 2~4 军团委任管理 |
| `scripts/ui/duel_dialog.gd` | 97 | 交互式单挑弹窗（顶部水墨演武场画布、动态血条/斗志珠、刀光火花与招式动画） |
| `scripts/ui/debate_dialog.gd` | 76 | 交互式舌战弹窗（顶部议事殿画布、竹简长案、话题灯笼、狂怒火焰与辩词冲击波） |
| `scripts/ui/save_load_dialog.gd` | 105 | 22 槽位存读档、独立 JSON 导入导出、宝鉴（含 217 武将搜索与名人堂）、系统设置 |
| `scripts/ui/command_palette_dialog.gd` | 50 | `Ctrl+K` 快捷检索跳转（都市/关隘/港口/武将/部队） |
| `scripts/ui/custom_hero_dialog.gd` | 81 | 自建武将工坊（保存至 `saves/custom_officers.json`） |
| `scripts/ui/editor_cheat_dialog.gd` | 218 | `F2` / `` ` `` 神策秘籍、PK 内置全能编辑器与调试命令控制台 |

#### 测试与打包（`tests/`、`scripts/`，2 个文件）

| 文件路径 | 行数 | 职责 |
| :--- | ---: | :--- |
| `tests/run_tests.gd` | 275 | 无头自动化测试套件（规则内核全覆盖 + 108 旬多势力 AI 确定性压测） |
| `scripts/build_release.ps1` | 43 | 一键执行「资源导入 → 无头测试门禁 → Windows 单文件 `.exe` 导出 → 组装 `release/群雄志/` 便携包」 |

---

## 三、便携单目录模式交付与本地原子存档设计

### 3.1 `release/群雄志/` 便携目录结构

通过 `scripts/build_release.ps1` 导出后，所有玩家运行所需文件集中于单一目录，删除任何外部目录或移动整个文件夹至 U 盘/他机均可直接离线启动：

```text
release/群雄志/
├── 群雄志.exe                        # 单文件原生可执行客户端（embed_pck=true，已内嵌 data/*.json 与全部脚本/着色器）
├── saves/                            # 便携存档根目录（自动探针确认可写后启用）
│   ├── autosave.json                 # 每旬结束自动存档
│   ├── quicksave.json                # F5 / F9 快速存档
│   ├── slot_01.json ~ slot_20.json   # 20 个手动存档槽位
│   ├── export_backup.sanguo.json     # 独立 JSON 导入导出默认文件（支持自定义文件名）
│   ├── settings.json                 # 音效、音量、卷屏速度、网格与提示设置
│   ├── custom_officers.json          # 自建武将持久化档案
│   └── achievements.json             # 14 项功勋解锁时间戳与名人堂战纪（最多保留 30 条）
├── docs/                             # 离线中文手册（构建时自动复制 docs/*.md）
│   ├── Godot4改造方案与完成度报告.md
│   ├── 玩法指南.md
│   ├── 快捷键与作弊指南.md
│   └── 特技与技巧百科.md
└── README.txt                        # 离线快速启动与快捷键说明
```

### 3.2 目录选择优先级与回退规则

`SaveManager.init_saves_dir()` 按以下顺序确定存档目录：

1. 测试覆盖目录（如传入 `override_dir` 且写入探针成功）；
2. 发布版（`standalone`）优先使用 `<群雄志.exe 所在目录>/saves/`；开发调试态优先使用 `res://saves/`；
3. 仅当首选目录无法创建或 `.write_probe.tmp` 探针写入失败（例如程序置于只读系统目录 `Program Files`）时，自动回退至 `user://saves/` 并标记 `is_portable = false`。

### 3.3 `.tmp → rename` 原子写盘与 Schema v4 校验

- **写入流程**：先将完整 JSON（UTF-8）写入 `<目标路径>.tmp` 并 `flush()` 关闭文件句柄 → 删除旧目标文件 → 执行 `DirAccess.rename_absolute(tmp_path, path)` 原子替换（若文件系统不支持跨句柄 rename，回退为复制写入并清理 `.tmp`）。即使断电或强退也不会把已有存档写成半截坏文件。
- **读取校验**：`validate_save_payload()` 严格校验以下条件后才允许加载或导入：
  - 根对象为字典且 `schema_version == 4`；
  - `state` 包含全部必需字段：`scenario_id`、`year`、`month`、`xun`、`player_faction`、`factions`、`settlements`、`officers`、`units`；
  - `year` ∈ `[150, 999]`、`month` ∈ `[1, 12]`、`xun` ∈ `[0, 2]`；
  - 关键集合字段均为 `Dictionary` 类型。
- **独立 JSON 导入导出**：在「存档」弹窗顶部提供「导出当前战局到独立 JSON」与「从独立 JSON 导入战局」按钮，支持自定义文件名（默认 `saves/export_backup.sanguo.json`），直接调用 `SaveManager.export_to_path()` 与 `SaveManager.import_from_path()`，并通过 `SaveLoadDialog.import_loaded` 信号热切换战局，无需阻塞式系统文件弹窗。

---

## 四、全面对标《三国志11 威力加强版》的十大系统落地清单与验证标准

| 编号 | 系统模块 | 核心落地内容（v4.1.0 目标规格） | 可验证行为与验收标准 |
| :---: | :--- | :--- | :--- |
| 1 | **96×64 大地图与水墨美术** | `96×64` 六角格中国大地图；12 种地形（草/官/荒/林/湿/毒/浅/河/栈/山/砂/据点）；42 都市 + 10 雄关 + 12 港口；黄河/长江/汉水与四季变色；立体城郭/双塔雄关/栈桥港口 | 启动任意剧本后可缩放平移浏览长江与黄河；冬季高山显雪冠、森林随春夏秋冬变色；选中据点左下栏显示区域、印章、耐久与题诗 |
| 2 | **524 地块吸收合并与光环** | 42 座都市共 **524 格**城周用地（每城 10~16 格）；市场/农场/兵舍/锻冶厂/厩舍支持 **吸收合并**（Lv.1→Lv.2→Lv.3）；18 种内政建筑及被动光环（造币厂/谷仓 ×1.5、计略府 +12%、外交府亲善+6与门槛−10、符节台赎俘 300 金、工房造兵器费减半、造船厂造船费减半且+2艘、军屯农维护粮耗减半） | 打开己方都市「内政」弹窗，建造市场并勾选 1~2 个相邻同类未满级市场，确认后被吞并格立即变空地、目标格升阶且完工后 Lv.3 显金色双框；相邻造币厂/谷仓时大地图绘金色连线，按钮标 `[币×1.5]` / `[仓×1.5]` |
| 3 | **68 特技 + 32 技巧 + 60 节点锁链研究** | 全 **68 种**唯一特技钩子（v4.1.0 补齐连击、疾驰、火神、火攻、不屈、铁壁免疫齐攻、踏破、猛者、护卫、秘计、仁政、祈愿、发明、造船）；全 **32 级技巧**（补齐兵粮袭击、奇袭、矢盾、大盾、应射）；4 系 **60 节点**带 `requires` 锁链连线的 **PK能力研究** 树与定向授印 | 打开「技巧」弹窗切换 4 系研究页，可见前置节点连向子节点的锁链线及授印名额；单测逐一断言新增 14 项特技与 5 项技巧触发后伤害/气力/粮草/忠诚/产量变化 |
| 4 | **1 主 2 副编成与 18 战法** | 1 主将 + 最多 2 副将协同出征（3 人特技同时叠加）；六系兵种（枪/戟/弩/骑/兵器/水军）相克（+25%）；**18 种战法**（推格撞障、螺旋眩晕、熊手拉近、横扫、旋风、火矢点火、贯矢穿透、乱射 AOE、突击/突破/突进、破碎/放射/投石霹雳溅射、水火矢/猛撞/舰投石）；多敌包围齐攻增伤（+15%/每多 1 敌） | 在出征弹窗选 1 主 2 副后出兵，河道格自动变水军船舰；适性升阶后行动栏动态解锁高阶战法；选中攻击范围后悬停可攻击格显示朱砂瞄准箭头 |
| 5 | **8 计略、连环火海与 9 野外设施** | 8 种计略（火计/灭火/伪报/扰乱/镇静/伏兵/内讧/鬼门落雷）；风向蔓延火海与火球/火焰种/业火球连环引爆；9 种野外设施（阵/箭楼/军乐台/太鼓台/土垒/石兵八阵/火球/火焰种/业火球）与每旬自动结算 | 在 **决战称霸**「赤壁火攻」引爆火球可触发多格连环业火并点亮「火烧连营」功勋；悬浮/选中野外设施时地图绘制半透明虚线作用范围圈 |
| 6 | **贼兵、毒泉、输送队与 16 名宝** | 低治安（`<40`）都市每旬 25% 概率在周边空位刷新敌对贼兵（`faction="bandit"`）；毒泉每旬扣兵（踏破免疫）；内政 4 标签页补齐「输送队派发」与「人事与名宝」（赏赐 150 金/+12 忠、跨城调动、16 件名宝赏赐/卸下） | 治安降至 40 以下推进数旬可观察贼兵生成且颜色渲染正常；在「人事与名宝」为武将装备/卸下名宝后，武将有效五维与佩宝栏实时变化 |
| 7 | **交互式演武单挑与议事殿舌战** | 单挑：顶部水墨演武场画布（宣纸远山、骑马武将、血条、3 颗朱砂斗志珠、刀光火花与毛笔招式动画），3 人车轮换人；舌战：顶部议事殿画布（竹简长案、文臣朱印、道理/时事/故事灯笼、狂怒红焰与辩词冲击波） | 邻敌发起「阵前单挑」或外交发起舌战结盟后，弹窗顶部画布实时绘制动态特效；出招/出牌后可见挥砍弧线或冲击波动画与日志更新 |
| 8 | **外交全指令与 2–4 军团委任** | 诸侯外交补齐「停战」（好感≥40，外交府降为 30，18 月）、「劝降」（目标城≤2、兵力≥2.5 倍、好感≥25）、「请援」（同盟消耗 20 AP 获 1500 金 + 4000 粮或援军）；支持管理 **第 2~4 军团** 及 `develop`/`supply`/`attack` 三种方针与目标城指派；6 级汉室官爵自动晋升 | 打开「外交」弹窗可见停战/劝降/请援按钮及 2~4 军团切换页签；创建 `supply` 军团并推进数旬，可观察 AI 派出输送队向第 1 军团前线运送物资 |
| 9 | **三档 AI、9 剧本与 8 关决战称霸** | 初级/上级/超级三档 AI，支持 `attack` 军团主动攻城、战场携带资金≥200 时概率修筑箭楼/军乐台/火球、高智部队主动施放火计/扰乱与引爆火球；**9 大历史剧本**（含 251 英雄集结无寿命限制）；**8 关决战称霸**（虎牢关~五丈原） | 标题界面可切换全部 9 剧本与 8 挑战；运行 108 旬多势力 AI 压测零崩溃、零非法状态且存档校验通过 |
| 10 | **PK 编辑器、三层作弊、功勋与 VFX** | 第一层 `F2`/`` ` `` 弹窗（快捷资源/一键解锁/PK 内置全能编辑器/命令控制台）、第二层底部部队快捷神策栏、第三层控制台命令；**14 项功勋**自动点亮并弹 Toast、统一自动记入名人堂；部队沿 A* 最短路径平滑行军（~0.36s + 扬尘）与 6 类战棋粒子 VFX（`slash`/`arrow`/`fire`/`lightning`/`crit`/`capture`） | 触发首胜/Lv.3 合并/引爆火球/单挑/舌战/技巧/军团/决战/名宝/晋爵等事件后，`saves/achievements.json` 自动记录时间戳并在宝鉴「名人堂战纪」可见；使用作弊后存档标记 `cheat_used=true` |

---

## 五、测试、打包与实机视觉验收规程

### 5.1 无头自动化测试门禁

每次修改提交前，在工程根目录执行（PowerShell 5.1 语法）：

```powershell
& "$env:LOCALAPPDATA\Godot4\Godot_v4.8-stable_win64_console.exe" --headless --path . --import --quit
& "$env:LOCALAPPDATA\Godot4\Godot_v4.8-stable_win64_console.exe" --headless --path . -s res://tests/run_tests.gd
```

验收要求：**0 FAILED、0 SCRIPT ERROR、退出码为 0**，覆盖：

- **64 据点 / 524 地块 / 217 武将 / 68 特技 / 32 技巧 / 60 研究节点 / 16 名宝 / 14 功勋 / 9 剧本 / 8 挑战完整性与全量实例化校验**（v4.5.0 新增）；
- **全系统组合与便携存档无损往返回归**（军师委任 → 登庸 → 吸收合并 Lv.3 → 名宝 → 义兄弟结义/赐婚 → 1主2副出征 → 远途行军 `waypoint` → 都市计略 `rumor` → 推进一旬产出 `last_xun_highlights` → 原子存读档校验 `advisor_id`/`sworn_group_id`/`spouse_id`/`no_lifespan`/`waypoint`/`last_xun_highlights` 无损保留）；
- 14 项新接通特技钩子与 5 项新接通技巧规则的数值断言；
- 吸收合并升阶、造币/谷仓光环、建筑被动、名宝装卸、低治安贼兵与毒泉扣兵；
- 外交停战/劝降/请援、第 2~4 军团输送/攻城 AI、野外设施修建与火计引爆；
- 功勋事件发射、Schema v4 原子存读档回环、108 旬多势力 AI 确定性压测。

### 5.2 单文件便携包导出

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build_release.ps1
```

该脚本自动依次执行：无头导入与测试门禁 → 清空并重建 `release/群雄志/` → 使用 `export_presets.cfg` 导出内嵌 PCK 的 `release/群雄志/群雄志.exe` → 复制全部 `docs/*.md` 至 `release/群雄志/docs/` → 生成 `README.txt` 并列出便携目录文件清单。

### 5.3 实机视觉验收（`--capture-verify` 15 张截图标准）

导出完成后执行：

```powershell
.\release\群雄志\群雄志.exe --capture-verify
```

程序将在 `release/群雄志/verify_shots/` 自动生成并保存以下 15 张实机截图供人工或自动化逐张复核：

| 序号 | 文件名 | 验收要点 |
| :---: | :--- | :--- |
| 1 | `p1_01_landing.png` | 水墨卷轴主屏、暗漆鎏金菜单、v4.4 印章与中文字体清晰无方块 |
| 2 | `p1_02_scenario_map.png` | 96×64 精细交互式中国版图、势力晕圈、君主工笔肖像、五维雷达与寿命开关 |
| 3 | `p1_03_city_menu.png` | 暗漆 HUD + 都市悬浮层级指令菜单（含人事→登庸、计略一级入口） |
| 4 | `p1_04_onmap_merge.png` | 大地图实景建造、「吸收合并 → Lv.2/3!」箭头与造币/谷仓光环虚线 |
| 5 | `p1_05_unit_forecast.png` | 选中部队蓝色移动格与实时战斗/战法伤害预测浮卡 |
| 6 | `p1_06_chibi_hud.png` | 赤壁连环火海、大地图部队兵力微标、山岚云气与暴击粒子 VFX |
| 7 | `p2_07_march_setup.png` | 1 主 2 副三将工笔肖像出征编成台、合成雷达与六系兵种卡片 |
| 8 | `p2_08_diplomacy_corps.png` | 军师外交建言条、诸侯关系卡、我方俘虏三态处置与 2–4 军团委任 |
| 9 | `p2_09_duel_portrait.png` | 演武场单挑弹窗两侧名将工笔肖像（含刘备玉印/吕布方天画戟双翎）、血条/斗志珠与交锋特效 |
| 10 | `p2_10_codex_inspector.png` | 群英宝鉴名将检视器（工笔肖像、五维雷达与特技摘要） |
| 11 | `v43_11_employ_advisor.png` | 登庸贤才弹窗：暗漆鎏金军师进言条、三类筛选与候选人工笔肖像/雷达 |
| 12 | `v43_12_city_plot.png` | 都市计略弹窗：军师进言条、流言/驱虎吞狼/二虎竞食三策卡片与目标选择 |
| 13 | `v43_13_event_scroll.png` | 史诗双将事件卷轴弹窗：双名将工笔肖像画轴、宣纸正文与精确数值标签抉择按钮 |
| 14 | `v44_14_tactic_cutin.png` | 暴击/特技暗漆朱砂刀锋切入横幅（周瑜火神工笔肖像、特技徽印、32pt 鎏金标题与战吼台词居中无裁剪） |
| 15 | `v44_15_turn_summary_unit_menu.png` | 右上角旬末军情快报条（不遮挡顶栏/日志/菜单）+ 建业旁部队菜单三项新指令（前线补给/入城休整/拆毁设施） |

验收结束后需额外验证：

1. 无参双击或命令行启动 `release/群雄志/群雄志.exe`，确认 3 秒稳定运行后正常退出；
2. 检查 `release/群雄志/saves/` 已成功写入并可读取测试存档；
3. 清理临时测试目录 `release/群雄志/verify_shots/` 与测试存档 `release/群雄志/saves/quicksave.json`；
4. 检查 `git status`，确保 `release/`、`saves/`、`tools/`、`verify_shots/`、`.godot/` 均未进入版本控制，通过后执行 `git commit` 与 `git push origin main`。
