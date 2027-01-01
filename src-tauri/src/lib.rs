// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod tray;

use tauri::Manager;

/// 可点区域（逻辑像素，相对窗口左上角）。
/// 窗口比可见内容大得多（见前端 layout.ts），光标不在任何区域里时窗口对鼠标透明
#[derive(Clone, Copy, Default, serde::Deserialize)]
pub struct HitRect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// 前端登记当前能点到的区域。每次调用都让命中轮询立刻重新判定一次，所以光标离开时前端也会再调
#[tauri::command]
fn update_hit_rects(rects: Vec<HitRect>) {
    hit::set_rects(rects);
}

/// 窗口显隐变了（托盘、关闭 = 隐藏、重复启动）：隐藏期间光标可能早就挪走了，让命中轮询重新判定
pub fn window_visibility_changed(visible: bool) {
    hit::visibility_changed(visible);
}

/// 鼠标穿透：窗口固定比可见内容大，靠"光标不在可点区域里就对鼠标透明"让透明区域不吃点击。
///
/// 三个平台共用下面这一条轮询线程，只有"怎么读光标"和"怎么让窗口对鼠标透明"各写各的：
/// - Windows：穿透 = 加 WS_EX_TRANSPARENT。不能用 tao 的 `set_ignore_cursor_events`——它给窗口加
///   WS_EX_LAYERED 却不调 SetLayeredWindowAttributes，整个窗口（包括 WebView2 画面）会直接消失。
///   所以自己改样式：分层一次（透明度 255，看起来和不分层一样），之后只切 TRANSPARENT 这一位
/// - macOS / Linux：直接用 `set_ignore_cursor_events`，那边没有这个问题
/// - Wayland：不给应用全局坐标（光标问出来永远是 0,0），没法判断，干脆不穿透——
///   宁可透明区域吃掉点击，也不能让小鸡本身点不了
mod hit {
    use super::HitRect;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::mpsc::{channel, Receiver};
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter, WebviewWindow};

    /// 前端事件：窗口对鼠标透明的时候，光标回到了可点区域里
    const EVENT_HIT_ENTER: &str = "hit://enter";
    /// 多久检查一次光标。前端每次改区域、看到光标离开都会唤醒轮询，所以这只决定"光标重新进入"的延迟。
    /// Windows 上 GetCursorPos 是个很便宜的系统调用；其他平台要转一道主线程，别太勤
    #[cfg(windows)]
    const POLL: std::time::Duration = std::time::Duration::from_millis(16);
    #[cfg(not(windows))]
    const POLL: std::time::Duration = std::time::Duration::from_millis(50);

    struct State {
        rects: Vec<HitRect>,
        /// 当前是否对鼠标透明
        transparent: bool,
        /// 前端每改一次区域、窗口每挪一次就 +1；轮询记下已处理的版本，没变化且窗口在响应鼠标时就不用查
        version: u64,
        checked: u64,
    }

    static STATE: Mutex<State> = Mutex::new(State {
        rects: Vec::new(),
        transparent: false,
        version: 1,
        checked: 0,
    });
    /// 窗口左上角（物理像素）和缩放，来自 Moved / ScaleFactorChanged 事件，用来把逻辑坐标的区域换算到屏幕上
    static GEOMETRY: Mutex<((i32, i32), f64)> = Mutex::new(((0, 0), 1.0));
    static VISIBLE: AtomicBool = AtomicBool::new(true);
    static WAKE: Mutex<Option<std::sync::mpsc::Sender<()>>> = Mutex::new(None);

    /// 轮询线程操作窗口用的句柄。
    /// Windows 上轮询在别的线程里直接改窗口样式，HWND 是裸指针不能搬进线程，按整数存；
    /// 其他平台直接拿着窗口对象调 tauri 的 API（内部会转给主线程）
    #[cfg(windows)]
    struct Target(isize);
    #[cfg(not(windows))]
    struct Target(WebviewWindow);

    fn wake() {
        if let Some(tx) = WAKE.lock().unwrap().as_ref() {
            let _ = tx.send(());
        }
    }

    /// 区域、窗口位置、显隐变了：版本 +1 并叫醒轮询
    fn bump() {
        STATE.lock().unwrap().version += 1;
        wake();
    }

    pub fn set_rects(rects: Vec<HitRect>) {
        STATE.lock().unwrap().rects = rects;
        bump();
    }

    pub fn moved(x: i32, y: i32) {
        let mut g = GEOMETRY.lock().unwrap();
        if g.0 == (x, y) {
            return;
        }
        g.0 = (x, y);
        drop(g);
        bump();
    }

    pub fn scaled(scale: f64) {
        GEOMETRY.lock().unwrap().1 = scale;
        bump();
    }

    pub fn visibility_changed(visible: bool) {
        VISIBLE.store(visible, Ordering::Relaxed);
        bump();
    }

    /// 在 setup 里调用（主线程）：记下窗口初始位置和缩放，然后开始轮询。
    /// 放在 tray::create 之后——它会改窗口标志，Windows 上会把扩展样式整个重写
    pub fn start(app: &AppHandle, window: &WebviewWindow) {
        {
            let mut g = GEOMETRY.lock().unwrap();
            if let Ok(p) = window.outer_position() {
                g.0 = (p.x, p.y);
            }
            if let Ok(sf) = window.scale_factor() {
                g.1 = sf;
            }
        }
        #[cfg(windows)]
        let target = {
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            set_click_through(&Target(hwnd.0 as isize), false);
            Target(hwnd.0 as isize)
        };
        #[cfg(not(windows))]
        let target = Target(window.clone());

        let (tx, rx) = channel::<()>();
        *WAKE.lock().unwrap() = Some(tx);
        let app = app.clone();
        std::thread::spawn(move || poll(app, target, rx));
    }

    fn poll(app: AppHandle, target: Target, rx: Receiver<()>) {
        let mut first = true;
        loop {
            if !first {
                let idle = {
                    let s = STATE.lock().unwrap();
                    // 窗口正在响应鼠标而且区域没变：不用查，等前端唤醒（光标离开、面板收起、窗口显隐都会叫醒我们）
                    !s.transparent && s.version == s.checked
                };
                if idle {
                    let _ = rx.recv();
                } else {
                    let _ = rx.recv_timeout(POLL);
                }
            }
            first = false;

            let (rects, version) = {
                let s = STATE.lock().unwrap();
                (s.rects.clone(), s.version)
            };
            let inside = cursor_inside(&target, &rects);

            let mut s = STATE.lock().unwrap();
            let entered = inside && s.transparent;
            // Windows 每轮都重设一次（tao 改任何窗口标志都会把样式冲掉，见 set_click_through）；其他平台只在状态变了时切
            #[cfg(windows)]
            set_click_through(&target, !inside);
            #[cfg(not(windows))]
            if inside == s.transparent {
                set_click_through(&target, !inside);
            }
            s.checked = version;
            s.transparent = !inside;
            drop(s);
            if entered && VISIBLE.load(Ordering::Relaxed) {
                // 窗口恢复响应后不会再收到 mouseenter，得告诉前端光标已经进来了
                let _ = app.emit_to("main", EVENT_HIT_ENTER, ());
            }
        }
    }

    /// 光标是否落在任一可点区域里
    fn hit_at(cursor_x: f64, cursor_y: f64, rects: &[HitRect]) -> bool {
        let ((ox, oy), scale) = *GEOMETRY.lock().unwrap();
        let x = (cursor_x - ox as f64) / scale;
        let y = (cursor_y - oy as f64) / scale;
        rects.iter().any(|r| x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
    }

    #[cfg(windows)]
    fn cursor_inside(target: &Target, rects: &[HitRect]) -> bool {
        use windows::Win32::Foundation::POINT;
        use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

        let _ = target;
        let mut cursor = POINT::default();
        unsafe { GetCursorPos(&mut cursor) }.is_ok() && hit_at(cursor.x as f64, cursor.y as f64, rects)
    }

    /// 问不到光标位置就当作"在里面"，宁可多响应也不能让小鸡点不了
    #[cfg(not(windows))]
    fn cursor_inside(target: &Target, rects: &[HitRect]) -> bool {
        if on_wayland() {
            return true;
        }
        target
            .0
            .cursor_position()
            .map(|p| hit_at(p.x, p.y, rects))
            .unwrap_or(true)
    }

    /// tao 在 Wayland 下问光标永远答 (0,0)，拿它算命中会把窗口永远置成穿透
    #[cfg(not(windows))]
    fn on_wayland() -> bool {
        static CACHE: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        *CACHE.get_or_init(|| {
            std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v.eq_ignore_ascii_case("wayland"))
        })
    }

    /// 让窗口对鼠标透明 / 恢复响应。
    /// tao 改任何窗口标志（show、置顶、可聚焦）时都会把扩展样式整个重写，把这两个位冲掉，
    /// 所以每次都按当前状态补回去，而不是只在切换时改一次
    #[cfg(windows)]
    fn set_click_through(target: &Target, on: bool) {
        use windows::Win32::Foundation::{COLORREF, HWND};
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, GWL_EXSTYLE, LWA_ALPHA,
            WINDOW_EX_STYLE, WS_EX_LAYERED, WS_EX_TRANSPARENT,
        };

        let hwnd = HWND(target.0 as *mut core::ffi::c_void);
        unsafe {
            let ex = WINDOW_EX_STYLE(GetWindowLongW(hwnd, GWL_EXSTYLE) as u32);
            let mut want = ex;
            if on {
                want |= WS_EX_TRANSPARENT;
            } else {
                want &= !WS_EX_TRANSPARENT;
            }
            if !want.contains(WS_EX_LAYERED) {
                want |= WS_EX_LAYERED;
                SetWindowLongW(hwnd, GWL_EXSTYLE, want.0 as i32);
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
                refresh_frame(hwnd);
            } else if want != ex {
                SetWindowLongW(hwnd, GWL_EXSTYLE, want.0 as i32);
                refresh_frame(hwnd);
            }
        }
    }

    #[cfg(not(windows))]
    fn set_click_through(target: &Target, on: bool) {
        let _ = target.0.set_ignore_cursor_events(on);
    }

    /// 改完扩展样式要带 SWP_FRAMECHANGED 再 SetWindowPos 一次才生效
    #[cfg(windows)]
    fn refresh_frame(hwnd: windows::Win32::Foundation::HWND) {
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOSIZE, SWP_NOACTIVATE, SWP_NOZORDER,
        };

        unsafe {
            let _ = SetWindowPos(
                hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 按官方建议放在第一个注册；已经在运行时，再次启动只是把窗口叫回前台
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
                window_visibility_changed(true);
            }
        }))
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            tray::get_settings,
            tray::set_pinned,
            tray::set_autostart,
            update_hit_rects
        ])
        .setup(|app| {
            tray::create(app.handle())?;
            // 常驻小组件不进 Dock 和 Cmd+Tab
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            if let Some(window) = app.get_webview_window("main") {
                hit::start(app.handle(), &window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                // 托盘常驻应用：关闭 = 隐藏，真正退出走托盘菜单
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.hide();
                    window_visibility_changed(false);
                }
                // 窗口挪了 / 缩放变了，可点区域在屏幕上的位置跟着变，让轮询重新判定
                tauri::WindowEvent::Moved(p) => hit::moved(p.x, p.y),
                tauri::WindowEvent::ScaleFactorChanged { scale_factor, .. } => hit::scaled(*scale_factor),
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
