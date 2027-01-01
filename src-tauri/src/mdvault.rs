use std::{
  path::{Component, Path, PathBuf},
  sync::Mutex,
  time::UNIX_EPOCH,
};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

pub struct Root {
  dir: Mutex<Option<PathBuf>>,
  store: Mutex<Option<PathBuf>>,
  #[cfg(target_os = "macos")]
  access: Mutex<Option<crate::scope::Access>>,
}

impl Root {
  pub fn new() -> Self {
    Root {
      #[cfg(target_os = "macos")]
      access: Mutex::new(None),
      dir: Mutex::new(None), store: Mutex::new(None) }
  }

  pub fn load(&self, file: PathBuf) {
    *self.store.lock().unwrap() = Some(file.clone());
    #[cfg(target_os = "macos")]
    if let Some((dir, access, stale)) = std::fs::read(&file).ok().and_then(|b| crate::scope::resolve(&b)) {
      if dir.is_dir() {
        if stale { let _ = self.persist(Some(&dir)); }
        *self.access.lock().unwrap() = Some(access);
        *self.dir.lock().unwrap() = Some(dir);
      }
    }
    #[cfg(not(target_os = "macos"))] {
      let saved: Option<PathBuf> = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok());
      *self.dir.lock().unwrap() = saved.filter(|p| p.is_dir());
    }
  }

  fn persist(&self, dir: Option<&Path>) -> Result<(), String> {
    let file = self.store.lock().unwrap().clone().ok_or("Storage unavailable")?;
    let Some(dir) = dir else {
      return match std::fs::remove_file(file) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
      };
    };
    std::fs::create_dir_all(file.parent().ok_or("Bad path")?).map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    return crate::scope::write(&file, &crate::scope::bookmark(dir).ok_or("Could not remember this folder. Choose it again.")?);
    #[cfg(not(target_os = "macos"))]
    write_atomic(&file, &serde_json::to_string(dir).map_err(|e| e.to_string())?)
  }

  fn set(&self, dir: Option<PathBuf>) -> Result<(), String> {
    self.persist(dir.as_deref())?;
    *self.dir.lock().unwrap() = dir;
    #[cfg(target_os = "macos")]
    { *self.access.lock().unwrap() = None; }
    Ok(())
  }

  #[cfg(target_os = "macos")]
  pub fn overlaps_claude(&self) -> bool {
    self.dir.lock().unwrap().as_deref().is_some_and(crate::claude_folder::overlaps)
  }

  fn get(&self) -> Result<PathBuf, String> {
    let dir = self.dir.lock().unwrap().clone().ok_or("no folder chosen")?;
    if dir.is_dir() { Ok(dir) } else { Err("the folder was moved or deleted".into()) }
  }
}

pub(crate) fn rel(rel: &str) -> Result<PathBuf, String> {
  let p = Path::new(rel);
  let ok = !rel.is_empty() && rel.len() < 1024 && !rel.contains(['\\', ':', '\0'])
    && p.components().all(|c| matches!(c, Component::Normal(s) if !s.to_string_lossy().starts_with('.') || s == ".trash"));
  if ok { Ok(p.to_path_buf()) } else { Err("bad path".into()) }
}

fn inside(root: &Path, rel_path: &str) -> Result<PathBuf, String> {
  let full = root.join(rel(rel_path)?);
  let mut at = full.parent();
  while let Some(dir) = at {
    if dir.exists() {
      let real = std::fs::canonicalize(dir).map_err(|e| e.to_string())?;
      return if real.starts_with(std::fs::canonicalize(root).map_err(|e| e.to_string())?) { Ok(full) } else { Err("outside the folder".into()) };
    }
    at = dir.parent();
  }
  Err("outside the folder".into())
}

pub(crate) fn stamp(meta: &std::fs::Metadata) -> (u64, u64) {
  (meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64), meta.len())
}

fn prune(root: &Path, mut dir: Option<&Path>) {
  while let Some(d) = dir {
    if d == root || !d.starts_with(root) || std::fs::remove_dir(d).is_err() {
      break;
    }
    dir = d.parent();
  }
}

#[tauri::command]
pub async fn vault_pick(app: AppHandle) -> Result<Option<String>, String> {
  let Some(picked) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
  let dir = picked.into_path().map_err(|e| e.to_string())?;
  let real = std::fs::canonicalize(dir).map_err(|e| e.to_string())?;
  #[cfg(target_os = "macos")]
  if crate::claude_folder::overlaps(&real) { return Err("Keep the all-notes folder separate from Natino Claude.".into()); }
  app.state::<Root>().set(Some(real.clone()))?;
  Ok(Some(real.to_string_lossy().into()))
}

#[tauri::command]
pub fn vault_root(state: tauri::State<Root>) -> Option<String> {
  state.get().ok().map(|p| p.to_string_lossy().into())
}

#[tauri::command]
pub fn vault_forget(state: tauri::State<Root>) -> Result<(), String> {
  state.set(None)
}

