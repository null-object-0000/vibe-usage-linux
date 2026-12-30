use base64::{engine::general_purpose::STANDARD, Engine as _};
use gtk::prelude::*;
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs::{self, File, OpenOptions},
    io::{self, Read},
    os::{
        fd::AsRawFd,
        unix::fs::{MetadataExt, OpenOptionsExt},
    },
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

const LIMIT: u64 = 5 * 1024 * 1024;
type Stamp = (u64, u64, i64, i64);
type Index = BTreeMap<String, Stamp>;
#[derive(Clone)]
struct Watch {
    root: Arc<File>,
    single: Option<String>,
    last: Index,
}
static WATCH: Mutex<Option<Watch>> = Mutex::new(None);
static ACTIVE: Mutex<Option<Watch>> = Mutex::new(None);

fn open(path: &Path, dir: bool) -> io::Result<File> {
    OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK | if dir { libc::O_DIRECTORY } else { 0 })
        .open(path)
}
// Iterate through open directory descriptors. Substitution of a parent path
// during a scan must not redirect later file reads outside the chosen folder.
fn anchored(dir: &File) -> PathBuf {
    PathBuf::from(format!("/proc/self/fd/{}", dir.as_raw_fd()))
}
fn stamp(meta: &fs::Metadata) -> Stamp {
    (meta.ino(), meta.len(), meta.ctime(), meta.ctime_nsec())
}
fn invalid() -> io::Error {
    io::Error::other("无效或过大的皮肤目录")
}
fn scan(
    dir: &File,
    prefix: &str,
    index: &mut Index,
    count: &mut usize,
    total: &mut u64,
) -> io::Result<()> {
    if prefix.matches('/').count() > 32 {
        return Err(invalid());
    }
    for item in fs::read_dir(anchored(dir))? {
        let item = item?;
        *count += 1;
        if *count > 2000 {
            return Err(invalid());
        }
        let name = item.file_name().into_string().map_err(|_| invalid())?;
        if name.starts_with('.') {
            continue;
        }
        let key = format!("{prefix}{name}");
        let meta = fs::symlink_metadata(item.path())?;
        if meta.is_dir() {
            scan(
                &open(&item.path(), true)?,
                &format!("{key}/"),
                index,
                count,
                total,
            )?;
        } else {
            if !meta.is_file() || meta.nlink() != 1 || meta.len() > LIMIT - *total {
                return Err(invalid());
            }
            *total += meta.len();
            let extension = name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
            if name == "manifest.json"
                || matches!(
                    extension.as_str(),
                    "html"
                        | "htm"
                        | "js"
                        | "mjs"
                        | "css"
                        | "png"
                        | "jpg"
                        | "jpeg"
                        | "gif"
                        | "svg"
                        | "webp"
                        | "woff"
                        | "woff2"
                        | "ttf"
                        | "otf"
                )
            {
                index.insert(key, stamp(&meta));
            }
        }
    }
    Ok(())
}
impl Watch {
    fn new(path: PathBuf, directory: bool) -> io::Result<Self> {
        let (dir, single) = if directory {
            (path.as_path(), None)
        } else {
            (
                path.parent().ok_or_else(invalid)?,
                Some(
                    path.file_name()
                        .and_then(|s| s.to_str())
                        .ok_or_else(invalid)?
                        .to_owned(),
                ),
            )
        };
        Ok(Self {
            root: Arc::new(open(dir, true)?),
            single,
            last: Index::new(),
        })
    }
    fn bytes(&self, key: &str, expected: Stamp) -> io::Result<Vec<u8>> {
        let mut parent = self.root.clone();
        let mut parts = key.split('/').peekable();
        while let Some(part) = parts.next() {
            if part == "." || part == ".." || part.is_empty() {
                return Err(invalid());
            }
            let file = open(&anchored(&parent).join(part), parts.peek().is_some())?;
            if parts.peek().is_some() {
                parent = Arc::new(file);
                continue;
            }
            let meta = file.metadata()?;
            if !meta.is_file() || meta.nlink() != 1 || stamp(&meta) != expected {
                return Err(invalid());
            }
            let mut bytes = Vec::new();
            file.take(expected.1 + 1).read_to_end(&mut bytes)?;
            if bytes.len() as u64 != expected.1 {
                return Err(invalid());
            }
            return Ok(bytes);
        }
        Err(invalid())
    }
    fn read(&mut self) -> io::Result<Value> {
        let mut index = Index::new();
        if let Some(name) = &self.single {
            let meta = fs::symlink_metadata(anchored(&self.root).join(name))?;
            if !meta.is_file() || meta.len() > 262144 {
                return Err(invalid());
            }
            index.insert(name.clone(), stamp(&meta));
        } else {
            scan(&self.root, "", &mut index, &mut 0, &mut 0)?;
            if !index.contains_key("manifest.json") && !index.contains_key("index.html") {
                return Err(invalid());
            }
        }
        if index == self.last {
            return Ok(Value::Null);
        }
        let result = if let Some(name) = &self.single {
            Value::String(String::from_utf8(self.bytes(name, index[name])?).map_err(|_| invalid())?)
        } else {
            let mut files = serde_json::Map::new();
            for (name, stamp) in &index {
                files.insert(
                    name.clone(),
                    Value::String(STANDARD.encode(self.bytes(name, *stamp)?)),
                );
            }
            Value::Object(files)
        };
        self.last = index;
        Ok(result)
    }
}
pub fn choose(window: &tauri::WebviewWindow, directory: bool) -> Result<(), String> {
    let parent = window.gtk_window().map_err(|e| e.to_string())?;
    let dialog = gtk::FileChooserNative::new(
        Some(if directory {
            "选择可信皮肤目录"
        } else {
            "选择可信 HTML 皮肤"
        }),
        Some(&parent),
        if directory {
            gtk::FileChooserAction::SelectFolder
        } else {
            gtk::FileChooserAction::Open
        },
        Some("打开"),
        Some("取消"),
    );
    if !directory {
        let filter = gtk::FileFilter::new();
        filter.add_pattern("*.html");
        filter.add_pattern("*.htm");
        dialog.add_filter(filter);
    }
    let path = if dialog.run() == gtk::ResponseType::Accept {
        dialog.filename()
    } else {
        None
    };
    *WATCH.lock().unwrap() = path
        .map(|p| Watch::new(p, directory))
        .transpose()
        .map_err(|_| "无法打开皮肤")?;
    Ok(())
}
pub fn activate(on: bool) {
    *ACTIVE.lock().unwrap() = if on {
        WATCH.lock().unwrap().clone()
    } else {
        None
    };
}
pub fn read(active: bool) -> Result<Value, String> {
    let mut guard = if active { ACTIVE.lock() } else { WATCH.lock() }.unwrap();
    let Some(watch) = guard.as_mut() else {
        return Ok(Value::Null);
    };
    watch
        .read()
        .map_err(|_| "无法读取皮肤。请选择普通 HTML 或包含入口的皮肤目录，不支持链接文件。".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn follows_nested_changes_without_following_links() {
        let root = std::env::temp_dir().join(format!(
            "vul-skin-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        fs::create_dir(root.join("css")).unwrap();
        fs::write(root.join("index.html"), "ok").unwrap();
        let mut w = Watch::new(root.clone(), true).unwrap();
        assert!(w.read().unwrap().is_object());
        assert!(w.read().unwrap().is_null());
        fs::write(root.join("css/main.css"), "abc").unwrap();
        assert_eq!(w.read().unwrap()["css/main.css"], "YWJj");
        fs::rename(root.join("css"), root.join("old")).unwrap();
        std::os::unix::fs::symlink(&root, root.join("css")).unwrap();
        assert!(w.read().is_err());
        fs::remove_file(root.join("css")).unwrap();
        assert!(w.read().unwrap()["css/main.css"].is_null());
        fs::remove_dir_all(root).unwrap();
    }
}
