mod data;
use tauri::{menu::MenuBuilder, tray::TrayIconBuilder, AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;

mod runtime;
static PREVIEW: std::sync::Mutex<Option<serde_json::Value>> = std::sync::Mutex::new(None);

#[tauri::command]
async fn desktop(
    window: tauri::WebviewWindow,
    app: AppHandle,
    action: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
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

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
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
            runtime::start();
            let menu = MenuBuilder::new(app)
                .text("show", "打开用量面板")
                .separator()
                .text("sync", "立即同步")
                .text("quit", "退出 Vibe Usage Linux")
                .build()?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show(app),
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
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.hide().is_ok() {
                    api.prevent_close()
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("启动 Vibe Usage Linux 失败");
}
