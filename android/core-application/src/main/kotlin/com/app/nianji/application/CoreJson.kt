package com.app.nianji.application

import java.math.BigDecimal

internal const val MAX_JSON_DEPTH: Int = 64
private const val MAX_SAFE_JSON_LONG: Long = 9_007_199_254_740_991L

internal open class JsonFormatException(message: String) : RuntimeException(message)
internal class JsonDepthException(message: String) : JsonFormatException(message)

internal object CoreJson {
    fun parse(text: String): Any? = Parser(text).parse()

    fun stringifyString(value: String): String {
        val sb = StringBuilder(value.length + 2)
        sb.append('"')
        var i = 0
        while (i < value.length) {
            val ch = value[i]
            when {
                ch == '"' -> sb.append("\\\"")
                ch == '\\' -> sb.append("\\\\")
                ch == '\b' -> sb.append("\\b")
                ch == '\u000C' -> sb.append("\\f")
                ch == '\n' -> sb.append("\\n")
                ch == '\r' -> sb.append("\\r")
                ch == '\t' -> sb.append("\\t")
                ch.code < 0x20 -> {
                    sb.append("\\u")
                    sb.append(ch.code.toString(16).padStart(4, '0'))
                }
                ch in '\uD800'..'\uDBFF' -> {
                    if (i + 1 < value.length && value[i + 1] in '\uDC00'..'\uDFFF') {
                        sb.append(ch)
                        sb.append(value[i + 1])
                        i += 1
                    } else {
                        sb.append("\\u")
                        sb.append(ch.code.toString(16).padStart(4, '0'))
                    }
                }
                ch in '\uDC00'..'\uDFFF' -> {
                    sb.append("\\u")
                    sb.append(ch.code.toString(16).padStart(4, '0'))
                }
                else -> sb.append(ch)
            }
            i += 1
        }
        sb.append('"')
        return sb.toString()
    }

    internal fun formatEcmaDouble(value: Double): String {
        if (!value.isFinite()) return "null"
        if (value == 0.0) return "0"
        val negative = value < 0.0
        val absVal = if (negative) -value else value
        val bd = BigDecimal(absVal.toString()).stripTrailingZeros()
        val digits = bd.unscaledValue().toString()
        val k = digits.length
        val n = k - bd.scale()
        val body = when {
            k <= n && n <= 21 -> digits + "0".repeat(n - k)
            n in 1..21 -> digits.substring(0, n) + "." + digits.substring(n)
            n in -5..0 -> "0." + "0".repeat(-n) + digits
            else -> {
                val mantissa = if (k == 1) digits else "${digits[0]}.${digits.substring(1)}"
                val exp = n - 1
                val sign = if (exp >= 0) "+" else ""
                "${mantissa}e$sign$exp"
            }
        }
        return if (negative) "-$body" else body
    }

    fun compareByCodePoints(a: String, b: String): Int {
        var ia = 0
        var ib = 0
        while (ia < a.length && ib < b.length) {
            val cpa = a.codePointAt(ia)
            val cpb = b.codePointAt(ib)
            if (cpa != cpb) return cpa - cpb
            ia += Character.charCount(cpa)
            ib += Character.charCount(cpb)
        }
        return (a.length - ia) - (b.length - ib)
    }

    fun stringifyCanonical(value: Any?, depth: Int = 0): String {
        if (depth > MAX_JSON_DEPTH) throw JsonDepthException("JSON nesting too deep")
        return when (value) {
            null -> "null"
            is Boolean -> if (value) "true" else "false"
            is Int -> value.toString()
            is Long -> value.toString()
            is Double -> formatEcmaDouble(value)
            is String -> stringifyString(value)
            is List<*> -> value.joinToString(prefix = "[", postfix = "]", separator = ",") {
                stringifyCanonical(it, depth + 1)
            }
            is Map<*, *> -> {
                val entries = value.entries.map { (k, v) ->
                    require(k is String) { "JSON object keys must be strings" }
                    k to v
                }.sortedWith { left, right -> compareByCodePoints(left.first, right.first) }
                entries.joinToString(prefix = "{", postfix = "}", separator = ",") { (k, v) ->
                    "${stringifyString(k)}:${stringifyCanonical(v, depth + 1)}"
                }
            }
            else -> throw JsonFormatException("Unsupported JSON value type: ${value::class.simpleName}")
        }
    }

