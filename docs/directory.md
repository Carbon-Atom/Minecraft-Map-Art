# 项目目录与文件索引

> 更新时间：2026-12-11。此索引概述项目结构，供维护者查找文件；新增、删除、重命名或改变文件主要用途时同步更新。生成目录与本机 IDE 状态不纳入版本控制。

## 根目录

| 路径 | 用途 |
|---|---|
| `.gitignore` | 忽略依赖安装目录、构建产物和 TypeScript 构建缓存等生成文件。 |
| `LICENSE` | 项目 MIT 许可证，默认版权人为 Carbon-Atom；分发前由项目所有者确认署名信息。 |
| `README.md` | 面向项目使用者的介绍、本地运行、静态构建/部署和当前限制。 |
| `index.html` | Vite 应用 HTML 壳；直接以 `file://` 打开时显示启动指导，HTTP 下加载 React 入口。 |
| `package.json` | 项目元信息、运行脚本和 npm 依赖声明；`dev` 使用 `vite --open`。 |
| `pnpm-lock.yaml` | pnpm 依赖锁定文件；使用 pnpm 安装时的权威锁文件。 |
| `tsconfig.json` | TypeScript 编译选项、严格检查与源码包含范围。 |
| `vite.config.ts` | Vite 插件、静态站点 `base` 路径及 Vitest 配置。 |

## IDE 运行配置

| 路径 | 用途 |
|---|---|
| `.run/Minecraft Map Art Dev.run.xml` | JetBrains/CLion 共享运行配置；从 IDE 顶部选择“Minecraft Map Art：本地预览”并运行，即可执行 `dev` 脚本、启动 Vite 并自动打开浏览器。 |
| `.idea/.gitignore` | JetBrains 项目自身的忽略规则。 |
| `.idea/Minecraft-Map-Art.iml` | JetBrains 模块定义。 |
| `.idea/misc.xml` | JetBrains 项目级杂项/检查器配置。 |
| `.idea/modules.xml` | JetBrains 模块登记。 |
| `.idea/workspace.xml` | 本机 IDE 状态文件，已加入 Git 忽略规则。 |

CLion 预览方式：用 CLion 打开项目根目录，在运行配置选择 **Minecraft Map Art：本地预览** 并点击绿色 Run。浏览器应访问 localhost，不要直接运行源文件 `index.html`。部署方式：运行 `pnpm build`，将生成的 `dist/` 放在静态 HTTP 托管服务上。

## 文档

| 路径 | 用途 |
|---|---|
| `docs/AI_LOOK.md` | 项目维护约定；AI 助手开始工作前阅读，并按约定查阅领域资料、同步文档和索引。 |
| `docs/DOMAIN.md` | Minecraft 地图成像、色彩、版本差异、建造和导出格式研究，以及实现算法边界。 |
| `docs/USER_GUIDE.md` | 面向普通玩家的操作步骤、常见选项区别、推荐起步设置和术语解释；页面顶部“使用说明”提供对应应用内指南。 |
| `docs/VERIFY.md` | 自动化测试能证明的范围、未验证边界和玩家实测清单。 |
| `docs/DISCLAIMER.md` | 关于/免责声明的正式中文文案；UI 提示、项目状态、隐私和发布前待填写项应与其一致。 |
| `docs/ATTRIBUTIONS.md` | 参考项目、许可证核查、领域来源和 Minecraft Wiki 商业/整表复用风险说明。 |
| `docs/AI_USAGE.md` | AI 辅助生成范围、人工参与和已知未验证边界。 |
| `docs/CONTRIBUTORS.md` | 原作者、Fork 来源和后续贡献者的登记模板。 |
| `docs/directory.md` | 本文件；项目文件索引。新增/删除/重命名文件时必须一起维护。 |

## 应用入口与界面

| 路径 | 用途 |
|---|---|
| `src/main.tsx` | React 根节点入口；挂载 `App` 并导入全局样式。 |
| `src/App.tsx` | 中文主界面、可搜索版本选择、图片/参数、Worker 生命周期、地图预览、材料 CSV 与 Litematic/Sponge 下载；含颜色/方块搜索选择窗口、简短关于说明、首次使用提醒和使用指南。 |
| `src/styles.css` | 浅蓝浅色默认和深色主题；采用分类色、像素风页眉、立体控件反馈、清晰间距层级、原生下拉选项对比度及桌面分栏滚动的响应式样式。 |

## 核心算法与测试

