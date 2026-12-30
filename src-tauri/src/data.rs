use serde_json::{json, Value};
use std::{
    env,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    process::Command,
};

fn children(dir: &Path) -> Vec<PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| !t.is_symlink()))
        .map(|e| e.path())
        .collect()
}

fn cli_dir(home: &Path) -> Option<PathBuf> {
    let mut paths: Vec<_> = env::split_paths(&env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .collect();
    paths.push(home.join(".local/bin"));
    let mut versions = children(&home.join(".nvm/versions/node"));
    versions.sort_by_cached_key(|p| {
        p.file_name()
            .unwrap()
            .to_string_lossy()
            .trim_start_matches('v')
            .split('.')
            .filter_map(|n| n.parse::<u32>().ok())
            .collect::<Vec<_>>()
    });
    paths.extend(versions.into_iter().rev().map(|p| p.join("bin")));
    paths.into_iter().find(|p| p.join("vibe-usage").is_file())
}

pub fn summary(home: &Path, days: u8) -> Result<String, String> {
    if !matches!(days, 1 | 7 | 30) {
        return Err("日期范围无效".into());
    }
    let dir = cli_dir(home).ok_or("未找到 CLI，请先安装 @vibe-cafe/vibe-usage 并完成登录。")?;
    let path = env::join_paths(
        std::iter::once(dir.clone())
            .chain(env::split_paths(&env::var_os("PATH").unwrap_or_default())),
    )
    .map_err(|_| "无法定位 Node.js")?;
    let output = Command::new(dir.join("vibe-usage"))
        .env("PATH", path)
        .args(["summary", "--days", &days.to_string()])
        .output()
        .map_err(|_| "无法启动 vibe-usage，请检查执行权限。")?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if err.contains("尚未配置") || err.contains("API Key") {
            "请在终端运行 vibe-usage，完成账号链接。"
        } else if err.contains("node:") {
            "无法运行 Node.js，请检查 CLI 环境。"
        } else {
            "用量读取失败，请检查网络或在终端运行 vibe-usage summary。 "
        }
        .into());
    }
    let text = String::from_utf8(output.stdout).map_err(|_| "CLI 输出编码异常")?;
    Ok(text
        .split("## 按模型")
        .next()
        .unwrap_or_default()
        .to_owned())
}

fn snapshot(line: &[u8]) -> Option<Value> {
    if line.len() > 65536 || !line.windows(13).any(|s| s == b"\"rate_limits\"") {
        return None;
    }
    let event: Value = serde_json::from_slice(line).ok()?;
    let p = &event["payload"];
    let r = &p["rate_limits"];
    if event["type"] != "event_msg"
        || p["type"] != "token_count"
        || !matches!(r["limit_id"].as_str(), None | Some("codex"))
    {
        return None;
    }
    let windows:Vec<_>=["primary","secondary"].iter().filter_map(|k|{
        let w=&r[*k];
        let used=w["used_percent"].as_f64()?;
        if !(0.0..=100.0).contains(&used){return None}
        Some(json!({"remaining":100.-used,"minutes":w["window_minutes"].as_u64()?,"reset":w["resets_at"].as_u64()?}))
    }).collect();
    if windows.is_empty() {
        return None;
    }
    Some(json!({"at":event["timestamp"].as_str()?,"windows":windows}))
}

fn tail(path: &Path) -> Option<Value> {
    let mut f = File::open(path).ok()?;
    let offset = f.metadata().ok()?.len().saturating_sub(1024 * 1024);
    f.seek(SeekFrom::Start(offset)).ok()?;
    let mut bytes = Vec::new();
    f.take(1024 * 1024).read_to_end(&mut bytes).ok()?;
    bytes.rsplit(|b| *b == b'\n').find_map(snapshot)
}

fn quota(root: &Path) -> Option<Value> {
    let mut dirs = vec![root.join("sessions")];
    for _ in 0..3 {
        dirs = dirs
            .iter()
            .flat_map(|d| children(d))
            .filter(|p| p.is_dir())
            .collect();
        dirs.sort_unstable_by(|a, b| b.cmp(a));
        dirs.truncate(3);
    }
    let mut files: Vec<_> = dirs
        .iter()
        .flat_map(|d| children(d))
        .filter(|p| p.extension().is_some_and(|e| e == "jsonl") && p.is_file())
        .collect();
    files.sort_by_cached_key(|p| std::cmp::Reverse(p.metadata().and_then(|m| m.modified()).ok()));
    files
        .iter()
        .take(8)
        .filter_map(|p| tail(p))
        .max_by_key(|v| v["at"].as_str().unwrap_or_default().to_owned())
}

pub fn local(home: &Path) -> Value {
    let history: Value = fs::read(home.join(".vibe-usage/sync-history.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let last = history["entries"]
        .as_array()
        .and_then(|a| a.last())
        .unwrap_or(&Value::Null);
    let root = env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".codex"));
    json!({"quota":quota(&root),"sync":last["endedAt"],"ok":last["result"]=="success","version":last["cliVersion"]})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extracts_only_codex_windows() {
        let mut e = json!({"type":"event_msg","timestamp":"2026-12-30T10:00:00Z","payload":{"type":"token_count","rate_limits":{"limit_id":"codex","primary":{"used_percent":37,"window_minutes":300,"resets_at":1234},"secondary":null},"other":"private"}});
        let q = snapshot(e.to_string().as_bytes()).unwrap();
        assert_eq!(q["windows"][0]["remaining"], 63.0);
        assert!(!q.to_string().contains("private"));
        e["payload"]["rate_limits"]["limit_id"] = json!("other");
        assert!(snapshot(e.to_string().as_bytes()).is_none());
        assert!(snapshot(b"bad json").is_none());
    }
    #[test]
    fn rejects_invalid_range() {
        assert!(summary(Path::new("/"), 0).is_err())
    }
}
