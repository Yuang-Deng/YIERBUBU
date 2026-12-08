# Ubuntu 22.04 兼容说明

在 **Ubuntu 22.04 amd64** 上从源码构建 `.deb`，可以降低对较新系统库版本的要求。

完整依赖安装、源码运行、打包和桌面操作说明见 [Ubuntu 22.04 / 24.04 指南](ubuntu-24.04.md)。

22.04 上请确认：

- 使用 **Ubuntu on Xorg（X11）** 会话，以获得全局键鼠同步；Wayland 下目前只响应桌宠窗口内输入。
- 启用本系统的 Universe、updates 和 security 软件源，再安装 `libwebkit2gtk-4.1-dev`。Tauri 2 使用 WebKitGTK 4.1，不能用 4.0 替代。
- 使用 Node.js 22、npm 和 Rust stable；22.04 的默认系统 Node.js 可能不满足项目构建要求。
- 需要同时支持 22.04 / 24.04 时，在 **22.04 上构建**；不要直接使用先前在 24.04 上生成的包。

准备好依赖后，在 Ubuntu 22.04 的项目目录执行：

```bash
npm ci
npm run tauri:build -- --bundles deb -- --locked
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

安装后执行 `yierbubu`，或从应用列表启动。GitHub Release 提供 macOS 和 Windows 安装包。Linux CI 在 Ubuntu 22.04 上运行基础测试。

选择 22.04 作为构建基线符合 [Tauri 对 Debian/Ubuntu 二进制兼容性的建议](https://v2.tauri.app/distribute/debian/#limitations)。所需的 WebKitGTK 4.1 开发包可在 [Ubuntu jammy-updates 软件源](https://packages.ubuntu.com/jammy-updates/libwebkit2gtk-4.1-dev)中获取。
