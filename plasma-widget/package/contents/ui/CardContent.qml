import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.components as PlasmaComponents
import "YksData.js" as YksData

// The countdown content (label, number, date), shared by the visible card and
// the hidden natural-size measurement in FullRepresentation.qml.
//
// Text sizes are multiplied by `scaleFactor` instead of scaling the item with a
// `scale` transform: a transform rasterises the glyphs at their natural size and
// then stretches the texture, which looks pixelated when the card grows. Scaling
// the font sizes makes Qt render the glyphs at their final size, so they stay
// crisp at any widget size.
ColumnLayout {
    id: contentRoot

    // The FullRepresentation root, for colours, visibility and base sizes.
    property var host
    // 1 for the hidden measurement; the card-size factor for the visible copy.
    property real scaleFactor: 1

    spacing: 0

    PlasmaComponents.Label {
        visible: contentRoot.host.showLabel
        Layout.alignment: Qt.AlignHCenter
        text: contentRoot.host.labelText
        color: contentRoot.host.secondaryText
        font.pointSize: contentRoot.host.baseLabelPointSize * contentRoot.scaleFactor
        font.weight: Font.DemiBold
        font.letterSpacing: 1.2 * contentRoot.scaleFactor
    }

    RowLayout {
        visible: contentRoot.host.showDays || contentRoot.host.showDaysWord
        Layout.alignment: Qt.AlignHCenter
        spacing: Kirigami.Units.smallSpacing * contentRoot.scaleFactor

        PlasmaComponents.Label {
            visible: contentRoot.host.showDays
            text: contentRoot.host.daysRemaining
            color: contentRoot.host.primaryText
            font.pixelSize: contentRoot.host.baseNumberPixelSize * contentRoot.scaleFactor
            font.weight: Font.DemiBold
        }

        PlasmaComponents.Label {
            visible: contentRoot.host.showDaysWord
            text: "gün"
            color: contentRoot.host.secondaryText
            Layout.alignment: Qt.AlignBottom
            Layout.bottomMargin: Math.round(contentRoot.host.baseNumberPixelSize * contentRoot.scaleFactor * 0.16)
        }
    }

    PlasmaComponents.Label {
        visible: contentRoot.host.showDate
        Layout.alignment: Qt.AlignHCenter
        text: YksData.formatExamDate(contentRoot.host.targetDate)
        color: contentRoot.host.mutedText
        font.pointSize: contentRoot.host.baseDatePointSize * contentRoot.scaleFactor
    }
}
