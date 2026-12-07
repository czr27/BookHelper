---
name: book-helper-add-book
description: 为 BookHelper 读书人物图谱系统新增或完善一本书的人物关系图与场景总览图数据。当用户说「加一本书」「给《xxx》做人物关系图」「按某某译本梳理《xxx》」或要求补充某本书的人物/地图时调用此技能。
---

# BookHelper 加书技能（项目内 Skill）

本技能用于按照用户指定的**书名**与**译本版本**，在 `data/books/<book-id>.json` 中生成高质量、防剧透、排版清晰的人物关系图谱与可选手绘风场景地图。

## 执行步骤

### 1. 核对译本译名（关键步骤）
- 如果用户指定了外国文学的特定译本（例如：《飘》李美华译本 vs 傅东华译本、《百年孤独》范晔译本、《简·爱》祝庆英译本等），**必须先确认或搜索核对该译本的准确人名、地名译法**，严禁混用不同译本的译名。
- 可以在 `aliases` 字段中补充该人物的英文原名、昵称或其他常见旧译，方便读者对照，但 `name` 和 `shortName` 必须严格忠于指定译本。

### 2. 防剧透与多阶段演进 (`stages`) 的协同原则（二者不互斥）
- **防剧透是所有书籍的标配基础机制**：无论是否划分阶段，都必须遵守防剧透原则——基础 `role / memoryHook / bio / description` 不剧透后期大反转，转折与结局写入 `spoiler` 文本；后期反转关系标注 `"spoiler": true`；若某角色后期身份/阵营有剧透级反转，也可附加可选 `spoilerRole / spoilerBadge / spoilerFaction`（仅关闭防剧透时显现）。
- **多阶段演进 (`stages`) 是按需叠加的进阶机制，只在「阶段较多（通常 ≥ 3 个）且不同阶段变化极大」时启用**：
  - **常规书籍（默认不拆 `stages`）**：无特殊要求、且人物/阵营/场景主体相对稳定的书籍，直接单图 + 防剧透开关微调即可，切勿画蛇添足强拆阶段。
  - **复杂巨著（叠加 `stages`，同时保留阶段内防剧透）**：仅当书籍跨越多个时代/卷次（≥ 3 个明显阶段），且不同阶段之间人物大量更替、阵营重组、敌友剧变或场景地图/风格大幅变化时（如《资治通鉴》《三体》《冰与火之歌》《战争与和平》），在顶层保留全书 `characters` 总库的基础上叠加 `stages` 数组：
    - `id`、`name`、`era`、`summary`、`themeColor`；若某整个后期阶段本身属于剧透，可标 `"spoiler": true` 并提供 `"safeName"`（防剧透开启时隐藏真实阶段名）。
    - `canvasStyle`：本阶段画布氛围风格（`parchment` / `bronze` / `imperial` / `mist` / `warfare` / `blueprint`）。
    - `factions`：本阶段专属阵营列表（完全替换阵营划分与配色）。
    - `characters`：本阶段出场人物列表（传人物 `id` 字符串，或覆盖对象 `{ id, faction, role, stageBadge, spoilerRole, spoilerBadge, spoilerFaction, pos, memoryHook, locations }`）。**未列入本阶段的人物自动隐藏**；同一人物跨阶段可自由改变阵营、身份、位置与阶段角标（`stageBadge`）。
    - `relations`：本阶段专属关系连线（阶段内依然支持 `"spoiler": true` 配合防剧透开关，且人物抽屉中后续阶段的出场轨迹在防剧透开启时也会自动折叠）。
    - `map`：本阶段专属场景与地图，支持随阶段切换 `style`（同 `canvasStyle`）、自定义 `paperBg`、`legend` 图例与配色、全新的 `backgroundSvg` 与 `locations`。

