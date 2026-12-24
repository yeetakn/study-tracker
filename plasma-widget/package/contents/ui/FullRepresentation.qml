import QtQuick
import QtQuick.Layouts
import QtQuick.Effects
import org.kde.kirigami as Kirigami
import org.kde.plasma.core as PlasmaCore

// Minimal countdown card: the YKS countdown on its own, sized to its content.
// Used on the desktop and inside the panel popup.
Item {
    id: fullRoot

    property var state

    readonly property var cfg: plasmoid.configuration

    // Desktop (planar) vs panel popup. Desktop-only effects (wallpaper blur)
    // are never forced on the panel.
    readonly property bool onDesktop: plasmoid.formFactor === PlasmaCore.Types.Planar

    // ---- Dark / light ----
    readonly property bool darkMode: {
        switch (cfg.colorScheme) {
        case "dark":
            return true
        case "light":
            return false
        default:
            return Kirigami.Theme.backgroundColor.hslLightness < 0.5
        }
    }

    // ---- Accent ----
    readonly property color accent: {
        switch (cfg.accentMode) {
        case "system":
            return Kirigami.Theme.highlightColor
        case "custom":
            return cfg.customAccent
        default:
            return state ? state.accentColor : "#356a46"
        }
    }
    readonly property color accentBorder: Qt.rgba(accent.r, accent.g, accent.b, darkMode ? 0.45 : 0.30)

    // ---- Colours ----
    // The accent can be used as the card background ("accent" background mode),
    // so the accent colour drives the background instead of only the border.
    readonly property bool accentBackground: cfg.backgroundMode === "accent"
    readonly property color cardBaseColor: accentBackground
        ? accent
        : (cfg.useCustomBackground ? cfg.backgroundColor : (darkMode ? "#172438" : "#ffffff"))
    // Text follows the card lightness so it stays readable with any background
    // colour, unless the user overrides it. The default dark/light palette is
    // kept identical to the original card design.
    readonly property bool effectiveDark: accentBackground
        ? (accent.hslLightness < 0.5)
        : (cfg.useCustomBackground ? (cfg.backgroundColor.hslLightness < 0.5) : darkMode)
    // Auto-contrast text palette. When the accent is the background the Plasma
    // theme's text colour cannot be trusted (a dark theme with a light accent
    // would give light text on a light card), so a fixed dark/light palette is
    // used for that mode.
    readonly property color autoPrimaryText: accentBackground
        ? (effectiveDark ? "#f4f7f5" : "#1b2733")
        : (effectiveDark ? "#f4f7f5" : Kirigami.Theme.textColor)
    readonly property color autoSecondaryText: accentBackground
        ? (effectiveDark ? "#c3d6c8" : "#4b5563")
        : (effectiveDark ? "#c3d6c8" : Kirigami.Theme.disabledTextColor)
    readonly property color autoMutedText: effectiveDark ? "#8fa3b8" : "#64748b"
    readonly property color primaryText: cfg.useCustomTextColor
        ? cfg.textColor
        : autoPrimaryText
    readonly property color secondaryText: cfg.useCustomTextColor
        ? Qt.rgba(cfg.textColor.r, cfg.textColor.g, cfg.textColor.b, 0.78)
        : autoSecondaryText
    readonly property color mutedText: cfg.useCustomTextColor
        ? Qt.rgba(cfg.textColor.r, cfg.textColor.g, cfg.textColor.b, 0.58)
        : autoMutedText

    // ---- Background mode ----
    readonly property real fillOpacity: {
        switch (cfg.backgroundMode) {
        case "transparent":
            return 0
        case "opaque":
        case "accent":
            return 1
        default:
            return Math.max(0, Math.min(1, cfg.opacity / 100))
        }
    }
    readonly property var wallpaperItem: state ? state.wallpaperItem : null
    readonly property bool blurActive: onDesktop
        && (cfg.blurEnabled || cfg.backgroundMode === "blur")
        && wallpaperItem !== null
        && wallpaperItem !== undefined
        && wallpaperItem.width > 0

    // ---- Content ----
    readonly property string labelText: cfg.labelText
    readonly property bool showLabel: cfg.showLabel && labelText.length > 0
    readonly property bool showDays: cfg.showDays
    readonly property bool showDaysWord: cfg.showDaysWord
    readonly property bool showDate: cfg.showDate

    readonly property string targetDate: state ? state.targetDate : ""
    readonly property int daysRemaining: state ? state.daysRemaining : 0

    // ---- Typography / geometry ----
    // Base (scale-1) text sizes: the user's scale settings are applied here and
    // the card-size factor below is applied on top as a visual transform, so the
    // default appearance stays exactly the same as before.
    readonly property real baseNumberPixelSize: Math.round(Kirigami.Units.gridUnit * 3.1 * cfg.numberScale / 100)
    readonly property real baseLabelPointSize: Kirigami.Theme.smallFont.pointSize * cfg.labelScale / 100
    readonly property real baseDatePointSize: Kirigami.Theme.smallFont.pointSize * cfg.dateScale / 100
    readonly property real pad: Math.round(Kirigami.Units.largeSpacing * cfg.paddingScale / 100)
    readonly property real cardRadius: cfg.cornerRadius

    // Transparent spacing around the card. Nothing paints this area (the applet
    // frame stays removed), so it only gives the card breathing room and never
    // adds a background, border or shadow. Independent horizontal/vertical.
    readonly property real outerPadH: Math.max(0, cfg.paddingHorizontal)
    readonly property real outerPadV: Math.max(0, cfg.paddingVertical)

    // Natural (scale-1) card size: the content's own size plus the inner padding.
    // Measured from a hidden scale-1 copy so it never depends on the current
    // widget size (no feedback loop with `contentScale`).
    readonly property real naturalCardWidth: measureContent.implicitWidth + pad * 2
    readonly property real naturalCardHeight: measureContent.implicitHeight + pad * 2

    // The card fills the applet minus the transparent padding, so resizing the
    // widget grows the card instead of leaving empty space around it.
    readonly property real cardWidth: Math.max(0, width - outerPadH * 2)
    readonly property real cardHeight: Math.max(0, height - outerPadV * 2)

    // The content scales with the card so it stays proportional at any size. At
    // the natural size the factor is 1 (unchanged appearance); the lower bound
    // only guards against a degenerate (zero-sized) first layout pass.
    readonly property real contentScale: {
        if (naturalCardWidth <= 0 || naturalCardHeight <= 0) {
            return 1
        }
        return Math.max(0.5, Math.min(cardWidth / naturalCardWidth, cardHeight / naturalCardHeight))
    }

    // The natural size is the preferred size; no maximum is set, so Plasma's
    // native resize handles can grow the widget freely. The effective minimum
    // (60% of natural) is defined on the PlasmoidItem in main.qml.
    implicitWidth: naturalCardWidth + outerPadH * 2
    implicitHeight: naturalCardHeight + outerPadV * 2
    Layout.minimumWidth: implicitWidth
    Layout.preferredWidth: implicitWidth
    Layout.minimumHeight: implicitHeight
    Layout.preferredHeight: implicitHeight

    // Hidden scale-1 copy used only to measure the natural content size.
    CardContent {
        id: measureContent
        host: fullRoot
        scaleFactor: 1
        visible: false
    }

    // ---- Blurred wallpaper behind the card (desktop only) ----
    // Mirrors the way Plasma blurs the wallpaper behind desktop widgets: a
    // ShaderEffectSource samples the wallpaper, MultiEffect blurs it, and a
    // rounded-rectangle mask keeps the blur inside the card shape.
    Loader {
        id: blurLoader
        anchors.fill: card
        active: fullRoot.blurActive
        sourceComponent: blurComponent
    }

    Component {
        id: blurComponent

        Item {
            anchors.fill: parent

            ShaderEffectSource {
                id: wallpaperSource
                anchors.fill: parent
                sourceItem: fullRoot.wallpaperItem
                sourceRect: {
                    var origin = wallpaperSource.mapToItem(fullRoot.wallpaperItem, 0, 0)
                    return Qt.rect(origin.x, origin.y, wallpaperSource.width, wallpaperSource.height)
                }
                live: true
                hideSource: false
            }

            MultiEffect {
                anchors.fill: parent
                source: wallpaperSource
                autoPaddingEnabled: false
                blurEnabled: true
                blur: fullRoot.cfg.blurIntensity / 100
                blurMax: 64
                maskEnabled: true
                maskSource: blurMask
            }

            // Rounded-rectangle mask for the blur. The shape is wrapped in a
            // layered item so the mask is a real texture: a bare hidden
            // Rectangle is not rendered, which leaves the blur unmasked and
            // shows up as square patches in the card's rounded corners.
            Item {
                id: blurMask
                width: blurLoader.width
                height: blurLoader.height
                visible: false
                layer.enabled: true

                Rectangle {
                    anchors.fill: parent
                    radius: fullRoot.cardRadius
                    color: "black"
                }
            }
        }
    }

    // ---- Card ----
    // Fills the applet minus the transparent padding, so it grows with the
    // widget. The content is centred inside it.
    Rectangle {
        id: card
        anchors.fill: parent
        anchors.leftMargin: fullRoot.outerPadH
        anchors.rightMargin: fullRoot.outerPadH
        anchors.topMargin: fullRoot.outerPadV
        anchors.bottomMargin: fullRoot.outerPadV
        radius: fullRoot.cardRadius
        color: Qt.rgba(fullRoot.cardBaseColor.r, fullRoot.cardBaseColor.g,
                       fullRoot.cardBaseColor.b, fullRoot.fillOpacity)
        border.width: fullRoot.cfg.showBorder ? 1 : 0
        border.color: fullRoot.accentBorder

        CardContent {
            id: content
            host: fullRoot
            // Scale the fonts (not the item) so glyphs stay crisp as the card
            // grows; the layout keeps its natural (scale-1) measurements.
            scaleFactor: fullRoot.contentScale
            anchors.centerIn: parent
        }
    }
}
