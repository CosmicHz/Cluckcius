# 盯冻鸡 (Clucksius)

Windows 桌面温度小组件（macOS / Linux 能自己构建，见「安装」）。桌面上就一只随温度变换状态的小鸡和一支温度计，没有底板、不占地方：
鼠标移上去看具体温度，点一下看详情。Cluck + Celsius，谐音"叮咚鸡"。

| 待机 | 悬停 |
|:--:|:--:|
| ![待机](docs/idle.png) | ![悬停](docs/hover.png) |
| 温度计 + 小鸡，透明无边框，可拖动 | 温度、体感、地点和天气 |

![详情](docs/details.png)

Tauri 2 + React + Vite + TypeScript。天气数据来自 [Open-Meteo](https://open-meteo.com/)，免 Key。

## 怎么用

| 操作 | 效果 |
|---|---|
| 什么都不做 | 桌面上只有温度计和小鸡。水银柱高度 = 当前温度，颜色跟小鸡状态走；温度计右侧两个小三角是今日最低 / 最高 |
| 鼠标移上去 | 旁边弹出气泡：当前温度、体感、地点 · 天气 |
| 点一下 | 下方展开详情：体感 / 湿度 / 风速 / 降水概率、未来 24 小时温度曲线、未来 5 天预报、设置 |
| 点别处 / Esc / ✕ | 收起详情 |
| 按住拖动 | 移动位置并记住（移动超过 4px 才算拖动，原地松开算点击） |
| 托盘图标 | 左键：显示 / 隐藏；右键菜单：显示 / 隐藏、始终置顶、开机自启、立即刷新、退出 |

弹出方向按屏幕空间自动决定：靠右就往左弹，靠下就往上弹，小鸡本身不会移动。

## 功能

- **定位**：手选的城市固定不动；否则每次启动重新 IP 定位（ip-api.com → ipwho.is）。都失败才用默认城市（北京），并在面板里标注"默认城市"
- **单位**：°C / °F，可在设置里切换
- **刷新**：每 15 分钟自动刷新；失败后每分钟重试；离线时显示上次的数据
- **置顶 / 开机自启**：托盘菜单和设置面板都能改，两处同步
- **锁定状态**：可以把小鸡钉在任意一个状态，不随温度变；重启也记得
- **单实例**：重复启动只会把已有的窗口叫回前台；关闭按钮 = 隐藏到托盘
- **轻量**：安装包 4.5 MB，常驻内存约 25 MB

## 小鸡的状态

按当前温度（摄氏度）划分：

| 温度 | 状态 | 小鸡在干嘛 |
|---|---|---|
| ≤ -5 | 冰封鸡 | 关在冰块里，剧烈发抖 |
| -5 ~ 5 | 冻鸡 | 发抖、哈白气、戴围巾 |
| 5 ~ 15 | 凉飕飕 | 戴围巾，平静 |
| 15 ~ 25 | 舒服鸡 | 正常，偶尔眨眼 |
| 25 ~ 32 | 热热鸡 | 扇翅膀、滴汗 |
| > 32 | 烤鸡 | 通红、狂扇、滋滋冒热气 |

下雨 / 下雪时头顶还有雨滴 / 雪花。区间的划分和文案在 `src/mascot/states.ts`。

想一直看某一种？点小鸡 → ⚙ → 「小鸡状态」选一个就锁定了，小鸡脚边会挂一把 🔒；选回「跟随温度」就解锁。锁定只管小鸡和主题色，温度计的液面永远是真实温度。

## 安装

系统要求：Windows 10 / 11（x64）。需要 WebView2 Runtime，Win11 自带；Win10 没有的话安装包会自动装。

```powershell
# 自己构建出来的安装包在这里（见下文"构建"）
src-tauri\target\release\bundle\nsis\Clucksius_x.y.z_x64-setup.exe
```

安装后从开始菜单启动"Clucksius"。第一次启动会自动定位城市；想换城市：点小鸡 → ⚙ → 搜索。

**macOS / Linux**：代码是跨平台的，`pnpm tauri build` 在 macOS 上出 `.dmg`，Linux 上出 `.deb` / `.AppImage`（Linux 先装 [Tauri 的前置依赖](https://v2.tauri.app/start/prerequisites/)，Ubuntu / Debian 是 `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf` 这几个）。但作者只在 Windows 上开发和测试，这两个平台**没有实机验证过**，有问题欢迎提 issue。Linux 请用 X11 会话：Wayland 不给应用全局坐标，小鸡拖不动、透明区域也会挡住点击。

## 开发

前置：Node ≥ 20、pnpm、Rust 工具链（MSVC）、WebView2 Runtime。macOS / Linux 的前置依赖见 [Tauri 文档](https://v2.tauri.app/start/prerequisites/)。

```bash
pnpm install
pnpm tauri dev      # 开发模式：前端热更新，改 Rust 自动重编；首次编译约 4 分钟
```

```bash
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest，纯逻辑的单测
cd src-tauri && cargo check
pnpm tauri build    # 出安装包
```

**构建产物**：如果你设置了全局 `CARGO_TARGET_DIR`，`tauri build` 的输出在 `<CARGO_TARGET_DIR>\release\bundle\nsis\`，不在项目的 `src-tauri\target\` 下。

**浏览器预览**：`pnpm dev` 后打开 <http://localhost:1420> 可以在普通浏览器里看界面（设置存到 localStorage，托盘 / 置顶 / 自启不可用），适合调样式和截图。

**远程调试**：设置环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223` 后再 `pnpm tauri dev`，就能用 Chrome DevTools Protocol 连上去执行 JS、看网络请求——排查"应用内请求为什么失败"这类问题很好用。

## 目录

```
src/
  App.tsx           三种形态（待机 / 悬停 / 详情）的切换、拖动 vs 点击、光标进出、失焦关闭
  platform/
    layout.ts       布局纯函数：尺寸常量、小鸡贴角、各块矩形、可点区域、弹出方向（有单测）
    tauri.ts        窗口摆放、命中区域登记、托盘桥接
    store.ts        持久化（settings.json）
    http.ts         GET 请求封装（Tauri 下走 plugin-http 绕过 CORS）
  weather/
    useWeather.ts   启动定位、刷新、缓存、离线
    openMeteo.ts    预报接口 + 数据归一化
    geocode.ts      城市搜索、IP 定位
    wmoCodes.ts     WMO 天气码 → 中文 + 图标
  mascot/
    Chicken.tsx     小鸡（占位画法，可整体替换）
    states.ts       温度 → 状态、文案、强调色
  components/       Widget（待机）/ HoverTip / DetailsPanel / TempCurve / DailyList / WeatherIcon / Settings / Thermometer
src-tauri/
  src/lib.rs        插件注册、单实例、关闭 = 隐藏、鼠标穿透轮询（三个平台共用，穿透方式各写各的）
  src/tray.rs       托盘菜单；"置顶 / 自启"的唯一事实来源
  capabilities/     前端能调用的 Tauri API 和能访问的域名白名单
  tauri.macos.conf.json / tauri.linux.conf.json   这两个平台的打包目标（基础配置只打 nsis）
assets/app-icon.svg 图标源文件
.cargo/config.toml  项目级 Cargo 镜像（rsproxy.cn），不需要可删
```

**实现上值得一提的两点**（细节见 [AGENTS.md](AGENTS.md)）：

- 窗口固定 332 × 540（装得下详情面板），三种形态只改页面、不动窗口。WebView2 在窗口挪动后会把上一帧画面钉在新位置多显示一两帧，切换时挪窗口小鸡就会闪；不动窗口就没事。
- 窗口比看到的内容大得多，光标不在小鸡 / 气泡 / 面板上时窗口对鼠标透明，点得到下面的东西。

## 替换插图

当前的小鸡、天气图标、应用图标都是代码画的占位素材，等正式插图到位后整体替换即可，组件接口不用动：

- **小鸡**：`src/mascot/Chicken.tsx`。只依赖 `state`（6 种温度状态）和 `precip`（雨 / 雪）两个输入；动画在 `Chicken.module.css`。如果新素材是每个状态一张图，把 `<g className={styles.inner}>` 里的内容换成 `<image href=...>`
- **天气图标**：`src/components/WeatherIcon.tsx`，按 `IconKey` 分支
- **应用图标**：改 `assets/app-icon.svg` 后运行 `pnpm tauri icon assets/app-icon.svg`

## 常见问题

**显示的是"默认城市"而不是我这里**
IP 定位两个来源都失败了（离线、代理、或被拦截）。点小鸡 → ⚙ → 搜索城市手选一个，之后就不会再变。

**城市定位到了别的地方**
IP 定位本身有误差（运营商的 IP 池经常跨市）。同样手选城市即可。

**托盘里有两个小鸡图标**
开发模式热重启时 Windows 偶尔会留下上一个进程的"幽灵"图标，鼠标扫过就消失。正式安装的版本不会出现。

**点小鸡没反应 / 窗口不见了**
托盘左键或右键菜单"显示 / 隐藏"。

## 数据来源

- 天气与地理编码：[Open-Meteo](https://open-meteo.com/)（CC BY 4.0，面板里已署名）
- IP 定位：[ip-api.com](https://ip-api.com/)、[ipwho.is](https://ipwho.is/)

## 许可证

[MIT](LICENSE)，随便用。天气数据来自 Open-Meteo，按 CC BY 4.0 另算。

## 给 AI 代理

在本仓库干活的约定、命令、坑和检查清单都在 [AGENTS.md](AGENTS.md)。
