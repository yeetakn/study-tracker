use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

#[cfg(not(target_os = "android"))]
use std::process::Command;
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct OAuthState {
    listeners: Mutex<HashMap<u16, TcpListener>>,
}

const TOKEN_FILE_NAME: &str = "google-oauth-token.json";
const LOOPBACK_TIMEOUT_SECS: u64 = 180;

fn token_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app.path().app_data_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory.join(TOKEN_FILE_NAME))
}

#[cfg(unix)]
fn restrict_permissions(path: &PathBuf) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let permissions = fs::Permissions::from_mode(0o600);
    fs::set_permissions(path, permissions).map_err(|error| error.to_string())
}

#[cfg(not(unix))]
fn restrict_permissions(_path: &PathBuf) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub fn google_token_save(app: AppHandle, payload: String) -> Result<(), String> {
    if payload.len() > 64 * 1024 {
        return Err("Google oturum verisi beklenenden büyük.".to_string());
    }
    let path = token_path(&app)?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, payload.as_bytes()).map_err(|error| error.to_string())?;
    restrict_permissions(&temp)?;
    fs::rename(&temp, &path).map_err(|error| error.to_string())?;
    restrict_permissions(&path)?;
    Ok(())
}

#[tauri::command]
pub fn google_token_load(app: AppHandle) -> Result<Option<String>, String> {
    let path = token_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path).map(Some).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn google_token_clear(app: AppHandle) -> Result<(), String> {
    let path = token_path(&app)?;
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn oauth_deep_link_take(app: AppHandle) -> Result<Option<String>, String> {
    let mut candidates = Vec::new();
    if let Ok(directory) = app.path().data_dir() {
        candidates.push(directory.join("oauth-callback-url.txt"));
    }
    if let Ok(directory) = app.path().app_data_dir() {
        candidates.push(directory.join("oauth-callback-url.txt"));
    }
    for path in candidates {
        if path.exists() {
            let value = fs::read_to_string(&path).map_err(|error| error.to_string())?;
            let _ = fs::remove_file(&path);
            if !value.trim().is_empty() {
                return Ok(Some(value));
            }
        }
    }
    Ok(None)
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://accounts.google.com/o/oauth2/v2/auth?") {
        return Err("Yalnızca Google yetkilendirme adresi açılabilir.".to_string());
    }

    #[cfg(target_os = "linux")]
    {
        match Command::new("xdg-open").arg(&url).spawn() {
            Ok(_) => return Ok(()),
            Err(_) => {
                Command::new("gio").arg("open").arg(&url).spawn().map(|_| ()).map_err(|error| error.to_string())
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open").arg(&url).spawn().map(|_| ()).map_err(|error| error.to_string())
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    #[cfg(target_os = "android")]
    {
        open_external_url_android(&url)
    }

    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows", target_os = "android")))]
    {
        let _ = url;
        Err("Bu işletim sisteminde tarayıcı açma desteklenmiyor.".to_string())
    }
}

#[cfg(target_os = "android")]
fn open_external_url_android(url: &str) -> Result<(), String> {
    use jni::{objects::JObject, objects::JValue};

    let context = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(context.vm().cast()) }
        .map_err(|error| error.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|error| error.to_string())?;
    let action = env.new_string("android.intent.action.VIEW").map_err(|error| error.to_string())?;
    let url_string = env.new_string(url).map_err(|error| error.to_string())?;
    let uri = env
        .call_static_method(
            "android/net/Uri",
            "parse",
            "(Ljava/lang/String;)Landroid/net/Uri;",
            &[JValue::Object(&url_string)],
        )
        .and_then(|value| value.l())
        .map_err(|error| error.to_string())?;
    let intent = env
        .new_object(
            "android/content/Intent",
            "(Ljava/lang/String;Landroid/net/Uri;)V",
            &[JValue::Object(&action), JValue::Object(&uri)],
        )
        .map_err(|error| error.to_string())?;
    let intent_class = env.find_class("android/content/Intent").map_err(|error| error.to_string())?;
    let new_task = env
        .get_static_field(&intent_class, "FLAG_ACTIVITY_NEW_TASK", "I")
        .and_then(|value| value.i())
        .map_err(|error| error.to_string())?;
    env.call_method(
        &intent,
        "addFlags",
        "(I)Landroid/content/Intent;",
        &[JValue::Int(new_task)],
    )
    .map_err(|error| error.to_string())?;
    let context_object = unsafe { JObject::from_raw(context.context().cast()) };
    env.call_method(
        &context_object,
        "startActivity",
        "(Landroid/content/Intent;)V",
        &[JValue::Object(&intent)],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn oauth_loopback_start(state: State<'_, OAuthState>) -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    let port = listener.local_addr().map_err(|error| error.to_string())?.port();
    listener.set_nonblocking(true).map_err(|error| error.to_string())?;
    state
        .listeners
        .lock()
        .map_err(|_| "OAuth dinleyicisi kilitlenemedi.".to_string())?
        .insert(port, listener);
    Ok(port)
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut output: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'+' => {
                output.push(b' ');
                index += 1;
            }
            b'%' if index + 2 < bytes.len() => {
                let high = (bytes[index + 1] as char).to_digit(16);
                let low = (bytes[index + 2] as char).to_digit(16);
                if let (Some(high), Some(low)) = (high, low) {
                    output.push((high * 16 + low) as u8);
                    index += 3;
                } else {
                    output.push(bytes[index]);
                    index += 1;
                }
            }
            byte => {
                output.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8_lossy(&output).into_owned()
}

fn parse_query(target: &str) -> HashMap<String, String> {
    let mut params = HashMap::new();
    if let Some((_, query)) = target.split_once('?') {
        for pair in query.split('&') {
            if let Some((key, value)) = pair.split_once('=') {
                params.insert(percent_decode(key), percent_decode(value));
            }
        }
    }
    params
}

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{body}",
        body.as_bytes().len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

fn callback_page(success: bool) -> &'static str {
    if success {
        "<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\"><title>Google Bağlantısı</title></head><body style=\"font-family:system-ui;padding:40px;text-align:center\"><h2>Google hesabı bağlandı</h2><p>Bu sekmeyi kapatıp Çalışma Defteri uygulamasına dönebilirsin.</p></body></html>"
    } else {
        "<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\"><title>Google Bağlantısı</title></head><body style=\"font-family:system-ui;padding:40px;text-align:center\"><h2>Google bağlantısı tamamlanamadı</h2><p>Uygulamaya dönüp tekrar deneyebilirsin.</p></body></html>"
    }
}

#[tauri::command]
pub async fn oauth_loopback_wait(state: State<'_, OAuthState>, port: u16) -> Result<Value, String> {
    let listener = {
        let mut listeners = state
            .listeners
            .lock()
            .map_err(|_| "OAuth dinleyicisi kilitlenemedi.".to_string())?;
        listeners
            .remove(&port)
            .ok_or_else(|| "OAuth dinleyicisi bulunamadı.".to_string())?
    };
    tauri::async_runtime::spawn_blocking(move || wait_for_callback(listener))
        .await
        .map_err(|error| error.to_string())?
}

fn wait_for_callback(listener: TcpListener) -> Result<Value, String> {
    let deadline = Instant::now() + Duration::from_secs(LOOPBACK_TIMEOUT_SECS);
    loop {
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buffer = [0u8; 8192];
                let mut received = Vec::new();
                loop {
                    match stream.read(&mut buffer) {
                        Ok(0) => break,
                        Ok(count) => {
                            received.extend_from_slice(&buffer[..count]);
                            if received.windows(4).any(|window| window == b"\r\n\r\n") || received.len() >= 8192 {
                                break;
                            }
                        }
                        Err(_) => break,
                    }
                }
                let request = String::from_utf8_lossy(&received);
                let first_line = request.lines().next().unwrap_or("");
                let target = first_line.split_whitespace().nth(1).unwrap_or("/");
                let params = parse_query(target);
                let error = params.get("error").cloned();
                let code = params.get("code").cloned();
                let state_value = params.get("state").cloned();

                let mut result = Map::new();
                if let Some(code) = &code {
                    result.insert("code".to_string(), Value::String(code.clone()));
                }
                if let Some(state_value) = &state_value {
                    result.insert("state".to_string(), Value::String(state_value.clone()));
                }
                if let Some(error) = &error {
                    result.insert("error".to_string(), Value::String(error.clone()));
                    if let Some(description) = params.get("error_description") {
                        result.insert("error_description".to_string(), Value::String(description.clone()));
                    }
                }
                let success = code.is_some() && error.is_none();
                let body = callback_page(success);
                respond(&mut stream, if success { "200 OK" } else { "400 Bad Request" }, body);
                return Ok(Value::Object(result));
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                if Instant::now() >= deadline {
                    return Err("Google bağlantısı zaman aşımına uğradı.".to_string());
                }
                thread::sleep(Duration::from_millis(100));
            }
            Err(error) => return Err(error.to_string()),
        }
    }
}
