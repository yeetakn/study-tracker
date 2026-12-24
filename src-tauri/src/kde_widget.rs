//! KDE Plasma desktop-widget integration.
//!
//! Detects whether the session is KDE Plasma, checks whether the bundled YKS
//! plasmoid is installed, installs it from the application bundle, adds an
//! instance to the desktop, and opens the native widget configuration.
//!
//! Every shell interaction lives here so the frontend never runs system
//! commands. Placement and configuration use Plasma's own scripting API over
//! D-Bus (`org.kde.plasmashell` / `PlasmaShell.evaluateScript`), which is the
//! supported way to add widgets; the app never edits Plasma config files.

use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::sleep;
use std::time::Duration;

use serde::Serialize;
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};

/// `X-KDE-PluginInfo-Name` of the bundled plasmoid (see `package/metadata.json`).
const PLUGIN_ID: &str = "com.yeetakn.calismadefteri.yks";
const PLASMASHELL_DEST: &str = "org.kde.plasmashell";
const PLASMASHELL_PATH: &str = "/PlasmaShell";
const EVALUATE_METHOD: &str = "org.kde.PlasmaShell.evaluateScript";

/// Guards against two installs running at once (e.g. repeated clicks).
static INSTALLING: AtomicBool = AtomicBool::new(false);

#[derive(Serialize)]
pub struct KdeWidgetStatus {
    /// KDE Plasma is the current desktop environment.
    pub available: bool,
    /// The plasmoid is present in the user's KPackage store.
    pub installed: bool,
    /// The Plasma shell answers on D-Bus (needed to place a widget).
    pub plasmashell: bool,
    /// `kpackagetool6` is available (needed to install).
    pub kpackagetool: bool,
    /// Human-readable reason when something required is missing.
    pub reason: Option<String>,
}

fn env_contains(key: &str, needle: &str) -> bool {
    std::env::var(key)
        .map(|value| value.to_ascii_lowercase().contains(needle))
        .unwrap_or(false)
}

/// True when the session runs KDE Plasma. Several standard session markers are
/// checked because they differ between X11/Wayland and display managers.
fn desktop_is_kde() -> bool {
    env_contains("XDG_CURRENT_DESKTOP", "kde")
        || env_contains("DESKTOP_SESSION", "plasma")
        || std::env::var("KDE_FULL_SESSION")
            .map(|value| value == "true")
            .unwrap_or(false)
}

/// Looks up an executable in `PATH` without spawning a shell.
fn command_exists(name: &str) -> bool {
    if let Some(path) = std::env::var_os("PATH") {
        std::env::split_paths(&path).any(|dir| dir.join(name).is_file())
    } else {
        false
    }
}

/// Reads the real system installation state from KPackage, not a cached flag.
fn plasmoid_installed() -> bool {
    if !command_exists("kpackagetool6") {
        return false;
    }
    Command::new("kpackagetool6")
        .args(["--type", "Plasma/Applet", "--list"])
        .output()
        .map(|output| String::from_utf8_lossy(&output.stdout).contains(PLUGIN_ID))
        .unwrap_or(false)
}

