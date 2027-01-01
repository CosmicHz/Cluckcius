# AGENTS.md

给在本仓库工作的 AI 代理看的项目说明。面向人类的介绍见 [README.md](README.md)。

## 这是什么

「盯冻鸡」(Clucksius)：桌面常驻温度小组件，主力平台 Windows（macOS / Linux 能编但没实机验证过，见约束 8）。桌面上只有一支温度计和一只随温度变换状态的小鸡，悬停看温度，点击看详情。Tauri 2 + React 19 + Vite + TypeScript，pnpm 管理；天气数据 Open-Meteo（免 Key）。

## 不可破坏的约束

1. **Rust 侧只做窗口和托盘，业务逻辑全部在 TypeScript。** `src-tauri/src/` 目前只有两个文件，保持这样；不要往 Rust 里搬业务
2. **插图是占位素材，不要打磨。** 用户会另外找专业模型画正式插图。改视觉时只保证"结构正确、可替换"，不要花时间调小鸡的造型。可替换点（组件接口都不用动）：
   - 小鸡 `src/mascot/Chicken.tsx`，输入只有 `state` 和 `precip`，动画 keyframes 在 `Chicken.module.css`。新素材若是每个状态一张图，把 `<g className={styles.inner}>` 里的内容换成 `<image href=...>` 即可
   - 天气图标 `src/components/WeatherIcon.tsx`，按 `IconKey` 分支
   - 应用图标 `assets/app-icon.svg` → `pnpm tauri icon assets/app-icon.svg`
3. **界面文字、注释、commit message 用中文**，标识符和命令用英文。文案要短、口语化（"冻鸡 · 瑟瑟发抖"、"刚刚"）
4. **温度单位陷阱**：`WeatherData` 里的温度是用户设置的单位的值。小鸡状态和温度计都按摄氏度判断，必须先过 `toCelsius(value, unit)`（`src/utils/format.ts`）。
   用户可以在设置里锁定小鸡状态（`settings.lockedState`），最终状态用 `resolveState(lockedState, celsius)` 算；锁定只影响小鸡和主题色，温度计液面和所有数字永远是真实温度
5. **单一事实来源**：
   - "始终置顶 / 开机自启"归 Rust（`tray.rs`），前端只能通过 `setPinned` / `setAutostart` 改，并监听 `settings://changed` 同步
   - 其他设置（城市、单位、窗口位置、天气缓存）归前端（`src/platform/store.ts` → `settings.json`）
6. **窗口固定 332 × 540，切换形态绝不动窗口。** 三种形态只改 DOM；`applyLayout` 只在启动和拖动后换角时调用。
   坑：WebView2 在窗口挪动后会**把上一帧画面钉在新窗口左上角多显示 1~2 帧**才刷新。之前切形态就是挪窗口的，于是小鸡在屏幕下半部（详情往上弹）、贴屏幕右边（气泡往左弹）时，肉眼都能看到小鸡错位、被挤一下；改成窗口一个像素不动、弹出层在 DOM 里换位置才根治。
   同一个坑的另一面：不要为了"省面积"把待机窗口缩回去。
   窗口尺寸 = `WINDOW`（`src/platform/layout.ts`），改常量要同步 `tauri.conf.json` 的初始尺寸
7. **透明区域靠 Rust 轮询做鼠标穿透。** 窗口比可见内容大得多，光标不在前端登记的可点区域（`hitRects`）里时窗口对鼠标透明。
   这套在 `src-tauri/src/lib.rs` 的 `hit` 模块里，三个平台共用一条轮询线程；前端只通过 `updateHitRects` 登记区域、靠 `hit://enter` 得知光标回来了。
   **Windows 上不要用 tao / Tauri 的 `set_ignore_cursor_events` / `setIgnoreCursorEvents`**：它给窗口加 `WS_EX_LAYERED` 却不调 `SetLayeredWindowAttributes`，整个窗口连画面一起消失，所以 Windows 自己改扩展样式；macOS / Linux 没这个问题，直接用它。Wayland 拿不到全局坐标，干脆不穿透
