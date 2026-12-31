# Linux 对齐记录

## Linux 0.5.2（2027-01-01）

### 功能

- [macOS v0.10.5](https://github.com/vibe-cafe/vibe-usage-app/releases/tag/v0.10.5) 和默认分支 main 同为 `049f8f30454cbb1bfc9939620e373dc2b93f6cff`。上次提前适配的未登录经典页脚已正式发布。本次未发现正式版之外的新提交。macOS 26 图标打包及发版脚本不适用于 Linux。
- [npm 官方 CLI 0.15.28](https://www.npmjs.com/package/@vibe-cafe/vibe-usage/v/0.15.28) 更新了 Antigravity 读取与回退、Gemini CLI 重复消息及 Token 解析。核对清单、锁文件 SHA-512 和内置运行时版本。隔离环境中 `quota discover --json` 返回六个产品，`quota fetch --json --product zcode` 在无密钥时仅返回 ZCode 的 `missing_credentials`，两者均为 schemaVersion 1。未启动真实 Antigravity 或查询供应商，未用真实 Gemini 历史核算。
- 对照 [RateLimitCoordinator](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.5/VibeUsage/Services/RateLimitCoordinator.swift)、AppState 和 [协调器测试](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.5/Tests/VibeUsageTests/RateLimitCoordinatorTests.swift)。打开面板时按产品复用一分钟内的结果，手动刷新跳过冷却，隐藏后允许进行中的读取完成。定时用量刷新与后台同步不再触发常规配额轮询。Linux 通过独立子进程逐项返回，关闭产品时忽略其迟到的结果，不强杀进程。设置页保留本机检测和外观预览。

### 界面与回归

- 对照 [ModernQuotaRows](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.5/VibeUsage/Views/Modern/ModernQuotaRows.swift)、QuotaPanelDisplayTests、ModernQuotaFormatTests 和官方[默认态](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.5/docs/demo-1.png)、[筛选态](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.5/docs/demo-2.png)。核对四行配额、订阅筛选、四列指标、曲线和页脚。模拟数据的周期、预警与曲线不同。官方图只覆盖深色新版，旧读数提示依据源码和测试。
- 新版悬浮详情和折叠列表显示旧读数年龄及失败原因。有效额度在读取失败且已有半小时历史时显示灰色感叹号，暂停和用量预警优先。关闭「显示订阅配额」后原生面板隐藏卡片并跳过查询，皮肤仍可显示配额。
- 隔离 HOME、XDG 和 CLI 配置。Chromium 模拟桌面接口覆盖明暗主题、新版和经典面板、七页设置、皮肤预览及报错。验证隐藏启动、慢响应独立返回、收起后完成、快速重开、手动刷新、读取中禁用另一产品、换号清除旧值及关闭配额后切回原生面板。
- 回归通过：`npm test`（34 项 Vitest、20 项 Node）、`npm run build`、`node tests/ui.mjs`（8 组）、Rust `cargo fmt --check`、`cargo check --locked` 和 `cargo test --locked`（4 项）。首轮新增用例误将高用量预警当作灰标，并假设切回原生会重置开关。修正模拟数据和断言后全量界面回归通过。
- 原生窗口补测通过。在隔离的 HOME、XDG、D-Bus 和 Xvfb 会话中，使用 `cargo build --locked --features custom-protocol` 构建的 Tauri/WebKitGTK 程序，在临时副本中以模拟桥接替代 CLI。以 `--hidden` 启动时状态请求带 `skipQuotas: true`，未读取配额。通过第二实例打开主窗口，在模拟 Grok 查询返回前按 Esc 收起。两秒延迟结束后再次打开，显示剩余 88% 和灰色感叹号（31 分钟前的缓存，实时查询超时）。两次打开共一次 Grok 查询。
- 未验证 Wayland 实体桌面、字体与高分屏定位、触控板惯性、真实登录切换、密钥环、网络恢复和原生皮肤进程崩溃。下表其余未完成项继续保留。

## Linux 0.5.1 基线

参照 [macOS v0.10.4](https://github.com/vibe-cafe/vibe-usage-app/tree/v0.10.4)（94a7744）和 [新版面板示例](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.4/docs/demo-1.png)。以下结果区分了模拟数据测试、原生窗口验证及未完成项。尚未做同一账号、相同数据下的双机逐像素比对。

| 范围 | 本版实现及验证 | 尚需对照 |
| --- | --- | --- |
| 新版面板 | 520 宽，卡片边距、配色、字体、八组产品图形、预计额度标记、悬浮详情、独立订阅筛选标签、曲线悬浮时展示 Token 构成和活跃明细。四列数字共用 20–30 px 字号，按主题调整字重，费用、Token、缓存和小时数保留一位小数。切换周期或筛选时淡化旧数据，变化的数字滚动 280 毫秒，尊重减少动态效果设置。曲线按时段间距做单调三次插值，标注峰值和分段起止时间。单行提示避开峰值，明细表随指针左右换边。五个以上订阅支持折叠预览和逐行重试，滚动后暂停悬浮提示 150 毫秒。Codex 实时额度详情显示可用重置券数量。再次点击选中的费用或 Token，按上游固定 1∶7 切换美元和人民币，或在 K/M/B 与万/亿之间切换。四产品模拟数据在 520 × 606 内展示 | 中文字体、窗口圆角、原生动画曲线和真实高分屏下的浮层位置。Wayland 下托盘由桌面环境决定菜单和位置 |
| 经典面板 | 分组排序图标、禁用态、滑动选中标记、横向双卡和单卡全宽、记忆所选产品、套餐标签、Codex 实时重置券数量、三项额度折叠、四指标和柱状图。明暗主题均测试横向滚轮和重载恢复 | 实体触控板惯性、产品异常态、真实高分屏 |
| 设置 | 700 × 460 独立窗口，七个页面，侧栏宽 180 或 168。测试逐页检查，原生程序打开设置成功 | 真实 Dock 行为、桌面壁纸、系统菜单、键盘辅助及平台控件细节 |
| 用量 | 多选终端、工具、模型和项目，自定义日期点击应用，最早 2023-01-01。单测覆盖跨年统计、周聚合、缓存写入和活动时长 | 真实大账号的跨年请求耗时及服务端限制。环图含项目维度，余项用可滚动浮层展示，仍需双机验证边缘定位 |
| 配额 | Codex、Claude、本机 CLI 提供的六种产品。ZCode 区域和密钥环接入，Cursor 单独登录。预警按周期进度、预计耗尽时间和重置时间计算，主面板与皮肤共用规则。按量计费单列。Claude 校验缓存时间与账号，同一账号和组织的实时查询缺少 limits 时可沿用未重置的周模型额度，显式空列表撤回。Rust 单测覆盖换号、撤回和过期 | 各供应商真实登录、过期、限流和切换账号，不同账户的模型额度留存及供应商的真实账单明细待验证 |
| 账号 | 重连、解除链接、按账号清除筛选，测试旧账号不能解除新链接，本地模拟审批返回时 CLI 已换号，验证新配置不被覆盖。项目名上传取自服务端最近一次同步的设置 | 真实审批、密钥环授权与多窗口操作。重置仅解除链接，保留原来的数据目录和本地设置 |
| 同步 | 原有 CLI 服务优先，桌面端按计划上传。代理端口恢复后可补试一次，单测验证探测逻辑 | PAC 失效、代理可连接但无响应和真实断网恢复仍需联调。CLI 更新检查频率、缓存份数与 macOS 不同 |
| 皮肤 | 内置极简、全部数据和新建模板。按皮肤宽高独立显示，原生标题栏保留切换入口。支持编辑、导入、保存、独立预览、报错与脱敏复制、包内相对路径 fetch GET、HTML 和目录跟随及重启恢复、嵌套 CSS、包内相对 JS 模块离线合并、按需加载、额度状态映射和周期切换期间的上次读数。测试覆盖符号链接拒绝、资源变更、内置皮肤渲染和模板存储 | ZIP 上限 20 MiB、2000 项，最多 200 个资源文件、合计 5 MiB。尚未覆盖无固定目录或扩展名的动态模块路径、原生资源协议、打包前源文件行号及 WebKit 进程崩溃诊断 |
| 发布 | Debian 包与 UManager | macOS Sparkle 和 Dock 原生行为不移植 |

## 2026-12-31 上游复核

### 功能

- npm 官方 latest 仍为 `0.15.27`。清单、锁文件、内置 CLI 版本一致，锁文件完整性值匹配 npm。隔离环境执行 `quota discover --json` 返回 schemaVersion 1 和六个产品。核对了桥接层按产品传递 `--product` 和读取 `products` 的协议，未向供应商发起真实查询。
- 正式版 [QuotaTabStripView.swift](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.4/VibeUsage/Views/QuotaTabStripView.swift) 和 AppState.quotaWarningSnapshot 区分暂停与失败。经典标签在网络检查暂停时保留已有读数，提示“读取已暂停”，成功后清除警告。对应上游 QuotaProductTests 和 RateLimitCoordinatorTests。
- [正式版之后的变更](https://github.com/vibe-cafe/vibe-usage-app/compare/v0.10.4...43d129da471ef5d7da90a76ab91e7b774f116254)中，提前适配了尚未发布的 [经典面板页脚](https://github.com/vibe-cafe/vibe-usage-app/commit/6fe52e7)。参照 PanelInteractionTests，未链接时把刷新入口移至退出按钮旁。模拟验证禁用 Cursor 后仅向 CLI 请求 Grok，不请求用量或上传，退出动作可用。保留 Linux 已链接时的同步入口。macHead 记录审查位置，正式版仍为 v0.10.4。
- macOS 分层图标、Xcode 打包和 Windows 启动器路径检查不适用于 Linux。上游重置测试调整了等待条件，未改运行逻辑。Linux 的模拟换号与解除链接测试通过，未验证真实审批和断网恢复。

### 界面与回归

- 对照正式版 ModernQuotaCard、PopoverView 和官方 [默认态](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.4/docs/demo-1.png)、[高亮态](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.4/docs/demo-2.png)，检查了四行配额、四列指标、曲线、页脚和悬浮详情。模拟数据的周期、警告和曲线与截图不同。官方两图只覆盖深色新版，未据此判定其他页面像素一致。
- 隔离 HOME 和 XDG 目录，使用 Chromium 和模拟桌面接口。明暗主题下新版、经典面板及设置共八组通过，含七页设置、皮肤预览与错误处理、经典暂停及恢复。未验证 WebKitGTK 实机字体、高分屏浮层、触控板惯性、其他供应商异常及原生皮肤进程崩溃。
- `npm test` 通过 32 项 Vitest 和 19 项 Node 测试，`npm run build`、`node tests/ui.mjs`、Rust `cargo check --locked` 和 `cargo test --locked`（4 项）通过。未安装、打包或发布。

## 回归步骤

1. 运行 `npm ci`、`npm test`、`cargo test --manifest-path src-tauri/Cargo.toml`。
2. 运行 `npm run test:ui`。默认 Chrome 路径为 `/usr/bin/google-chrome`，可设置 `CHROME_BIN`。设置 `SHOTS` 为现有目录可输出模拟数据截图。脚本在独立浏览器上下文中模拟桌面接口。
3. 运行 `npm run tauri -- build --bundles deb`。在隔离的配置目录和桌面会话里验证未登录面板、设置窗口和菜单，避免真实同步或修改用户配置。
4. 上游版本变更时同时审查 Swift 视图、服务、发布说明和测试。记录已验证的结果与仍有差异的功能，经人工审核后再发布。

## Linux 模拟数据截图

截图由 UI 回归脚本生成，使用 Chromium 和模拟的桌面接口。实际 WebKitGTK 字体渲染可能不同。

[深色面板](screenshots/main-dark-modern.png) · [浅色面板](screenshots/main-light-modern.png) · [深色设置](screenshots/settings-dark-modern.png) · [浅色设置](screenshots/settings-light-modern.png)
