import QtQuick
import org.kde.plasma.configuration

ConfigModel {
    ConfigCategory {
        name: "Genel"
        icon: "settings-configure"
        source: "configGeneral.qml"
    }
    ConfigCategory {
        name: "İçerik"
        icon: "view-visible"
        source: "configContent.qml"
    }
    ConfigCategory {
        name: "Görünüm"
        icon: "preferences-desktop-color"
        source: "configAppearance.qml"
    }
    ConfigCategory {
        name: "Arka plan ve efektler"
        icon: "preferences-desktop-wallpaper"
        source: "configBackground.qml"
    }
    ConfigCategory {
        name: "Tipografi ve boyut"
        icon: "preferences-desktop-font"
        source: "configTypography.qml"
    }
    ConfigCategory {
        name: "Yerleşim"
        icon: "transform-move"
        source: "configLayout.qml"
    }
}
