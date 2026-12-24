import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import QtQuick.Controls

KCM.SimpleKCM {
    id: page

    property alias cfg_numberScale: numberScaleSlider.value
    property alias cfg_labelScale: labelScaleSlider.value
    property alias cfg_dateScale: dateScaleSlider.value
    property alias cfg_paddingScale: paddingScaleSlider.value
    property alias cfg_cornerRadius: cornerRadiusSlider.value

    Kirigami.FormLayout {
        Label {
            text: "Boyutlar yüzde olarak verilir; %100 varsayılan boyuttur."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        RowLayout {
            Kirigami.FormData.label: "Sayı boyutu:"
            Slider {
                id: numberScaleSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 50
                to: 250
                stepSize: 5
            }
            Label {
                text: Math.round(numberScaleSlider.value) + "%"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        RowLayout {
            Kirigami.FormData.label: "Etiket yazı boyutu:"
            Slider {
                id: labelScaleSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 50
                to: 250
                stepSize: 5
            }
            Label {
                text: Math.round(labelScaleSlider.value) + "%"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        RowLayout {
            Kirigami.FormData.label: "Tarih yazı boyutu:"
            Slider {
                id: dateScaleSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 50
                to: 250
                stepSize: 5
            }
            Label {
                text: Math.round(dateScaleSlider.value) + "%"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        RowLayout {
            Kirigami.FormData.label: "Kart içi boşluk:"
            Slider {
                id: paddingScaleSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 0
                to: 250
                stepSize: 5
            }
            Label {
                text: Math.round(paddingScaleSlider.value) + "%"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        RowLayout {
            Kirigami.FormData.label: "Köşe yuvarlaklığı:"
            Slider {
                id: cornerRadiusSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 0
                to: 40
                stepSize: 1
            }
            Label {
                text: Math.round(cornerRadiusSlider.value) + " px"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }
    }
}
