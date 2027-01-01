// One user-picked Mac directory, never a path supplied by a tool.
use std::{
    ffi::CString, fs::{self, File}, io::{Read, Write},
    os::{fd::{AsRawFd, FromRawFd}, unix::fs::MetadataExt},
    path::{Path, PathBuf}, sync::Mutex,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use crate::{mdvault, scope};

use crate::claude_pipe::{self, ROOT, Server};
const LIMIT: u64 = 1_000_000;
const LOST: &str = "Claude folder moved, replaced or unavailable. Restore it and retry.";
const CHANGED: &str = "File changed during sync. Retry to merge.";
const INVALID: &str = "Unexpected file in the Claude folder. Only managed Markdown copies are allowed.";
type Result<T> = std::result::Result<T, String>;

pub fn overlaps(path: &Path) -> bool {
    let p = PathBuf::from(path.to_string_lossy().to_lowercase());
    let root = PathBuf::from(ROOT.to_lowercase());
    p.starts_with(&root) || root.starts_with(&p)
}

fn name(s: &str) -> Result<CString> {
    mdvault::rel(s)?;
    if s.len() > 180 || s.contains("..") || s.starts_with('.') || !s.ends_with(".md")
        || !s.bytes().all(|b| b.is_ascii_alphanumeric() || b" _-.".contains(&b)) {
        return Err(INVALID.into());
    }
    CString::new(s).map_err(|_| INVALID.into())
}

fn identity(f: &File) -> Result<String> {
    let m = f.metadata().map_err(|_| LOST)?;
    Ok(format!("{}:{}", m.dev(), m.ino()))
}

struct Directory {
    path: PathBuf,
    file: File,
    id: String,
    _grant: Option<scope::Access>,
    server: Option<Server>,
}

impl Directory {
    fn open(path: &Path, grant: Option<scope::Access>) -> Result<Self> {
        let file = claude_pipe::directory(path)?;
        Ok(Self { path: path.into(), id: identity(&file)?, file, _grant: grant, server: None })
    }

    fn check(&self) -> Result<()> {
        if Self::open(&self.path, None)?.id != self.id { return Err(LOST.into()); }
        Ok(())
    }

    fn scan(&self) -> Result<Vec<String>> {
        self.check()?;
        let mut files = Vec::new();
        for e in fs::read_dir(&self.path).map_err(|_| LOST)? {
            let e = e.map_err(|_| LOST)?;
            let s = e.file_name().into_string().map_err(|_| INVALID)?;
            if s == ".DS_Store" { continue; }
            if claude_pipe::control(&s) {
                use std::os::unix::fs::FileTypeExt;
                if e.file_type().map_err(|_| INVALID)?.is_fifo() { continue; }
            }
            name(&s)?;
            if !e.file_type().map_err(|_| INVALID)?.is_file() || files.len() >= 2000 { return Err(INVALID.into()); }
            files.push(s);
        }
        self.check()?;
        Ok(files)
    }

    fn read_at(&self, n: &CString) -> Result<Option<String>> {
        // All I/O is relative to the pinned directory. No symlink, pipe or hard link reads.
        let fd = unsafe { libc::openat(self.file.as_raw_fd(), n.as_ptr(),
            libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_NONBLOCK | libc::O_CLOEXEC) };
        if fd < 0 {
            return if std::io::Error::last_os_error().kind() == std::io::ErrorKind::NotFound {
                Ok(None)
            } else { Err(INVALID.into()) };
        }
        let f = unsafe { File::from_raw_fd(fd) };
        let m = f.metadata().map_err(|_| INVALID)?;
        if !m.is_file() || m.nlink() != 1 || m.len() > LIMIT { return Err(INVALID.into()); }
        let mut text = String::new();
        f.take(LIMIT + 1).read_to_string(&mut text).map_err(|_| INVALID)?;
        if text.len() as u64 > LIMIT || text.contains('\0') { return Err(INVALID.into()); }
        Ok(Some(text))
    }

    fn read(&self, path: &str) -> Result<String> {
        self.check()?;
        self.read_at(&name(path)?)?.ok_or_else(|| "A Claude copy is missing. Restore it and retry.".into())
    }

    // Stage a replacement, atomically exchange it, then verify the displaced bytes.
    // Never unlink a newer edit. Leave the recovery file on disk if rollback fails.
    fn change(&self, path: &str, expected: Option<&str>, next: Option<&str>) -> Result<()> {
        self.check()?;
        let n = name(path)?;
        if self.read_at(&n)?.as_deref() != expected { return Err(CHANGED.into()); }
        if next == expected { return Ok(()); }
        let dir = self.file.as_raw_fd();
        let tmp = CString::new(format!(".natino-{}", uuid::Uuid::new_v4())).unwrap();
        let rename = |a: &CString, b: &CString, flags| unsafe {
            libc::renameatx_np(dir, a.as_ptr(), dir, b.as_ptr(), flags) == 0
        };
        let remove = || unsafe { libc::unlinkat(dir, tmp.as_ptr(), 0) == 0 };
        if let Some(text) = next {
            if text.len() as u64 > LIMIT || text.contains('\0') { return Err(INVALID.into()); }
            let fd = unsafe { libc::openat(dir, tmp.as_ptr(), libc::O_CREAT | libc::O_EXCL |
                libc::O_CLOEXEC | libc::O_NOFOLLOW | libc::O_WRONLY, 0o600 as libc::c_int) };
            if fd < 0 { return Err("Could not create Claude copy.".into()); }
            let mut f = unsafe { File::from_raw_fd(fd) };
            let flag = if expected.is_some() { libc::RENAME_SWAP } else { libc::RENAME_EXCL };
            if f.write_all(text.as_bytes()).and_then(|_| f.sync_all()).is_err() || !rename(&tmp, &n, flag) {
                remove();
                return Err(CHANGED.into());
            }
            if expected.is_none() { return Ok(()); }
        } else if !rename(&n, &tmp, libc::RENAME_EXCL) { return Err(CHANGED.into()); }
        if self.read_at(&tmp).ok().flatten().as_deref() != expected {
            if !rename(&tmp, &n, if next.is_some() { libc::RENAME_SWAP } else { libc::RENAME_EXCL }) {
                return Err("Concurrent edit retained in a hidden .natino- recovery file. Stop and recover it.".into());
            }
            if next.is_some() { remove(); }
            return Err(CHANGED.into());
        }
        if !remove() { return Err("Could not clean up a temporary copy.".into()); }
        Ok(())
    }
}

#[derive(Default)]
pub struct Share(Mutex<Option<Directory>>);

fn config(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_local_data_dir().map_err(|_| LOST)?.join("claude.bookmark"))
}

