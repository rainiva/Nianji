package com.app.nianji.infrastructure

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.app.nianji.BuildConfig
import com.app.nianji.presentation.feedbackUrl

private const val ALLOWED_FEEDBACK_HOST: String = "feedback.ibooks.cc"
private val ALLOWED_VERSION_VALUE_RE = Regex("^[A-Za-z0-9._%~+-]+$")

/** 纯字符串白名单校核：仅放行 https + feedback.ibooks.cc 且最多携带单参数 v。 */
internal fun isAllowedFeedbackUrl(url: String): Boolean {
    val sep = url.indexOf("://")
    if (sep <= 0) return false
    if (!url.substring(0, sep).equals("https", ignoreCase = true)) return false
    val rest = url.substring(sep + 3)
    if (rest.isEmpty() || rest.any { it.isWhitespace() } || rest.contains('#')) return false
    val pathStart = rest.indexOfAny(charArrayOf('/', '?'))
    val authority = if (pathStart < 0) rest else rest.substring(0, pathStart)
    if (!authority.equals(ALLOWED_FEEDBACK_HOST, ignoreCase = true)) return false
    if (pathStart < 0) return true
    val tail = rest.substring(pathStart)
    if (tail == "/") return true
    val query = when {
        tail.startsWith("/?") -> tail.substring(2)
        tail.startsWith("?") -> tail.substring(1)
        else -> return false
    }
    if (!query.startsWith("v=")) return false
    val versionPart = query.substring(2)
    return versionPart.isNotEmpty() && ALLOWED_VERSION_VALUE_RE.matches(versionPart)
}

/**
 * 念迹安卓端唯一允许调起外部浏览器的入口：
 * 仅打开 https://feedback.ibooks.cc/ 反馈网页（仅附带 App 版本号，绝不携带设备或用户标识）。
 */
fun openFeedbackPage(context: Context, versionName: String): Boolean {
    val target = feedbackUrl(versionName)
    if (!isAllowedFeedbackUrl(target)) return false
    val uri = Uri.parse(target)
    if (uri.scheme?.lowercase() != "https" || uri.host?.lowercase() != ALLOWED_FEEDBACK_HOST) {
        return false
    }
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
        addCategory(Intent.CATEGORY_BROWSABLE)
        if (context !is Activity) {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
    return runCatching {
        context.startActivity(intent)
        true
    }.getOrDefault(false)
}

/** 读取当前安装包版本名（优先编译期 BuildConfig，零弃用 API 与异常风险）。 */
fun readAppVersionName(): String = BuildConfig.VERSION_NAME.trim()
