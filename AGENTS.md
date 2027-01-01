# AGENTS.md

给在本仓库工作的 AI 代理看的项目说明。面向人类的介绍见 [README.md](README.md)。

## 这是什么

「盯冻鸡」(Clucksius)：Windows 桌面常驻温度小组件。桌面上只有一支温度计和一只随温度变换状态的小鸡，悬停看温度，点击看详情。Tauri 2 + React 19 + Vite + TypeScript，pnpm 管理；天气数据 Open-Meteo（免 Key）。

## 不可破坏的约束

1. **Rust 侧只做窗口和托盘，业务逻辑全部在 TypeScript。** `src-tauri/src/` 目前只有两个文件，保持这样；不要往 Rust 里搬业务
2. **插图是占位素材，不要打磨。** 用户会另外找专业模型画正式插图。改视觉时只保证"结构正确、可替换"，不要花时间调小鸡的造型。可替换点：
   - 小鸡 `src/mascot/Chicken.tsx`，输入只有 `state` 和 `precip`
   - 天气图标 `src/components/WeatherIcon.tsx`，按 `IconKey` 分支
   - 应用图标 `assets/app-icon.svg` → `pnpm tauri icon assets/app-icon.svg`
3. **界面文字、注释、commit message 用中文**，标识符和命令用英文。文案要短、口语化（"冻鸡 · 瑟瑟发抖"、"刚刚"）
4. **温度单位陷阱**：`WeatherData` 里的温度是用户设置的单位的值。小鸡状态和温度计都按摄氏度判断，必须先过 `toCelsius(value, unit)`（`src/utils/format.ts`）
5. **单一事实来源**：
   - "始终置顶 / 开机自启"归 Rust（`tray.rs`），前端只能通过 `setPinned` / `setAutostart` 改，并监听 `settings://changed` 同步
   - 其他设置（城市、单位、窗口位置、天气缓存）归前端（`src/platform/store.ts` → `settings.json`）
6. **窗口几何只能通过 `applyLayout` 改。** 三种形态都以"小鸡左上角"（anchor）为锚点，直接调 `setSize` / `setPosition` 会把锚点算错、把记住的位置写坏。改尺寸 → 改 `src/platform/tauri.ts` 里的常量（`WIDGET` / `TOOLTIP` / `PANEL` / `PAD` / `GAP`），并同步 `tauri.conf.json` 的初始窗口尺寸 = 待机尺寸
7. **前端能调的 Tauri API 是白名单制**：用到新的 `@tauri-apps/api` 调用，必须在 `src-tauri/capabilities/default.json` 加对应 permission，否则运行时报 "not allowed on the configured scope"；新的请求域名加到同一文件的 `http:default` scope
8. 不要动用户运行时数据：`%APPDATA%\com.clucksius.app\{settings,tray}.json`。不要提交 `.zcode/`（已在 .gitignore）

## 命令

```bash
pnpm install
pnpm tauri dev      # 开发模式，首次编译约 4 分钟（429 个 crate）
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest
cd src-tauri && cargo check
pnpm tauri build    # NSIS 安装包
```

本机（作者的开发机）环境上要注意：

