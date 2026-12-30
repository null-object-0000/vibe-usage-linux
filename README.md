# Vibe Usage Linux

Ubuntu GNOME 的非官方 [Vibe Usage](https://github.com/vibe-cafe/vibe-usage) 桌面客户端。0.2.0 面向 amd64，交互和统计口径参考 [macOS v0.10.4](https://github.com/vibe-cafe/vibe-usage-app/tree/v0.10.4)。

## 安装与使用

安装构建出的 .deb 后，从应用菜单打开 Vibe Usage Linux。包里有私有的 Node.js 24.24.0 和官方 CLI 0.15.27，无需另装 npm、Node 或全局 CLI，不会覆盖已有命令。

1. 首次使用时选择「登录并链接数据」，在浏览器核对验证码后批准。已有 CLI 配置会直接沿用。账号由官方 CLI 的配置文件保存，面板不接收 API Key。
2. 在「设置 → 订阅配额」里选择产品并调整顺序。点击产品名称筛选用量，点击额度查看来源、数据时间及重置时间。时钟标记表示本地快照。未链接账号也能查看本机配额。
3. 点击费用、Token、缓存或活跃时长切换曲线，再次点击查看精确值。默认 24H，也支持今天、7D、30D、90D 和自定义日期。筛选菜单可选终端、工具、模型和项目。详情包含 AI 工时、Token 构成及分布。
4. 关闭窗口后应用留在托盘。再次启动会打开原窗口。可选择开机自启、浅色或深色、经典卡片、托盘费用和 Token。GNOME 需要 AppIndicator 扩展，托盘文字取决于桌面支持。

## 同步与隐私

- 面板每 5 分钟刷新用量和已开启的配额。用量和去重时长来自所配置服务器的 /api/usage 和 /api/usage/activity。费用沿用服务端估算。输入包含两种缓存写入，缓存指标仅计读取。模型筛选不改变活跃时间或 AI 工时。
- 链接后官方 CLI 会上传用量统计，包含工具、模型、项目名、设备名、Token 和活动时段。主动同步可用底栏或托盘菜单。自动同步由桌面进程每分钟检查，间隔约 30 分钟。桌面端退出后其调度停止。
- 检测到已启用或运行中的用户级 vibe-usage.service 时，桌面端跳过定时上传。原服务继续使用原有版本。确认接管会执行 systemctl --user disable --now vibe-usage.service，可在设置里恢复。卸载前如需保留原服务，请先恢复。
- Codex 默认只读 CODEX_HOME 或 ~/.codex 下最近会话的 rate_limits。只扫描最近三个日期目录的八个最新文件，每个文件末尾最多 1 MiB。共用目录的多账号无法准确区分。本机安装 Codex 后可选实时查询，通过 codex app-server 的 account/rateLimits/read 获取，失败回退快照。Claude 读取 Claude Code 的 cachedUsageUtilization。快照超过 24 小时或达到重置时间就不再显示该窗口百分比。
- 其余六家订阅（Cursor、Grok、Kimi Code、ZCode、Antigravity、OpenCode Go）由官方 CLI 查询，默认需手动启用。是否可用取决于本地登录、网络和官方 CLI 的平台支持。网络请求优先使用进程代理环境变量。未设置时读取 GNOME 手动代理，支持普通主机例外，暂不转换通配符和 CIDR。遇到不支持的 PAC 或需要认证的桌面代理时暂停，避免直接联网。
- 本版尚未覆盖 macOS 的自定义网页皮肤、Claude 主动联网探测、完整的系统 PAC 代理和 macOS 专属窗口行为。经典布局为 Linux 的简化版。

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
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --bundles deb
```

构建脚本从 lockfile 锁定的 npm 依赖准备运行时。安装包在 src-tauri/target/release/bundle/deb/。发布版程序和 usr/lib/vibe-usage-linux 必须以原有的相对位置一起安装。

## 许可证

桌面客户端采用 [MIT](LICENSE)。随包的 Node.js 和官方 CLI 保留各自许可证，位于运行时目录的 NODE-LICENSE 和 cli/LICENSE。