#[tauri::command]
pub async fn vault_scan(app: AppHandle) -> Result<Vec<(String, u64, u64)>, String> {
  let root = app.state::<Root>().get()?;
  let mut out = Vec::new();
  let mut stack = vec![(root.clone(), String::new(), 0)];
  while let Some((dir, prefix, depth)) = stack.pop() {
    for entry in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
      let name = entry.file_name().to_string_lossy().to_string();
      let Ok(kind) = entry.file_type() else { continue };
      if name.starts_with('.') || kind.is_symlink() {
        continue;
      }
      let path = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
      if kind.is_dir() && depth < 32 {
        stack.push((entry.path(), path, depth + 1));
      } else if kind.is_file() && name.to_ascii_lowercase().ends_with(".md") {
        if let Ok(meta) = entry.metadata() {
          let (m, s) = stamp(&meta);
          out.push((path, m, s));
        }
      }
      if out.len() > 50_000 {
        return Err("more than 50,000 files in the folder".into());
      }
    }
  }
  Ok(out)
}

#[tauri::command]
pub fn vault_read(state: tauri::State<Root>, path: String) -> Result<String, String> {
  read_in(&state.get()?, &path)
}

// symlink_metadata, not metadata: `inside` checks only the parents, so a link planted in the folder (a cloned
// repo, a synced drive) pointing at ~/.ssh would otherwise be read through. The scan skips links as well.
fn read_in(root: &Path, path: &str) -> Result<String, String> {
  let full = inside(root, path)?;
  crate::document::read(&full).map(|(text, _)| text)
}

#[tauri::command]
pub fn vault_write(state: tauri::State<Root>, path: String, text: String, expect: Option<(u64, u64)>) -> Result<(u64, u64), String> {
  let root = state.get()?;
  let full = inside(&root, &path)?;
  std::fs::create_dir_all(full.parent().ok_or("bad path")?).map_err(|e| e.to_string())?;
  match (expect, std::fs::metadata(&full)) {
    (None, Ok(_)) => return Err("exists".into()),
    (Some(want), Ok(meta)) if stamp(&meta) != want => return Err("changed".into()),
    (Some(_), Err(_)) => return Err("changed".into()),
    _ => {}
  }
  write_atomic(&full, &text)?;
  Ok(stamp(&std::fs::metadata(&full).map_err(|e| e.to_string())?))
}

#[cfg(target_os = "macos")]
pub fn write_atomic(full: &Path, text: &str) -> Result<(), String> {
  crate::scope::write(full, text.as_bytes())
}

#[cfg(not(target_os = "macos"))]
pub fn write_atomic(full: &Path, text: &str) -> Result<(), String> {
  let tmp = full.with_file_name(format!(".{}.natino-tmp", full.file_name().ok_or("bad path")?.to_string_lossy()));
  std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
  std::fs::rename(&tmp, full).map_err(|e| {
    let _ = std::fs::remove_file(&tmp);
    e.to_string()
  })
}

#[tauri::command]
pub fn vault_move(state: tauri::State<Root>, from: String, to: String) -> Result<(), String> {
  let root = state.get()?;
  let src = inside(&root, &from)?;
  let dst = inside(&root, &to)?;
  std::fs::create_dir_all(dst.parent().ok_or("bad path")?).map_err(|e| e.to_string())?;
  if dst.exists() && !from.eq_ignore_ascii_case(&to) {
    return Err("exists".into());
  }
  std::fs::rename(&src, &dst).map_err(|e| e.to_string())?;
  prune(&root, src.parent());
  Ok(())
}

#[tauri::command]
pub fn vault_remove(state: tauri::State<Root>, path: String) -> Result<(), String> {
  let root = state.get()?;
  let full = inside(&root, &path)?;
  match std::fs::remove_file(&full) {
    Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
    _ => {}
  }
  prune(&root, full.parent());
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn write_atomic_replaces_and_cleans_up() {
    let dir = std::env::temp_dir().join(format!("natino-atomic-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let f = dir.join("note.md");
    std::fs::write(&f, "old text that is longer").unwrap();
    write_atomic(&f, "new").unwrap();
    assert_eq!(std::fs::read_to_string(&f).unwrap(), "new");
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
    std::fs::remove_dir_all(&dir).unwrap();
  }

  #[cfg(unix)]
  #[test]
  fn read_refuses_links_and_paths_out_of_the_folder() {
    let base = std::env::temp_dir().join(format!("natino-link-{}", std::process::id()));
    let root = base.join("vault");
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(base.join("secret.txt"), "secret").unwrap();
    std::fs::write(root.join("sub/note.md"), "hello").unwrap();
    std::os::unix::fs::symlink(base.join("secret.txt"), root.join("link.md")).unwrap();
    std::os::unix::fs::symlink(&base, root.join("up")).unwrap();
    assert_eq!(read_in(&root, "sub/note.md").unwrap(), "hello");
    assert!(read_in(&root, "link.md").is_err());
    assert!(read_in(&root, "up/secret.txt").is_err());
    assert!(read_in(&root, "../secret.txt").is_err());
    assert!(read_in(&root, "sub").is_err());
    std::fs::remove_dir_all(&base).unwrap();
  }
}
