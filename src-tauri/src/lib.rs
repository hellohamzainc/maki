use std::{
  collections::{HashMap, HashSet},
  path::PathBuf,
  sync::Mutex,
};

use tauri::{
  menu::{Menu, MenuBuilder, MenuItemBuilder},
  tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
  webview::{DownloadEvent, NewWindowResponse},
  window::Color,
  AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder, Wry,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;

mod auth;
mod defaults;
mod logs;
mod mdvault;
mod document;
#[cfg(target_os = "macos")]
mod scope;
#[cfg(target_os = "macos")]
mod quit;
#[cfg(target_os = "macos")]
mod claude_pipe;
#[cfg(target_os = "macos")]
mod claude_folder;
#[cfg(not(target_os = "macos"))]
mod claude_folder {
  #[derive(Default)]
  pub struct Share;
  #[tauri::command]
  pub fn claude_folder() -> Result<(), String> { Err("Mac only".into()) }
}

const FRAME_HOSTS: &[&str] = &["accounts.google.com", "apis.google.com", "natino-app.firebaseapp.com"];

// The traffic lights on the 46px title bar: centred on it, the first one over the sidebar's icons (`--lights` in css/app.css clears them).
#[cfg(target_os = "macos")]
const LIGHTS: tauri::LogicalPosition<f64> = tauri::LogicalPosition::new(17.0, 25.0);

struct AuthHosts(Mutex<HashSet<String>>);

struct Launch {
  hidden: bool,
  shown: std::sync::atomic::AtomicBool,
}

fn reveal(app: &AppHandle) {
  let launch = app.state::<Launch>();
  if launch.shown.swap(true, std::sync::atomic::Ordering::SeqCst) || launch.hidden {
    return;
  }
  if let Some(w) = app.get_webview_window("main") {
    let _ = w.show();
    let _ = w.set_focus();
  }
}

#[tauri::command]
fn app_ready(app: AppHandle) {
  reveal(&app);
}

fn is_app(url: &Url) -> bool {
  match url.scheme() {
    "tauri" => url.host_str() == Some("localhost"),
    "about" => url.as_str() == "about:blank",
    "http" | "https" => match url.host_str() {
      Some("tauri.localhost") => true,
      Some("localhost" | "127.0.0.1") => cfg!(debug_assertions),
      _ => false,
    },
    _ => false,
  }
}

fn is_frame_host(app: &AppHandle, url: &Url) -> bool {
  url.scheme() == "https"
    && url.host_str().is_some_and(|h| FRAME_HOSTS.contains(&h) || app.state::<AuthHosts>().0.lock().unwrap().contains(h))
}

pub(crate) fn valid_auth_host(h: &str) -> bool {
  let name = h.strip_suffix(".firebaseapp.com").or_else(|| h.strip_suffix(".web.app"));
  name.is_some_and(|n| !n.is_empty() && n.len() <= 63 && n.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'))
}

#[tauri::command]
fn set_auth_host(state: tauri::State<AuthHosts>, host: String) -> Result<(), String> {
  if !valid_auth_host(&host) {
    return Err("authDomain must be a firebaseapp.com or web.app domain".into());
  }
  state.0.lock().unwrap().insert(host);
  Ok(())
}

fn is_external(url: &Url) -> bool {
  matches!(url.scheme(), "http" | "https" | "mailto")
}

fn confirm_external(app: &AppHandle, url: &Url) {
  if !is_external(url) { return; }
  let target = url.to_string();
  let opener = app.clone();
  #[cfg(target_os = "macos")]
  app.dialog().message(format!("Open this link outside Maki?\n\n{target}"))
    .title("External link")
    .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancelCustom("Open".into(), "Cancel".into()))
    .show(move |yes| {
      if yes { let _ = opener.opener().open_url(target, None::<&str>); }
    });
  #[cfg(not(target_os = "macos"))]
  let _ = opener.opener().open_url(target, None::<&str>);
}

use document::EXTENSIONS as TEXT_EXT;

struct Opened(Mutex<Vec<serde_json::Value>>);

#[derive(Default)]
struct Allowed {
  paths: Mutex<HashSet<PathBuf>>,
  #[cfg(target_os = "macos")]
  bookmarks: Mutex<HashMap<PathBuf, Vec<u8>>>,
  store: Mutex<Option<PathBuf>>,
}

impl Allowed {
  fn persist(&self) {
    if let Some(file) = &*self.store.lock().unwrap() {
      #[cfg(target_os = "macos")]
      let list = self.bookmarks.lock().unwrap().clone();
      #[cfg(not(target_os = "macos"))]
      let list: Vec<_> = self.paths.lock().unwrap().iter().cloned().collect();
      let _ = std::fs::create_dir_all(file.parent().unwrap_or(file));
      if let Ok(json) = serde_json::to_string(&list) {
        if let Err(e) = mdvault::write_atomic(file, &json) { logs::write("ERROR", "opened files", &e); }
      }
    }
  }
}

fn read_files(app: &AppHandle, paths: impl IntoIterator<Item = PathBuf>) -> Vec<serde_json::Value> {
  let mut opened = Vec::new();
  let files: Vec<_> = paths.into_iter().filter_map(|p| {
    let (text, meta) = match document::read(&p) {
      Ok(open) => open,
      Err(_) => return Some(serde_json::json!({"rejected": true})),
    };
    let real = std::fs::canonicalize(&p).ok()?;
    document::check(&real).ok()?;
    let file = serde_json::json!({ "name": p.file_name()?.to_string_lossy(), "path": real.to_string_lossy(), "text": text, "stamp": mdvault::stamp(&meta) });
    opened.push(real);
    Some(file)
  }).collect();
  if !opened.is_empty() {
    let allowed = app.state::<Allowed>();
    #[cfg(target_os = "macos")]
    for p in &opened {
      if let Some(data) = scope::bookmark(p) {
        allowed.bookmarks.lock().unwrap().insert(p.clone(), data);
      }
    }
    allowed.paths.lock().unwrap().extend(opened);
    allowed.persist();
  }
  files
}

fn deliver(app: &AppHandle, files: Vec<serde_json::Value>) {
  if files.is_empty() {
    return;
  }
  app.state::<Opened>().0.lock().unwrap().extend(files);
  let _ = app.emit("maki-opened", ());
  show_main(app);
}

#[cfg(any(test, not(target_os = "macos")))]
fn file_args(args: &[String]) -> Vec<PathBuf> {
  args.iter().skip(1).filter(|a| !a.starts_with("--")).map(PathBuf::from).collect()
}

#[tauri::command]
fn take_opened(state: tauri::State<Opened>) -> Vec<serde_json::Value> {
  std::mem::take(&mut *state.0.lock().unwrap())
}

#[tauri::command]
async fn pick_files(app: AppHandle) -> Vec<serde_json::Value> {
  let picked = app.dialog().file().add_filter("Text and Markdown", TEXT_EXT).blocking_pick_files().unwrap_or_default();
  read_files(&app, picked.into_iter().filter_map(|f| f.into_path().ok()))
}

#[tauri::command]
async fn export_document(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<bool, String> {
  let name = request.headers().get("x-maki-name").and_then(|v| v.to_str().ok()).ok_or("Missing export name")?;
  let ext = std::path::Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("");
  if name.contains(['/', '\\', ':']) || !["md", "txt", "json", "zip"].contains(&ext) {
    return Err("Unsupported export".into());
  }
  let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("Expected document bytes".into()) };
  let Some(picked) = app.dialog().file().set_file_name(name).add_filter("Document", &[ext]).blocking_save_file() else { return Ok(false) };
  let path = picked.into_path().map_err(|e| e.to_string())?;
  if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case(ext)) { return Err("Keep the original file extension".into()); }
  #[cfg(target_os = "macos")]
  scope::write(&path, bytes)?;
  #[cfg(not(target_os = "macos"))]
  return Err("Use the system download dialog".into());
  Ok(true)
}

