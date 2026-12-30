use gtk::prelude::*;
use std::{io::Read, path::PathBuf, sync::Mutex, time::SystemTime};

static WATCH: Mutex<Option<(PathBuf, SystemTime)>> = Mutex::new(None);
pub fn choose(window: &tauri::WebviewWindow) -> Result<(), String> {
    let parent = window.gtk_window().map_err(|e| e.to_string())?;
    let dialog = gtk::FileChooserNative::new(
        Some("选择可信 HTML 皮肤"),
        Some(&parent),
        gtk::FileChooserAction::Open,
        Some("打开"),
        Some("取消"),
    );
    let filter = gtk::FileFilter::new();
    filter.add_pattern("*.html");
    filter.add_pattern("*.htm");
    dialog.add_filter(filter);
    let path = if dialog.run() == gtk::ResponseType::Accept {
        dialog.filename()
    } else {
        None
    };
    *WATCH.lock().unwrap() = path.map(|p| (p, SystemTime::UNIX_EPOCH));
    Ok(())
}
static ACTIVE: Mutex<Option<(PathBuf, SystemTime)>> = Mutex::new(None);
pub fn activate(on: bool) {
    *ACTIVE.lock().unwrap() = if on {
        WATCH.lock().unwrap().clone()
    } else {
        None
    };
}
pub fn read(active: bool) -> Result<Option<String>, String> {
    let mut guard = if active { ACTIVE.lock() } else { WATCH.lock() }.unwrap();
    let Some((path, last)) = guard.as_mut() else {
        return Ok(None);
    };
    let err = "无法读取 HTML 文件";
    let meta = path.symlink_metadata().map_err(|_| err)?;
    if !meta.is_file() || meta.len() > 262144 {
        return Err("请选择不超过 256 KiB 的普通文件".into());
    }
    let modified = meta.modified().map_err(|_| err)?;
    if modified == *last {
        return Ok(None);
    }
    let mut data = String::new();
    std::fs::File::open(path)
        .map_err(|_| err)?
        .take(262145)
        .read_to_string(&mut data)
        .map_err(|_| err)?;
    if data.len() > 262144 {
        return Err(err.into());
    }
    *last = modified;
    Ok(Some(data))
}
