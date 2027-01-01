//! 系统托盘：菜单、左键显隐，以及"置顶 / 开机自启"两项状态的所有者。
//!
//! 置顶与自启以 Rust 侧为唯一事实来源：托盘菜单和前端设置面板都通过
//! `set_pinned` / `set_autostart` 修改，再由 `settings://changed` 广播给前端。

use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, Wry,
};
use tauri_plugin_autostart::ManagerExt as AutoStartExt;
use tauri_plugin_store::StoreExt;

/// 前端事件：置顶 / 自启状态变化，payload 为 [`AppSettings`]
pub const EVENT_SETTINGS_CHANGED: &str = "settings://changed";
/// 前端事件：托盘点"立即刷新"
pub const EVENT_REFRESH: &str = "tray://refresh";

/// 与前端的 settings.json 分开存放，避免两边同时写一个文件
const STATE_STORE: &str = "tray.json";
const KEY_PINNED: &str = "pinned";
const MAIN_WINDOW: &str = "main";

#[derive(Clone, Debug, Serialize)]
pub struct AppSettings {
    pub pinned: bool,
    pub autostart: bool,
}

/// 托盘菜单里需要同步勾选状态的两项
pub struct TrayState {
    pin: CheckMenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let show_hide = MenuItem::with_id(app, "show_hide", "显示 / 隐藏", true, None::<&str>)?;
    let pin = CheckMenuItem::with_id(app, "pin", "始终置顶", true, true, None::<&str>)?;
    let autostart =
        CheckMenuItem::with_id(app, "autostart", "开机自启", true, false, None::<&str>)?;
    let refresh = MenuItem::with_id(app, "refresh", "立即刷新", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[&show_hide, &pin, &autostart, &refresh, &separator, &quit],
    )?;

    // 恢复上次的置顶状态；自启状态直接问系统
    let pinned = read_pinned(app);
    pin.set_checked(pinned)?;
    let auto = app.autolaunch().is_enabled().unwrap_or(false);
    autostart.set_checked(auto)?;
    apply_pin(app, pinned)?;

    app.manage(TrayState {
        pin: pin.clone(),
        autostart: autostart.clone(),
    });

    TrayIconBuilder::with_id("main-tray")
        .icon(app.default_window_icon().cloned().expect("bundle icon missing"))
        .tooltip("盯冻鸡")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| handle_menu_event(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_visibility(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    match id {
        "show_hide" => toggle_visibility(app),
        // CheckMenuItem 点击后已经自动翻转勾选状态，这里读取新值并应用
        "pin" => {
            let state = app.state::<TrayState>();
            let value = state.pin.is_checked().unwrap_or(true);
            let _ = apply_pin(app, value);
            let _ = emit_settings(app);
        }
        "autostart" => {
            let state = app.state::<TrayState>();
            let value = state.autostart.is_checked().unwrap_or(false);
            let _ = apply_autostart(app, value);
            let _ = emit_settings(app);
        }
        "refresh" => {
            let _ = app.emit(EVENT_REFRESH, ());
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

fn toggle_visibility(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            crate::window_visibility_changed(false);
        } else {
            let _ = w.show();
            let _ = w.set_focus();
            crate::window_visibility_changed(true);
        }
    }
}

fn read_pinned(app: &AppHandle) -> bool {
    app.store(STATE_STORE)
        .ok()
        .and_then(|s| s.get(KEY_PINNED))
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

fn apply_pin(app: &AppHandle, value: bool) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window(MAIN_WINDOW) {
        w.set_always_on_top(value)?;
    }
    if let Ok(store) = app.store(STATE_STORE) {
        store.set(KEY_PINNED, serde_json::Value::Bool(value));
        let _ = store.save();
    }
    Ok(())
}

fn apply_autostart(app: &AppHandle, value: bool) -> Result<(), String> {
    let autolaunch = app.autolaunch();
    if value {
        autolaunch.enable()
    } else {
        autolaunch.disable()
    }
    .map_err(|e| e.to_string())
}

fn emit_settings(app: &AppHandle) -> tauri::Result<()> {
    app.emit(EVENT_SETTINGS_CHANGED, snapshot(app))
}

fn snapshot(app: &AppHandle) -> AppSettings {
    AppSettings {
        pinned: read_pinned(app),
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
    }
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<AppSettings, String> {
    Ok(snapshot(&app))
}

#[tauri::command]
pub fn set_pinned(
    app: AppHandle,
    state: State<'_, TrayState>,
    value: bool,
) -> Result<bool, String> {
    apply_pin(&app, value).map_err(|e| e.to_string())?;
    state.pin.set_checked(value).map_err(|e| e.to_string())?;
    emit_settings(&app).map_err(|e| e.to_string())?;
    Ok(value)
}

#[tauri::command]
pub fn set_autostart(
    app: AppHandle,
    state: State<'_, TrayState>,
    value: bool,
) -> Result<bool, String> {
    apply_autostart(&app, value)?;
    state
        .autostart
        .set_checked(value)
        .map_err(|e| e.to_string())?;
    emit_settings(&app).map_err(|e| e.to_string())?;
    Ok(value)
}
