use serde_json::Value;
use std::{
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
    sync::Mutex,
    thread,
    time::Duration,
};
static SYNC: Mutex<()> = Mutex::new(());
static UPDATE: Mutex<()> = Mutex::new(());

fn runtime() -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("runtime");
    #[cfg(not(debug_assertions))]
    let dir = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .parent()
        .ok_or("未找到安装目录")?
        .join("../lib/vibe-usage-linux");
    if !dir.join("bridge.mjs").is_file() {
        return Err("缺少内置运行时，请重新安装完整软件包".into());
    }
    Ok(dir)
}

pub fn call(action: &str, payload: Value) -> Result<Value, String> {
    let _guard = match action {
        "reset" | "credential" | "poll" | "sources" | "sync" | "tick" | "takeover" | "restore" => {
            Some(SYNC.try_lock().map_err(|_| "正在同步，请稍后再试")?)
        }
        "check" => Some(UPDATE.try_lock().map_err(|_| "正在检查 CLI 更新")?),
        _ => None,
    };
    let dir = runtime()?;
    let mut child = Command::new(dir.join("node"))
        .arg(dir.join(if action == "skinModules" {
            "skin-modules.mjs"
        } else {
            "bridge.mjs"
        }))
        .arg(action)
        .env_remove("NODE_OPTIONS")
        .env_remove("VIBE_USAGE_DAEMON_REGISTRY")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("内置 Node 启动失败：{e}"))?;
    child
        .stdin
        .take()
        .unwrap()
        .write_all(payload.to_string().as_bytes())
        .map_err(|e| e.to_string())?;
    let output = child.wait_with_output().map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&output.stdout);
    let (_, body) = text
        .rsplit_once("\nVUL:")
        .ok_or("内置 CLI 无响应，请检查安装")?;
    let mut reply: Value = serde_json::from_str(body).map_err(|_| "CLI 返回数据异常")?;
    if let Some(e) = reply["error"].as_str() {
        return Err(e.to_owned());
    }
    match action {
        "claude" => crate::claude_models::apply(&mut reply["result"]),
        "status" => crate::claude_models::apply(&mut reply["result"]["claude"]),
        _ => {}
    }
    Ok(reply["result"].take())
}
pub fn start(app: tauri::AppHandle) {
    use tauri::Emitter;
    for (action, secs) in [("tick", 60), ("check", 3600)] {
        let app = app.clone();
        thread::spawn(move || loop {
            if call(action, Value::Null).is_ok_and(|v| v == true) && action == "tick" {
                let _ = app.emit("synced", ());
            }
            thread::sleep(Duration::from_secs(secs));
        });
    }
}
