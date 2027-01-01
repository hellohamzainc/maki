// Cmd+Q, the app menu and the Dock all send `terminate:`, which ends the process
// before the page can save or the Claude folder can remove its readable copies.
// tao has no applicationShouldTerminate:, so add one to its delegate class.
use objc2::{
  class, ffi, msg_send,
  runtime::{AnyClass, AnyObject, Imp, Sel},
  sel,
};
use std::sync::{atomic::{AtomicBool, Ordering}, OnceLock};
use tauri::AppHandle;

const CANCEL: usize = 0;
const NOW: usize = 1;
static APP: OnceLock<AppHandle> = OnceLock::new();
static QUITTING: AtomicBool = AtomicBool::new(false);

const fn code(s: &[u8; 4]) -> u32 { u32::from_be_bytes(*s) }

// Log out, restart and shut down carry a reason. Cancelling those would stop the Mac.
fn session_ends(reason: u32) -> bool {
  [b"logo", b"rlgo", b"rrst", b"rsdn", b"shut", b"rest"].iter().any(|s| code(s) == reason)
}

unsafe fn reason() -> u32 {
  let manager: *mut AnyObject = msg_send![class!(NSAppleEventManager), sharedAppleEventManager];
  let event: *mut AnyObject = msg_send![manager, currentAppleEvent];
  if event.is_null() { return 0; }
  let why: *mut AnyObject = msg_send![event, attributeDescriptorForKeyword: code(b"why?")];
  if why.is_null() { return 0; }
  msg_send![why, enumCodeValue]
}

unsafe extern "C-unwind" fn should_terminate(_: *mut AnyObject, _: Sel, _: *mut AnyObject) -> usize {
  let Some(app) = APP.get() else { return NOW };
  if session_ends(reason()) { return NOW; }
  // The page saves, cleans up and calls quit_app. quit() exits anyway after 4s.
  if !QUITTING.swap(true, Ordering::SeqCst) { crate::quit(app); }
  CANCEL
}

pub fn install(app: &AppHandle) {
  let _ = APP.set(app.clone());
  unsafe {
    let ns: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
    let delegate: *mut AnyObject = msg_send![ns, delegate];
    if delegate.is_null() { return; }
    let class = (*delegate).class() as *const AnyClass as *mut AnyClass;
    let imp: Imp = std::mem::transmute(should_terminate as unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> usize);
    // Adds only: if tao ever gains its own handler, this leaves it alone.
    ffi::class_addMethod(class, sel!(applicationShouldTerminate:), imp, c"Q@:@".as_ptr());
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn only_the_end_of_the_session_skips_cleanup() {
    for s in [b"logo", b"rlgo", b"rrst", b"rsdn"] { assert!(session_ends(code(s))); }
    for r in [0, code(b"quia"), code(b"why?")] { assert!(!session_ends(r)); }
  }
}
