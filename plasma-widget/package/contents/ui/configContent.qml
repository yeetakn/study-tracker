import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import QtQuick.Controls

KCM.SimpleKCM {
    id: page

    property alias cfg_showLabel: showLabel.checked
    property alias cfg_labelText: labelText.text
    property alias cfg_showDays: showDays.checked
    property alias cfg_showDaysWord: showDaysWord.checked
    property alias cfg_showDate: showDate.checked

    Kirigami.FormLayout {
        Label {
            text: "Kartın hangi parçalarının görüneceğini buradan seçin. Her parça bağımsızdır."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
            wrapMode: Text.WordWrap
            Layout.maximumWidth: Kirigami.Units.gridUnit * 22
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        CheckBox {
            id: showLabel
            Kirigami.FormData.label: "Sınav etiketi:"
            text: "Etiketi göster"
        }

        TextField {
            id: labelText
            Kirigami.FormData.label: "Etiket metni:"
            placeholderText: "TYT'YE KALAN"
            enabled: showLabel.checked
        }

        Label {
            text: "Boş bırakılırsa etiket gizlenir."
            font: Kirigami.Theme.smallFont
            opacity: 0.7
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        CheckBox {
            id: showDays
            Kirigami.FormData.label: "Geri sayım:"
            text: "Gün sayısını göster"
        }

        CheckBox {
            id: showDaysWord
            text: "Sayının yanındaki 'gün' yazısını göster"
            enabled: showDays.checked
        }

        Item {
            Kirigami.FormData.isSection: true
        }

        CheckBox {
            id: showDate
            Kirigami.FormData.label: "Sınav tarihi:"
            text: "Tarihi göster"
        }
    }
}