    fun stringifyOrderedObject(pairs: List<Pair<String, Any?>>): String =
        pairs.joinToString(prefix = "{", postfix = "}", separator = ",") { (k, v) ->
            "${stringifyString(k)}:${stringifyCanonical(v, 1)}"
        }

    private class Parser(private val text: String) {
        private var pos = 0
        private var depth = 0

        fun parse(): Any? {
            skipWs()
            if (pos >= text.length) fail("Empty JSON")
            val value = readValue()
            skipWs()
            if (pos != text.length) fail("Trailing characters at $pos")
            return value
        }

        private fun readValue(): Any? = when (peek()) {
            '"' -> readString()
            '{' -> readObject()
            '[' -> readArray()
            't' -> readLiteral("true", true)
            'f' -> readLiteral("false", false)
            'n' -> readLiteral("null", null)
            else -> readNumber()
        }

        private fun readObject(): Map<String, Any?> {
            if (++depth > MAX_JSON_DEPTH) throw JsonDepthException("JSON nesting too deep")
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
                if (peek() != ':') fail("Expected ':' at $pos")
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
                    else -> fail("Expected ',' or '}' at $pos")
                }
            }
        }

        private fun readArray(): List<Any?> {
            if (++depth > MAX_JSON_DEPTH) throw JsonDepthException("JSON nesting too deep")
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
                    else -> fail("Expected ',' or ']' at $pos")
                }
            }
        }

        private fun readString(): String {
            if (peek() != '"') fail("Expected '\"' at $pos")
            pos += 1
            val sb = StringBuilder()
            while (pos < text.length) {
                val ch = text[pos++]
                if (ch == '"') return sb.toString()
                if (ch < ' ') fail("Unescaped control character in string")
                if (ch == '\\') {
                    if (pos >= text.length) fail("Unterminated escape")
                    when (val esc = text[pos++]) {
                        '"', '\\', '/' -> sb.append(esc)
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            if (pos + 4 > text.length) fail("Invalid unicode escape")
                            var code = 0
                            for (i in 0 until 4) {
                                val digit = hexDigit(text[pos + i])
                                if (digit < 0) fail("Invalid hex digit in unicode escape")
                                code = (code shl 4) or digit
                            }
                            pos += 4
                            sb.append(code.toChar())
                        }
                        else -> fail("Unknown escape \\$esc")
                    }
                } else {
                    sb.append(ch)
                }
            }
            fail("Unterminated string")
        }

        private fun readLiteral(expected: String, result: Any?): Any? {
            if (!text.startsWith(expected, pos)) fail("Unexpected token at $pos")
            pos += expected.length
            return result
        }

        private fun readNumber(): Number {
            val start = pos
            if (peek() == '-') pos += 1
            if (pos >= text.length || !isAsciiDigit(text[pos])) fail("Invalid number at $pos")
            if (text[pos] == '0') {
                pos += 1
            } else {
                while (pos < text.length && isAsciiDigit(text[pos])) pos += 1
            }
            var isFloat = false
            if (pos < text.length && text[pos] == '.') {
                isFloat = true
                pos += 1
                if (pos >= text.length || !isAsciiDigit(text[pos])) fail("Invalid fraction at $pos")
                while (pos < text.length && isAsciiDigit(text[pos])) pos += 1
            }
            if (pos < text.length && (text[pos] == 'e' || text[pos] == 'E')) {
                isFloat = true
                pos += 1
                if (pos < text.length && (text[pos] == '+' || text[pos] == '-')) pos += 1
                if (pos >= text.length || !isAsciiDigit(text[pos])) fail("Invalid exponent at $pos")
                while (pos < text.length && isAsciiDigit(text[pos])) pos += 1
            }
            val token = text.substring(start, pos)
            if (!isFloat) {
                token.toLongOrNull()?.let { return it }
            }
            val parsed = token.toDoubleOrNull() ?: fail("Invalid number: $token")
            if (parsed.isFinite() && parsed == 0.0) return 0L
            if (parsed.isFinite() && parsed % 1.0 == 0.0 &&
                parsed >= -MAX_SAFE_JSON_LONG.toDouble() && parsed <= MAX_SAFE_JSON_LONG.toDouble()
            ) {
                return parsed.toLong()
            }
            return parsed
        }

        private fun isAsciiDigit(ch: Char): Boolean = ch in '0'..'9'

        private fun hexDigit(ch: Char): Int = when (ch) {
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

        private fun fail(message: String): Nothing = throw JsonFormatException(message)
    }
}
