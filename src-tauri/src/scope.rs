// Keep bookmark data in the app container. Only the native side sees it.
use objc2::{rc::Retained, runtime::Bool};
use objc2_foundation::{
  NSData, NSDataWritingOptions, NSURL, NSURLBookmarkCreationOptions as Create,
  NSURLBookmarkResolutionOptions as Resolve,
};
use std::path::{Path, PathBuf};

pub struct Access(Retained<NSURL>);

impl Drop for Access {
  fn drop(&mut self) {
    // Access is constructed only after a successful start, once per scope.
    unsafe { self.0.stopAccessingSecurityScopedResource() };
  }
}

pub fn bookmark(path: &Path) -> Option<Vec<u8>> {
  let url = if path.is_dir() { NSURL::from_directory_path(path) } else { NSURL::from_file_path(path) }?;
  url.bookmarkDataWithOptions_includingResourceValuesForKeys_relativeToURL_error(
    Create::WithSecurityScope, None, None,
  ).ok().map(|data| data.to_vec())
}

pub fn resolve(bytes: &[u8]) -> Option<(PathBuf, Access, bool)> {
  let mut stale = Bool::NO;
  let opts = Resolve::WithSecurityScope | Resolve::WithoutUI | Resolve::WithoutMounting;
  // The BOOL out parameter lives for the duration of the synchronous call.
  let url = unsafe {
    NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
      &NSData::with_bytes(bytes), opts, None, &mut stale,
    )
  }.ok()?;
  let path = url.to_file_path()?;
  if !unsafe { url.startAccessingSecurityScopedResource() } { return None; }
  Some((path, Access(url), stale.as_bool()))
}

// Foundation uses a system-managed replacement location for single-file grants.
pub fn write(path: &Path, bytes: &[u8]) -> Result<(), String> {
  let url = NSURL::from_file_path(path).ok_or("Invalid file location")?;
  NSData::with_bytes(bytes).writeToURL_options_error(&url, NSDataWritingOptions::Atomic)
    .map_err(|e| e.to_string())
}
