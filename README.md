# 群雄志 · 三国策略战役 (v3.46.0 · 零依赖离线单机典藏版)

纯前端零依赖中国传统水墨卷轴风格三国战略游戏——**无需安装 Node.js、pnpm 或任何第三方依赖，无需联网或启动服务器，直接双击仓库根目录下的 [`play.html`](file:///C:/Users/13286/ai/sanguo/play.html) 即可在现代浏览器中离线游玩！**

内置 6 个历史剧本、42 座城池、208 位历史武将与最多 8 位玩家自建新武将，全面对齐并拓展《三国志 11 威力加强版》（PUK），同时针对电脑端单人离线体验打造**Ctrl+K 战略指令面板、悔棋回溯（`Z`）、`F5`/`F9` 快存快读、全量离线宝匣备份、首席军师奏议、朝堂诏令、群英宝鉴百科、12 项单机功勋殿与三层全能作弊体系**。

## 零依赖离线开始游玩

- **单人零依赖开箱即玩**：下载或克隆本仓库后，直接用浏览器（Chrome / Edge / Firefox / Safari）双击打开根目录的 [`play.html`](file:///C:/Users/13286/ai/sanguo/play.html)（或构建产物 `dist/play.html`）即可完整游玩，所有战局、自建武将、自动方略与功勋记录均安全保存于浏览器本地。
- **单机专属便捷操控**：
  - 顶栏「⌕ 指令」按钮或 `Ctrl+K` / `⌘+K`：打开战局指令面板，搜索 42 座城池并快速定位地图，或直达城池、武将、外交、朝堂、存档和设置；只导航、不直接消耗军令；
  - `F2` / `` ` ``：单次按下开关「神策秘籍」，长按不会重复开关；面板内也显示对应快捷键；
  - `Z` 键或顶栏 `↶` 按钮：随时悔棋回溯上一步军令或整轮自动方案（最多保留 16 步）；
  - `F5` / `F9`：无需弹窗确认，一键快速存至 / 载入「手动存档 1」（误按 `F9` 仍可用 `Z` 撤回）；
  - **单机全量宝匣备份**（[SaveModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/SaveModal.tsx) & [offline-vault.ts](file:///C:/Users/13286/ai/sanguo/src/engine/offline-vault.ts)）：一键将 4 个存档位、自动方略库、自建武将、功勋殿及设置打包导出为单一 JSON 宝匣，离线换机秒速还原。

## 核心玩法与设计特色

### 1. 中国传统水墨舆图、史卷与《群英宝鉴》百科
- **重绘山川水墨卷轴**：[strategic-map.svg](file:///C:/Users/13286/ai/sanguo/src/assets/strategic-map.svg) 呈现宣纸纹理、青绿淡墨远山、江河水系、四大雄关剪影、16 座名城水墨题跋印章与「春霖润野 / 夏炎烁金 / 秋熟丰穰 / 冬凛凝霜」四时诗意。
- **《群雄春秋》宣纸史卷**（[ChronicleModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/ChronicleModal.tsx)，热键 `H`）：实时记录军争/盟策/国政天命战纪，自动加盖「正统青史」或「神策推演」朱印，并支持一键拓印或导出 Markdown 战纪。
- **《群英宝鉴》离线百科与功勋殿**（[CodexModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/CodexModal.tsx)，首页入口与局内热键 `B`）：随时检索 208 史实名将 + 自建武将、42 城地理风物、12 件名宝 / 6 秘传 / 5 督府 / 5 兵科克制关系与全套快捷键速览，并记录 **12 枚单机霸业功勋** 与最多 20 条个人名人堂战纪（[achievements.ts](file:///C:/Users/13286/ai/sanguo/src/engine/achievements.ts)）。

### 2. 对齐并超越《三国志 11 威力加强版》战法、自建与朝堂国政
- **自建武将工坊**（[CustomHeroModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/CustomHeroModal.tsx) & [custom-generals.ts](file:///C:/Users/13286/ai/sanguo/src/engine/custom-generals.ts)，热键 `N`）：支持 4 套能力模版与随机生成，自由定制最多 8 位新武将的四维、3 项特技、专属战法与小传；可开局自带入阵，亦可在战役进行中一键「立即投效」。
- **首席军师奏议与朝堂国策诏令**（[CourtModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/CourtModal.tsx)，热键 `Q`）：由麾下智力最高将领坐镇奏议当季急务（缺粮预警、民心巡抚、封爵晋升、空缺太守、趁虚袭敌），并可免军令颁布「屯田垦荒诏」「坚壁清野诏」「招贤安民诏」「大阅募勇诏」。
- **双将合壁与金兰合击**：出征可选派随军副将（`lieutenantId`），取主副将协同武/智高值；金兰结义同袍同行出征额外激活 **+12% 金兰合击** 战力加成。
- **五系兵种、单挑架势、地形奇策、3 级督府与名宝爵位**：涵盖枪/戟/骑/弩/井阑五系克制、力压/迅雷/诡步单挑猜拳、业火/水计/落石地形奇策、5 类 3 级唯一督府、6 大秘传特技、12 件传世名宝访寻赏赐与 6 阶汉室爵位（最高每季 3 点军令）。
- **96 季自动方略推演 2.0**：内置四大流派预设与 8 套本地自定义方略库，支持预览最多 96 季并保留每步悔棋能力。

### 3. 四重 Web / 本地纯文本交换口令
- `QXZ1:` 战局交换码、[Landing.tsx](file:///C:/Users/13286/ai/sanguo/src/components/Landing.tsx) / [SaveModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/SaveModal.tsx) 直接编解码；
- `QXA1:` 96 季自动方略分享码（[AutomationLibrary.tsx](file:///C:/Users/13286/ai/sanguo/src/components/AutomationLibrary.tsx)）；
- `QXC1:` 限时破局战帖码与 `QXM1:` 防篡改捷报验印铭文（[ChallengeModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/ChallengeModal.tsx)，热键 `W`）；所有剪贴板复制均内置 `file://` 无权限兼容回退（[clipboard.ts](file:///C:/Users/13286/ai/sanguo/src/utils/clipboard.ts)）。

## 三层预留作弊体系（`v3.0.0`）

为便于单人随心沙盘推演与测试各种极端玩法，全游戏预留了**三层立体作弊通道**（均通过严格存档字段校验）：

### 第一层：界面秘籍面板（快捷键 **`F2` / `` ` ``**）
打开 [CheatModal.tsx](file:///C:/Users/13286/ai/sanguo/src/components/CheatModal.tsx) 可一键操作：
- 金钱、粮草、驻军增补与上限填充；恢复军令、声望加成、三系科技与城池满级；
- 全员满忠痊愈、任意在野/敌将直接纳降招募；诸侯好感拉满、削弱敌城、一键夺城；
- **威力加强与单机专属**：**神将锻造**、**秘传督府全开**、**名宝帝爵全开**、**桃园结义配对**、**天降本命神将**（四维全 `100` + 三神技）、**颁布天子诏令**（连降四诏无冷却）、**四海盟好**、**跨时空英杰开关**、**点亮全霸业功勋**与**一键一统天下**。

### 第二层：手动战场「神策秘籍」快捷条
手动战斗中点击「神策秘籍」或按 `F2` / `` ` ``：
- **军心战法全满** | **神兵 +5000** | **动摇敌军**（敌方士气跌至 `15`、战法冷却拉长至 `38` 刻） | **一键破敌**。

### 第三层：开发者控制台接口 `window.__SANGUO_CHEAT__`

```js
window.__SANGUO_CHEAT__.help()                      // 列出全部可用方法
window.__SANGUO_CHEAT__.open()                      // 呼出秘籍面板
window.__SANGUO_CHEAT__.state()                     // 获取当前战局对象
window.__SANGUO_CHEAT__.undo()                      // 悔棋回溯上一步
window.__SANGUO_CHEAT__.quickSave()                 // 快速存档至槽位 1
window.__SANGUO_CHEAT__.gold(100000)                // 增加金钱
window.__SANGUO_CHEAT__.food(100000)                // 增加粮草
window.__SANGUO_CHEAT__.troops(50000)               // 增兵
window.__SANGUO_CHEAT__.renown(1000)                // 增加声望
window.__SANGUO_CHEAT__.ap()                        // 恢复全部军令
window.__SANGUO_CHEAT__.buffGeneral()               // 锻造神将
window.__SANGUO_CHEAT__.unlockPuk()                 // 全解锁秘传与督府
window.__SANGUO_CHEAT__.treasures()                 // 十二名宝与九五至尊
window.__SANGUO_CHEAT__.promote()                   // 晋封朝廷爵位
window.__SANGUO_CHEAT__.swear()                     // 桃园结义配对
window.__SANGUO_CHEAT__.spawnHero('紫微星')         // 天降四维 100 自建神将
window.__SANGUO_CHEAT__.decree('tuntian')           // 免费颁布指定或全部天子诏令
window.__SANGUO_CHEAT__.scout()                     // 斥候遍布，八季内攻取他城战力 +8%
window.__SANGUO_CHEAT__.tax('heavy')                // 免费改赋税：light / standard / heavy
window.__SANGUO_CHEAT__.relief()                    // 全境赈济，己方城池民心升至 100
window.__SANGUO_CHEAT__.muster()                    // 全境戒严，八季内守城战力 +12%
window.__SANGUO_CHEAT__.conscript()                 // 强征补兵，军心民心不变
window.__SANGUO_CHEAT__.feast()                     // 遍设酒宴，有兵城池军心升至 100
window.__SANGUO_CHEAT__.granary()                   // 各城义仓满储 3,000 粮
window.__SANGUO_CHEAT__.comfort()                   // 抚恤全军，军心与民心升至 100
window.__SANGUO_CHEAT__.drill()                     // 全军操练，达标驻军军心升至 100
window.__SANGUO_CHEAT__.rest()                      // 全军休整，达标驻军军心各升 6
window.__SANGUO_CHEAT__.forage()                    // 就地征粮，军心不低于 30
window.__SANGUO_CHEAT__.repair()                    // 全境修缮，己方城防升至 7 级
window.__SANGUO_CHEAT__.market()                    // 边境互市，按友善行情得粮
window.__SANGUO_CHEAT__.settle()                    // 安置流民，未满城池繁荣各升 4
window.__SANGUO_CHEAT__.tribute()                   // 献捷请封，声望 +300
window.__SANGUO_CHEAT__.mounts()                    // 购马补军，不耗金钱
window.__SANGUO_CHEAT__.harass()                    // 袭扰邻境敌军，不耗金钱
window.__SANGUO_CHEAT__.dredge()                    // 疏浚江河城，繁荣各升 3
window.__SANGUO_CHEAT__.levy()                      // 征发徭役，不耗军令
window.__SANGUO_CHEAT__.disband()                   // 遣散归农，收回军粮
window.__SANGUO_CHEAT__.survey()                    // 清丈田亩，未满城池繁荣各升 2
window.__SANGUO_CHEAT__.govern()                    // 亲理民政，未满城池民心各升 6
window.__SANGUO_CHEAT__.daredevils()                // 募死士，不耗钱粮
window.__SANGUO_CHEAT__.mint()                      // 开炉铸钱，不耗军令
window.__SANGUO_CHEAT__.oxen()                      // 买牛耕田，未满城池繁荣各升 3
window.__SANGUO_CHEAT__.salt()                      // 沿海煮盐，不耗金钱
window.__SANGUO_CHEAT__.farm()                      // 平原屯田，不耗金钱
window.__SANGUO_CHEAT__.herbs()                     // 山地采药，不耗金钱
window.__SANGUO_CHEAT__.beacon()                    // 关隘设烽，不耗金钱
window.__SANGUO_CHEAT__.grain()                     // 开市粜粮，不耗粮草
window.__SANGUO_CHEAT__.archery()                   // 全军习射，不耗钱粮
window.__SANGUO_CHEAT__.courtesy()                  // 礼遇太守，不耗金钱
window.__SANGUO_CHEAT__.develop()                   // 兴修里巷，不耗金钱
window.__SANGUO_CHEAT__.tariff()                    // 征商税，不耗军令
window.__SANGUO_CHEAT__.hunt()                      // 校猎讲武，不耗粮草
window.__SANGUO_CHEAT__.volunteers()                // 募义从，不耗金钱
window.__SANGUO_CHEAT__.nets()                      // 江河网鱼，不耗金钱
window.__SANGUO_CHEAT__.banquet()                   // 宴请太守，不耗粮草
window.__SANGUO_CHEAT__.pacify()                    // 四海盟好并解围
window.__SANGUO_CHEAT__.capture('luoyang')          // 立即占领指定城池
window.__SANGUO_CHEAT__.battleMorale()              // 战中士气战法全满
window.__SANGUO_CHEAT__.battleReinforce()           // 战中神兵 +5000
window.__SANGUO_CHEAT__.battleDemoralize()          // 战中动摇敌军
window.__SANGUO_CHEAT__.battleWin()                 // 战中一键破敌
window.__SANGUO_CHEAT__.win()                       // 一键一统天下
window.__SANGUO_CHEAT__.eternal()                   // 切换跨时空英杰模式
window.__SANGUO_CHEAT__.unlockAchievements()        // 点亮全部 12 项单机功勋
window.__SANGUO_CHEAT__.challengeCode('战帖', 12)   // 生成 QXC1 挑战码
window.__SANGUO_CHEAT__.victorySeal()               // 生成 QXM1 捷报铭文
window.__SANGUO_CHEAT__.shareCode()                 // 生成 QXZ1 战局交换码
```

## 源码开发与构建（仅二次开发需要）

最终玩家无需安装任何环境，直接打开根目录 [`play.html`](file:///C:/Users/13286/ai/sanguo/play.html) 即可游玩；如需二次开发：

```sh
pnpm install
pnpm dev
pnpm test
pnpm build
```

`pnpm build` 会强制以单 JS bundle 内联方式构建离线单文件并同时更新 [`dist/play.html`](file:///C:/Users/13286/ai/sanguo/dist/play.html) 与根目录 [`play.html`](file:///C:/Users/13286/ai/sanguo/play.html)。