- Node 由 fnm 管理，**非交互 shell 里 `node` / `pnpm` 不在 PATH**，命令前加 `eval "$(fnm env)"`
- Rust 不在默认路径：`CARGO_HOME=F:\ToolsData\rust\.cargo`、`RUSTUP_HOME=D:\Rust\.rustup`。查工具链是否存在要跑 `which cargo` / `cargo --version`，看默认目录会误判
- 全局 `CARGO_TARGET_DIR=F:\ToolsData\rust\target`：构建产物在 `F:\ToolsData\rust\target\release\bundle\nsis\`，不在 `src-tauri\target\`
- `.cargo/config.toml` 配了 rsproxy.cn 镜像（这个网络下 crates.io 直连每个请求约 7 秒）。不要删
- `cargo check` 要求 `dist/` 存在（`frontendDist`）；没有就先 `pnpm build`
- 在 Git Bash 里 `taskkill /F /IM x.exe` 会被路径转换吃掉 `/F`，加 `MSYS_NO_PATHCONV=1`
- 用 TaskStop 停掉后台的 `pnpm tauri dev` / `pnpm dev` 之后，`clucksius.exe`、Vite（端口 1420）和它们的 pnpm 父进程会变成孤儿进程继续运行。**必须按 PID 清理**（`netstat -ano | grep :1420` 找 Vite），否则下次启动被单实例拦住、端口被占，用户自己也没法测试

## 架构

### 三种形态

`src/platform/tauri.ts` 定义，`App.tsx` 切换：

| 形态 | 窗口（逻辑像素） | 内容 |
|---|---|---|
| `idle` | 140 × 132 | 温度计 + 小鸡，窗口透明无边框无阴影 |
| `hover` | 318 × 132 | 小鸡右侧 / 左侧多一个气泡 |
| `details` | 332 × 540 | 小鸡下方 / 上方多一个详情面板 |

切换流程 `setMode(mode)`：从窗口当前位置反推 anchor → `chooseLayout` 按显示器空间决定弹出方向（右/左、下/上）→ `applyLayout` 改窗口尺寸和位置。程序改几何期间用 `applying` 标志忽略 `onMoved`，免得把中间态写进持久化。

### 交互（都在 `App.tsx`）

- 悬停：`mouseenter` → `hover`；`mouseleave` 后等 150ms 再确认（改窗口尺寸可能引起一瞬间的假 leave）
- 点击：自己实现的"拖动 vs 点击"——`mousedown` 记起点，移动超过 4px 调 `startDragging()`，原地松开才切换 `details`。**不要用 `data-tauri-drag-region`**，它会在 mousedown 时立刻开始拖，点击就没了
- 关闭详情：失焦（`onWindowBlur`）、Esc、✕、再点一下小鸡
- 启动：首帧渲染后才 `showWithoutFocus()`（`setFocusable(false)` → `show()` → `setFocusable(true)`），否则开机时会抢焦点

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
| Rust → JS | emit `settings://changed` | 托盘菜单改了置顶 / 自启 |
| Rust → JS | emit `tray://refresh` | 托盘"立即刷新" |

持久化：前端 `settings.json`（`settings` 键：place / placeSource / unit / window；`weather` 键：缓存），Rust `tray.json`（`pinned`）。两边刻意分开文件。

### 网络

全部走 `src/platform/http.ts` 的 `httpGet`：Tauri 下用 `@tauri-apps/plugin-http` 的 `fetch`（绕过 CORS，受 capabilities 域名白名单约束），浏览器预览时退回原生 `fetch`。域名白名单：`api.open-meteo.com`、`geocoding-api.open-meteo.com`、`ip-api.com`（http）、`ipwho.is`。

IP 定位踩过的坑：`ipapi.co` 在国内被 Cloudflare 拦截；`r.inews.qq.com/api/ip2city` 对非浏览器请求返回 403（curl 能过，应用内不行）。现在的顺序 ip-api.com → ipwho.is 是实测可用的，不要换回去。

## 改动检查清单

- [ ] 新增 Tauri API 调用 → `capabilities/default.json` 加 permission
- [ ] 新增请求域名 → `capabilities/default.json` 的 `http:default` scope
- [ ] 新增持久化字段 → `StoredSettings` + `DEFAULT_SETTINGS`，考虑旧版本数据没有该字段的情况
- [ ] 改了窗口尺寸常量 → `tauri.conf.json` 初始尺寸 = 待机尺寸；`app.css` 里对应元素的尺寸
- [ ] `pnpm typecheck` && `pnpm test` && `cd src-tauri && cargo check`
- [ ] 实机验证（`pnpm tauri dev`）：待机无底板、悬停气泡出现/消失、点击展开、Esc 收起、拖动不误触、托盘菜单
- [ ] 截图验证用浏览器预览（`pnpm dev` → <http://localhost:1420>，深色背景 + 派发 `mouseover` / `mousedown`+`mouseup` 事件切形态），不要把带用户桌面内容的截图放进仓库
- [ ] 需要看应用内网络请求或运行时状态时：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223 pnpm tauri dev`，再用 CDP 执行 JS

## 测试

Vitest 只测纯逻辑（`src/**/*.test.ts`，52 个）：温度 → 状态映射、WMO 天气码、单位换算与取整（-3.5 → -4，不是 JS 默认的 -3）、Open-Meteo 响应归一化（含 null → 0、逐小时截取）、曲线平滑与线性映射、温度计液面比例。UI 和 Tauri 没有自动化测试，靠实机验证。

## 提交约定

- 直接提交到 `main`，中文 message：标题一行祈使句，正文用 `-` 列要点（见 `git log`）
- 发版时版本号三处同步：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`（`Cargo.lock` 会在构建时自动跟上）
- `git` 开了 autocrlf，LF→CRLF 的 warning 可以忽略