fn open(app: &AppHandle, pick: bool, expected: &str) -> Result<String> {
    let root = Path::new(ROOT);
    let config = config(app)?;
    let grant = if pick {
        let chosen = app.dialog().file().set_title("Choose the empty Natino Claude folder in your home folder")
            .blocking_pick_folder().ok_or("Cancelled")?.into_path().map_err(|_| LOST)?;
        if chosen != root { return Err(format!("Choose only {ROOT}")); }
        None
    } else {
        let bytes = fs::read(&config).map_err(|_| LOST)?;
        let (path, access, _) = scope::resolve(&bytes).ok_or(LOST)?;
        if path != root { return Err(LOST.into()); }
        Some(access)
    };
    let folder = Directory::open(root, grant)?;
    if !expected.is_empty() && folder.id != expected { return Err(LOST.into()); }
    if expected.is_empty() && (!pick || !folder.scan()?.is_empty()) { return Err("Choose an empty Claude folder.".into()); }
    if app.state::<mdvault::Root>().overlaps_claude() { return Err("Choose a separate all-notes folder first.".into()); }
    if pick {
        fs::create_dir_all(config.parent().ok_or(LOST)?).map_err(|_| LOST)?;
        scope::write(&config, &scope::bookmark(root).ok_or("Could not remember folder access.")?)?;
    }
    let id = folder.id.clone();
    *app.state::<Share>().0.lock().unwrap() = Some(folder);
    Ok(id)
}

