# Vibe Usage Linux

面向 Ubuntu GNOME 的非官方 Vibe Usage 桌面客户端。基于 Tauri 2、Rust 和 React，配合 [Vibe Usage CLI](https://github.com/vibe-cafe/vibe-usage) 使用。当前为 0.1.0 预览版。

## 使用

需要已登录的官方 CLI，已验证版本为 0.15.27。若尚未安装，在用户环境运行以下命令。首次运行会引导登录，并由官方 CLI 配置后台同步。

```sh
npm install -g @vibe-cafe/vibe-usage
vibe-usage
```

已有 CLI 的用户可以直接打开桌面应用。查找顺序为 PATH、~/.local/bin、~/.nvm/versions/node 下版本号从高到低的 bin 目录。

- 查看今天、7 天、30 天的预估费用、Token、活跃时长、会话数和各工具费用占比。时间范围、精度和统计口径沿用 CLI summary。
- 每 5 分钟或点击刷新时调用 CLI summary 查询服务端并重新读取本地快照。刷新不会触发上传。同步时间和版本来自 ~/.vibe-usage/sync-history.json 最后一条记录。
- Codex 剩余额度来自本机 CODEX_HOME（默认 ~/.codex）下 sessions 的 token_count 事件。只扫描最近三个日期目录中最近修改的八个文件，每个最多读取末尾 1 MiB。仅向界面返回快照时间、窗口长度、剩余额度和重置时间。可能漏掉较早记录，超过 24 小时或已重置的窗口隐藏百分比。多个账号共用目录时显示最近快照，无法区分账号。
- 关闭窗口后保留托盘。通过托盘菜单或再次启动打开面板。开机自启默认关闭，开启后登录桌面时隐藏启动。GNOME 需要启用 AppIndicator 扩展才能看到托盘菜单。
- 桌面端不管理 CLI 后台服务。退出桌面端不会停止 CLI 同步。卸载前可先关闭开机自启。

当前依赖 CLI 的中文 Markdown 输出。若上游更改格式，界面可能需要同步调整。尚未接入 Claude 配额、缓存明细和趋势图。

## 开发

需要 Node.js 22.12+、npm、稳定版 Rust、Ubuntu 上的 Tauri 构建依赖和 Ayatana AppIndicator 开发包。

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev
npm ci
npm run tauri:dev
```

## 验证和打包

```sh
npm test
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --bundles deb
```

产物位于 src-tauri/target/release/bundle/deb/。包名为 vibe-usage-linux，和官方 CLI 的 vibe-usage 命令独立。发布前需要在目标 Ubuntu 版本上验证依赖、托盘和开机自启。

## 许可证

[MIT](LICENSE)
