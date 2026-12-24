mod google_auth;
mod kde_widget;

use std::{fs, path::PathBuf, time::Duration};
#[cfg(not(target_os = "android"))]
use notify_rust::{Notification, Timeout};

use rusqlite::{params_from_iter, types::{Value as SqlValue, ValueRef}, Connection};
use serde::Deserialize;
use serde_json::{Map, Number, Value};
use tauri::{AppHandle, Manager};

fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app.path().app_data_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory.join("calisma-defteri.sqlite3"))
}

fn open_connection(app: &AppHandle) -> Result<Connection, String> {
    let path = database_path(app)?;
    let connection = Connection::open(path).map_err(|error| error.to_string())?;
    connection.busy_timeout(Duration::from_secs(5)).map_err(|error| error.to_string())?;
    connection.pragma_update(None, "foreign_keys", "ON").map_err(|error| error.to_string())?;
    Ok(connection)
}


#[tauri::command]
fn save_user_file(
    app: AppHandle,
    folder: String,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    let safe_folder = match folder.as_str() {
        "Yedekler" => "Yedekler",
        "Raporlar" => "Raporlar",
        _ => return Err("Kaydetme klasörü geçersiz.".to_string()),
    };

    let safe_name: String = file_name
        .chars()
        .filter(|character| character.is_alphanumeric() || matches!(character, '.' | '-' | '_' | ' '))
        .collect::<String>()
        .trim()
        .trim_matches('.')
        .to_string();
    if safe_name.is_empty() || safe_name == ".." {
        return Err("Dosya adı geçersiz.".to_string());
    }

    // document_dir() resolves XDG_DOCUMENTS_DIR on Linux and the native
    // Documents known folder on Windows/macOS; do not hard-code its name.
    #[cfg(target_os = "android")]
    let base_dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    #[cfg(not(target_os = "android"))]
    let base_dir = app.path().document_dir().map_err(|error| error.to_string())?;
    let directory = base_dir.join("Study Tracker").join(safe_folder);
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let destination = directory.join(safe_name);
    fs::write(&destination, bytes).map_err(|error| error.to_string())?;
    Ok(destination.to_string_lossy().into_owned())
}

