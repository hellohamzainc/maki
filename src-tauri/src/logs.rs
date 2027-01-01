// The log files behind Settings › About › Error log. js/log.js writes cleaned entries here, and Rust adds its own.
use std::{
  fs::{self, OpenOptions}, io::Write, path::{Path, PathBuf}, sync::{Mutex, OnceLock},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const LIMIT: u64 = 1_000_000;
const NAMES: [&str; 2] = ["maki.old.log", "maki.log"];
static DIR: OnceLock<PathBuf> = OnceLock::new();
static LOCK: Mutex<()> = Mutex::new(());

fn append(dir: &Path, text: &str) -> std::io::Result<()> {
  // A failure while another thread holds the lock must still be written, so a poisoned or busy lock is no obstacle.
  let _guard = LOCK.try_lock();
  fs::create_dir_all(dir)?;
  let file = dir.join(NAMES[1]);
  if fs::metadata(&file).is_ok_and(|m| m.len() > LIMIT) { fs::rename(&file, dir.join(NAMES[0]))?; }
  let mut opts = OpenOptions::new();
  opts.create(true).append(true);
  #[cfg(unix)]
  std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
  opts.open(file)?.write_all(text.as_bytes())
}

pub fn write(level: &str, place: &str, message: &str) {
  let Some(dir) = DIR.get() else { return };
  let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
  let _ = append(dir, &format!("{} {level} [{place}] {}\n    version {}\n", stamp(at), clean(message), env!("CARGO_PKG_VERSION")));
}

// Same look as the entries from the page: 2027-01-01T14:07:03Z.
fn stamp(secs: u64) -> String {
  let (days, rest) = ((secs / 86400) as i64 + 719468, secs % 86400);
  let era = days / 146097;
  let doe = days - era * 146097;
  let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  let mp = (5 * doy + 2) / 153;
  let month = if mp < 10 { mp + 3 } else { mp - 9 };
  let year = yoe + era * 400 + i64::from(month <= 2);
  format!("{year:04}-{month:02}-{:02}T{:02}:{:02}:{:02}Z", doy - (153 * mp + 2) / 5 + 1, rest / 3600, rest / 60 % 60, rest % 60)
}

// Rust quotes the text it failed on in backticks or quotes, and that can be a note.
fn clean(s: &str) -> String {
  s.split(['`', '"']).next().unwrap_or_default().chars().take(300).collect::<String>().replace('\n', " ")
}

pub fn start(app: &AppHandle) {
  let Ok(dir) = app.path().app_log_dir() else { return };
  let _ = DIR.set(dir);
  let before = std::panic::take_hook();
  std::panic::set_hook(Box::new(move |p| {
    let what = p.payload().downcast_ref::<&str>().copied().or(p.payload().downcast_ref::<String>().map(String::as_str)).unwrap_or("unknown");
    let at = p.location().map_or(String::new(), |l| format!("{}:{}:{}", l.file().rsplit("/src/").next().unwrap_or_default(), l.line(), l.column()));
    write("CRASH", &at, &format!("{what} · thread {}", std::thread::current().name().unwrap_or("unnamed")));
    before(p);
  }));
}

#[tauri::command]
pub fn log_write(text: String) -> Result<(), String> {
  let dir = DIR.get().ok_or("No log folder")?;
  let end = (0..=text.len().min(200_000)).rev().find(|i| text.is_char_boundary(*i)).unwrap_or(0);
  append(dir, &text[..end]).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn log_read() -> String {
  DIR.get().map(|d| read(d)).unwrap_or_default()
}

fn read(dir: &Path) -> String {
  NAMES.iter().filter_map(|n| fs::read(dir.join(n)).ok()).map(|b| String::from_utf8_lossy(&b).into_owned()).collect()
}

#[tauri::command]
pub fn log_clear() -> Result<(), String> {
  for n in NAMES {
    match fs::remove_file(DIR.get().ok_or("No log folder")?.join(n)) {
      Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
      _ => {}
    }
  }
  Ok(())
}

#[tauri::command]
pub fn log_show(app: AppHandle) -> Result<(), String> {
  let file = DIR.get().ok_or("No log folder")?.join(NAMES[1]);
  if !file.exists() { append(DIR.get().ok_or("No log folder")?, "").map_err(|e| e.to_string())?; }
  app.opener().reveal_item_in_dir(file).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
  use super::*;
  #[test]
  fn stamps_cleans_appends_and_rotates() {
    assert_eq!(stamp(0), "1970-01-01T00:00:00Z");
    assert_eq!(stamp(951_782_400), "2000-02-29T00:00:00Z");
    assert_eq!(stamp(1_798_840_800), "2027-01-01T22:00:00Z");
    assert!(!clean("byte index 5 is not a char boundary; it is inside 'é' of `my private note`").contains("private"));
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    append(&dir, "one\n").unwrap();
    append(&dir, "two\n").unwrap();
    assert_eq!(read(&dir), "one\ntwo\n");
    append(&dir, &"x".repeat(LIMIT as usize)).unwrap();
    append(&dir, "after\n").unwrap();
    assert_eq!(fs::read_to_string(dir.join(NAMES[1])).unwrap(), "after\n");
    assert!(read(&dir).starts_with("one\n"));
    append(&dir, &"x".repeat(LIMIT as usize + 1)).unwrap();
    append(&dir, "last\n").unwrap();
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 2, "never more than two files");
    fs::remove_dir_all(dir).unwrap();
  }
}
