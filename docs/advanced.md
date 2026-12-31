# Vibe Usage Linux 进阶指南

[返回使用首页](../README.md)

以下说明适用于 Linux 0.5.1，交互和统计口径参考 [macOS v0.10.4](https://github.com/vibe-cafe/vibe-usage-app/tree/v0.10.4)。安装包包含 Node.js 24.24.0 和官方 CLI 0.15.27。

## 同步与隐私

- 新版「近期消耗」四项数字都保留一位小数。将鼠标移到选中的数字上，可查看四位小数的费用或完整 Token 数。活跃时长随时可以悬停查看。再次点击已选中的费用或 Token，可切换币种或计数单位。
- 面板每 5 分钟刷新用量和已开启的配额。用量和去重时长来自所配置服务器的 /api/usage 和 /api/usage/activity。费用沿用服务端估算。输入包含两种缓存写入，缓存指标仅计读取。模型筛选不改变活跃时间或 AI 工时。
- 链接后官方 CLI 会上传用量统计，包含工具、模型、项目名、设备名、Token 和活动时段。主动同步可用底栏或托盘菜单。自动同步由桌面进程每分钟检查，间隔约 30 分钟。桌面端退出后其调度停止。
- 检测到已启用或运行中的用户级 vibe-usage.service 时，桌面端跳过定时上传。原服务继续使用原有版本。确认接管会执行 systemctl --user disable --now vibe-usage.service，可在设置里恢复。卸载前如需保留原服务，请先恢复。
- Codex 默认只读 CODEX_HOME 或 ~/.codex 下最近会话的 rate_limits。只扫描最近三个日期目录的八个最新文件，每个文件末尾最多 1 MiB。共用目录的多账号无法准确区分。本机安装 Codex 后可选实时查询，通过 codex app-server 的 account/rateLimits/read 获取，失败回退快照。Claude 默认读取 Claude Code 的 cachedUsageUtilization。可在订阅设置启用实时查询，需要本机 Claude Code 已登录并支持安全模式与 get_usage 控制请求。只发送初始化和额度请求，不提交提示词。实时查询失败时显示快照或登录提示。快照超过 24 小时或达到重置时间就不再显示该窗口百分比。
- 其余六家订阅（Cursor、Grok、Kimi Code、ZCode、Antigravity、OpenCode Go）由官方 CLI 查询，新配置默认选中 CLI 检测到的产品，Antigravity 需主动启用。ZCode 密钥通过 secret-tool 存入系统密钥环。是否可用取决于本地登录、网络和官方 CLI 的平台支持。网络请求优先使用进程代理环境变量。未设置时读取 GNOME 手动代理，支持普通主机例外，暂不转换通配符和 CIDR。需要认证的手动代理暂不支持。
- GNOME 自动代理使用系统 GLib PACRunner，在单独的系统进程里求值。支持 file、HTTP 和 HTTPS 地址，脚本上限 1 MiB。用量与活跃时长按各自的查询地址计算路由，不一致时分进程读取。不同订阅的代理不一致时按产品拆分。第三方客户端内部请求仍共享进程代理，无法确认路由时暂停操作。暂不支持自动发现和脚本地址重定向。命令行代理环境变量优先。

新版面板启用五个或更多订阅时，前三个订阅直接显示。把鼠标移到「其余」一行可预览剩下的额度，点击可展开或收起。额度读取失败时，可以在对应行重新读取或打开订阅设置。

开启 Codex 实时额度后，如果当前账号有可用重置券，经典布局会在卡片上显示数量。新版布局把鼠标移到 Codex 额度上即可查看。应用只读取数量，不会使用重置券。

## 经典布局与皮肤

在经典布局中，左右滑动可浏览订阅，拖动顶部标签可调整顺序，点击灰色标签打开订阅设置。应用会记住选中的产品。只启用一个产品时，卡片占满整行。每张卡默认显示前三项额度，点击「另有 … 项」展开其余项目。

打开「设置 → 外观」，选择「极简」或「全部数据（开发参考）」。点「新建皮肤」会把模板载入编辑器，点「保存到皮肤库」可保留修改。应用后，皮肤接管面板内容。顶部保留拖动区域、设置和「显示原生面板」按钮。要永久停用皮肤，请在外观设置里点「恢复原生面板」。

也可以导入可信的 HTML（最多 256 KiB）、目录和 ZIP 包（压缩包最多 20 MiB，最多 2000 个条目，最多 200 个资源文件、合计 5 MiB）。使用包内相对路径引用脚本、样式、图片和字体。支持嵌套 CSS 导入。皮肤包可在 manifest.json 中指定 320 到 720 的宽度和初始高度。皮肤在沙箱中运行，能读取账号用量，无法直接读取 CLI 配置。请勿加载不可信脚本。

目录和 ZIP 里的 JavaScript 模块会在本机离线合并，无需另装 Node。可以在 HTML 中使用 `<script type="module" src="./js/main.js"></script>`，再从脚本中用相对路径导入包内的 `.js` 和 `.mjs`。动态导入按需执行，同一模块只初始化一次。可以用固定路径，也可以写成 <code>import(`./views/${name}.js`)</code> 或 `import("./views/" + name + ".mjs")`。拼接路径须写明相对目录和扩展名，不能直接传入任意路径变量。远程模块、系统文件和 npm 包名不能直接导入。

皮肤脚本可以用 `fetch("./data/settings.json")` 读取包内文件，路径从入口 HTML 所在目录算起。支持相对路径的 GET 请求，可用 `.json()`、`.text()` 或 `.arrayBuffer()` 读取结果。外部网址、系统文件和超出包目录的路径会被拒绝。资源会嵌入皮肤，展开后总大小上限为 10 MiB。

点「独立预览」可查看脚本、资源、页面跳转和不可用动作的报错。报错区最多保留最近 100 条，相邻的相同错误只显示一次。「复制报错」只复制类型和能确认的预览 HTML 行号。打包脚本的行号对应合并后的内容。

修改本地文件时，选择「跟随 HTML 文件更新草稿」或「跟随皮肤目录更新草稿」，再点「应用并跟随文件更新」。目录根部需有 manifest.json 或 index.html，不支持符号链接和硬链接。关闭设置或重启应用后，面板会继续跟随变化。若原目录被替换、移动或无法读取，面板会保留上次成功应用的内容，请在「设置 → 外观」中重新选择。点「停止跟随并保留当前皮肤」可固定当前版本。仅跟随草稿时不会在重启后恢复。

在设置中选择「独立预览」可以在新窗口检查草稿。预览使用当前账号的统计数据，不会替换已应用的皮肤。预览窗口禁止执行同步、退出、打开外部链接等动作。

支持[上游皮肤接口 v1](https://github.com/vibe-cafe/vibe-usage-app/blob/v0.10.4/docs/SKIN_DATA_INTERFACE.zh-CN.md) 的主要字段和动作。通过 vibeUsage.onUpdate 获取统计、活动时长、同步状态、额度及工具、模型、终端、项目排行。模型按显示名合并。超过 60 天的走势按周分组。托盘显示所选时间范围的未筛选总数。

皮肤可调整高度、切回原生面板、设置预设或自定义日期、按工具、模型和终端多选、打开设置及网页、发起同步、刷新单项或全部订阅、退出应用。涉及桌面操作时需近期用户交互，同步和额度刷新有 15 秒冷却。每份皮肤的 storage.get/set 容量为 64 KiB。修改 HTML 或切换账号会使用新的存储范围。

自定义日期最早可选 2023 年 1 月 1 日，点击「应用」后生效。桌面端通过 .deb 分发，没有 macOS 的 Sparkle 更新窗口，checkForUpdates 返回 unavailable。额度预警比较用量和周期进度，周期开始的前 15% 不预测耗尽时间，Claude 返回按量计费信息时显示已用金额和上限。皮肤预览和用量面板需要已链接的账号。

## 用量来源与目录

在设置中可查看 CLI 发现的来源及额外根目录。已登录用户可为支持的来源添加或移除目录。更改与本机 CLI 共享，新增目录在下次同步时开始采集，移除目录不会删除文件或历史上传记录。

## 更新机制

桌面端复用固定版本 CLI 的更新模块，在启动时及之后每小时判断是否到了每日检查时间。默认查询 npm，沿用 CLI 的 npm 源、代理和自动更新开关。仅接受有 SHA-512 的包，在临时目录展开，通过官方协议试启动后切换。另检查 quota discover 的 JSON 版本和结构。保留最近两份下载版本和随包副本，不兼容时选用较旧的合格版本。缓存位于 XDG_DATA_HOME/vibe-usage-linux/versions（默认为 ~/.local/share/vibe-usage-linux/versions）。

同步、配额发现和查询、诊断及 Cursor 登录使用选定的 CLI。账号和统计接口适配器使用随包版本。桌面端、适配器和内置 Node 通过新版 .deb 更新。桌面缓存独立于全局 CLI 和原服务。完整性检查依赖所配置的 npm 源，请使用可信来源。

## 开发

在 Ubuntu amd64 使用 Node.js 22.12+、npm 和稳定版 Rust。

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev
npm ci
npm run tauri:dev
```

```sh
npm test
npm run test:ui
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --bundles deb
```

构建脚本从 lockfile 锁定的 npm 依赖准备运行时。安装包在 src-tauri/target/release/bundle/deb/。发布版程序和 usr/lib/vibe-usage-linux 必须以原有的相对位置一起安装。
