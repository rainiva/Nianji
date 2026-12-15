package com.app.nianji.domain

enum class ScheduleKind {
    EVERY_DAY,
    WEEKLY,
    LUNAR_FIRST_FIFTEENTH,
    LUNAR_TEN_FAST,
    LUNAR_CUSTOM,
}

data class ScheduleSpec(
    val kind: ScheduleKind,
    val weekdays: List<Int>? = null,
    val lunarDays: List<Int>? = null,
)

data class ScheduleVersion(
    val effectiveFrom: LocalDate,
    val spec: ScheduleSpec,
)

data class PauseSpan(
    val startDate: LocalDate,
    val resumeDate: LocalDate?,
)

data class ScheduleChange(
    val overwrite: Boolean,
    val dropped: List<LocalDate>,
)

data class ScheduleMove(
    val from: LocalDate,
    val to: LocalDate,
)

data class ScheduleRebase(
    val dropped: List<LocalDate>,
    val moved: ScheduleMove?,
)

val EVERY_DAY_SCHEDULE: ScheduleSpec = ScheduleSpec(ScheduleKind.EVERY_DAY)

private fun normalizeIntList(values: List<Int>?, min: Int, max: Int, label: String): List<Int> {
    if (values.isNullOrEmpty()) {
        throw RuleViolation("INVALID_SCHEDULE", "$label must contain at least one day")
    }
    val seen = HashSet<Int>(values.size)
    for (value in values) {
        if (value !in min..max) {
            throw RuleViolation("INVALID_SCHEDULE", "$label day out of range: $value")
        }
        seen.add(value)
    }
    return seen.sorted()
}

fun validateScheduleSpec(spec: ScheduleSpec): ScheduleSpec = when (spec.kind) {
    ScheduleKind.EVERY_DAY -> EVERY_DAY_SCHEDULE
    ScheduleKind.LUNAR_FIRST_FIFTEENTH -> ScheduleSpec(ScheduleKind.LUNAR_FIRST_FIFTEENTH)
    ScheduleKind.LUNAR_TEN_FAST -> ScheduleSpec(ScheduleKind.LUNAR_TEN_FAST)
    ScheduleKind.WEEKLY -> {
        val days = normalizeIntList(spec.weekdays, 1, 7, "WEEKLY")
        if (days.size == 7) EVERY_DAY_SCHEDULE else ScheduleSpec(ScheduleKind.WEEKLY, weekdays = days)
    }
    ScheduleKind.LUNAR_CUSTOM -> {
        val days = normalizeIntList(spec.lunarDays, 1, 30, "LUNAR_CUSTOM")
        ScheduleSpec(ScheduleKind.LUNAR_CUSTOM, lunarDays = days)
    }
}

fun serializeScheduleSpec(spec: ScheduleSpec): String {
    val valid = validateScheduleSpec(spec)
    return when (valid.kind) {
        ScheduleKind.WEEKLY ->
            """{"kind":"WEEKLY","weekdays":[${valid.weekdays.orEmpty().joinToString(",")}]}"""
        ScheduleKind.LUNAR_CUSTOM ->
            """{"kind":"LUNAR_CUSTOM","lunarDays":[${valid.lunarDays.orEmpty().joinToString(",")}]}"""
        else -> """{"kind":"${valid.kind.name}"}"""
    }
}

private const val MAX_JSON_DEPTH: Int = 64

private class ScheduleJsonParser(private val text: String) {
    private var pos = 0
    private var depth = 0

    fun parseTopLevel(): Any? {
        skipWs()
        val value = readValue()
        expectEof()
        return value
    }

    private fun readValue(): Any? = when (peek()) {
        '"' -> readString()
        '[' -> readArray()
        '{' -> readObject()
        't' -> readLiteral("true", true)
        'f' -> readLiteral("false", false)
        'n' -> readLiteral("null", null)
        else -> readNumber()
    }

