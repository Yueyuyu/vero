#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::env;
use std::io::{self, BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{mpsc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::Manager;

#[derive(Clone, Serialize)]
struct Connection {
    url: String,
    token: String,
}

#[derive(Deserialize)]
struct Ready {
    event: String,
    port: u16,
}

struct Sidecar {
    connection: Connection,
    child: Mutex<Child>,
}

fn stop(child: &mut Child) {
    if matches!(child.try_wait(), Ok(Some(_))) {
        return;
    }
    #[cfg(unix)]
    {
        let _ = Command::new("/bin/kill").args(["-TERM", &child.id().to_string()]).status();
        let deadline = Instant::now() + Duration::from_secs(5);
        while Instant::now() < deadline {
            if matches!(child.try_wait(), Ok(Some(_))) { return; }
            thread::sleep(Duration::from_millis(80));
        }
    }
    let _ = child.kill();
    let _ = child.wait();
}

impl Sidecar {
    fn start() -> io::Result<Self> {
        let jar = env::var_os("VERO_BACKEND_JAR").map(PathBuf::from).unwrap_or_else(||
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../backend/target/vero-backend-0.1.0.jar"));
        if !jar.is_file() { return Err(io::Error::other("Build the backend JAR or set VERO_BACKEND_JAR")); }
        let home = env::var_os("JAVA_HOME").ok_or_else(|| io::Error::other("Set JAVA_HOME to JDK 21"))?;
        let java = PathBuf::from(home).join("bin").join(if cfg!(windows) {"java.exe"} else {"java"});
        let version = Command::new(&java).args(["-XshowSettings:properties", "-version"]).output()?;
        if !String::from_utf8_lossy(&version.stderr).lines().any(|l| l.trim()=="java.specification.version = 21") {
            return Err(io::Error::other("The Vero sidecar requires JDK 21"));
        }
        let mut secret = [0u8; 32];
        getrandom::fill(&mut secret).map_err(|e| io::Error::other(e.to_string()))?;
        let token: String = secret.iter().map(|b| format!("{b:02x}")).collect();
        let mut child = Command::new(java).arg("-jar").arg(jar).env("VERO_TOKEN", &token).env("VERO_PORT","0")
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::inherit()).spawn()?;
        let stdout = child.stdout.take().expect("piped stdout");
        let (sender,receiver) = mpsc::sync_channel(1);
        thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if let Ok(ready) = serde_json::from_str::<Ready>(&line) {
                    if ready.event=="vero.ready" && ready.port>0 { let _ = sender.try_send(ready.port); }
                }
            }
        });
        match receiver.recv_timeout(Duration::from_secs(35)) {
            Ok(port) => Ok(Self {connection: Connection {url: format!("http://127.0.0.1:{port}"),token},child:Mutex::new(child)}),
            Err(_) => { stop(&mut child); Err(io::Error::other("Sidecar exited or did not become ready")) }
        }
    }
}

#[tauri::command]
fn connection(state: tauri::State<'_,Sidecar>) -> Connection { state.connection.clone() }

fn main() {
    let app=tauri::Builder::default().setup(|app| { app.manage(Sidecar::start()?); Ok(()) })
        .invoke_handler(tauri::generate_handler![connection])
        .build(tauri::generate_context!()).expect("Vero startup failed");
    app.run(|handle,event| if let tauri::RunEvent::Exit=event {
        if let Some(sidecar)=handle.try_state::<Sidecar>() {
            if let Ok(mut child)=sidecar.child.lock() { stop(&mut child); }
        }
    });
}