| 路径 | 用途 |
|---|---|
| `src/core/colors.ts` | RGB/Lab 色彩空间、CIEDE2000、图像颜色调整、候选色选择和颜色匹配；2D 使用 shade 1，3D 使用 shade 0–2。 |
| `src/core/colors.test.ts` | 色彩换算、候选调色板、颜色匹配和 2D/3D shade 筛选测试。 |
| `src/core/resample.ts` | stretch/contain/cover 几何及最近邻、双线性、Lanczos 图片重采样。 |
| `src/core/resample.test.ts` | 重采样及透明像素颜色污染边界测试。 |
| `src/core/dither.ts` | 无抖动、Floyd–Steinberg、Atkinson、Bayer 调色板量化；支持透明保护、进度及取消检查。 |
| `src/core/dither.test.ts` | 抖动调色板约束、透明行为、误差扩散和取消测试。 |
| `src/core/heights.ts` | 为 3D 模式根据颜色明暗档分配近似高度；Worker 调用并报告边界压缩/高度退化像素，不是完整原版地图机制模拟。 |
| `src/core/heights.test.ts` | 高度分配、边界退化、进度和取消测试；不验证原版地图机制或游戏内成像。 |
| `src/core/materials.ts` | 基于基础 MapColor ID 的方块过滤/像素材料统计和中文 CSV 序列化；当前生存可得性仍未知。 |
| `src/core/materials.test.ts` | 类别/白黑名单/生存筛选、支撑材料统计和 CSV 转义测试。 |
| `src/core/disclosure.ts` | 首次使用免责声明确认的本地持久化读写；调用方负责显式处理浏览器存储错误。 |
| `src/core/disclosure.test.ts` | 验证首次提醒、记住选择和非确认值的处理。 |

## 版本调色板数据

| 路径 | 用途 |
|---|---|
| `src/data/palette/1.21.5.json` | Java 1.21.5 参考色表和候选方块清单，含可选同色方块与重力方块候选；未逐项游戏验证。`blocks[].mapColorId` 存基础 MapColor ID，不是 shade 后的像素 ID。 |
| `src/data/palette/index.ts` | 提供 52 个正式 Java 目标版本和 DataVersion，并依据 Wiki 记录的 MapColor 历史新增范围筛选基础色组；候选方块参考集来自 1.21.5。 |
| `src/data/palette/palette.test.ts` | 校验版本数量、DataVersion、历史色组范围、候选色组、shade RGB 派生及重力方块候选。 |

新增独立版本颜色/方块数据时，逐项记录来源、查证日期和适用版本，并更新本索引与 `docs/VERIFY.md`；同时更新对应 JSON、`src/data/palette/index.ts` 和应用界面。当前历史范围和候选方块数据须分别说明来源及验证边界，不得把范围推断误称为逐版本兼容。

## Web Worker

| 路径 | 用途 |
|---|---|
| `src/workers/palette.worker.ts` | 在工作线程运行重采样、2D/3D 调色、抖动和 3D 高度分配，通过进度、错误、取消和结果消息与主界面通信。 |
| `src/workers/palette.worker.test.ts` | 模拟 OffscreenCanvas/Worker，测试调色算法、2D/3D 输出、高度计算和任务取消。 |

## 导出器

| 路径 | 用途 |
|---|---|
| `src/exporters/nbt.ts` | 自研基础 NBT 写入、gzip 压缩与浏览器下载辅助函数。须按对应格式规范和真实消费者继续验证。 |
| `src/exporters/map-art.ts` | 将 2D/3D 预览和方块选择映射为结构体素；按地图缩放等级扩展占地；仅在重力方块占地区域下方添加所选支撑方块，并统计实际材料。 |
| `src/exporters/map-art.test.ts` | 测试 2D/3D 坐标、透明像素、方块占地扩展、可选方块、重力支撑和材料计数；不证明游戏导入兼容。 |
| `src/exporters/structures.ts` | Litematic palette/紧凑 long 数组、Sponge v3 varint、NBT 结构构建和压缩导出。 |

## 不纳入版本控制的生成或本机文件

- `node_modules/`：包管理器安装依赖。
- `dist/`：`pnpm build` 生成的纯静态部署产物，不应手工编辑；重新构建可再生。
- `*.tsbuildinfo`：TypeScript 增量构建缓存。
- `.idea/workspace.xml`：本机 IDE 工作区与偏好设置。

## 维护规则

1. 每当新增、删除、重命名核心项目文件，或改变文件主要职责，在同一变更中更新本索引。
2. 若新增领域数据文件，同时更新 `docs/VERIFY.md` 和对应来源记录；若新增用户可见免责声明/隐私/联系信息，同时检查 `docs/DISCLAIMER.md`、README 与 UI 是否一致。
3. 把“有实现代码”“测试通过”“目标程序实际验证”视为不同状态，文档不得混淆。
4. 修改目录结构或运行方式时，同步更新 README 与本索引。