8. **三个平台都能编，但只有 Windows 实机验证过。** 作者的开发机只有 Windows；macOS / Linux 的代码只能靠 `cargo check --target` 和读源码保证，改到平台相关的代码时在 commit message 里说清楚"未实机验证"，别写成"已支持"
9. **前端能调的 Tauri API 是白名单制**：用到新的 `@tauri-apps/api` 调用，必须在 `src-tauri/capabilities/default.json` 加对应 permission，否则运行时报 "not allowed on the configured scope"；新的请求域名加到同一文件的 `http:default` scope
10. 不要动用户运行时数据：`%APPDATA%\com.clucksius.app\{settings,tray}.json`。不要提交 `.zcode/`（已在 .gitignore）

## 命令

```bash
pnpm install
pnpm tauri dev      # 开发模式，首次编译约 4 分钟（429 个 crate）
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest
cd src-tauri && cargo check
cd src-tauri && cargo check --target x86_64-apple-darwin   # 顺带检查 macOS / Linux 共用的那段（见下）
pnpm tauri build    # Windows：NSIS 安装包；macOS / Linux 由 src-tauri/tauri.<platform>.conf.json 指定目标
```

本机（作者的开发机）环境上要注意：

- Node 由 fnm 管理，**非交互 shell 里 `node` / `pnpm` 不在 PATH**，命令前加 `eval "$(fnm env)"`
- Rust 不在默认路径：`CARGO_HOME=F:\ToolsData\rust\.cargo`、`RUSTUP_HOME=D:\Rust\.rustup`。查工具链是否存在要跑 `which cargo` / `cargo --version`，看默认目录会误判
- 全局 `CARGO_TARGET_DIR=F:\ToolsData\rust\target`：构建产物在 `F:\ToolsData\rust\target\release\bundle\nsis\`，不在 `src-tauri\target\`
- `.cargo/config.toml` 配了 rsproxy.cn 镜像（这个网络下 crates.io 直连每个请求约 7 秒）。不要删
- `cargo check` 要求 `dist/` 存在（`frontendDist`）；没有就先 `pnpm build`
- 在 Git Bash 里 `taskkill /F /IM x.exe` 会被路径转换吃掉 `/F`，加 `MSYS_NO_PATHCONV=1`
- 用 TaskStop 停掉后台的 `pnpm tauri dev` / `pnpm dev` 之后，`clucksius.exe`、Vite（端口 1420）和它们的 pnpm 父进程会变成孤儿进程继续运行。**必须按 PID 清理**（`netstat -ano | grep :1420` 找 Vite），否则下次启动被单实例拦住、端口被占，用户自己也没法测试
- 本机只装了 Windows 工具链。`cargo check --target x86_64-apple-darwin` 能编过 `#[cfg(not(windows))]` 那段（Linux 走的是同一段代码），但要先过两道坎：
  - darwin 的 std 装不上：工具链是从清华镜像装的，`multirust-channel-manifest.toml` 里写死了镜像的绝对 URL（`RUSTUP_DIST_SERVER` 管不了），而镜像上没有这个文件。办法是从 static.rust-lang.org 下 `rust-std-<版本>-x86_64-apple-darwin.tar.xz`，核对 sha256 等于 manifest 里的 `xz_hash`，再把里面的 `lib/rustlib/x86_64-apple-darwin` 目录拷进 `D:\Rust\.rustup\toolchains\stable-x86_64-pc-windows-msvc\lib\rustlib\`（已经拷过）
  - 没有能编 darwin 的 C 编译器：ring / sqlite 的 build script 会挂。`cargo check` 不链接，用两个只建空文件的 `cc.cmd` / `ar.cmd` 顶替（`CC_` / `AR_` / `RANLIB_x86_64_apple_darwin` 环境变量）再加 `DOCS_RS=1` 就能过。脚本是 `%TEMP%\darwin-check.sh` 和 `%TEMP%\fakecc\`，丢了按这两条重写
  - Linux 的 GTK 依赖本机装不上（WSL 里也没有），没法 check；没有 Mac / Linux 实机

## 架构

### 目录

```
src/
  App.tsx             三种形态（待机 / 悬停 / 详情）的切换、拖动 vs 点击、光标进出、失焦关闭
  platform/
    layout.ts         布局纯函数：尺寸常量、小鸡贴角、各块矩形、可点区域、弹出方向（有单测）
    tauri.ts          窗口摆放、命中区域登记、托盘桥接
    store.ts          持久化（settings.json）
    http.ts           GET 请求封装（Tauri 下走 plugin-http 绕过 CORS）
  weather/
    useWeather.ts     启动定位、刷新、缓存、离线
    openMeteo.ts      预报接口 + 数据归一化
    geocode.ts        城市搜索、IP 定位
    wmoCodes.ts       WMO 天气码 → 中文 + 图标
    types.ts          WeatherData / Place 等类型
  mascot/
    Chicken.tsx         小鸡（占位画法，可整体替换，见约束 2）
    Chicken.module.css  小鸡的动画 keyframes
    states.ts           温度 → 状态、文案、强调色；锁定状态在这里算（resolveState）
  components/
    Widget.tsx          待机形态：温度计 + 小鸡（锁定时多一把 🔒）
    HoverTip.tsx        悬停气泡
    DetailsPanel.tsx    详情面板，内含 TempCurve / DailyList / Settings
    TempCurve.tsx       24 小时温度曲线（SVG）
    DailyList.tsx       未来 5 天预报
    Thermometer.tsx     温度计（SVG）
    WeatherIcon.tsx     天气图标，按 IconKey 分支
    Settings.tsx        设置：城市 / 单位 / 小鸡状态 / 置顶 / 自启 / 刷新
    Dropdown.tsx        自绘下拉。别用原生 <select>：弹出列表由系统画，WebView2 里白底白字
  utils/
    format.ts           toCelsius、温度取整、相对时间
    geometry.ts         点列 → 平滑 SVG path、线性映射
  styles/
    global.css          CSS 变量、字体、透明背景
    app.css             各形态的样式（含自绘下拉）
