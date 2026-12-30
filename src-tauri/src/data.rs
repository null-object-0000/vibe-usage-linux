use serde_json::{json, Value};
use std::{
    env,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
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
    let plan = r["plan_type"].as_str().filter(|s| {
        s.len() <= 48
            && s.bytes()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, b'_' | b'-' | b' '))
    });
    Some(json!({"at":event["timestamp"].as_str()?,"windows":windows,"plan":plan}))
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
    let root = env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".codex"));
    quota(&root).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extracts_only_codex_windows() {
        let mut e = json!({"type":"event_msg","timestamp":"2026-12-30T10:00:00Z","payload":{"type":"token_count","rate_limits":{"limit_id":"codex","plan_type":"plus","primary":{"used_percent":37,"window_minutes":300,"resets_at":1234},"secondary":null},"other":"private"}});
        let q = snapshot(e.to_string().as_bytes()).unwrap();
        assert_eq!(q["plan"], "plus");
        assert_eq!(q["windows"][0]["remaining"], 63.0);
        assert!(!q.to_string().contains("private"));
        e["payload"]["rate_limits"]["limit_id"] = json!("other");
        assert!(snapshot(e.to_string().as_bytes()).is_none());
        assert!(snapshot(b"bad json").is_none());
    }
}
