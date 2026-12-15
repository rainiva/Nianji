package com.app.nianji.ui.components

import android.content.Context
import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.accessibility.AccessibilityManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalView

enum class NianjiHapticKind {
    LIGHT,
    CONFIRM,
    WARNING,
}

/** 通过 View.performHapticFeedback 触发系统原生轻触感，自动遵守系统触摸反馈设置且零废弃接口警告。 */
class NianjiHaptics(private val view: View) {
    fun perform(kind: NianjiHapticKind) {
        val constant = when (kind) {
            NianjiHapticKind.LIGHT -> HapticFeedbackConstants.CLOCK_TICK
            NianjiHapticKind.CONFIRM -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.CONFIRM
            } else {
                HapticFeedbackConstants.KEYBOARD_TAP
            }
            NianjiHapticKind.WARNING -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.REJECT
            } else {
                HapticFeedbackConstants.LONG_PRESS
            }
        }
        view.performHapticFeedback(constant)
    }
}

@Composable
fun rememberNianjiHaptics(): NianjiHaptics {
    val view = LocalView.current
    return remember(view) { NianjiHaptics(view) }
}

/** 检测读屏（TalkBack / 触摸浏览）是否处于开启状态，用于按住删除单点替代与撤销条延长停留。 */
fun isScreenReaderActive(context: Context): Boolean = runCatching {
    val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
    am != null && am.isEnabled && am.isTouchExplorationEnabled
}.getOrDefault(false)