src-tauri/
  src/lib.rs        插件注册、单实例、关闭 = 隐藏、鼠标穿透轮询（三个平台共用，穿透方式各写各的）
  src/tray.rs       托盘菜单；"置顶 / 自启"的唯一事实来源
  capabilities/     前端能调用的 Tauri API 和能访问的域名白名单
  tauri.macos.conf.json / tauri.linux.conf.json   这两个平台的打包目标（基础配置只打 nsis）
assets/app-icon.svg 图标源文件
.cargo/config.toml  项目级 Cargo 镜像（rsproxy.cn），不需要可删
```

### 三种形态

布局的纯函数都在 `src/platform/layout.ts`（有单测），`App.tsx` 切换。窗口固定 `WINDOW` = 332 × 540（装得下详情面板），透明无边框无阴影：

| 形态 | 内容 | 可点区域（`hitRects`） |
|---|---|---|
| `idle` | 温度计 + 小鸡 | 小鸡 |
| `hover` | 小鸡右侧 / 左侧多一个气泡 | 小鸡 + 气泡 |
| `details` | 小鸡下方 / 上方多一个详情面板 | 小鸡 + 面板 |

- 三种形态都以"小鸡左上角"（anchor，物理像素）为锚点。弹出方向（`hDir` / `vDir`）由 `pickDir` 按 anchor 离屏幕边缘的距离决定，小鸡贴在窗口对应的角上（`widgetPos`）
- `setMode(mode)` 只改 DOM，窗口一个像素都不动（约束 6）
- 拖过后小鸡跨过了翻转边界（`chooseLayout` 的结果变了）：`reanchor` 分三步换角，每步等前一帧画完——① 收起弹出层 ② 小鸡在 DOM 里挪到另一个角 ③ `applyLayout` 挪窗口把小鸡放回原处。顺序不能乱，否则又会撞上 WebView2 的旧画面

### 鼠标穿透（`src-tauri/src/lib.rs` 的 `hit` 模块）

窗口比可见内容大，多出来的地方必须能点穿到下面的程序：

- 前端每次形态变化都 `invoke("update_hit_rects", { rects })` 登记可点区域（逻辑像素，相对窗口）
- Rust 起一个线程：窗口在响应鼠标且区域没变就阻塞睡觉；前端改区域 / 光标离开 / 窗口挪动 / 显隐变化都会唤醒它立刻重新判定；处于穿透状态时定时查一次光标位置（Windows 16ms，其他平台 50ms——那边要转一道主线程），光标回到区域里就取消穿透并 emit `hit://enter`
- 怎么"对鼠标透明"各平台不同：
  - Windows：加 `WS_EX_TRANSPARENT`；前提是窗口得分层（`WS_EX_LAYERED`）并 `SetLayeredWindowAttributes(255)`。启动时设一次，之后只切 `TRANSPARENT` 这一位。tao 改任何窗口标志（show / 置顶 / 可聚焦）都会把扩展样式整个重写，把这两个位冲掉，所以轮询每次都顺手补回去（自愈）
  - macOS / Linux：`window.set_ignore_cursor_events(on)`，只在状态变化时调
  - Wayland：光标位置问出来永远是 (0,0)，判断不了，干脆不穿透（透明区域会挡点击，但小鸡至少能点）

