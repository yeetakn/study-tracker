import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import QtQuick.Controls

KCM.SimpleKCM {
    id: page

    property alias cfg_backgroundMode: backgroundModeBox.currentValue
    property alias cfg_opacity: opacitySlider.value
    property alias cfg_blurEnabled: blurEnabled.checked
    property alias cfg_blurIntensity: blurIntensitySlider.value

    Kirigami.FormLayout {
        ComboBox {
            id: backgroundModeBox
            Kirigami.FormData.label: "Arka plan modu:"
            textRole: "text"
            valueRole: "value"
            model: [
                { value: "opaque", text: "Normal (opak)" },
                { value: "accent", text: "Aksan rengi" },
                { value: "translucent", text: "Yarı saydam" },
                { value: "transparent", text: "Tamamen şeffaf" },
                { value: "blur", text: "Blur destekli yarı saydam" }
            ]
        }

        RowLayout {
            Kirigami.FormData.label: "Opaklık:"
            Slider {
                id: opacitySlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 0
                to: 100
                stepSize: 1
                enabled: backgroundModeBox.currentValue === "translucent"
                    || backgroundModeBox.currentValue === "blur"
            }
            Label {
                text: Math.round(opacitySlider.value) + "%"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        Label {
            text: "Opaklık, yarı saydam ve blur modlarında uygulanır."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        CheckBox {
            id: blurEnabled
            Kirigami.FormData.label: "Blur:"
            text: "Arka planı bulanıklaştır"
        }

        RowLayout {
            Kirigami.FormData.label: "Blur yoğunluğu:"
            Slider {
                id: blurIntensitySlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 0
                to: 100
                stepSize: 1
                enabled: blurEnabled.checked || backgroundModeBox.currentValue === "blur"
            }
            Label {
                text: Math.round(blurIntensitySlider.value) + "%"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        Label {
            text: "Blur, masaüstünde kartın arkasındaki duvar kağıdını bulanıklaştırır. Panel görünümünde uygulanmaz."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }
    }
}
