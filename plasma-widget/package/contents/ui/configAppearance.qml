import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import QtQuick.Controls
import org.kde.kquickcontrols as KQuickControls

KCM.SimpleKCM {
    id: page

    property alias cfg_colorScheme: colorSchemeBox.currentValue
    property alias cfg_accentMode: accentModeBox.currentValue
    property alias cfg_customAccent: customAccentButton.color
    property alias cfg_showBorder: showBorder.checked
    property alias cfg_useCustomBackground: useCustomBackground.checked
    property alias cfg_backgroundColor: backgroundColorButton.color
    property alias cfg_useCustomTextColor: useCustomTextColor.checked
    property alias cfg_textColor: textColorButton.color

    Kirigami.FormLayout {
        ComboBox {
            id: colorSchemeBox
            Kirigami.FormData.label: "Renk düzeni:"
            textRole: "text"
            valueRole: "value"
            model: [
                { value: "system", text: "Plasma temasını izle" },
                { value: "dark", text: "Koyu kart" },
                { value: "light", text: "Açık kart" }
            ]
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        ComboBox {
            id: accentModeBox
            Kirigami.FormData.label: "Aksan rengi:"
            textRole: "text"
            valueRole: "value"
            model: [
                { value: "app", text: "Çalışma Defteri aksanı (uygulamadan)" },
                { value: "system", text: "KDE Plasma sistem aksanı" },
                { value: "custom", text: "Özel renk" }
            ]
        }

        KQuickControls.ColorButton {
            id: customAccentButton
            Kirigami.FormData.label: "Özel aksan:"
            enabled: accentModeBox.currentValue === "custom"
            dialogTitle: "Aksan rengi seç"
            showAlphaChannel: false
        }

        CheckBox {
            id: showBorder
            Kirigami.FormData.label: "Kenarlık:"
            text: "Kartın çevresine aksan renginde kenarlık çiz"
        }

        Label {
            text: "Kenarlık kapalıyken kart yalnızca arka plan rengiyle görünür."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        CheckBox {
            id: useCustomBackground
            Kirigami.FormData.label: "Arka plan rengi:"
            text: "Özel arka plan rengi kullan"
        }

        KQuickControls.ColorButton {
            id: backgroundColorButton
            Kirigami.FormData.label: "Arka plan:"
            enabled: useCustomBackground.checked
            dialogTitle: "Arka plan rengi seç"
            showAlphaChannel: false
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        CheckBox {
            id: useCustomTextColor
            Kirigami.FormData.label: "Metin rengi:"
            text: "Özel metin rengi kullan"
        }

        KQuickControls.ColorButton {
            id: textColorButton
            Kirigami.FormData.label: "Metin:"
            enabled: useCustomTextColor.checked
            dialogTitle: "Metin rengi seç"
            showAlphaChannel: false
        }

        Label {
            text: "Özel metin rengi kapalıyken arka planın açıklığına göre okunabilir bir renk otomatik seçilir."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }
    }
}