#[tauri::command]
fn forget_file(state: tauri::State<Allowed>, path: String) {
  #[cfg(target_os = "macos")]
  let removed = {
    let p = PathBuf::from(path);
    let active = state.paths.lock().unwrap().remove(&p);
    state.bookmarks.lock().unwrap().remove(&p).is_some() || active
  };
  #[cfg(not(target_os = "macos"))]
  let removed = match std::fs::canonicalize(&path) {
    Ok(real) => state.paths.lock().unwrap().remove(&real),
    Err(_) => state.paths.lock().unwrap().remove(&PathBuf::from(&path)),
  };
  if removed {
    state.persist();
  }
}

#[tauri::command]
fn save_file(state: tauri::State<Allowed>, path: String, text: String, expect: Option<(u64, u64)>) -> Result<(u64, u64), String> {
  let real = PathBuf::from(&path);
  let reopen = "Open this file again in Maki to grant access.";
  let active = state.paths.lock().unwrap().contains(&real);
  #[cfg(target_os = "macos")]
  let _access = if active { None } else {
    let data = state.bookmarks.lock().unwrap().get(&real).cloned().ok_or(reopen)?;
    let (resolved, access, _) = scope::resolve(&data).ok_or(reopen)?;
    if resolved != real { return Err(reopen.into()); }
    Some(access)
  };
  #[cfg(not(target_os = "macos"))]
  if !active { return Err(reopen.into()); }
  document::check(&real)?;
  if std::fs::canonicalize(&real).map_err(|_| reopen)? != real { return Err(reopen.into()); }
  let now = || std::fs::metadata(&real).map(|m| mdvault::stamp(&m)).map_err(|e| e.to_string());
  if expect.is_some() && expect != Some(now()?) {
    return Err("changed".into());
  }
  mdvault::write_atomic(&real, &text)?;
  #[cfg(target_os = "macos")]
  if let Some(data) = scope::bookmark(&real) {
    state.bookmarks.lock().unwrap().insert(real.clone(), data);
    state.persist();
  }
  now()
}