    private fun readObject(): Map<String, Any?> {
        if (++depth > MAX_JSON_DEPTH) bad()
        pos += 1
        skipWs()
        val map = LinkedHashMap<String, Any?>()
        if (peek() == '}') {
            pos += 1
            depth -= 1
            return map
        }
        while (true) {
            skipWs()
            val key = readString()
            skipWs()
            if (peek() != ':') bad()
            pos += 1
            skipWs()
            map[key] = readValue()
            skipWs()
            when (peek()) {
                ',' -> pos += 1
                '}' -> {
                    pos += 1
                    depth -= 1
                    return map
                }
                else -> bad()
            }
        }
    }

    private fun readArray(): List<Any?> {
        if (++depth > MAX_JSON_DEPTH) bad()
        pos += 1
        skipWs()
        val list = ArrayList<Any?>()
        if (peek() == ']') {
            pos += 1
            depth -= 1
            return list
        }
        while (true) {
            skipWs()
            list.add(readValue())
            skipWs()
            when (peek()) {
                ',' -> pos += 1
                ']' -> {
                    pos += 1
                    depth -= 1
                    return list
                }
                else -> bad()
            }
        }
    }

    private fun readString(): String {
        if (peek() != '"') bad()
        pos += 1
        val sb = StringBuilder()
        while (pos < text.length) {
            val ch = text[pos++]
            if (ch == '"') return sb.toString()
            if (ch < ' ') bad()
            if (ch == '\\') {
                if (pos >= text.length) bad()
                when (val esc = text[pos++]) {
                    '"', '\\', '/' -> sb.append(esc)
                    'b' -> sb.append('\b')
                    'f' -> sb.append('\u000C')
                    'n' -> sb.append('\n')
                    'r' -> sb.append('\r')
                    't' -> sb.append('\t')
                    'u' -> {
                        if (pos + 4 > text.length) bad()
                        var code = 0
                        for (i in 0 until 4) {
                            val digit = asciiHexDigit(text[pos + i])
                            if (digit < 0) bad()
                            code = (code shl 4) or digit
                        }
                        pos += 4
                        sb.append(code.toChar())
                    }
                    else -> bad()
                }
            } else {
                sb.append(ch)
            }
        }
        bad()
    }

    private fun readLiteral(expected: String, result: Any?): Any? {
        if (!text.startsWith(expected, pos)) bad()
        pos += expected.length
        return result
    }

    private fun readNumber(): Number {
        val start = pos
        if (peek() == '-') pos += 1
        if (pos >= text.length || !isAsciiDigit(text[pos])) bad()
        if (text[pos] == '0') {
            pos += 1
        } else {
            while (pos < text.length && isAsciiDigit(text[pos])) pos += 1
        }
        var isFloat = false
        if (pos < text.length && text[pos] == '.') {
            isFloat = true
            pos += 1
            if (pos >= text.length || !isAsciiDigit(text[pos])) bad()
            while (pos < text.length && isAsciiDigit(text[pos])) pos += 1
        }
        if (pos < text.length && (text[pos] == 'e' || text[pos] == 'E')) {
            isFloat = true
            pos += 1
            if (pos < text.length && (text[pos] == '+' || text[pos] == '-')) pos += 1
            if (pos >= text.length || !isAsciiDigit(text[pos])) bad()
            while (pos < text.length && isAsciiDigit(text[pos])) pos += 1
        }
        val token = text.substring(start, pos)
        return if (isFloat) {
            token.toDoubleOrNull() ?: bad()
        } else {
            token.toLongOrNull() ?: token.toDoubleOrNull() ?: bad()
        }
    }

    private fun isAsciiDigit(ch: Char): Boolean = ch in '0'..'9'

    private fun asciiHexDigit(ch: Char): Int = when (ch) {
        in '0'..'9' -> ch - '0'
        in 'a'..'f' -> ch - 'a' + 10
        in 'A'..'F' -> ch - 'A' + 10
        else -> -1
    }

