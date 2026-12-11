# Minecraft Map Art

> **非官方 · AI 辅助生成 · 使用风险自负**

Minecraft Map Art 是一个面向 Minecraft Java Edition 玩家使用的浏览器工具：将图片转换为地图画预览、方块材料清单和可导入的结构文件。无需登录或后端服务，图片处理在浏览器本地完成。

> **重要：**项目仍在验证阶段。色表、方块映射、结构格式和游戏内显示可能不准确；Litematic 与 Sponge `.schem` 尚未在 Minecraft、Litematica 或 WorldEdit 中完成实际导入验证。导入前请备份存档，并先在可丢弃的测试世界中试用。

## 你可以用它做什么

- 导入图片，设置由多少张 128 × 128 地图组成的画布，并预览匹配结果。
- 调整图片适应方式、缩放算法、亮度、对比度、饱和度、Gamma 和透明度阈值。
- 选择颜色匹配方式，并尝试 Floyd–Steinberg、Atkinson 或 Bayer 抖动。
- 在 2D 平面与实验性的 3D 阶梯模式间选择；3D 可调整高度范围、基准高度和坡度限制。
- 选择 Java 目标版本、地图缩放等级，以及每种地图颜色对应的候选方块；可排除不想使用的颜色。
- 为实际选用的沙子、砂砾、混凝土粉末等重力方块选择支撑材料。
- 查看预览和材料统计，下载 CSV 清单、Litematic 或 Sponge v3 `.schem` 结构文件。

## 当前限制

- 目标版本选择目前列出 Java 1.12.2–26.3 的正式版，不含快照。版本选择会写入目标 DataVersion，并依据 Wiki 记载的历史 MapColor 增量筛选基础色组；**这不代表每个版本的客户端色表、方块状态或结构兼容性已验证**。候选方块仍以 Java 1.21.5 参考资料为基础。
- 地图缩放等级 0–4 只用于扩展结构占地，每个像素对应 1×1 到 16×16 方块；工具不模拟 Minecraft 对缩放地图区域进行的颜色采样与汇总。
- 3D 模式是可供测试的高度近似，不是完整的原版地图成像模拟。地图边缘、水域、区块更新和不同版本高度规则可能造成差异。
- Minecraft Wiki 等资料的许可证与再分发风险有单独说明。根目录 MIT 许可证不代表第三方资料、商标或数据自动适用 MIT。

## 开始使用

### 在线使用

如果你通过项目部署的网站访问，打开后上传或粘贴图片，按需调整选项并点击生成预览。建议第一次先使用默认设置和 1 张地图大小。关于版本、抖动、方块选择和导出格式的详细说明见[普通玩家使用说明](docs/USER_GUIDE.md)。

### 在本机运行

需要安装 [Node.js](https://nodejs.org/) 和 [pnpm](https://pnpm.io/)。在项目根目录运行：

```sh
pnpm install
pnpm dev
```

开发服务器会在浏览器中打开应用。不要直接双击 `index.html`：应用使用 Vite 模块，需通过本地 HTTP 开发服务器加载。

### 测试与生产构建

```sh
pnpm test
pnpm build
```

测试使用 Vitest；生产构建输出到 `dist/`，可部署到静态网站托管服务。部署到 GitHub Pages 等仓库子路径时，先在 `vite.config.ts` 中将 `base` 设置为实际路径，再重新构建。

## 文档

- [普通玩家使用说明](docs/USER_GUIDE.md)：从图片设置到预览、材料清单和结构导出的操作指南。
- [领域资料与实现边界](docs/DOMAIN.md)：地图颜色、版本范围、方块选择和导出格式的资料及已知限制。
- [验证状态与实测清单](docs/VERIFY.md)：自动化验证的含义、待验证事项，以及在游戏内测试的步骤。
- [关于与免责声明](docs/DISCLAIMER.md)：非官方声明、使用风险、隐私和反馈渠道说明。
- [数据来源与许可证风险](docs/ATTRIBUTIONS.md)：参考资料、依赖许可证和第三方数据风险记录。
- [AI 使用说明](docs/AI_USAGE.md)：AI 辅助生成范围、人工参与情况及尚未验证的内容。
- [贡献者信息](docs/CONTRIBUTORS.md)：原作者、Fork 来源和后续贡献者登记模板。
- [MIT 许可证](LICENSE)：本项目许可证；第三方资料和商标不因此获得授权。

## 技术与许可证

本项目使用 React、TypeScript、Vite 和 Web Worker，在浏览器中完成图片处理与预览。依赖及来源信息见 [ATTRIBUTIONS.md](docs/ATTRIBUTIONS.md)。

项目代码依根目录 [MIT License](LICENSE) 发布，版权信息当前为 Carbon-Atom。Minecraft 是 Mojang Studios / Microsoft 的商标。本项目由玩家制作，与 Mojang Studios、Microsoft 没有隶属、赞助或授权关系。