/// Runs a Plasma scripting snippet through the first available D-Bus client.
fn run_plasma_script(script: &str) -> Result<String, String> {
    let (program, args): (&str, Vec<String>) = if command_exists("qdbus6") {
        (
            "qdbus6",
            vec![
                PLASMASHELL_DEST.into(),
                PLASMASHELL_PATH.into(),
                EVALUATE_METHOD.into(),
                script.into(),
            ],
        )
    } else if command_exists("qdbus") {
        (
            "qdbus",
            vec![
                PLASMASHELL_DEST.into(),
                PLASMASHELL_PATH.into(),
                EVALUATE_METHOD.into(),
                script.into(),
            ],
        )
    } else if command_exists("gdbus") {
        (
            "gdbus",
            vec![
                "call".into(),
                "--session".into(),
                "--dest".into(),
                PLASMASHELL_DEST.into(),
                "--object-path".into(),
                PLASMASHELL_PATH.into(),
                "--method".into(),
                EVALUATE_METHOD.into(),
                script.into(),
            ],
        )
    } else if command_exists("dbus-send") {
        (
            "dbus-send",
            vec![
                "--session".into(),
                "--print-reply".into(),
                format!("--dest={}", PLASMASHELL_DEST),
                PLASMASHELL_PATH.into(),
                EVALUATE_METHOD.into(),
                format!("string:{}", script),
            ],
        )
    } else {
        return Err(
            "KDE Plasma ile iletişim için qdbus6, gdbus veya dbus-send bulunamadı.".to_string(),
        );
    };

    let output = Command::new(program)
        .args(&args)
        .output()
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err(format!(
            "Plasma komutu başarısız oldu: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// A trivial round-trip proves the shell is reachable before we try to place.
fn plasmashell_reachable() -> bool {
    run_plasma_script("print('YKS_PING')")
        .map(|output| output.contains("YKS_PING"))
        .unwrap_or(false)
}

fn build_status() -> KdeWidgetStatus {
    let available = desktop_is_kde();
    let kpackagetool = command_exists("kpackagetool6");
    let plasmashell = available && plasmashell_reachable();
    let installed = available && kpackagetool && plasmoid_installed();
    let reason = if !available {
        Some("Bu özellik yalnızca KDE Plasma masaüstünde kullanılabilir.".to_string())
    } else if !kpackagetool {
        Some("kpackagetool6 bulunamadı; widget kurulamıyor.".to_string())
    } else if !plasmashell {
        Some("Plasma kabuğuna ulaşılamıyor; widget eklenemiyor.".to_string())
    } else {
        None
    };
    KdeWidgetStatus {
        available,
        installed,
        plasmashell,
        kpackagetool,
        reason,
    }
}

/// Installs the bundled package without a build step. The script copies the
/// package to a writable temp directory first, so it also works when the
/// bundle lives on a read-only filesystem (e.g. an AppImage).
fn install_from_bundle(app: &AppHandle) -> Result<(), String> {
    let script = app
        .path()
        .resolve("plasma-widget/install-plasmoid.sh", BaseDirectory::Resource)
        .map_err(|error| error.to_string())?;
    if !script.is_file() {
        return Err(format!("Kurulum betiği bulunamadı: {}", script.display()));
    }

    let output = Command::new("bash")
        .arg(&script)
        .output()
        .map_err(|error| format!("Kurulum betiği çalıştırılamadı: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "Widget kurulumu başarısız oldu: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    if !plasmoid_installed() {
        return Err("Widget kurulumu doğrulanamadı.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn kde_widget_status() -> Result<KdeWidgetStatus, String> {
    Ok(build_status())
}

#[tauri::command]
pub fn kde_widget_install(app: AppHandle) -> Result<KdeWidgetStatus, String> {
    if !desktop_is_kde() {
        return Err("Bu özellik yalnızca KDE Plasma masaüstünde kullanılabilir.".to_string());
    }
    if !command_exists("kpackagetool6") {
        return Err("kpackagetool6 bulunamadı; widget kurulamıyor.".to_string());
    }
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err("Kurulum zaten sürüyor.".to_string());
    }

    let result = install_from_bundle(&app);
    INSTALLING.store(false, Ordering::SeqCst);
    result?;
    Ok(build_status())
}

#[tauri::command]
pub fn kde_widget_add() -> Result<(), String> {
    if !desktop_is_kde() {
        return Err("Bu özellik yalnızca KDE Plasma masaüstünde kullanılabilir.".to_string());
    }
    if !plasmoid_installed() {
        return Err("Widget kurulu değil.".to_string());
    }

    let script = r#"
if (!knownWidgetTypes.includes('PLUGIN')) {
    print('YKS_ADD_ERR:not-loaded');
} else {
    var desktop = desktops()[0];
    if (!desktop) {
        print('YKS_ADD_ERR:no-desktop');
    } else {
        var widget = desktop.addWidget('PLUGIN');
        if (widget) {
            print('YKS_ADD_OK:' + widget.id);
        } else {
            print('YKS_ADD_ERR:add-failed');
        }
    }
}
"#
    .replace("PLUGIN", PLUGIN_ID);

    // Plasma may need a moment to notice a freshly installed plasmoid, so a
    // "not-loaded" answer is retried briefly before giving up.
    for attempt in 0..6 {
        let output = run_plasma_script(&script)?;
        if output.contains("YKS_ADD_OK") {
            return Ok(());
        }
        if output.contains("YKS_ADD_ERR:not-loaded") && attempt < 5 {
            sleep(Duration::from_millis(500));
            continue;
        }
        return Err("Widget masaüstüne eklenemedi.".to_string());
    }
    Err("Widget masaüstüne eklenemedi.".to_string())
}

#[tauri::command]
pub fn kde_widget_open_settings() -> Result<(), String> {
    if !desktop_is_kde() {
        return Err("Bu özellik yalnızca KDE Plasma masaüstünde kullanılabilir.".to_string());
    }
    if !plasmoid_installed() {
        return Err("Widget kurulu değil. Önce 'Widget Ekle' ile kurmalısın.".to_string());
    }

    // The configuration dialog is per instance, so pick the first placed
    // widget on any desktop or panel.
    let script = r#"
var target = null;
var desktopsList = desktops();
for (var i = 0; i < desktopsList.length && !target; i++) {
    var widgets = desktopsList[i].widgets('PLUGIN');
    if (widgets.length > 0) {
        target = widgets[0];
    }
}
var panelsList = panels();
for (var j = 0; j < panelsList.length && !target; j++) {
    var panelWidgets = panelsList[j].widgets('PLUGIN');
    if (panelWidgets.length > 0) {
        target = panelWidgets[0];
    }
}
if (!target) {
    print('YKS_CFG_NOINSTANCE');
} else {
    target.showConfigurationInterface();
    print('YKS_CFG_OK');
}
"#
    .replace("PLUGIN", PLUGIN_ID);

    let output = run_plasma_script(&script)?;
    if output.contains("YKS_CFG_OK") {
        Ok(())
    } else if output.contains("YKS_CFG_NOINSTANCE") {
        Err("Widget masaüstünde bulunamadı. Önce 'Widget Ekle' ile eklemelisin.".to_string())
    } else {
        Err("Widget ayarları açılamadı.".to_string())
    }
}
