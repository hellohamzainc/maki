// Local transport shared with the stand-alone stdio helper. Requests fit in
// one PIPE_BUF write. Replies each have their own unpredictable, short-lived FIFO.
use std::{
    ffi::{CStr, CString}, fs::{File, OpenOptions}, io::{Read, Write, ErrorKind},
    os::{fd::{AsRawFd, FromRawFd}, unix::ffi::OsStrExt, unix::fs::{MetadataExt, FileTypeExt, OpenOptionsExt}},
    path::{Path, PathBuf}, thread::sleep, time::{Duration, Instant},
};
use serde_json::Value;


// The account's own home, asked for while running. $HOME points into the container in the sandboxed app.
pub fn root() -> &'static Path {
    static ROOT: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    ROOT.get_or_init(|| {
        let mut entry: libc::passwd = unsafe { std::mem::zeroed() };
        let mut found = std::ptr::null_mut();
        let mut buf = [0; 4096];
        // With no account entry the path does not exist, and sharing stays off.
        let ok = unsafe { libc::getpwuid_r(libc::geteuid(), &mut entry, buf.as_mut_ptr(), buf.len(), &mut found) } == 0
            && !found.is_null() && !entry.pw_dir.is_null();
        let home = if ok { unsafe { CStr::from_ptr(entry.pw_dir) }.to_bytes() } else { b"/var/empty" };
        Path::new(std::ffi::OsStr::from_bytes(home)).join("Maki Claude")
    })
}
const IN: &str = ".maki.in";
pub const MAX_REPLY: u64 = 6_100_000;
type Result<T> = std::result::Result<T, &'static str>;
const DENY: &str = "Claude folder unavailable. Open and unlock Maki and enable read access.";

pub fn valid_key(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|c| c.is_ascii_hexdigit())
}

pub fn control(s: &str) -> bool {
    s == IN || s.strip_prefix(".maki-").and_then(|s|s.strip_suffix(".reply")).is_some_and(valid_key)
}

pub fn directory(path: &Path) -> Result<File> {
    let f = OpenOptions::new().read(true).custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW_ANY)
        .open(path).map_err(|_| DENY)?;
    if f.metadata().map_err(|_| DENY)?.uid() != unsafe { libc::geteuid() } { return Err(DENY); }
    Ok(f)
}

pub struct Pipe {
    dir: File,
    name: CString,
    file: File,
    owned: bool,
}

impl Pipe {
    fn open(dir: &File, name: &str, create: bool) -> Result<Self> {
        if !control(name) { return Err(DENY); }
        let name = CString::new(name).map_err(|_| DENY)?;
        let fd = dir.as_raw_fd();
        // Resolve lazily so the rest of Maki still launches on pre-13 macOS.
        let mkfifo = unsafe { libc::dlsym(libc::RTLD_DEFAULT, b"mkfifoat\0".as_ptr().cast()) };
        if mkfifo.is_null() { return Err("Claude read access needs macOS 13 or later."); }
        let make: unsafe extern "C" fn(libc::c_int, *const libc::c_char, libc::mode_t) -> libc::c_int =
            unsafe { std::mem::transmute(mkfifo) };
        if create && unsafe { make(fd, name.as_ptr(), 0o600) } != 0 {
            if name.as_bytes() != IN.as_bytes() || std::io::Error::last_os_error().kind() != ErrorKind::AlreadyExists {
                return Err(DENY);
            }
        }
        let mut st: libc::stat = unsafe { std::mem::zeroed() };
        if unsafe { libc::fstatat(fd, name.as_ptr(), &mut st, libc::AT_SYMLINK_NOFOLLOW) } != 0 ||
            st.st_mode & libc::S_IFMT != libc::S_IFIFO || st.st_uid != unsafe { libc::geteuid() } ||
            st.st_mode & 0o777 != 0o600 || st.st_nlink != 1 { return Err(DENY); }
        let flags = if create { libc::O_RDWR } else { libc::O_WRONLY };
        let raw = unsafe { libc::openat(fd, name.as_ptr(), flags | libc::O_NONBLOCK | libc::O_NOFOLLOW | libc::O_CLOEXEC) };
        if raw < 0 { return Err(DENY); }
        let file = unsafe { File::from_raw_fd(raw) };
        let m = file.metadata().map_err(|_| DENY)?;
        if !m.file_type().is_fifo() || m.ino() != st.st_ino || m.dev() != st.st_dev as u64 { return Err(DENY); }
        Ok(Self { dir: dir.try_clone().map_err(|_| DENY)?, name, file, owned: create })
    }
}

impl Drop for Pipe {
    fn drop(&mut self) {
        if !self.owned { return; }
        let Ok(m) = self.file.metadata() else { return; };
        let mut st: libc::stat = unsafe { std::mem::zeroed() };
        unsafe {
            if libc::fstatat(self.dir.as_raw_fd(), self.name.as_ptr(), &mut st, libc::AT_SYMLINK_NOFOLLOW) == 0
                && st.st_ino == m.ino() && st.st_dev as u64 == m.dev() {
                libc::unlinkat(self.dir.as_raw_fd(), self.name.as_ptr(), 0);
            }
        }
    }
}