fn tray_menu(app: &AppHandle, recent: &[(String, String)]) -> tauri::Result<Menu<Wry>> {
  let mut menu = MenuBuilder::new(app)
    .item(&MenuItemBuilder::with_id("open", "Open Maki").build(app)?)
    .item(&MenuItemBuilder::with_id("new", "New note").build(app)?)
    .item(&MenuItemBuilder::with_id("quick", "Quick note").build(app)?);
  if !recent.is_empty() {
    menu = menu.separator().item(&MenuItemBuilder::with_id("recent", "Recent").enabled(false).build(app)?);
    for (id, title) in recent.iter().take(8) {
      let mut t: String = title.chars().take(40).collect();
      if title.chars().count() > 40 {
        t.push('…');
      }
      menu = menu.item(&MenuItemBuilder::with_id(format!("note:{id}"), t.replace('&', "&&")).build(app)?);
    }
  }
  menu.separator().item(&MenuItemBuilder::with_id("quit", "Quit Maki").build(app)?).build()
}

#[tauri::command]
fn set_tray_recent(app: AppHandle, notes: Vec<(String, String)>) -> Result<(), String> {
  let menu = tray_menu(&app, &notes).map_err(|e| e.to_string())?;
  if let Some(tray) = app.tray_by_id("maki") {
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
  }
  Ok(())
}