### 3. 控制图谱清晰度（宁精勿滥、以重要度为准）
- **阵营/家族分区 (`factions`)**：不硬性限制阵营数量，按原著最自然的家族、地域或阵营清晰划分，每个阵营配一个低饱和、典雅协调的十六进制主色。
- **人物精选 (`characters`)**：不硬性限制人数，核心标准是**足够重要、对理清主线剧情与克服人名混乱有帮助**（不堆砌无关龙套）；多阶段书籍建议每个阶段聚焦 `12–18` 位核心人物以保证图谱疏朗清晰。
  - `importance`: `3`（核心主角）、`2`（重要配角）、`1`（关键线索配角）。
  - `memoryHook`: 一句话**超强记忆点**（突出外貌特征、鲜明性格或开篇印象，帮助脸盲读者瞬间想起是谁，**严禁剧透**）。
  - `bio`: `2–4` 句无剧透的基础背景与性格介绍。
  - `spoiler`: 重大转折、隐藏身世或最终结局（界面默认折叠，点击才展开）。
- **人工调优坐标 (`pos: { x, y }`)**：
  - `x` 范围 `10–90`，`y` 范围 `14–88`（百分比坐标）。
  - 按阵营分象限聚拢排布，同一阵营节点间距保持 `x >= 13` 或 `y >= 16`，避免卡片重叠；把故事核心主角放在画布中段，方便连线向四周辐射。
- **关系连线 (`relations`)**：
  - `type` 仅从 `family | marriage | love | friend | rival | servant | ally` 中选择。
  - 涉及后期反转或剧透的关系（如后期才结婚、隐藏血缘、后期背叛），务必设置 `"spoiler": true`，防剧透模式下会自动隐藏。

### 4. 为书籍配备封面 (`cover`)
- 默认推荐**像素风**（`type: "pixel"`）：提供 `bg` 底色、单字符 `palette` 调色板与 `15列×20行`（经典 3:4 书封比例）的 `grid` 像素画矩阵（`"."` 为透明底色），紧扣本书最具代表性的意象。
- 也支持**矢量风**（`type: "vector"`，`viewBox` + `bg` + `svg`）或 **Base64 图片**（`type: "image"`，`data: "data:image/png;base64,..."`）。
- 若省略 `cover`，系统会自动使用 `themeColor` 生成典雅文字封面作为兜底。

### 5. 判断是否需要「场景与地图总览」(`map`)
- 若该书具有鲜明的空间/庄园/地理脉络（如《飘》《红楼梦》《指环王》《呼啸山庄》《百年孤独》《资治通鉴》等），务必提供 `map`（或多阶段 `stages[].map`）字段：
  - 梳理 `5–10` 个最具代表性的地点（`type`: `estate | city | landmark | region`），坐标分布在 `viewBox: "0 0 1000 620"` 内（`x: 120–880`, `y: 120–520`），彼此留出足够间距供地名牌和关联人物小标签展示。
  - 优先编写简洁优雅的复古手绘风 `backgroundSvg`（含双线地图边框、河流/道路/区域轮廓、指南针等，颜色尽量复用 `var(--border-strong)` / `var(--text-muted)` 以自动适配浅色与暗黑模式）。
- 若该书场景高度集中不需要地图，可省略 `map` 字段。

### 6. 写入文件并校验
1. 将完整 JSON 写入 `data/books/<book-id>.json`（文件名使用全小写英文/拼音加译者缩写，如 `one-hundred-years-fanye.json`、`zizhi-tongjian.json`）。
2. 确保 JSON 语法合法，且所有 `relations` 的 `from`/`to`、`locations` 的 `characters`、`stages` 中的人物 ID 均指向存在的 `id`。
3. 如本地服务正在运行，直接通知用户刷新页面或侧边栏即可在书架中看到新书。

## 参考模板

- 标准防剧透单图模板（默认首选）：[gone-with-the-wind-lmh.json](../../../data/books/gone-with-the-wind-lmh.json)
- 多阶段演化模板（复杂巨著专用，含跨阶段阵营/出场/关系与场景样式切换）：[zizhi-tongjian.json](../../../data/books/zizhi-tongjian.json)
