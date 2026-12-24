import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import QtQuick.Controls

KCM.SimpleKCM {
    id: page

    property alias cfg_examTarget: examTargetBox.currentValue
    property alias cfg_panelStyle: panelStyleBox.currentValue
    property alias cfg_openAppCommand: openAppCommand.text

    Kirigami.FormLayout {
        ComboBox {
            id: examTargetBox
            Kirigami.FormData.label: "Geri sayım hedefi:"
            textRole: "text"
            valueRole: "value"
            model: [
                { value: "TYT", text: "TYT" },
                { value: "AYT", text: "AYT" },
                { value: "YDT", text: "YDT" }
            ]
        }

        Label {
            text: "Sınav tarihleri Çalışma Defteri uygulamasından okunur."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        ComboBox {
            id: panelStyleBox
            Kirigami.FormData.label: "Panel görünümü:"
            textRole: "text"
            valueRole: "value"
            model: [
                { value: "iconDays", text: "Simge + gün sayısı" },
                { value: "days", text: "Yalnızca gün sayısı" },
                { value: "titleDays", text: "Başlık + gün sayısı" }
            ]
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        TextField {
            id: openAppCommand
            Kirigami.FormData.label: "Uygulamayı açma komutu:"
            placeholderText: "calisma-defteri"
        }

        Label {
            text: "Boş bırakılırsa 'calisma-defteri' kullanılır."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
        }
    }
}
