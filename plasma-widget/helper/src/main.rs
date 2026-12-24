//! Read-only bridge between the Çalışma Defteri SQLite database and the KDE
//! Plasma YKS countdown widget.
//!
//! The desktop application is the single writer of the database. This helper
//! never writes: it opens the database in query-only mode, reads the `settings`
//! rows that store the YKS exam date and the accent preference, and prints a
//! small JSON document on stdout. The plasmoid invokes it through Plasma's
//! `executable` data engine, so the widget keeps working while the application
//! is closed and no background service is required.

use std::env;
use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};

/// Mirrors `YKS_DEFAULT_TYT_DATE` in `src/services/yks.ts`.
const DEFAULT_EXAM_DATE: &str = "2027-06-19";
/// Mirrors `YKS_EXAM_DATE_SETTING` in `src/services/yks.ts`.
const EXAM_DATE_SETTING: &str = "yks.examDate";
/// Mirrors `ACCENT_KEY` in `src/appearance/AppearanceContext.tsx`.
const ACCENT_SETTING: &str = "ui.accent";
const DEFAULT_ACCENT: &str = "green";
/// Mirrors the Tauri bundle identifier (`src-tauri/tauri.conf.json`).
const BUNDLE_IDENTIFIER: &str = "com.yeetakn.calismadefteri";
const DATABASE_FILE: &str = "calisma-defteri.sqlite3";

fn main() {
    let mut database_override: Option<PathBuf> = None;
    let mut args = env::args().skip(1);
    while let Some(argument) = args.next() {
        match argument.as_str() {
            "--db" => database_override = args.next().map(PathBuf::from),
            "--help" | "-h" => {
                println!("{}", usage());
                return;
            }
            other => {
                eprintln!("yks-widget-helper: bilinmeyen argüman '{other}'");
                std::process::exit(2);
            }
        }
    }

    match read_state(database_override.as_deref()) {
        Ok(state) => println!("{state}"),
        Err(error) => {
            println!("{}", json!({ "ok": false, "error": error }));
            std::process::exit(1);
        }
    }
}

fn usage() -> &'static str {
    "yks-widget-helper [--db <path>]\n\n\
     Reads the YKS exam date from the Çalışma Defteri SQLite database and prints\n\
     a JSON document: {\"ok\":true,\"date\":\"YYYY-MM-DD\",\"accent\":\"green\",\"source\":\"settings|default\"}."
}

/// Resolves the default database path used by the Tauri desktop build:
/// `$XDG_DATA_HOME/<bundle id>/calisma-defteri.sqlite3` (or `~/.local/share/...`).
fn default_database_path() -> Option<PathBuf> {
    let base = env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share")))?;
    Some(base.join(BUNDLE_IDENTIFIER).join(DATABASE_FILE))
}

fn read_state(database_override: Option<&Path>) -> Result<Value, String> {
    let path = database_override
        .map(Path::to_path_buf)
        .or_else(default_database_path)
        .ok_or_else(|| "Veritabanı konumu belirlenemedi.".to_string())?;

    let mut exam_date = DEFAULT_EXAM_DATE.to_string();
    let mut accent = DEFAULT_ACCENT.to_string();
    let mut source = "default";

    if path.exists() {
        let connection = open_query_only(&path)?;
        if table_exists(&connection, "settings")? {
            if let Some(value) = read_setting(&connection, EXAM_DATE_SETTING)? {
                if is_valid_date_key(&value) {
                    exam_date = value;
                    source = "settings";
                }
            }
            if let Some(value) = read_setting(&connection, ACCENT_SETTING)? {
                if !value.is_empty() {
                    accent = value;
                }
            }
        }
    }

    Ok(json!({
        "ok": true,
        "date": exam_date,
        "accent": accent,
        "source": source,
        "database": path.to_string_lossy(),
    }))
}

/// Opens the database without ever writing to it. A WAL database cannot always
/// be opened with `SQLITE_OPEN_READ_ONLY` when its shared-memory file is
/// missing, so a plain open is used as a fallback and `query_only` guarantees
/// that no statement can modify the file.
fn open_query_only(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .or_else(|_| Connection::open(path))
        .map_err(|error| format!("Veritabanı açılamadı: {error}"))?;
    connection
        .busy_timeout(Duration::from_secs(2))
        .map_err(|error| error.to_string())?;
    connection
        .execute_batch("PRAGMA query_only = ON;")
        .map_err(|error| error.to_string())?;
    Ok(connection)
}

fn table_exists(connection: &Connection, table: &str) -> Result<bool, String> {
    let mut statement = connection
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1 LIMIT 1")
        .map_err(|error| error.to_string())?;
    let mut rows = statement.query([table]).map_err(|error| error.to_string())?;
    Ok(rows.next().map_err(|error| error.to_string())?.is_some())
}

/// Reads a keyed settings row and returns the inner `value` string. Settings are
/// stored as `{"key":...,"value":...,"updatedAt":...}` JSON blobs.
fn read_setting(connection: &Connection, key: &str) -> Result<Option<String>, String> {
    let mut statement = connection
        .prepare("SELECT data_json FROM settings WHERE key = ?1 LIMIT 1")
        .map_err(|error| error.to_string())?;
    let mut rows = statement.query([key]).map_err(|error| error.to_string())?;
    let Some(row) = rows.next().map_err(|error| error.to_string())? else {
        return Ok(None);
    };
    let raw: String = row.get(0).map_err(|error| error.to_string())?;
    let parsed: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    Ok(parsed
        .get("value")
        .and_then(Value::as_str)
        .map(str::to_string))
}

/// Mirrors `isValidDateKey` in `src/services/yksCountdown.ts`.
fn is_valid_date_key(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    if !bytes
        .iter()
        .enumerate()
        .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return false;
    }
    let year: i32 = value[0..4].parse().unwrap_or(0);
    let month: u32 = value[5..7].parse().unwrap_or(0);
    let day: u32 = value[8..10].parse().unwrap_or(0);
    if !(1..=12).contains(&month) || day == 0 {
        return false;
    }
    day <= days_in_month(year, month)
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap_year(year) => 29,
        2 => 28,
        _ => 0,
    }
}

fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_real_dates() {
        expect_valid("2027-06-19");
        expect_valid("2024-02-29");
        expect_valid("2027-12-31");
    }

    #[test]
    fn rejects_malformed_and_impossible_dates() {
        expect_invalid("2027-6-19");
        expect_invalid("2027-02-30");
        expect_invalid("2023-02-29");
        expect_invalid("2027-13-01");
        expect_invalid("2027-00-10");
        expect_invalid("2027-06-00");
        expect_invalid("");
        expect_invalid("abcd-ef-gh");
    }

    fn expect_valid(value: &str) {
        assert!(is_valid_date_key(value), "{value} should be valid");
    }

    fn expect_invalid(value: &str) {
        assert!(!is_valid_date_key(value), "{value} should be invalid");
    }
}