#[tauri::command]
fn show_desktop_notification(title: String, body: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = (title, body);
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    Notification::new()
        .appname("Çalışma Defteri")
        .summary(&title)
        .body(&body)
        // XDG desktops honor this requested lifetime; the notification server
        // or desktop environment may still override its own timeout policy.
        .timeout(Timeout::Milliseconds(20_000))
        .show()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn sqlite_init(app: AppHandle) -> Result<(), String> {
    let connection = open_connection(&app)?;
    connection.pragma_update(None, "journal_mode", "WAL").map_err(|error| error.to_string())?;
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY NOT NULL,
            data_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subjects (
            id TEXT PRIMARY KEY NOT NULL,
            category_id TEXT,
            exam_type TEXT,
            data_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS records (
            id TEXT PRIMARY KEY NOT NULL,
            date TEXT NOT NULL,
            subject_id TEXT NOT NULL,
            data_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY NOT NULL,
            data_json TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_subjects_category_id ON subjects(category_id);
        CREATE INDEX IF NOT EXISTS idx_subjects_exam_type ON subjects(exam_type);
        CREATE INDEX IF NOT EXISTS idx_records_date ON records(date);
        CREATE INDEX IF NOT EXISTS idx_records_subject_id ON records(subject_id);
        CREATE TABLE IF NOT EXISTS resources (
            id TEXT PRIMARY KEY NOT NULL,
            data_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS course_resources (
            id TEXT PRIMARY KEY NOT NULL,
            resource_id TEXT NOT NULL,
            subject_id TEXT NOT NULL,
            data_json TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_course_resources_subject_id ON course_resources(subject_id);
        CREATE INDEX IF NOT EXISTS idx_course_resources_resource_id ON course_resources(resource_id);
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY NOT NULL,
            applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        INSERT OR IGNORE INTO schema_migrations(version) VALUES (1);
        INSERT OR IGNORE INTO schema_migrations(version) VALUES (2);
        INSERT OR IGNORE INTO schema_migrations(version) VALUES (3);"
    ).map_err(|error| error.to_string())?;
    Ok(())
}

fn to_sql_value(value: Value) -> SqlValue {
    match value {
        Value::Null => SqlValue::Null,
        Value::Bool(value) => SqlValue::Integer(if value { 1 } else { 0 }),
        Value::Number(value) => {
            if let Some(integer) = value.as_i64() {
                SqlValue::Integer(integer)
            } else if let Some(unsigned) = value.as_u64() {
                SqlValue::Integer(unsigned.min(i64::MAX as u64) as i64)
            } else {
                SqlValue::Real(value.as_f64().unwrap_or_default())
            }
        }
        Value::String(value) => SqlValue::Text(value),
        other => SqlValue::Text(other.to_string()),
    }
}

fn from_sql_value(value: ValueRef<'_>) -> Value {
    match value {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(value) => Value::Number(Number::from(value)),
        ValueRef::Real(value) => Number::from_f64(value).map(Value::Number).unwrap_or(Value::Null),
        ValueRef::Text(value) => Value::String(String::from_utf8_lossy(value).into_owned()),
        // Application tables store structured values as JSON text, not BLOBs.
        ValueRef::Blob(_) => Value::Null,
    }
}

fn ensure_read_only(query: &str) -> Result<(), String> {
    let normalized = query.trim_start().to_ascii_uppercase();
    if normalized.starts_with("SELECT ") || normalized.starts_with("SELECT\n") || normalized.starts_with("SELECT\t") {
        Ok(())
    } else {
        Err("SQLite read command only accepts SELECT statements.".to_string())
    }
}

fn ensure_write_statement(query: &str) -> Result<(), String> {
    let normalized = query.trim_start().to_ascii_uppercase();
    let allowed = ["INSERT ", "INSERT\n", "UPDATE ", "UPDATE\n", "DELETE ", "DELETE\n", "REPLACE ", "REPLACE\n"];
    if allowed.iter().any(|prefix| normalized.starts_with(prefix)) {
        Ok(())
    } else {
        Err("SQLite write command only accepts INSERT, UPDATE, DELETE or REPLACE statements.".to_string())
    }
}

#[tauri::command]
fn sqlite_select(app: AppHandle, query: String, params: Vec<Value>) -> Result<Vec<Value>, String> {
    ensure_read_only(&query)?;
    let connection = open_connection(&app)?;
    let values = params.into_iter().map(to_sql_value).collect::<Vec<_>>();
    let mut statement = connection.prepare(&query).map_err(|error| error.to_string())?;
    let column_names = statement.column_names().iter().map(|name| (*name).to_string()).collect::<Vec<_>>();
    let rows = statement.query_map(params_from_iter(values.iter()), |row| {
        let mut object = Map::new();
        for (index, name) in column_names.iter().enumerate() {
            object.insert(name.clone(), from_sql_value(row.get_ref(index)?));
        }
        Ok(Value::Object(object))
    }).map_err(|error| error.to_string())?;

    rows.map(|row| row.map_err(|error| error.to_string())).collect()
}

#[tauri::command]
fn sqlite_execute(app: AppHandle, query: String, params: Vec<Value>) -> Result<usize, String> {
    ensure_write_statement(&query)?;
    let connection = open_connection(&app)?;
    let values = params.into_iter().map(to_sql_value).collect::<Vec<_>>();
    connection.execute(&query, params_from_iter(values.iter())).map_err(|error| error.to_string())
}

#[derive(Deserialize)]
struct BatchStatement {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

#[tauri::command]
fn sqlite_batch(app: AppHandle, statements: Vec<BatchStatement>) -> Result<(), String> {
    for statement in &statements {
        ensure_write_statement(&statement.sql)?;
    }

    let mut connection = open_connection(&app)?;
    let transaction = connection.transaction().map_err(|error| error.to_string())?;
    for statement in statements {
        let values = statement.params.into_iter().map(to_sql_value).collect::<Vec<_>>();
        transaction.execute(&statement.sql, params_from_iter(values.iter())).map_err(|error| error.to_string())?;
    }
    transaction.commit().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(google_auth::OAuthState::default())
        .invoke_handler(tauri::generate_handler![
            sqlite_init,
            sqlite_select,
            sqlite_execute,
            sqlite_batch,
            save_user_file,
            show_desktop_notification,
            google_auth::google_token_save,
            google_auth::google_token_load,
            google_auth::google_token_clear,
            google_auth::open_external_url,
            google_auth::oauth_deep_link_take,
            google_auth::oauth_loopback_start,
            google_auth::oauth_loopback_wait,
            kde_widget::kde_widget_status,
            kde_widget::kde_widget_install,
            kde_widget::kde_widget_add,
            kde_widget::kde_widget_open_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running Çalışma Defteri desktop application");
}