### 交互（都在 `App.tsx`）

- 光标进 / 出可见内容不靠 `mouseenter` / `mouseleave`（窗口比内容大，而且穿透时根本收不到事件），靠 `mousemove` 的坐标对 `hitRects` 做命中判断；穿透状态下由 `hit://enter` 补上
- 悬停：光标进小鸡 → `hover`；离开后等 150ms 再收（期间挪回来就不收）。离开的同时立刻让窗口穿透，透明区域不会吃掉下面程序的点击
- 点击：自己实现的"拖动 vs 点击"——`mousedown` 记起点，移动超过 4px 算拖动，原地松开才切换 `details`。**不要用 `data-tauri-drag-region`**，它会在 mousedown 时立刻开始拖，点击就没了
- 拖动：自己按光标位移 `setPosition`，**不用 `startDragging`**——系统拖动不许窗口上边缘出屏，窗口 540 高时小鸡在屏幕下半部就拖不到上面去
- 关闭详情：失焦（`onWindowBlur`）、Esc、✕、再点一下小鸡
- 启动：首帧渲染后才 `showWithoutFocus()`（`setFocusable(false)` → `show()` → `setFocusable(true)`），否则开机时会抢焦点。macOS 上 `setup` 里还把应用设成 `Accessory`，不进 Dock 和 Cmd+Tab

### 数据流

```
useWeather ──► App ──► Widget（待机：Thermometer + Chicken）
   │                ├─► HoverTip（气泡）
   │                └─► DetailsPanel ──► TempCurve / DailyList / Settings
   ├─ readSettings / readWeatherCache（启动先显示缓存，地点一致才显示）
   ├─ locateByIp（仅 placeSource ≠ "user" 时每次启动重新定位）
   └─ fetchForecast → normalize → WeatherData；15 分钟定时，失败 1 分钟重试
```

- `WeatherData.hourly` 是从当前整点起的 24 条，`daily` 是今天起 6 条；时间字符串是地点当地的 ISO，无时区后缀，可直接按字符串比较
- `placeSource`：`auto`（IP 定位）/ `user`（手选，固定）/ `fallback`（默认北京，面板会标注）。旧版本存的设置没有这个字段，`readSettings` 把缺失当作 `auto` 以便重新定位

### Rust ↔ JS 接口

| 方向 | 名称 | 用途 |
|---|---|---|
| JS → Rust | `invoke("get_settings")` | 读 `{ pinned, autostart }` |
| JS → Rust | `invoke("set_pinned", { value })` / `set_autostart` | 改置顶 / 自启，Rust 负责应用并同步托盘勾选 |
| JS → Rust | `invoke("update_hit_rects", { rects })` | 登记可点区域，并让穿透轮询立刻重新判定 |
| Rust → JS | emit `settings://changed` | 托盘菜单改了置顶 / 自启 |
| Rust → JS | emit `tray://refresh` | 托盘"立即刷新" |
| Rust → JS | emit `hit://enter` | 穿透状态下光标回到了可点区域 |

应用自己的 command（`get_settings` 等）不需要在 capabilities 里登记，只有插件和 `core:` 的调用要。

持久化：前端 `settings.json`（`settings` 键：place / placeSource / unit / window / lockedState；`weather` 键：缓存），Rust `tray.json`（`pinned`）。两边刻意分开文件。

