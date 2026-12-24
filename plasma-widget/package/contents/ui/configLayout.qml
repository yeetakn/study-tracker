import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import QtQuick.Controls

KCM.SimpleKCM {
    id: page

    property alias cfg_paddingHorizontal: paddingHorizontalSlider.value
    property alias cfg_paddingVertical: paddingVerticalSlider.value
    property alias cfg_showCalendarIcon: showCalendarIcon.checked

    Kirigami.FormLayout {
        Label {
            text: "Boşluk, kartın çevresine şeffaf alan ekler. Arka plan, çerçeve veya gölge oluşturmaz."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        RowLayout {
            Kirigami.FormData.label: "Yatay boşluk:"
            Slider {
                id: paddingHorizontalSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 0
                to: 80
                stepSize: 1
            }
            Label {
                text: Math.round(paddingHorizontalSlider.value) + " px"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        RowLayout {
            Kirigami.FormData.label: "Dikey boşluk:"
            Slider {
                id: paddingVerticalSlider
                Layout.preferredWidth: Kirigami.Units.gridUnit * 12
                from: 0
                to: 80
                stepSize: 1
            }
            Label {
                text: Math.round(paddingVerticalSlider.value) + " px"
                Layout.preferredWidth: Kirigami.Units.gridUnit * 3
            }
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        Label {
            text: "Panel"
            font.weight: Font.DemiBold
        }

        CheckBox {
            id: showCalendarIcon
            Kirigami.FormData.label: "Takvim simgesi:"
            text: "Takvim simgesini göster"
        }

        Label {
            text: "Yalnızca panel görünümünü etkiler; masaüstü kartını değiştirmez."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }
    }
}
