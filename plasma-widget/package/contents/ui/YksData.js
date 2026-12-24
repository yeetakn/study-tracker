.pragma library

// Shared date/format helpers for the YKS countdown widget.
//
// The day math and date validation mirror the application's own logic in
// `src/services/yksCountdown.ts` (`daysUntil`, `isValidDateKey`) so the widget
// and the app always agree. QML's JavaScript engine has no `Intl`, so Turkish
// month names are listed explicitly instead of using `Intl.DateTimeFormat`.

var MONTHS_TR = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
]

// Mirrors ACCENT_PALETTE in `src/appearance/AppearanceContext.tsx`.
var ACCENT_COLORS = {
    green: "#356a46",
    blue: "#355f9a",
    violet: "#684b98",
    rose: "#9a4e68",
    amber: "#865619",
    teal: "#26736c"
}

function isValidDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false
    }
    var parts = value.split("-").map(Number)
    var date = new Date(parts[0], parts[1] - 1, parts[2])
    return date.getFullYear() === parts[0]
        && date.getMonth() + 1 === parts[1]
        && date.getDate() === parts[2]
}

// Whole days between today (local midnight) and the target date. Mirrors
// `daysUntil` in `src/services/yksCountdown.ts`, including its clamp at zero.
function daysUntil(targetKey, now) {
    if (!isValidDateKey(targetKey)) {
        return 0
    }
    var parts = targetKey.split("-").map(Number)
    var targetUtc = Date.UTC(parts[0], parts[1] - 1, parts[2])
    var today = now ? new Date(now.getTime()) : new Date()
    var todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
    return Math.max(0, Math.round((targetUtc - todayUtc) / 86400000))
}

function addDays(key, amount) {
    if (!isValidDateKey(key)) {
        return key
    }
    var parts = key.split("-").map(Number)
    var date = new Date(parts[0], parts[1] - 1, parts[2] + amount)
    return toKey(date)
}

function toKey(date) {
    var month = date.getMonth() + 1
    var day = date.getDate()
    return date.getFullYear() + "-"
        + (month < 10 ? "0" + month : "" + month) + "-"
        + (day < 10 ? "0" + day : "" + day)
}

// Mirrors `formatExamDate` in `src/services/yksCountdown.ts` ("19.06.2027").
function formatExamDate(key) {
    if (!isValidDateKey(key)) {
        return "—"
    }
    var parts = key.split("-").map(Number)
    var day = parts[2] < 10 ? "0" + parts[2] : "" + parts[2]
    var month = parts[1] < 10 ? "0" + parts[1] : "" + parts[1]
    return day + "." + month + "." + parts[0]
}

function accentColor(name) {
    return ACCENT_COLORS[name] || ACCENT_COLORS.green
}
