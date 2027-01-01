# 盯冻鸡 (Clucksius)

Windows 桌面温度小组件：一只随温度切换状态的小鸡 + 超大温度数字。
Cluck + Celsius，谐音"叮咚鸡"。

Tauri 2 + React + Vite + TypeScript，天气数据来自 [Open-Meteo](https://open-meteo.com/)（免 Key）。

## 功能

- **紧凑卡片**：地点、小鸡、当前温度、体感、高低温、天气现象；可拖动并记住位置
- **悬停展开**：体感 / 湿度 / 风速 / 降水概率，未来 24 小时温度曲线，未来 5 天预报
- **设置**：城市搜索、°C / °F、始终置顶、开机自启、手动刷新
- **托盘**：显示 / 隐藏、置顶、开机自启、立即刷新、退出；左键托盘切换显隐
- 定位顺序：已保存城市 → IP 定位 → 北京；每 15 分钟刷新，离线时显示缓存
- 小鸡状态（按摄氏度）：≤ -5 冰封鸡 · -5~5 冻鸡 · 5~15 凉飕飕 · 15~25 舒服鸡 · 25~32 热热鸡 · > 32 烤鸡

## 开发

前置：Node（fnm）、pnpm、Rust 工具链（MSVC）、WebView2 Runtime。

```bash
pnpm install
pnpm tauri dev
```

```bash
pnpm typecheck     # tsc --noEmit
pnpm test          # vitest
pnpm tauri build   # 安装包在 src-tauri/target/release/bundle/nsis/
```

## 目录

```
src/
  platform/     窗口 / 托盘桥接、HTTP、持久化（settings.json）
  weather/      Open-Meteo 客户端、地理编码、IP 定位、useWeather
  mascot/       小鸡 SVG + 温度状态 + 动画
  components/   卡片、展开面板、温度曲线、多日预报、天气图标、设置
  utils/        格式化、几何
src-tauri/
  src/tray.rs   托盘菜单；置顶 / 自启的唯一事实来源
  src/lib.rs    插件注册、单实例、关闭 = 隐藏
assets/app-icon.svg   图标源文件（pnpm tauri icon assets/app-icon.svg 重新生成）
.cargo/config.toml    项目级 Cargo 镜像（rsproxy.cn），不需要可删除
```

## 替换插图

当前的小鸡、天气图标、应用图标都是代码画的占位素材：

- 小鸡：`src/mascot/Chicken.tsx`，只依赖 `state` 和 `precip` 两个输入，动画在 `Chicken.module.css`
- 天气图标：`src/components/WeatherIcon.tsx`，按 `IconKey` 分支
- 应用图标：改 `assets/app-icon.svg` 后运行 `pnpm tauri icon assets/app-icon.svg`
