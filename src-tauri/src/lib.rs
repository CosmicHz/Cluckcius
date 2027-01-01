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
    #[cfg(windows)]
    hit::set_rects(rects);
    #[cfg(not(windows))]
    let _ = rects;
}

/// 窗口显隐变了（托盘、关闭 = 隐藏、重复启动）：隐藏期间光标可能早就挪走了，让命中轮询重新判定
pub fn window_visibility_changed(visible: bool) {
    #[cfg(windows)]
    hit::visibility_changed(visible);
    #[cfg(not(windows))]
    let _ = visible;
}

/// 鼠标穿透：窗口固定比可见内容大，靠"光标不在可点区域里就对鼠标透明"让透明区域不吃点击。
///
/// 不能用 tao 的 `set_ignore_cursor_events`：它给窗口加 WS_EX_LAYERED 却不调 SetLayeredWindowAttributes，
/// 整个窗口（包括 WebView2 画面）会直接消失。这里自己改样式：分层一次（透明度 255，看起来和不分层一样），
/// 之后只切 WS_EX_TRANSPARENT。
#[cfg(windows)]
mod hit {
    use super::HitRect;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::mpsc::{channel, Receiver};
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter, WebviewWindow};
    use windows::Win32::Foundation::{COLORREF, HWND, POINT};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, SetWindowPos,
        GWL_EXSTYLE, LWA_ALPHA, SWP_NOACTIVATE, SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOSIZE,
        SWP_NOZORDER, WINDOW_EX_STYLE, WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };

    /// 前端事件：窗口对鼠标透明的时候，光标回到了可点区域里
    const EVENT_HIT_ENTER: &str = "hit://enter";
    /// 多久检查一次光标。前端每次改区域、看到光标离开都会唤醒轮询，所以这只决定"光标重新进入"的延迟
    const POLL: std::time::Duration = std::time::Duration::from_millis(16);

    struct State {
        rects: Vec<HitRect>,
        /// 窗口左上角（物理像素）和缩放，用来把逻辑坐标的区域换算到屏幕上
        origin: (i32, i32),
        scale: f64,
        /// 当前是否对鼠标透明
        transparent: bool,
        /// 前端每改一次区域、窗口每挪一次就 +1；轮询记下已处理的版本，没变化且窗口在响应鼠标时就不用查
        version: u64,
        checked: u64,
    }

    static STATE: Mutex<State> = Mutex::new(State {
        rects: Vec::new(),
        origin: (0, 0),
        scale: 1.0,
        transparent: false,
        version: 1,
        checked: 0,
    });
    static VISIBLE: AtomicBool = AtomicBool::new(true);
    static WAKE: Mutex<Option<std::sync::mpsc::Sender<()>>> = Mutex::new(None);

    fn wake() {
        if let Some(tx) = WAKE.lock().unwrap().as_ref() {
            let _ = tx.send(());
        }
    }

    pub fn set_rects(rects: Vec<HitRect>) {
        let mut s = STATE.lock().unwrap();
        s.rects = rects;
        s.version += 1;
        drop(s);
        wake();
    }

    pub fn moved(x: i32, y: i32) {
        let mut s = STATE.lock().unwrap();
        if s.origin != (x, y) {
            s.origin = (x, y);
            s.version += 1;
            drop(s);
            wake();
        }
    }

    pub fn scaled(scale: f64) {
        let mut s = STATE.lock().unwrap();
        s.scale = scale;
        s.version += 1;
        drop(s);
        wake();
    }

    pub fn visibility_changed(visible: bool) {
        VISIBLE.store(visible, Ordering::Relaxed);
        let mut s = STATE.lock().unwrap();
        s.version += 1;
        drop(s);
        wake();
    }

    /// 在 setup 里调用（主线程）：记下窗口初始位置和缩放，把窗口设成分层的，然后开始轮询。
    /// 放在 tray::create 之后——它会改窗口标志，把扩展样式整个重写
    pub fn start(app: &AppHandle, window: &WebviewWindow) {
        let Ok(hwnd) = window.hwnd() else {
            return;
        };
        {
            let mut s = STATE.lock().unwrap();
            if let Ok(p) = window.outer_position() {
                s.origin = (p.x, p.y);
            }
            if let Ok(sf) = window.scale_factor() {
                s.scale = sf;
            }
        }
        set_click_through(hwnd, false);
        let (tx, rx) = channel::<()>();
        *WAKE.lock().unwrap() = Some(tx);
        let app = app.clone();
        // HWND 里是裸指针，不能直接搬进线程，按整数传
        let raw = hwnd.0 as isize;
        std::thread::spawn(move || poll(app, HWND(raw as *mut core::ffi::c_void), rx));
    }

    fn poll(app: AppHandle, hwnd: HWND, rx: Receiver<()>) {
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

            let (rects, origin, scale, version) = {
                let s = STATE.lock().unwrap();
                (s.rects.clone(), s.origin, s.scale, s.version)
            };
            let mut cursor = POINT::default();
            let inside = unsafe { GetCursorPos(&mut cursor) }.is_ok()
                && rects.iter().any(|r| {
                    let x = (cursor.x - origin.0) as f64 / scale;
                    let y = (cursor.y - origin.1) as f64 / scale;
                    x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
                });
            set_click_through(hwnd, !inside);

            let mut s = STATE.lock().unwrap();
            s.checked = version;
            let entered = inside && s.transparent;
            s.transparent = !inside;
            drop(s);
            if entered && VISIBLE.load(Ordering::Relaxed) {
                // 窗口恢复响应后不会再收到 mouseenter，得告诉前端光标已经进来了
                let _ = app.emit_to("main", EVENT_HIT_ENTER, ());
            }
        }
    }

    /// 让窗口对鼠标透明 / 恢复响应。
    /// tao 改任何窗口标志（show、置顶、可聚焦）时都会把扩展样式整个重写，把这两个位冲掉，
    /// 所以每次都按当前状态补回去，而不是只在切换时改一次
    fn set_click_through(hwnd: HWND, on: bool) {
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

    /// 改完扩展样式要带 SWP_FRAMECHANGED 再 SetWindowPos 一次才生效
    fn refresh_frame(hwnd: HWND) {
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
            #[cfg(windows)]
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
                #[cfg(windows)]
                tauri::WindowEvent::Moved(p) => hit::moved(p.x, p.y),
                #[cfg(windows)]
                tauri::WindowEvent::ScaleFactorChanged { scale_factor, .. } => hit::scaled(*scale_factor),
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