### 网络

全部走 `src/platform/http.ts` 的 `httpGet`：Tauri 下用 `@tauri-apps/plugin-http` 的 `fetch`（绕过 CORS，受 capabilities 域名白名单约束），浏览器预览时退回原生 `fetch`。域名白名单：`api.open-meteo.com`、`geocoding-api.open-meteo.com`、`ip-api.com`（http）、`ipwho.is`。

IP 定位踩过的坑：`ipapi.co` 在国内被 Cloudflare 拦截；`r.inews.qq.com/api/ip2city` 对非浏览器请求返回 403（curl 能过，应用内不行）。现在的顺序 ip-api.com → ipwho.is 是实测可用的，不要换回去。

## 改动检查清单

- [ ] 新增 Tauri API 调用 → `capabilities/default.json` 加 permission
- [ ] 新增请求域名 → `capabilities/default.json` 的 `http:default` scope
- [ ] 新增持久化字段 → `StoredSettings` + `DEFAULT_SETTINGS`，考虑旧版本数据没有该字段的情况
- [ ] 改了尺寸常量（`WIDGET` / `TOOLTIP` / `PANEL` / `PAD` / `GAP`）→ `WINDOW` 跟着变，`tauri.conf.json` 初始尺寸 = `WINDOW`；`layout.test.ts` 里写死的 332 × 540 也要改
- [ ] 加了新的可见块 → `rectOf` 算它的矩形，`hitRects` 决定它在哪些形态下可点
- [ ] `pnpm typecheck` && `pnpm test` && `cd src-tauri && cargo check`
- [ ] 动了 `lib.rs` 里平台相关的代码（`#[cfg(windows)]` / `#[cfg(not(windows))]`）或 `tauri.conf.json` → `cargo check --target x86_64-apple-darwin`，想想 Linux 上会怎样；打包目标按平台放在 `src-tauri/tauri.<platform>.conf.json`，别把 dmg / deb 加进基础配置
- [ ] 改了 `bundle` 里的路径类配置（`licenseFile`、`resources` 等）→ 跑一次 `pnpm tauri build`。`cargo check` 不解析这些路径，只有打包时才会报错；相对路径以 `src-tauri/` 为基准，仓库根目录的文件是 `../xxx`（不是 `../../`）
- [ ] 实机验证（`pnpm tauri dev`）：待机无底板、悬停气泡出现 / 消失、点击展开、Esc 收起、拖动不误触、透明区域能点穿、托盘菜单
- [ ] 看"切换时小鸡有没有错位"要抓帧：PowerShell `CopyFromScreen` 循环 60fps 存变化的帧再拼图肉眼看，肉眼看实时画面分辨不出 1~2 帧的问题
- [ ] 截图验证用浏览器预览（`pnpm dev` → <http://localhost:1420>，深色背景 + 派发 `mousemove`（坐标落在小鸡上）/ `mousedown`+`mouseup` 事件切形态；浏览器里没有穿透，窗口透明区域会挡住；设置存 localStorage，托盘 / 置顶 / 自启不可用），不要把带用户桌面内容的截图放进仓库
- [ ] 需要看应用内网络请求或运行时状态时：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223 pnpm tauri dev`，再用 CDP 执行 JS

## 测试

Vitest 只测纯逻辑（`src/**/*.test.ts`，70 个）：温度 → 状态映射、锁定状态（锁定了就不看温度、存下来的值要合法）、WMO 天气码、单位换算与取整（-3.5 → -4，不是 JS 默认的 -3）、Open-Meteo 响应归一化（含 null → 0、逐小时截取）、曲线平滑与线性映射、温度计液面比例、布局（小鸡贴角、各块矩形都在窗口内、可点区域互相重叠、弹出方向、窗口原点与锚点互逆）。UI 和 Tauri 没有自动化测试，靠实机验证。

## 提交约定

- 直接提交到 `main`，中文 message：标题一行祈使句，正文用 `-` 列要点（见 `git log`）
- 发版时版本号三处同步：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`（`Cargo.lock` 会在构建时自动跟上）
- `git` 开了 autocrlf，LF→CRLF 的 warning 可以忽略