#[tauri::command]
async fn open_note_window(app: AppHandle, id: String) -> Result<(), String> {
  if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
    return Err("Not a note id".into());
  }
  let label = format!("note-{id}");
  if let Some(w) = app.get_webview_window(&label) {
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
    return Ok(());
  }
  let nav = app.clone();
  let popup = app.clone();
  let win = WebviewWindowBuilder::new(&app, label, WebviewUrl::App("index.html".into()))
    .title("Maki")
    .inner_size(760.0, 860.0)
    .min_inner_size(420.0, 360.0)
    .disable_drag_drop_handler()
    .background_color(Color(0xF4, 0xF4, 0xF5, 0xFF))
    .on_navigation(move |url| {
      if is_app(url) || is_frame_host(&nav, url) {
        return true;
      }
      confirm_external(&nav, url);
      false
    })
    .on_new_window(move |url, _| {
      confirm_external(&popup, &url);
      NewWindowResponse::Deny
    });
  #[cfg(target_os = "macos")]
  let win = win.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(LIGHTS);
  #[cfg(not(target_os = "macos"))]
  let win = win.decorations(false);
  win.build().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
fn plain_ice(w: &tauri::WebviewWindow) {
  let _ = w.with_webview(|wv| unsafe {
    use objc2::{msg_send, runtime::{AnyObject, Bool}, sel};
    let view = wv.inner() as *mut AnyObject;
    let conf: *mut AnyObject = msg_send![view, configuration];
    let prefs: *mut AnyObject = msg_send![conf, preferences];
    let known: Bool = msg_send![prefs, respondsToSelector: sel!(_setICECandidateFilteringEnabled:)];
    if known.as_bool() {
      let _: () = msg_send![prefs, _setICECandidateFilteringEnabled: Bool::NO];
    }
  });
}

fn show_main(app: &AppHandle) {
  if let Some(w) = app.get_webview_window("main") {
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
  }
}

fn toggle_quick(app: &AppHandle) {
  if let Some(w) = app.get_webview_window("quick") {
    if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) {
      let _ = w.hide();
    } else {
      let _ = w.center();
      let _ = w.show();
      let _ = w.set_focus();
    }
    return;
  }
  let _ = WebviewWindowBuilder::new(app, "quick", WebviewUrl::App("quick.html".into()))
    .title("Quick note")
    .inner_size(560.0, 300.0)
    .min_inner_size(360.0, 180.0)
    .center()
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .background_color(Color(0xFF, 0xFF, 0xFF, 0xFF))
    .build();
}

fn quit(app: &AppHandle) {
  let _ = app.emit("maki-quit", ());
  let handle = app.clone();
  std::thread::spawn(move || {
    std::thread::sleep(std::time::Duration::from_secs(4));
    handle.exit(0);
  });
}

#[tauri::command]
fn auth_start(app: AppHandle, config: serde_json::Value) -> Result<String, String> {
  let url = auth::start(app.clone(), config)?;
  app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())?;
  Ok(url)
}

#[tauri::command]
fn auth_cancel() {
  auth::cancel();
}

