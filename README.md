<img src="icon.svg" width="72" alt="Vibe Usage Linux">

# Vibe Usage Linux

在 Ubuntu 系统托盘里查看 **Codex、Claude Code 等 AI 编程工具的用量和剩余额度**。

想知道今天用了多少 Token、哪个项目用了最多 Token，或是下一次额度什么时候重置？点击托盘图标就能查看。Vibe Usage Linux 是 [Vibe Usage](https://github.com/vibe-cafe/vibe-usage) 的非官方 Linux 桌面客户端。

[下载安装包](https://github.com/null-object-0000/vibe-usage-linux/releases/latest) · [反馈问题](https://github.com/null-object-0000/vibe-usage-linux/issues) · [进阶指南](docs/advanced.md)

## 安装

面向 **Ubuntu GNOME · amd64（x86_64）**，需要 glibc 2.39 或更高版本。已在 Ubuntu 26.04 上验证。安装包已包含 Node.js 和官方 Vibe Usage CLI，无需单独安装，也不会覆盖已有的命令行工具。

- **使用 [UManager](https://github.com/null-object-0000/umanager)**，在软件商店搜索 `Vibe Usage Linux`，点击「安装」。以后也可以在 UManager 里更新。
- **直接下载安装包**，从 [最新版本](https://github.com/null-object-0000/vibe-usage-linux/releases/latest) 下载文件名以 `-amd64.deb` 结尾的文件。在下载目录打开终端，运行下面的命令。请把文件名换成实际下载的版本。

  ```sh
  sudo apt install ./vibe-usage-linux-0.4.0-amd64.deb
  ```

安装完成后，从应用菜单打开 **Vibe Usage Linux**。

## 第一次打开

**只想看剩余额度？** 可以跳过 Vibe Usage 登录。打开「设置 → 订阅配额」，勾选你使用的产品。将指针移到订阅行，就能看到数据来源、更新时间和下次重置时间。部分产品需要先在本机登录对应的工具。

**想看用量和费用？** 点击「登录并链接数据」，在浏览器里核对验证码并授权。回到面板，点击底部的「立即同步」。如果已经用 Vibe Usage CLI 登录过，桌面端会沿用现有账号。

> 同步时，官方 CLI 会将工具、模型、项目名、设备名、Token 用量和活动时段等统计信息上传到配置的 Vibe Usage 服务器。可在「设置 → 数据同步」查看服务器地址和最近同步记录。

## 看懂面板

| 想了解什么 | 在哪里看 |
| --- | --- |
| 今天用了多少 Token？ | 把默认的「24H」切换为「今天」，点击 Token 查看走势，再点一次查看精确值。 |
| 哪个项目或模型用了最多 Token？ | 选择「7D」或「30D」，展开详情，查看项目和模型的 Token 分布。 |
| 某个项目花了多少钱？ | 在筛选菜单里选中项目，再查看「费用」。费用是估算值，实际扣费以服务商账单为准。 |
| 只看某个工具的用量？ | 点击订阅产品名称，或在筛选菜单里选择工具、终端、模型和项目。 |
| 产品图标旁的小钟或感叹号是什么意思？ | 小钟表示快照或过期数据，感叹号表示消耗偏快或额度快用完。悬停可查看读取时间和用量预测。Codex 和 Claude Code 可在订阅设置里开启实时查询。 |

关闭窗口后，应用会留在托盘。你可以在设置里选择托盘显示费用或 Token，也可以切换到经典卡片布局，或[导入自定义皮肤](docs/advanced.md#经典布局与皮肤)。

## 常见问题

### 关闭窗口后找不到应用了？

按 Esc 可以隐藏面板。从应用菜单再次打开 Vibe Usage Linux 就能回到面板。如果 GNOME 顶栏没有图标，请在「扩展」里启用 Ubuntu AppIndicators 或 AppIndicator 扩展。部分桌面只显示图标，不显示文字。

### 刚用完 AI 工具，为什么用量没变？

面板每 5 分钟刷新一次，读取的是已同步的数据。开启桌面端自动同步后，应用运行时约每 30 分钟上传一次。想马上看到最新用量，点击「立即同步」。如果仍没有变化，请查看「设置 → 数据同步 → 最近同步记录」，或在「设置 → 关于」中点击「运行诊断」。

### 已经装了 CLI，会重复上传吗？

检测到原有的 `vibe-usage.service` 已启用或正在运行时，桌面端会跳过定时上传。保留默认设置即可，即使退出桌面应用，原服务也会继续按自己的计划运行。

如果选择「由桌面端接管」，原服务会被停用，退出应用后自动同步也会停止。想切回原服务，请在卸载桌面端前点击「恢复并启动 CLI 服务」。

### 如何更新？

桌面应用通过 UManager 或新版 `.deb` 安装包更新。内置的 Vibe Usage CLI 默认会单独检查更新，也可以在设置里点击「检查 CLI 更新」。这不会修改你在终端中使用的全局 CLI。

## 更多信息

[同步、配额与代理](docs/advanced.md#同步与隐私) · [添加采集目录](docs/advanced.md#用量来源与目录) · [更新机制](docs/advanced.md#更新机制) · [从源码构建](docs/advanced.md#开发) · [与 macOS 版的差异](docs/parity.md)

桌面客户端采用 [MIT 许可证](LICENSE)。随包的 Node.js 和官方 CLI 保留各自许可证。
