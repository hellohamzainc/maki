use std::{fs::{Metadata, OpenOptions}, io::Read, path::Path};

pub const EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "txt"];
const LIMIT: u64 = 20_000_000;

pub fn check(path: &Path) -> Result<Metadata, String> {
  let ext = path.extension().and_then(|s| s.to_str()).unwrap_or_default().to_ascii_lowercase();
  if !EXTENSIONS.contains(&ext.as_str()) { return Err("Choose a Markdown or plain text file".into()); }
  let meta = std::fs::symlink_metadata(path).map_err(|e| e.to_string())?;
  if !meta.is_file() || meta.len() > LIMIT { return Err("Choose a regular text file under 20 MB".into()); }
  Ok(meta)
}

pub fn read(path: &Path) -> Result<(String, Metadata), String> {
  check(path)?;
  let mut opts = OpenOptions::new();
  opts.read(true);
  #[cfg(target_os = "macos")]
  {
    use std::os::unix::fs::OpenOptionsExt;
    opts.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
  }
  let f = opts.open(path).map_err(|e| e.to_string())?;
  let meta = f.metadata().map_err(|e| e.to_string())?;
  if !meta.is_file() { return Err("Not a regular file".into()); }
  let mut text = String::new();
  f.take(LIMIT + 1).read_to_string(&mut text).map_err(|_| "Expected UTF-8 text")?;
  if text.len() as u64 > LIMIT || text.contains('\0') { return Err("Binary or oversized file".into()); }
  Ok((text, meta))
}

#[cfg(test)]
mod tests {
  use super::*;
  #[test]
  fn only_regular_text_documents() {
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&dir).unwrap();
    let file = dir.join("Notes.MD");
    let example = "# Example\n\n```js\nconsole.log('example')\n```";
    std::fs::write(&file, example).unwrap();
    assert_eq!(read(&file).unwrap().0, example);
    #[cfg(unix)] {
      let link = dir.join("alias.md");
      std::os::unix::fs::symlink(&file, &link).unwrap();
      assert!(read(&link).is_err());
    }
    for name in ["note.md.command", "note.js", "note.html", "note.md.app"] {
      let other = dir.join(name);
      std::fs::write(&other, example).unwrap();
      assert!(read(&other).is_err());
    }
    for bytes in [&b"a\0b"[..], &[0xff, 0xfe]] {
      std::fs::write(&file, bytes).unwrap();
      assert!(read(&file).is_err());
    }
    std::fs::File::create(&file).unwrap().set_len(LIMIT+1).unwrap();
    assert!(read(&file).is_err());
    std::fs::remove_dir_all(dir).unwrap();
  }
}