#[tauri::command]
fn set_quick_shortcut(app: AppHandle, accelerator: Option<String>) -> Result<(), String> {
  let gs = app.global_shortcut();
  gs.unregister_all().map_err(|e| e.to_string())?;
  let Some(chord) = accelerator.filter(|c| !c.is_empty()) else { return Ok(()) };
  gs.on_shortcut(chord.as_str(), |app, _, event| {
    if event.state() == ShortcutState::Pressed {
      toggle_quick(app);
    }
  })
  .map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
  app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default()
    .manage(Opened(Mutex::new(Vec::new())))
    .manage(Allowed::default())
    .manage(mdvault::Root::new())
    .manage(claude_folder::Share::default())
    .manage(AuthHosts(Mutex::new(HashSet::new())))
    .manage(Launch { hidden: std::env::args().any(|a| a == "--hidden"), shown: std::sync::atomic::AtomicBool::new(false) });
  // Finder delivers grants through RunEvent::Opened. No shared /tmp socket on Mac.
  #[cfg(not(target_os = "macos"))]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _| {
    deliver(app, read_files(app, file_args(&argv)));
    show_main(app);
  }));
  builder
    .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(tauri_plugin_window_state::StateFlags::all() - tauri_plugin_window_state::StateFlags::VISIBLE).with_denylist(&["quick"]).build())
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_global_shortcut::Builder::new().build())
    .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
    .invoke_handler(tauri::generate_handler![claude_folder::claude_folder, auth_start, auth_cancel, set_quick_shortcut, quit_app, app_ready, set_tray_recent, open_note_window, take_opened, pick_files, save_file, export_document, forget_file, set_auth_host, defaults::default_apps, defaults::set_default_apps, mdvault::vault_pick, mdvault::vault_root, mdvault::vault_forget, mdvault::vault_scan, mdvault::vault_read, mdvault::vault_write, mdvault::vault_move, mdvault::vault_remove, logs::log_write, logs::log_read, logs::log_clear, logs::log_show])
    .setup(|app| {
      logs::start(app.handle());
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      #[cfg(target_os = "macos")]
      quit::install(app.handle());

      let nav = app.handle().clone();
      let popup = app.handle().clone();
      let saved = app.handle().clone();
      let pending: Mutex<HashMap<String, PathBuf>> = Mutex::new(HashMap::new());
      if let Ok(dir) = app.path().app_local_data_dir() {
        let _ = std::fs::remove_dir_all(dir.join("EBWebView").join("Default").join("Service Worker"));
        let file = dir.join("opened-files.json");
        let allowed = app.state::<Allowed>();
        #[cfg(target_os = "macos")]
        if let Ok(bytes) = std::fs::read(&file) {
          *allowed.bookmarks.lock().unwrap() = serde_json::from_slice(&bytes).unwrap_or_default();
        }
        #[cfg(not(target_os = "macos"))] {
          let saved: Vec<PathBuf> = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
          allowed.paths.lock().unwrap().extend(saved.into_iter().filter(|p| document::check(p).is_ok()));
        }
        *allowed.store.lock().unwrap() = Some(file);
        app.state::<mdvault::Root>().load(dir.join("md-vault.json"));
      }
      #[cfg(not(target_os = "macos"))] {
        let files = read_files(app.handle(), file_args(&std::env::args().collect::<Vec<_>>()));
        app.state::<Opened>().0.lock().unwrap().extend(files);
      }

      let win = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Maki")
        .inner_size(1280.0, 820.0)
        .min_inner_size(720.0, 480.0)
        .center()
        .visible(false)
        .disable_drag_drop_handler()
        .background_color(Color(0xF4, 0xF4, 0xF5, 0xFF))
        .on_navigation(move |url| {
          if is_app(url) || is_frame_host(&nav, url) {
            return true;
          }
          confirm_external(&nav, url);
          false
        })
        .on_new_window(move |url, _| {
          confirm_external(&popup, &url);
          NewWindowResponse::Deny
        })
        .on_download(move |_, event| {
          match event {
            DownloadEvent::Requested { url, destination } => {
              pending.lock().unwrap().insert(url.to_string(), destination.clone());
            }
            DownloadEvent::Finished { url, success, .. } => {
              let path = pending.lock().unwrap().remove(url.as_str());
              if let (true, Some(path)) = (success, path) {
                let _ = saved.opener().reveal_item_in_dir(path);
              }
            }
            _ => {}
          }
          true
        });
      #[cfg(target_os = "macos")]
      let win = win.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(LIGHTS);
      #[cfg(not(target_os = "macos"))]
      let win = win.decorations(false);
      let main = win.build()?;
      #[cfg(target_os = "macos")]
      plain_ice(&main);
      #[cfg(not(target_os = "macos"))]
      let _ = main;
      let late = app.handle().clone();
      std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        reveal(&late);
      });

      TrayIconBuilder::with_id("maki")
        .icon(app.default_window_icon().ok_or("No window icon")?.clone())
        .tooltip("Maki")
        .menu(&tray_menu(app.handle(), &[])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
          "open" => show_main(app),
          "new" => {
            show_main(app);
            let _ = app.emit("maki-new", ());
          }
          "quick" => toggle_quick(app),
          "quit" => quit(app),
          id if id.starts_with("note:") => {
            show_main(app);
            let _ = app.emit("maki-open-note", id[5..].to_string());
          }
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
            show_main(tray.app_handle());
          }
        })
        .build(app)?;
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while running tauri application")
    .run(|_app, _event| {
      #[cfg(target_os = "macos")]
      match _event {
        tauri::RunEvent::Opened { urls } => {
          let files = read_files(_app, urls.into_iter().filter_map(|u| u.to_file_path().ok()));
          deliver(_app, files);
        }
        tauri::RunEvent::Reopen { .. } => show_main(_app),
        _ => {}
      }
    });
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn auth_host_accepts_only_firebase_hosts() {
    for ok in ["natino-app.firebaseapp.com", "my-app.web.app", "a1.web.app"] {
      assert!(valid_auth_host(ok), "{ok}");
    }
    for bad in [
      "", "evil.com", "firebaseapp.com", ".firebaseapp.com", "web.app", "a.firebaseapp.com.evil.com",
      "a.b.web.app", "A.web.app", "a b.web.app", "a;script-src *.web.app", "a'.web.app",
      "a\n.web.app", "*.web.app", "a.web.app:443", "https://a.web.app", "a.web.app/",
      &format!("{}.web.app", "x".repeat(64)),
    ] {
      assert!(!valid_auth_host(bad), "{bad:?}");
    }
  }

  #[test]
  fn only_the_app_itself_loads_in_the_main_window() {
    let yes = |u: &str| assert!(is_app(&Url::parse(u).unwrap()), "{u}");
    let no = |u: &str| assert!(!is_app(&Url::parse(u).unwrap()), "{u}");
    yes("tauri://localhost/index.html");
    yes("http://tauri.localhost/");
    yes("about:blank");
    assert_eq!(is_app(&Url::parse("http://localhost:5173/").unwrap()), cfg!(debug_assertions));
    for u in [
      "https://evil.example/", "https://tauri.localhost.evil.example/", "https://natino-app.web.app/",
      "file:///etc/passwd", "javascript:alert(1)", "data:text/html,<script>alert(1)</script>",
      "tauri://other/index.html", "blob:https://example.org/id", "about:other", "http://127.0.0.2/", "ftp://tauri.localhost/",
    ] {
      no(u);
    }
  }

  #[test]
  fn external_links_are_http_or_mail_only() {
    for u in ["https://a.example/", "http://a.example/", "mailto:a@b.example"] {
      assert!(is_external(&Url::parse(u).unwrap()), "{u}");
    }
    for u in ["file:///etc/passwd", "javascript:alert(1)", "smb://host/share", "ms-settings:", "vscode://x"] {
      assert!(!is_external(&Url::parse(u).unwrap()), "{u}");
    }
  }

  #[test]
  fn file_args_skip_the_binary_and_flags() {
    let args: Vec<String> = ["maki", "--hidden", "/tmp/a.md", "--x=1", "b.txt"].iter().map(|s| s.to_string()).collect();
    assert_eq!(file_args(&args), vec![PathBuf::from("/tmp/a.md"), PathBuf::from("b.txt")]);
  }

  #[test]
  fn vault_paths_stay_inside_the_folder() {
    for ok in ["a.md", "Notes/b c.md", ".trash/x.md"] {
      assert!(mdvault::rel(ok).is_ok(), "{ok}");
    }
    for bad in ["", "../a.md", "a/../../b.md", "/etc/x.md", "C:/x.md", r"a\b.md", ".git/config", "a/.obsidian/x.md", "./a.md"] {
      assert!(mdvault::rel(bad).is_err(), "{bad}");
    }
  }
}
