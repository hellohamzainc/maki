
use serde_json::Value;
use tauri::AppHandle;
#[cfg(target_os = "windows")]
use tauri::Manager;

#[cfg(target_os = "macos")]
mod mac {
  use core_foundation::{
    base::TCFType,
    string::{CFString, CFStringRef},
    url::{CFURL, CFURLRef},
  };
  use std::{path::PathBuf, ptr::null_mut};

  const ROLES_ALL: u32 = 0xFFFF_FFFF;
  pub const TYPES: &[(&str, &str)] = &[("md", "net.daringfireball.markdown"), ("txt", "public.plain-text")];

  #[link(name = "CoreServices", kind = "framework")]
  extern "C" {
    fn LSSetDefaultRoleHandlerForContentType(content_type: CFStringRef, role: u32, bundle_id: CFStringRef) -> i32;
    fn LSCopyDefaultRoleHandlerForContentType(content_type: CFStringRef, role: u32) -> CFStringRef;
    fn LSCopyDefaultApplicationURLForContentType(content_type: CFStringRef, role: u32, err: *mut *mut std::ffi::c_void) -> CFURLRef;
    fn LSRegisterURL(app: CFURLRef, update: u8) -> i32;
  }

  pub fn handler(uti: &str) -> (Option<String>, Option<String>) {
    let uti = CFString::new(uti);
    unsafe {
      let id = LSCopyDefaultRoleHandlerForContentType(uti.as_concrete_TypeRef(), ROLES_ALL);
      let id = (!id.is_null()).then(|| CFString::wrap_under_create_rule(id).to_string());
      let url = LSCopyDefaultApplicationURLForContentType(uti.as_concrete_TypeRef(), ROLES_ALL, null_mut());
      let name = (!url.is_null())
        .then(|| CFURL::wrap_under_create_rule(url).to_path())
        .flatten()
        .and_then(|p| p.file_stem().map(|s| s.to_string_lossy().into_owned()));
      (id, name)
    }
  }

  pub fn bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let app = exe.parent()?.parent()?.parent()?;
    (app.extension()? == "app").then(|| app.to_path_buf())
  }

  pub fn register(app: &std::path::Path) -> i32 {
    match CFURL::from_path(app, true) {
      Some(url) => unsafe { LSRegisterURL(url.as_concrete_TypeRef(), 1) },
      None => -1,
    }
  }

  pub fn set(uti: &str, bundle_id: &str) -> i32 {
    let (uti, id) = (CFString::new(uti), CFString::new(bundle_id));
    unsafe { LSSetDefaultRoleHandlerForContentType(uti.as_concrete_TypeRef(), ROLES_ALL, id.as_concrete_TypeRef()) }
  }
}

#[tauri::command]
pub fn default_apps(app: AppHandle) -> Vec<Value> {
  #[cfg(target_os = "macos")]
  {
    let me = &app.config().identifier;
    mac::TYPES.iter().map(|(ext, uti)| {
      let (id, name) = mac::handler(uti);
      serde_json::json!({ "ext": ext, "app": name, "ours": id.is_some_and(|i| i.eq_ignore_ascii_case(me)) })
    }).collect()
  }
  #[cfg(not(target_os = "macos"))]
  {
    let _ = app;
    Vec::new()
  }
}

#[tauri::command]
pub fn set_default_apps(app: AppHandle) -> Result<(), String> {
  #[cfg(target_os = "macos")]
  {
    let me = &app.config().identifier;
    let bundle = mac::bundle().ok_or("only the built Natino.app can be a default app, not the dev build")?;
    let status = mac::register(&bundle);
    if status != 0 {
      return Err(format!("macOS would not register Natino.app (error {status})"));
    }
    for (ext, uti) in mac::TYPES {
      let status = mac::set(uti, me);
      if status != 0 {
        return Err(format!("macOS refused for .{ext} (error {status})"));
      }
    }
    Ok(())
  }
  #[cfg(target_os = "windows")]
  {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("defaults");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let files: Vec<_> = ["md", "txt"].iter().map(|ext| dir.join(format!("Natino.{ext}"))).collect();
    for f in &files {
      std::fs::write(f, "").map_err(|e| e.to_string())?;
    }
    std::thread::spawn(move || {
      for f in files {
        let _ = std::process::Command::new("rundll32.exe").arg("shell32.dll,OpenAs_RunDLL").arg(f).status();
      }
    });
    Ok(())
  }
  #[cfg(not(any(target_os = "macos", target_os = "windows")))]
  {
    let _ = app;
    Err("not supported on this system".into())
  }
}