    private fun skipWs() {
        while (pos < text.length) {
            val ch = text[pos]
            if (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n') pos += 1 else break
        }
    }

    private fun peek(): Char = if (pos < text.length) text[pos] else '\u0000'

    private fun expectEof() {
        skipWs()
        if (pos != text.length) bad()
    }

    private fun bad(): Nothing = throw RuleViolation("INVALID_SCHEDULE", "Malformed schedule JSON: $text")
}

private fun parseStrictIntList(raw: Any?, label: String): List<Int> {
    if (raw !is List<*> || raw.isEmpty()) {
        throw RuleViolation("INVALID_SCHEDULE", "$label must contain at least one day")
    }
    return raw.map { item ->
        when (item) {
            is Long -> {
                if (item < Int.MIN_VALUE || item > Int.MAX_VALUE) {
                    throw RuleViolation("INVALID_SCHEDULE", "$label day out of range: $item")
                }
                item.toInt()
            }
            is Double -> {
                val asInt = item.toInt()
                if (!item.isFinite() || item != asInt.toDouble()) {
                    throw RuleViolation("INVALID_SCHEDULE", "$label day out of range: $item")
                }
                asInt
            }
            else -> throw RuleViolation("INVALID_SCHEDULE", "$label day out of range: $item")
        }
    }
}

fun parseScheduleSpec(json: String): ScheduleSpec {
    val raw = ScheduleJsonParser(json).parseTopLevel()
    if (raw !is Map<*, *>) {
        throw RuleViolation("INVALID_SCHEDULE", "Schedule JSON must be an object: $json")
    }
    val rawKind = raw["kind"] as? String
        ?: throw RuleViolation("INVALID_SCHEDULE", "Unknown schedule kind: ${raw["kind"]}")
    val kind = ScheduleKind.entries.firstOrNull { it.name == rawKind }
        ?: throw RuleViolation("INVALID_SCHEDULE", "Unknown schedule kind: $rawKind")
    val spec = when (kind) {
        ScheduleKind.WEEKLY -> ScheduleSpec(kind, weekdays = parseStrictIntList(raw["weekdays"], "WEEKLY"))
        ScheduleKind.LUNAR_CUSTOM -> ScheduleSpec(kind, lunarDays = parseStrictIntList(raw["lunarDays"], "LUNAR_CUSTOM"))
        else -> ScheduleSpec(kind)
    }
    return validateScheduleSpec(spec)
}

fun sameScheduleSpec(left: ScheduleSpec, right: ScheduleSpec): Boolean =
    serializeScheduleSpec(left) == serializeScheduleSpec(right)

fun scheduleOn(versions: List<ScheduleVersion>, date: LocalDate): ScheduleSpec {
    var found: ScheduleVersion? = null
    for (version in versions) {
        if (version.effectiveFrom <= date && (found == null || version.effectiveFrom > found.effectiveFrom)) {
            found = version
        }
    }
    return found?.spec ?: EVERY_DAY_SCHEDULE
}

fun scheduleChangeEffects(versions: List<ScheduleVersion>, effectiveFrom: LocalDate): ScheduleChange = ScheduleChange(
    overwrite = versions.any { it.effectiveFrom == effectiveFrom },
    dropped = versions.filter { it.effectiveFrom > effectiveFrom }.map { it.effectiveFrom }.sorted(),
)

fun rebaseScheduleVersions(
    versions: List<ScheduleVersion>,
    oldActiveFrom: LocalDate,
    newActiveFrom: LocalDate,
): ScheduleRebase {
    if (versions.isEmpty() || oldActiveFrom == newActiveFrom) {
        return ScheduleRebase(dropped = emptyList(), moved = null)
    }
    var first = versions[0]
    for (version in versions) {
        if (version.effectiveFrom < first.effectiveFrom) first = version
    }
    if (newActiveFrom < oldActiveFrom) {
        return if (first.effectiveFrom <= oldActiveFrom) {
            ScheduleRebase(dropped = emptyList(), moved = ScheduleMove(first.effectiveFrom, newActiveFrom))
        } else {
            ScheduleRebase(dropped = emptyList(), moved = null)
        }
    }
    var kept: ScheduleVersion? = null
    for (version in versions) {
        if (version.effectiveFrom <= newActiveFrom && (kept == null || version.effectiveFrom > kept.effectiveFrom)) {
            kept = version
        }
    }
    val keptDate = kept?.effectiveFrom ?: return ScheduleRebase(dropped = emptyList(), moved = null)
    return ScheduleRebase(
        dropped = versions.filter { it.effectiveFrom < keptDate }.map { it.effectiveFrom }.sorted(),
        moved = if (keptDate == newActiveFrom) null else ScheduleMove(keptDate, newActiveFrom),
    )
}

fun isScheduledOn(spec: ScheduleSpec, date: LocalDate, lunarOf: (LocalDate) -> LunarDay): Boolean = when (spec.kind) {
    ScheduleKind.EVERY_DAY -> true
    ScheduleKind.WEEKLY -> spec.weekdays.orEmpty().contains(isoWeekday(date))
    ScheduleKind.LUNAR_FIRST_FIFTEENTH -> {
        val lunar = lunarOf(date)
        lunar.day == 1 || lunar.day == 15
    }
    ScheduleKind.LUNAR_TEN_FAST -> isTenFastDay(lunarOf(date))
    ScheduleKind.LUNAR_CUSTOM -> {
        val lunar = lunarOf(date)
        val days = spec.lunarDays.orEmpty()
        days.contains(lunar.day) || (lunar.smallMonth && lunar.day == 29 && days.contains(30))
    }
}

fun isPausedOn(pauses: List<PauseSpan>, date: LocalDate): Boolean =
    pauses.any { pause -> pause.startDate <= date && (pause.resumeDate == null || date < pause.resumeDate) }

fun checkPauseInput(startDate: LocalDate, resumeDate: LocalDate?, today: LocalDate) {
    if (!isValidLocalDate(startDate)) throw RuleViolation("INVALID_DATE", "Invalid pause start date: $startDate")
    if (resumeDate != null && !isValidLocalDate(resumeDate)) {
        throw RuleViolation("INVALID_DATE", "Invalid pause resume date: $resumeDate")
    }
    if (startDate < today) {
        throw RuleViolation("PAST_PAUSE_START", "Pause start date cannot be earlier than today")
    }
    if (resumeDate != null && resumeDate <= startDate) {
        throw RuleViolation("INVALID_PAUSE_RANGE", "Pause resume date must be strictly after start date")
    }
}

fun validatePauseSpans(pauses: List<PauseSpan>) {
    var openCount = 0
    for (pause in pauses) {
        if (!isValidLocalDate(pause.startDate)) {
            throw RuleViolation("INVALID_DATE", "Invalid pause start date: ${pause.startDate}")
        }
        if (pause.resumeDate != null) {
            if (!isValidLocalDate(pause.resumeDate)) {
                throw RuleViolation("INVALID_DATE", "Invalid pause resume date: ${pause.resumeDate}")
            }
            if (pause.resumeDate <= pause.startDate) {
                throw RuleViolation("INVALID_PAUSE_RANGE", "Pause resume date must be strictly after start date")
            }
        } else {
            openCount += 1
        }
    }
    if (openCount > 1) {
        throw RuleViolation("PAUSE_OVERLAP", "A task cannot have more than one open-ended pause")
    }
    val sorted = pauses.sortedWith { a, b ->
        when {
            a.startDate != b.startDate -> a.startDate.compareTo(b.startDate)
            a.resumeDate == b.resumeDate -> 0
            a.resumeDate == null -> 1
            b.resumeDate == null -> -1
            else -> a.resumeDate.compareTo(b.resumeDate)
        }
    }
    for (i in 1 until sorted.size) {
        val prev = sorted[i - 1]
        val curr = sorted[i]
        if (prev.resumeDate == null || curr.startDate < prev.resumeDate) {
            throw RuleViolation("PAUSE_OVERLAP", "Overlapping pause spans around ${curr.startDate}")
        }
    }
}
