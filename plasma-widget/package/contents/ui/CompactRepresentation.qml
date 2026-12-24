import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.components as PlasmaComponents

// Compact representation: shown inside the panel. It adapts to horizontal and
// vertical panels and to the configured panel style.
Item {
    id: compactRoot

    property var state

    readonly property bool vertical: plasmoid.formFactor === PlasmaCore.Types.Vertical
    readonly property int days: state ? state.daysRemaining : 0
    readonly property string style: plasmoid.configuration.panelStyle || "iconDays"
    // Panel-only: hide the small calendar icon without leaving a gap. The
    // GridLayout ignores invisible items, so the remaining content re-centres.
    readonly property bool showCalendarIcon: plasmoid.configuration.showCalendarIcon

    implicitWidth: vertical
        ? Kirigami.Units.gridUnit * 2.8
        : content.implicitWidth + Kirigami.Units.smallSpacing * 2
    implicitHeight: vertical
        ? content.implicitHeight + Kirigami.Units.smallSpacing * 2
        : Kirigami.Units.gridUnit * 2.2

    Layout.minimumWidth: implicitWidth
    Layout.minimumHeight: implicitHeight
    Layout.preferredWidth: implicitWidth
    Layout.preferredHeight: implicitHeight

    GridLayout {
        id: content
        anchors.centerIn: parent
        columns: compactRoot.vertical ? 1 : 2
        rowSpacing: 0
        columnSpacing: Kirigami.Units.smallSpacing

        Kirigami.Icon {
            visible: compactRoot.style === "iconDays" && compactRoot.showCalendarIcon
            Layout.alignment: Qt.AlignCenter
            source: "office-calendar"
            implicitWidth: Kirigami.Units.iconSizes.smallMedium
            implicitHeight: Kirigami.Units.iconSizes.smallMedium
        }

        PlasmaComponents.Label {
            visible: compactRoot.style === "titleDays"
            Layout.alignment: Qt.AlignCenter
            text: "YKS"
            font.pointSize: Kirigami.Theme.smallFont.pointSize
            font.weight: Font.DemiBold
        }

        PlasmaComponents.Label {
            Layout.alignment: Qt.AlignCenter
            text: compactRoot.days
            font.pointSize: Kirigami.Theme.defaultFont.pointSize + 1
            font.weight: Font.DemiBold
        }
    }

    TapHandler {
        onTapped: plasmoid.expanded = !plasmoid.expanded
    }
}
