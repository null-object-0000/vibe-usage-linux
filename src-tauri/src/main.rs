mod data;
mod skin_file;
use tauri::{menu::MenuBuilder, tray::TrayIconBuilder, AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;

mod claude_models;
mod runtime;
static PREVIEW: std::sync::Mutex<Option<serde_json::Value>> = std::sync::Mutex::new(None);

#[tauri::command]
async fn desktop(
    window: tauri::WebviewWindow,
    app: AppHandle,
    action: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    if action == "fit" && matches!(window.label(), "main" | "preview") {
        let skin = payload["skin"] == true;
        let height = payload["height"]
            .as_u64()
            .unwrap_or(606)
            .clamp(if skin { 80 } else { 320 }, 1600);
        let width = payload["width"]
            .as_u64()
            .unwrap_or(520)
            .clamp(if skin { 320 } else { 420 }, if skin { 720 } else { 1200 });
        window
            .set_size(tauri::LogicalSize::new(width as f64, height as f64))
            .map_err(|e| e.to_string())?;
        return Ok(true.into());
    }
    if window.label() == "preview" {
        return match action.as_str() {
            "previewData" => Ok(PREVIEW.lock().unwrap().clone().unwrap_or_default()),
            "usage" => {
                tauri::async_runtime::spawn_blocking(move || runtime::call("usage", payload))
                    .await
                    .map_err(|e| e.to_string())?
            }
            _ => Err("预览窗口只读".into()),
        };
    }
    match action.as_str() {
        "chooseSkin" | "watchSkin" if window.label() == "settings" => {
            if action == "chooseSkin" {
                let (tx, rx) = std::sync::mpsc::channel();
                app.run_on_main_thread(move || {
                    let _ = tx.send(skin_file::choose(&window, payload == "folder"));
                })
                .map_err(|e| e.to_string())?;
                tauri::async_runtime::spawn_blocking(move || rx.recv())
                    .await
                    .map_err(|e| e.to_string())?
                    .map_err(|e| e.to_string())??;
            }
            return tauri::async_runtime::spawn_blocking(skin_file::read)
                .await
                .map_err(|e| e.to_string())?;
        }
        "followSkin" if window.label() == "settings" => {
            tauri::async_runtime::spawn_blocking(move || {
                skin_file::activate(&app, payload.as_str())
            })
            .await
            .map_err(|e| e.to_string())??;
            return Ok(true.into());
        }
        "activeSkin" if window.label() == "main" => {
            return tauri::async_runtime::spawn_blocking(move || {
                skin_file::read_active(&app, payload.as_str().ok_or("未指定皮肤")?)
            })
            .await
            .map_err(|e| e.to_string())?
        }
        "settings" => {
            open_settings(&app, payload.as_u64().filter(|x| *x < 7).unwrap_or(0))?;
            return Ok(true.into());
        }
        "closeSettings" if window.label() == "settings" => {
            window.close().map_err(|e| e.to_string())?;
            show(&app);
            return Ok(true.into());
        }
        "dock" => {
            app.get_webview_window("main")
                .ok_or("找不到面板")?
                .set_skip_taskbar(payload == false)
                .map_err(|e| e.to_string())?;
            return Ok(true.into());
        }
        "drag" => {
            window.start_dragging().map_err(|e| e.to_string())?;
            return Ok(true.into());
        }
        "panelVisible" => {
            return window
                .is_visible()
                .map(Into::into)
                .map_err(|e| e.to_string())
        }
        "hide" => {
            window.hide().map_err(|e| e.to_string())?;
            return Ok(true.into());
        }
        _ => (),
    }
    if action == "preview" {
        *PREVIEW.lock().unwrap() = Some(payload);
        if let Some(view) = app.get_webview_window("preview") {
            view.reload().map_err(|e| e.to_string())?;
            let _ = view.set_focus();
        } else {
            tauri::WebviewWindowBuilder::new(
                &app,
                "preview",
                tauri::WebviewUrl::App("index.html?preview".into()),
            )
            .title("皮肤预览 · Vibe Usage")
            .inner_size(540., 620.)
            .build()
            .map_err(|e| e.to_string())?;
        }
        return Ok(true.into());
    }
    if action == "title" {
        let text = payload.as_str().unwrap_or_default();
        if text.len() > 48 || text.chars().any(char::is_control) {
            return Err("标题无效".into());
        }
        if let Some(icon) = app.tray_by_id("main") {
            icon.set_title(Some(text)).map_err(|e| e.to_string())?;
        }
        return Ok(serde_json::Value::Null);
    }
    if action == "quit" {
        app.exit(0);
        return Ok(serde_json::Value::Null);
    }
    tauri::async_runtime::spawn_blocking(move || runtime::call(&action, payload))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_status(app: AppHandle) -> Result<serde_json::Value, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || data::local(&home))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn autostart(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    let manager = app.autolaunch();
    if let Some(enable) = enabled {
        if enable {
            manager.enable()
        } else {
            manager.disable()
        }
        .map_err(|e| e.to_string())?;
    }
    manager.is_enabled().map_err(|e| e.to_string())
}

fn open_settings(app: &AppHandle, page: u64) -> Result<(), String> {
    use tauri::Emitter;
    if let Some(view) = app.get_webview_window("settings") {
        view.unminimize().map_err(|e| e.to_string())?;
        view.set_focus().map_err(|e| e.to_string())?;
        view.emit("settings-page", page)
            .map_err(|e| e.to_string())?;
    } else {
        tauri::WebviewWindowBuilder::new(
            app,
            "settings",
            tauri::WebviewUrl::App(format!("index.html?settings#{page}").into()),
        )
        .title("Vibe Usage · 设置")
        .inner_size(700., 460.)
        .min_inner_size(540., 400.)
        .build()
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}
fn show(app: &AppHandle) {
    use tauri::Emitter;
    if let Some(w) = app.get_webview_window("main") {
        let opening = !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(false);
        let _ = w.unminimize();
        let _ = w.show();
        if opening {
            let _ = w.emit("panel-open", ());
        }
        let _ = w.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg("--hidden")
                .build(),
        )
        .invoke_handler(tauri::generate_handler![desktop, local_status, autostart])
        .setup(|app| {
            runtime::start(app.handle().clone());
            let menu = MenuBuilder::new(app)
                .text("show", "打开用量面板")
                .separator()
                .text("sync", "立即同步")
                .text("settings", "设置…")
                .text("native", "恢复原生面板")
                .text("quit", "退出 Vibe Usage Linux")
                .build()?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show(app),
                    "settings" => {
                        let _ = open_settings(app, 0);
                    }
                    "native" => {
                        use tauri::Emitter;
                        let _ = skin_file::activate(app, None);
                        let _ = app.emit("native", ());
                        show(app);
                    }
                    "sync" => {
                        show(app);
                        use tauri::Emitter;
                        let _ = app.emit("sync", ());
                    }
                    "quit" => app.exit(0),
                    _ => (),
                })
                .build(app)?;
            if !std::env::args().any(|a| a == "--hidden") {
                show(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "preview" {
                if matches!(event, tauri::WindowEvent::Destroyed) {
                    *PREVIEW.lock().unwrap() = None
                }
                return;
            }
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.hide().is_ok() {
                    api.prevent_close()
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("启动 Vibe Usage Linux 失败");
}
