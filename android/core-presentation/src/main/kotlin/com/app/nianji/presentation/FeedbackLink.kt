package com.app.nianji.presentation

/**
 * App 外链登记：App 本身完全离线，仅经系统浏览器打开登记反馈网页，不带设备标识。
 * 隐私政策全文在安卓端内置于离线资产，不登记外部隐私网址。
 */
private const val FEEDBACK_PAGE: String = "https://feedback.ibooks.cc/"

private const val HEX_CHARS: String = "0123456789ABCDEF"

private fun isUnreservedUriByte(b: Int): Boolean =
    (b in 'A'.code..'Z'.code) ||
        (b in 'a'.code..'z'.code) ||
        (b in '0'.code..'9'.code) ||
        b == '-'.code || b == '_'.code || b == '.'.code ||
        b == '!'.code || b == '~'.code || b == '*'.code ||
        b == '\''.code || b == '('.code || b == ')'.code

private fun encodeUriComponent(value: String): String {
    val bytes = value.encodeToByteArray()
    val out = StringBuilder(bytes.size)
    for (raw in bytes) {
        val b = raw.toInt() and 0xFF
        if (isUnreservedUriByte(b)) {
            out.append(b.toChar())
        } else {
            out.append('%')
            out.append(HEX_CHARS[b ushr 4])
            out.append(HEX_CHARS[b and 0x0F])
        }
    }
    return out.toString()
}

/** 版本号读不到时传空串，网页上显示为“未知”。 */
fun feedbackUrl(version: String): String =
    if (version.isEmpty()) FEEDBACK_PAGE else "${FEEDBACK_PAGE}?v=${encodeUriComponent(version)}"
