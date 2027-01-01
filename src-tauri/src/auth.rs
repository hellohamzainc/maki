use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tiny_http::{Header, Method, Response, Server, StatusCode};

static RUN: AtomicU64 = AtomicU64::new(0);

const HTML: &str = r#"<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in to Natino</title><style>body{margin:0;background:#ECEAE4;color:#1C1B18;font:15px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:100vh}main{max-width:400px;padding:36px;background:#FBFAF7;border-radius:16px;box-shadow:0 10px 40px -12px rgba(0,0,0,.25)}h1{font-size:22px;margin:0 0 8px}p{color:#5B5851}button{background:#E0482B;color:#fff;border:0;border-radius:9px;padding:11px 18px;font:inherit;font-weight:600;cursor:pointer}button:disabled{opacity:.5}</style></head><body><main><h1>Sign in to Natino</h1><p>Connect your Google account so your notes sync across devices. You can open this link in any browser on this computer.</p><button id="go">Continue with Google</button><p id="status"></p></main><script type="importmap">{"integrity":{"https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js":"sha384-cB901C0jnWultb8ZAaei2mehR8EQfJQfMBokc5Z5dc56nSWK3DgeQCJsIkE7DJg8","https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js":"sha384-nAwz6HvSTJ343VaB9sqZFItIinAPkFyiRV2sk7FSMgfcNPSltnISTMD7RQz8yEBf","https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js":"sha384-D9sv3kF5iLMmc0vLazG8S4gM2bVmmBw+lb+7Cn0pIpfdMOpWTVrLBLrweEmES+YZ"}}</script><script type="module" src="./auth.js"></script></body></html>"#;

const SCRIPT: &str = r#"import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, setPersistence, inMemoryPersistence, signInWithPopup, GoogleAuthProvider } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
const auth = getAuth(initializeApp(__CONFIG__));
await setPersistence(auth, inMemoryPersistence);
const go = document.getElementById('go'), status = document.getElementById('status');
const send = body => fetch('./complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
go.onclick = async () => {
  go.disabled = true;
  status.textContent = 'Waiting for Google…';
  try {
    const cred = GoogleAuthProvider.credentialFromResult(await signInWithPopup(auth, new GoogleAuthProvider()));
    if (!cred?.idToken) throw new Error('Google did not return a sign-in credential.');
    if (!(await send({ idToken: cred.idToken })).ok) throw new Error('Natino did not receive the sign-in. Start again from the app.');
    status.textContent = 'Signed in. Go back to Natino — you can close this tab.';
    go.hidden = true;
  } catch (e) {
    const msg = e.code === 'auth/unauthorized-domain' ? 'Add localhost under Firebase → Authentication → Settings → Authorized domains, then try again.' : e.message;
    status.textContent = msg;
    go.disabled = false;
    if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/popup-blocked'].includes(e.code)) send({ error: msg }).catch(() => {});
  }
};
"#;

pub fn start(app: AppHandle, config: Value) -> Result<String, String> {
  let server = Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
  let port = server.server_addr().to_ip().ok_or("No callback address")?.port();
  let origin = format!("http://localhost:{port}");
  let prefix = format!("/{}/", uuid::Uuid::new_v4().simple());
  let url = format!("{origin}{prefix}");
  let domain = config["authDomain"].as_str().unwrap_or("").to_string();
  if !crate::valid_auth_host(&domain) {
    return Err("authDomain must be a firebaseapp.com or web.app domain".into());
  }
  let script = SCRIPT.replace("__CONFIG__", &config.to_string());
  let run = RUN.fetch_add(1, Ordering::SeqCst) + 1;
  std::thread::spawn(move || {
    let result = serve(server, port, &prefix, &origin, &script, &domain, run);
    if RUN.load(Ordering::SeqCst) == run {
      let _ = app.emit("natino-auth", match result { Ok(v) => v, Err(e) => json!({ "error": e }) });
    }
  });
  Ok(url)
}

pub fn cancel() {
  RUN.fetch_add(1, Ordering::SeqCst);
}

fn serve(server: Server, port: u16, prefix: &str, origin: &str, script: &str, domain: &str, run: u64) -> Result<Value, String> {
  let host = format!("localhost:{port}");
  let csp = format!("default-src 'none'; script-src 'sha256-7jUjREgRxIqN2lJQ44Y72fXdOiWCuhL0zYEDlUOz4os=' https://www.gstatic.com https://apis.google.com 'self'; style-src 'unsafe-inline'; connect-src 'self' https://*.googleapis.com https://{domain}; frame-src https://{domain} https://accounts.google.com; img-src data: https://*.googleusercontent.com; base-uri 'none'; frame-ancestors 'none'");
  let deadline = Instant::now() + Duration::from_secs(600);
  while Instant::now() < deadline {
    if RUN.load(Ordering::SeqCst) != run { return Err("cancelled".into()); }
    let Some(mut req) = server.recv_timeout(Duration::from_millis(400)).map_err(|e| e.to_string())? else { continue };
    let host_ok = req.headers().iter().any(|h| h.field.equiv("Host") && h.value.as_str() == host);
    if !host_ok || !req.url().starts_with(prefix) { let _ = req.respond(Response::empty(StatusCode(404))); continue; }
    let path = req.url()[prefix.len()..].to_string();
    if req.method() == &Method::Post && path == "complete" {
      let origin_ok = req.headers().iter().any(|h| h.field.equiv("Origin") && h.value.as_str() == origin);
      if !origin_ok || req.body_length().unwrap_or(usize::MAX) > 32768 { let _ = req.respond(Response::empty(StatusCode(403))); continue; }
      let mut body = String::new();
      req.as_reader().read_to_string(&mut body).map_err(|e| e.to_string())?;
      let result: Value = serde_json::from_str(&body).map_err(|_| "Invalid sign-in response")?;
      let _ = req.respond(with_headers(Response::from_string("{\"ok\":true}"), &[("Content-Type", "application/json")]));
      if let Some(err) = result["error"].as_str() { return Err(err.to_string()); }
      let token = result["idToken"].as_str().filter(|s| !s.is_empty() && s.len() < 16384).ok_or("Missing Google credential")?;
      return Ok(json!({ "idToken": token }));
    }
    let (bytes, mime): (&[u8], &str) = match path.as_str() {
      "" => (HTML.as_bytes(), "text/html; charset=utf-8"),
      "auth.js" => (script.as_bytes(), "text/javascript"),
      _ => { let _ = req.respond(Response::empty(StatusCode(404))); continue; }
    };
    if req.method() != &Method::Get { let _ = req.respond(Response::empty(StatusCode(405))); continue; }
    let res = with_headers(Response::from_data(bytes), &[
      ("Content-Type", mime),
      ("Cache-Control", "no-store"),
      ("Referrer-Policy", "no-referrer"),
      ("X-Content-Type-Options", "nosniff"),
      ("Content-Security-Policy", csp.as_str()),
    ]);
    let _ = req.respond(res);
  }
  Err("Sign-in timed out. Start again from Natino.".into())
}

fn with_headers<R: std::io::Read>(mut res: Response<R>, headers: &[(&str, &str)]) -> Response<R> {
  for (k, v) in headers {
    if let Ok(h) = Header::from_bytes(k.as_bytes(), v.as_bytes()) {
      res.add_header(h);
    }
  }
  res
}
