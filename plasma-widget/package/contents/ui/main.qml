import QtQuick
import QtQuick.Layouts
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasma5support as P5Support
import org.kde.kirigami as Kirigami
import "YksData.js" as YksData

PlasmoidItem {
    id: root

    // The card draws its own background, so the Plasma applet frame is removed.
    // This is what makes the countdown card sit directly on the desktop (and
    // keeps the panel view minimalist) without a second surrounding box.
    Plasmoid.backgroundHints: PlasmaCore.Types.NoBackground

    // ---- Data read from the desktop application (read-only) ----
    property string examDateKey: ""
    property string accentName: "green"
    property bool dataLoaded: false
    property string dataError: ""

    // ---- Derived exam dates ----
    // The application stores a single exam date. TYT uses it directly; AYT and
    // YDT run on the following day, matching the app's wording
    // (`yks.tytFirstDay`: "TYT 19 Haziran · AYT / YDT 20 Haziran").
    readonly property string tytDate: examDateKey
    readonly property string aytDate: YksData.addDays(examDateKey, 1)
    readonly property string ydtDate: YksData.addDays(examDateKey, 1)

    readonly property string targetDate: {
        switch (plasmoid.configuration.examTarget) {
        case "AYT":
            return aytDate
        case "YDT":
            return ydtDate
        default:
            return tytDate
        }
    }

    property int daysRemaining: 0

    readonly property color accentColor: YksData.accentColor(accentName)

    // ---- Representation switching ----
    readonly property bool planar: Plasmoid.formFactor === PlasmaCore.Types.Planar
    readonly property bool verticalPanel: Plasmoid.formFactor === PlasmaCore.Types.Vertical
    readonly property bool compactMode: !planar && !expanded

    preferredRepresentation: planar ? fullRepresentation : null

    // ---- Wallpaper item (desktop only), used for the optional blur ----
    // Mirrors the way Plasma's own applet container reaches the wallpaper.
    readonly property var wallpaperItem: {
        if (!planar) {
            return null
        }
        var containment = Plasmoid.containment
        if (containment && containment.wallpaperGraphicsObject) {
            return containment.wallpaperGraphicsObject
        }
        var item = root.parent
        while (item) {
            if (item.layout && item.layout.containmentItem && item.layout.containmentItem.wallpaper) {
                return item.layout.containmentItem.wallpaper
            }
            item = item.parent
        }
        return null
    }

    // The applet container sizes the widget from these Layout properties. The
    // full (desktop/popup) card is exactly as big as its content needs.
    readonly property real fullWidth: fullRepresentationItem
        ? fullRepresentationItem.implicitWidth
        : Kirigami.Units.gridUnit * 13
    readonly property real fullHeight: fullRepresentationItem
        ? fullRepresentationItem.implicitHeight
        : Kirigami.Units.gridUnit * 7

    // The full card can be shrunk to 60% of its natural size (the content scales
    // down with it) and grown without limit, so Plasma's native resize handles
    // can adjust both dimensions freely. The compact (panel) representation
    // keeps its own fixed hints.
    readonly property real minFullScale: 0.6

    Layout.minimumWidth: compactMode ? 0 : fullWidth * minFullScale
    Layout.preferredWidth: compactMode
        ? (verticalPanel ? Kirigami.Units.gridUnit * 2.4 : Kirigami.Units.gridUnit * 3.8)
        : fullWidth
    Layout.minimumHeight: compactMode ? 0 : fullHeight * minFullScale
    Layout.preferredHeight: compactMode
        ? (verticalPanel ? Kirigami.Units.gridUnit * 4 : Kirigami.Units.gridUnit * 2.4)
        : fullHeight

    // ---- Bridge to the read-only Rust helper ----
    readonly property string helperPath: {
        var url = Qt.resolvedUrl("../bin/yks-widget-helper")
        var path = url.toString()
        if (path.indexOf("file://") === 0) {
            path = path.substring(7)
        }
        return path
    }

    function shellQuote(value) {
        return "'" + String(value).replace(/'/g, "'\\''") + "'"
    }

    function refreshDays() {
        daysRemaining = YksData.daysUntil(targetDate)
    }

    function syncFromApp() {
        if (helperPath.length === 0) {
            dataError = "Yardımcı bileşen yolu bulunamadı."
            return
        }
        helperSource.connectSource(shellQuote(helperPath))
    }

    function applyHelperOutput(raw) {
        var text = String(raw || "").trim()
        if (text.length === 0) {
            dataError = "Yardımcı bileşen çıktı vermedi."
            return
        }
        var parsed
        try {
            parsed = JSON.parse(text)
        } catch (error) {
            dataError = "Yardımcı çıktısı okunamadı."
            return
        }
        if (!parsed || parsed.ok !== true) {
            dataError = parsed && parsed.error ? String(parsed.error) : "YKS verisi okunamadı."
            return
        }
        dataError = ""
        examDateKey = YksData.isValidDateKey(parsed.date) ? parsed.date : ""
        accentName = typeof parsed.accent === "string" && parsed.accent.length > 0 ? parsed.accent : "green"
        dataLoaded = true
        refreshDays()
    }

    function openApplication() {
        var command = String(plasmoid.configuration.openAppCommand || "").trim()
        if (command.length === 0) {
            command = "calisma-defteri"
        }
        launcherSource.connectSource(command)
    }

    P5Support.DataSource {
        id: helperSource
        engine: "executable"
        connectedSources: []
        onNewData: (sourceName, data) => {
            applyHelperOutput(data["stdout"])
            disconnectSource(sourceName)
        }
    }

    P5Support.DataSource {
        id: launcherSource
        engine: "executable"
        connectedSources: []
        onNewData: (sourceName, data) => {
            disconnectSource(sourceName)
        }
    }

    // Recompute the day count every minute so it flips at local midnight.
    Timer {
        interval: 60000
        repeat: true
        running: true
        onTriggered: root.refreshDays()
    }

    // Re-read the application database periodically. This is a light, short
    // process spawn (no daemon, no busy loop) that keeps the widget in sync
    // while the application is open.
    Timer {
        interval: 300000
        repeat: true
        running: true
        onTriggered: root.syncFromApp()
    }

    onTargetDateChanged: refreshDays()

    Connections {
        target: root
        function onExpandedChanged() {
            if (root.expanded) {
                root.syncFromApp()
            }
        }
    }

    Component.onCompleted: {
        syncFromApp()
        refreshDays()
    }

    toolTipMainText: "YKS Geri Sayım"
    toolTipSubText: {
        if (targetDate.length === 0) {
            return "Sınav tarihi okunamadı."
        }
        return plasmoid.configuration.examTarget + ": " + daysRemaining + " gün · " + YksData.formatExamDate(targetDate)
    }

    Plasmoid.contextualActions: [
        PlasmaCore.Action {
            text: "Yenile"
            icon.name: "view-refresh"
            onTriggered: root.syncFromApp()
        },
        PlasmaCore.Action {
            text: "Uygulamayı aç"
            icon.name: "system-run"
            onTriggered: root.openApplication()
        }
    ]

    compactRepresentation: CompactRepresentation {
        state: root
    }

    fullRepresentation: FullRepresentation {
        state: root
    }
}