#[tauri::command]
pub async fn claude_folder(window: tauri::WebviewWindow, app: AppHandle, action: String,
    id: String, path: Option<String>, expected: Option<String>, text: Option<String>) -> Result<serde_json::Value> {
    use serde_json::json;
    if window.label() != "main" { return Err("Main window only".into()); }
    if action == "pick" || action == "resume" { return Ok(json!(open(&app, action == "pick", &id)?)); }
    let state = app.state::<Share>();
    if action == "check" {
        let file = {
            let guard = state.0.lock().unwrap();
            let dir = guard.as_ref().filter(|d| d.id == id && d.server.is_some()).ok_or(LOST)?;
            dir.check()?;
            dir.file.try_clone().map_err(|_| LOST)?
        };
        // Do not hold the folder mutex or block the callback serving this request.
        let reply = tauri::async_runtime::spawn_blocking(move ||
            claude_pipe::ask(&file, json!({"name":"list_notes","args":{}}))
        ).await.map_err(|_| LOST)??;
        return Ok(json!(reply.get("notes").and_then(|v| v.as_array()).ok_or(LOST)?.len()));
    }
    let mut guard = state.0.lock().unwrap();
    if action == "close" || action == "forget" {
        *guard = None;
        if action == "forget" {
            if let Err(e) = fs::remove_file(config(&app)?) {
                if e.kind() != std::io::ErrorKind::NotFound { return Err("Could not forget folder permission.".into()); }
            }
        }
        return Ok(json!(null));
    }
    let dir = guard.as_mut().filter(|d| d.id == id).ok_or(LOST)?;
    match action.as_str() {
        "listen" => {
            dir.check()?;
            if dir.server.is_none() { dir.server = Some(Server::new(&dir.file)?); }
            Ok(json!(null))
        }
        "mute" => { dir.server = None; Ok(json!(null)) }
        "receive" => {
            dir.check()?;
            Ok(json!(dir.server.as_mut().ok_or(LOST)?.receive()?))
        }
        "reply" => {
            dir.check()?;
            let result = serde_json::from_str(&text.ok_or(INVALID)?).map_err(|_| INVALID)?;
            dir.server.as_ref().ok_or(LOST)?.reply(&path.ok_or(INVALID)?, &result)?;
            Ok(json!(null))
        }
        "scan" => Ok(json!(dir.scan()?)),
        "read" => Ok(json!(dir.read(&path.ok_or(INVALID)?)?)),
        "change" => {
            dir.change(&path.ok_or(INVALID)?, expected.as_deref(), text.as_deref())?;
            Ok(json!(null))
        }
        _ => Err(INVALID.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_paths_links_wrong_types_large_and_missing_files() {
        let base = std::env::temp_dir().canonicalize().unwrap().join(uuid::Uuid::new_v4().to_string());
        let root = base.join("share");
        fs::create_dir_all(&root).unwrap();
        let dir = Directory::open(&root, None).unwrap();
        fs::write(base.join("private.md"), "invented private note").unwrap();
        std::os::unix::fs::symlink(base.join("private.md"), root.join("link.md")).unwrap();
        fs::hard_link(base.join("private.md"), root.join("hard.md")).unwrap();
        File::create(root.join("large.md")).unwrap().set_len(LIMIT + 1).unwrap();
        fs::create_dir(root.join("nested.md")).unwrap();
        for p in ["", ".", "..", "../private.md", "/private.md", "a/b.md", "a\\b.md", "a..md", ".hidden.md",
                  "link.md", "hard.md", "nested.md", "large.md", "file.txt", "file.md.js", "file.md\0"] {
            assert!(dir.read(p).is_err(), "{p:?}");
            assert!(dir.change(p, None, Some("reject")).is_err(), "{p:?}");
        }
        assert_eq!(fs::read_to_string(base.join("private.md")).unwrap(), "invented private note");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn catches_wrong_folder_and_racing_edits_and_checks_both_mirror_directions() {
        assert!(overlaps(Path::new(ROOT)));
        assert!(overlaps(Path::new(ROOT).parent().unwrap()));
        assert!(overlaps(&Path::new(ROOT).join("child")));
        assert!(!overlaps(Path::new("/Volumes/Work/Organized/02_Personal/Other")));
        let base = std::env::temp_dir().canonicalize().unwrap().join(uuid::Uuid::new_v4().to_string());
        let root = base.join("share");
        fs::create_dir_all(&root).unwrap();
        let d = Directory::open(&root, None).unwrap();
        d.change("A.md", None, Some("one")).unwrap();
        d.change("A.md", Some("one"), Some("two")).unwrap();
        assert!(d.change("A.md", Some("one"), None).is_err());
        assert_eq!(d.read("A.md").unwrap(), "two");
        d.change("A.md", Some("two"), None).unwrap();
        assert!(d.scan().unwrap().is_empty());
        fs::rename(&root, base.join("moved")).unwrap();
        fs::create_dir(&root).unwrap();
        assert!(d.scan().is_err());
        assert!(d.change("A.md", None, Some("wrong")).is_err());
        fs::remove_dir_all(base).unwrap();
    }
}