#[allow(dead_code)]
pub fn ask(dir: &File, request: Value) -> Result<Value> {
    let key = uuid::Uuid::new_v4().simple().to_string();
    let mut input = Pipe::open(dir, IN, false)?;
    let mut reply = Pipe::open(dir, &format!(".maki-{key}.reply"), true)?;
    let line = format!("{}\n", serde_json::json!({"key":key,"request":request}));
    if line.len() > 512 || input.file.write(line.as_bytes()).map_err(|_| DENY)? != line.len() { return Err(DENY); }
    let until = Instant::now() + Duration::from_secs(12);
    let mut buf = Vec::new();
    let mut block = [0; 16384];
    while Instant::now() < until && buf.len() as u64 <= MAX_REPLY {
        match reply.file.read(&mut block) {
            Ok(n) if n > 0 => {
                buf.extend_from_slice(&block[..n]);
                if buf.last() == Some(&b'\n') && buf.len() as u64 <= MAX_REPLY {
                    return serde_json::from_slice(&buf).map_err(|_| DENY);
                }
            }
            Err(e) if e.kind() != ErrorKind::WouldBlock => return Err(DENY),
            _ => sleep(Duration::from_millis(12)),
        }
    }
    Err(DENY)
}

pub struct Server {
    input: Pipe,
    buffer: Vec<u8>,
}

impl Server {
    pub fn new(dir: &File) -> Result<Self> {
        Ok(Self { input: Pipe::open(dir, IN, true)?, buffer: Vec::new() })
    }
    pub fn receive(&mut self) -> Result<Option<Value>> {
        let mut block = [0; 512];
        if !self.buffer.contains(&b'\n') {
            match self.input.file.read(&mut block) {
                Ok(n) => self.buffer.extend_from_slice(&block[..n]),
                Err(e) if e.kind() == ErrorKind::WouldBlock => return Ok(None),
                _ => return Err(DENY),
            }
        }
        let Some(end) = self.buffer.iter().position(|c| *c == b'\n') else {
            if self.buffer.len() >= 512 { self.buffer.clear(); }
            return Ok(None);
        };
        let line: Vec<_> = self.buffer.drain(..=end).collect();
        // Any program of this user can write here. Bad lines are dropped, or one of them would end reading for everyone.
        Ok(serde_json::from_slice::<Value>(&line).ok().filter(|p| valid_key(p["key"].as_str().unwrap_or(""))))
    }

    pub fn reply(&self, key: &str, data: &Value) -> Result<()> {
        if !valid_key(key) { return Err(DENY); }
        let mut target = Pipe::open(&self.input.dir, &format!(".maki-{key}.reply"), false)?;
        let line = format!("{data}\n");
        if line.len() as u64 > MAX_REPLY { return Err(DENY); }
        let until = Instant::now() + Duration::from_secs(4);
        let mut bytes = line.as_bytes();
        while !bytes.is_empty() && Instant::now() < until {
            match target.file.write(bytes) {
                Ok(n) if n > 0 => bytes = &bytes[n..],
                Err(e) if e.kind() == ErrorKind::WouldBlock => sleep(Duration::from_millis(2)),
                _ => return Err(DENY),
            }
        }
        if bytes.is_empty() { Ok(()) } else { Err(DENY) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn root_is_in_this_users_real_home() {
        assert!(root().is_absolute() && root().ends_with("Maki Claude"));
        assert!(root().parent().unwrap().is_dir());
    }

    #[test]
    fn pipe_roundtrip_closes_and_rejects_regular_files_and_links() {
        let path = std::env::temp_dir().canonicalize().unwrap().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir(&path).unwrap();
        let dir = directory(&path).unwrap();
        let mut server = Server::new(&dir).unwrap();
        let other = dir.try_clone().unwrap();
        let peer = std::thread::spawn(move || ask(&other, json!({"name":"list_notes"})));
        let until = Instant::now() + Duration::from_secs(3);
        let packet = loop {
            if let Some(p) = server.receive().unwrap() { break p; }
            assert!(Instant::now() < until);
            sleep(Duration::from_millis(5));
        };
        assert_eq!(packet["request"]["name"], "list_notes");
        let sample = json!({"data":"invented".repeat(30000)});
        server.reply(packet["key"].as_str().unwrap(), &sample).unwrap();
        assert_eq!(peer.join().unwrap().unwrap(), sample);
        let mut raw = Pipe::open(&dir, IN, false).unwrap();
        let good = json!({"key":"a".repeat(32),"request":{"name":"list_notes"}});
        raw.file.write_all(format!("not json\n{{\"key\":\"../x\"}}\n[1]\n{good}\n").as_bytes()).unwrap();
        for _ in 0..3 { assert_eq!(server.receive().unwrap(), None); }
        assert_eq!(server.receive().unwrap(), Some(good));
        drop(raw);
        drop(server);
        assert!(ask(&dir,json!({})).is_err());
        assert_eq!(std::fs::read_dir(&path).unwrap().count(),0);
        std::fs::write(path.join(IN),"unrelated").unwrap();
        assert!(Server::new(&dir).is_err());
        std::fs::remove_file(path.join(IN)).unwrap();
        std::os::unix::fs::symlink("other",path.join(IN)).unwrap();
        assert!(Server::new(&dir).is_err());
        std::fs::remove_dir_all(path).unwrap();
    }
}
