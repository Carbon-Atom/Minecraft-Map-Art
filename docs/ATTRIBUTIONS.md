# 来源、参考与归属

> 更新时间：2026-12-11。此清单说明本项目核查过的参考资料及其用途；“参考”不代表代码、数据表或美术资源已复制。

## 参考项目与格式资料

| 名称 / 作者 | 仓库或资料 | 许可核查 | 本项目使用范围 |
|---|---|---|---|
| Litematica / maruohon | [仓库](https://github.com/maruohon/litematica)，本次查看源码提交 `27efd02`（完整固定链接和文件路径见 [`DOMAIN.md`](DOMAIN.md)） | 核对的 `LICENSE.txt` 为 LGPL-3.0 | 只读核对文件字段、metadata、压缩写出路径和 long 位打包公式；没有复制代码、文件或资源。 |
| Sponge Schematic Specification / SpongePowered | [规范仓库](https://github.com/SpongePowered/Schematic-Specification)，本次查看规范提交 `8e6be2d`（完整固定链接和文件路径见 [`DOMAIN.md`](DOMAIN.md)） | 核对的提交根目录未发现 LICENSE 文件；许可状态未知 | 只读核对 v1/v2/v3 字段、版本差异和格式约定；没有复制规范正文或实现代码。 |
| MapartCraft / rebane2001 | [仓库](https://github.com/rebane2001/mapartcraft)，固定提交 `0f24df5` | GPL-3.0（固定提交根目录 LICENSE） | 只读检查版本表、每方块的版本适用字段和 `tools/addMinecraftVersion.py` 的更新规则，用来比较“版本间继承需检查”的思路；没有复制代码或数据。 |
| MCPixelArt | [网站](https://mcpixelart.com) | 页面未查到可明确复用的开源许可证 | 仅浏览公开页面了解地图画工具的用户功能方向；本项目自行实现方块/支撑方块选择，不复制代码、图像或数据。 |
| 中文 Minecraft Wiki（界面视觉参考） | [主页](https://zh.minecraft.wiki/)；公开 Vector/site 样式 | 仅作视觉研究，不复用其代码、图像、Logo 或皮肤素材 | 参考页面分区、信息色、灰阶层次，以及物品栏的明暗压边；本项目独立实现配色、边框、阴影和交互效果。 |

## 直接软件依赖

以下是 `package.json` 中的直接依赖；许可证按本地安装包的 `package.json` 字段核查（2026-12-05），锁定版本可能与依赖声明中的最低版本不同。此处不是完整传递依赖清单；发布分发前应重新核对实际产物及其许可证义务。

| 名称 | 用途 | 本地核查版本 | 许可证 |
|---|---|---:|---|
| React / React DOM | UI 与 DOM 渲染 | 19.3.1 / 19.3.1 | MIT |
| `@types/react` / `@types/react-dom` | TypeScript 类型 | 19.3.3 / 19.3.0 | MIT |
| `@vitejs/plugin-react` | Vite React 插件 | 5.2.0 | MIT |
| TypeScript | 类型检查与构建 | 5.9.3 | Apache-2.0 |
| Vite | 开发服务器与构建 | 7.3.8 | MIT |
| Vitest | 自动化测试 | 4.1.12 | MIT |

本仓库没有 Fork 上述项目；没有从其许可证覆盖的源码中摘录实现。若未来确有必要引入第三方代码，须先向项目所有者报告项目、许可证、必要性和需保留的版权/许可声明，得到明确确认后再做；同时更新此文件。不得使用许可不明的代码。

根目录 MIT `LICENSE` 表示项目所有者为本项目原创软件选择的许可证；它不重新授权第三方商标、引用资料、数据或可能受其他条款约束的内容，也不消除上述资料各自的许可风险。

## 游戏领域数据来源

以下 Minecraft Wiki 页面是滚动更新资料，不等同于指定版本的 Mojang 注册表，也不能单独证明历史版本的准确性。Map item format 用于参考颜色组、RGB/shade 规则和新增历史记录，并据此将基础色组划分到四个历史范围；候选方块表仍以 Java 1.21.5 参考资料为基础。正式版本清单取 Mojang manifest，DataVersion 取 Data version 表。上述来源都不证明每个版本的方块、状态和渲染兼容。Map item format 页面 HTML 声明许可链接为 CC BY-NC-SA 3.0。数据范围及其验证限制见 [`DOMAIN.md`](DOMAIN.md)、[`VERIFY.md`](VERIFY.md)。

| 条目 | 链接 | 查阅日期 | 使用范围 / 限制 |
|---|---|---|---|
| Map item format | [minecraft.wiki/w/Map_item_format](https://minecraft.wiki/w/Map_item_format) | 2026-11-28、2026-12-05、2026-12-06 | 用该条目标注 Java 1.21.5 查验的 MapColor 基础色/RGB、shade 公式、历史增量，以及同组染色羊毛/混凝土候选；该页标注 1.8.1/1.12 历史表存在争议。页面 HTML `rel=license` 指向 [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)；当前候选子集与色值参考页内容，分发/商业使用前应由项目所有者核实署名、非商业和相同方式共享要求。 |
| Gravity / Sand / Gravel / Concrete Powder | [Gravity](https://minecraft.wiki/w/Gravity)、[Sand](https://minecraft.wiki/w/Sand)、[Gravel](https://minecraft.wiki/w/Gravel)、[Concrete Powder](https://minecraft.wiki/w/Concrete_Powder) | 2026-12-06 | 只用于识别沙子、砂砾、混凝土粉末为重力方块候选；各版本状态和粉末的 MapColor 映射仍需游戏核实。未复制页面内容。 |
| Java Edition 1.21.5 | [minecraft.wiki/w/Java_Edition_1.21.5](https://minecraft.wiki/w/Java_Edition_1.21.5) | 2026-12-05 | 交叉核对版本身份与 DataVersion 4325；DataVersion 不等于结构格式版本。 |
| Java Edition 26.2 / Sulfur / Cinnabar | [版本页](https://minecraft.wiki/w/Java_Edition_26.2)、[Sulfur](https://minecraft.wiki/w/Sulfur)、[Cinnabar](https://minecraft.wiki/w/Cinnabar) | 2026-12-05 | 版本相关背景记录；新增方块颜色未纳入独立 26.2 色表，不能由 DataVersion 推断颜色兼容。 |
| Java Edition 26.3 / Poplar | [版本页](https://minecraft.wiki/w/Java_Edition_26.3)、[Poplar planks](https://minecraft.wiki/w/Poplar_Planks)、[Map item format](https://minecraft.wiki/w/Map_item_format) | 2026-12-05 | 版本相关背景记录；新增方块颜色未纳入独立 26.3 色表，不能由 DataVersion 推断颜色兼容。 |
| Map | [minecraft.wiki/w/Map](https://minecraft.wiki/w/Map) | 2026-12-05 | 地图像素、缩放和 Java/Bedrock 机制的概念背景；需按具体版本验证边界。 |
| Block states | [minecraft.wiki/w/Block_states](https://minecraft.wiki/w/Block_states) | 2026-12-05 | blockstate 概念参考；不作为逐版本完整注册表。 |
| Data version | [minecraft.wiki/w/Data_version](https://minecraft.wiki/w/Data_version) | 2026-11-28、2026-12-06 | 用于 UI 目标版本选项的 DataVersion 对照和版本号概念；不是完整颜色/方块 registry，也不保证目标客户端接受所有方块状态。 |
| Structure block file format | [minecraft.wiki/w/Structure_block_file_format](https://minecraft.wiki/w/Structure_block_file_format) | 2026-12-05 | 核对原版结构模板用途及其与社区 schematic 的边界；字段级实现仍待目标客户端验证。 |
| NBT format | [minecraft.wiki/w/NBT_format](https://minecraft.wiki/w/NBT_format) | 2026-12-05 | Java NBT 字节序、tag 和 Modified UTF-8 的格式核查；Wiki 页面本身标有未完成内容。 |
| Air | [minecraft.wiki/w/Air](https://minecraft.wiki/w/Air) | 2026-12-05 | 核对 air、cave air、void air 都是不可见空气类型；具体状态仍按目标版本判断。 |
| World boundary / Block / Gravity | [World boundary](https://minecraft.wiki/w/World_boundary)、[Block](https://minecraft.wiki/w/Block)、[Gravity](https://minecraft.wiki/w/Gravity) | 2026-11-28 | 通用概念参考；具体方块、版本和自定义维度行为仍须按目标版验证。 |
| Java Edition level format | [minecraft.wiki/w/Java_Edition_level_format](https://minecraft.wiki/w/Java_Edition_level_format) | 2026-11-28 | 世界数据版本定义背景；不代表特定结构格式的读写保证。 |
| Java Edition version history | [minecraft.wiki/w/Java_Edition_version_history](https://minecraft.wiki/w/Java_Edition_version_history) | 2026-12-05 | 版本发布历史交叉参考；正式版清单以 Mojang 官方清单为准。 |

MapartCraft 固定提交 `0f24df5` 的 `supportedVersions.json`、`coloursJSON.json` 和 `tools/addMinecraftVersion.py` 用于观察社区工具如何按版本登记 blockstate/NBT name、DataVersion 和继承关系。其 helper 会沿用上一节点映射，但注释明确要求先检查；本项目只把此作为“检查版本差异”的方法参考，没有复制其源码或数据。该 repo GPL-3.0，许可证链接见上表。

Litematica 固定源码提交中的 [SchematicMetadata.java](https://github.com/maruohon/litematica/blob/27efd02b5f691a8999f1ac3854269f9fa202b5ca/src/main/java/litematica/schematic/SchematicMetadata.java) 与 [SchematicFileUtils.java](https://github.com/maruohon/litematica/blob/27efd02b5f691a8999f1ac3854269f9fa202b5ca/src/main/java/litematica/schematic/util/SchematicFileUtils.java) 用于核对 metadata 字段和 compressed-NBT 写出路径；仅只读研究，没有复制实现。

Mojang 发布页面所列 Java 1.21.5 客户端版本资料：[1.21.5.json](https://piston-meta.mojang.com/v1/packages/09fe09042d1767d677649d1e4a9d26ce3b462ebb/1.21.5.json)，查阅日期 2026-12-05。Wiki 版本页列出 DataVersion 4325；具体 registry MapColor 尚未从客户端 jar 提取核验。

Minecraft 官方 Java 版本清单：[version_manifest_v2.json](https://piston-meta.mojang.com/mc/game/version_manifest_v2.json)，查阅日期 2026-12-05。该清单用于筛选当时存在的 52 个正式 release（latest release 为 26.3），不提供 MapColor 全表或 DataVersion；DataVersion 由 Minecraft Wiki `Data version` 表整理。历史基础色范围参考 Map item format 的记录，并非逐个版本的官方 registry。候选方块仍基于 Java 1.21.5 参考清单；全部范围和限制见 `DOMAIN.md`。

### Minecraft Wiki 资料许可风险

本次（2026-12-05）读取的 Map item format 页面 HTML 中 `<link rel="license">` 指向 Creative Commons Attribution-NonCommercial-ShareAlike 3.0（CC BY-NC-SA 3.0）；许可文本要求署名、非商业使用及相同方式共享。Weird Gloop Licensing 页面访问返回 HTTP 403，因此该页面元数据与许可链接是否完整覆盖本项目采用的每项事实/编排仍需项目所有者核实。

当前项目从该页选出部分颜色/方块数据并计算 shade RGB，可能涉及对页面资料的改编；仓库根目录 MIT 不应被视为覆盖该资料。纯事实数据与成表编排的可版权性存在差异，本文件不替项目作法律结论。分发、商业化、改许可或直接搬运整表前，项目所有者需自行确认授权与署名要求；不要把 Wiki 整张表格/文字复制进仓库。

## 第三方名称与商标

Minecraft Usage Guidelines：[minecraft.net/en-us/usage-guidelines](https://www.minecraft.net/en-us/usage-guidelines)，2026-12-05 访问超时，Minecraft 专属命名条款尚未核实。项目暂不使用官方 Logo，并在 README 与界面标明非官方；这不等于已完成商标审查或获得授权。

Microsoft Trademark and Brand Guidelines：[microsoft.com/en-us/legal/intellectualproperty/trademarks](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks)，2026-12-05 查阅；仅作为 Microsoft 通用商标政策背景，不能代替 Minecraft 专属 Usage Guidelines。
