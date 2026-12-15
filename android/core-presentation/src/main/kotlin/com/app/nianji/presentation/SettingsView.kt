package com.app.nianji.presentation

import com.app.nianji.application.ColorMode

enum class AppearanceSwitch {
    DARK,
    FOLLOW_SYSTEM,
}

data class AppearanceSwitches(
    val dark: Boolean,
    val darkEnabled: Boolean,
    val followSystem: Boolean,
)

fun appearanceSwitches(mode: ColorMode): AppearanceSwitches = AppearanceSwitches(
    dark = mode == ColorMode.DARK,
    darkEnabled = mode != ColorMode.SYSTEM,
    followSystem = mode == ColorMode.SYSTEM,
)

/** 跟随系统时深色模式不可选；关掉任一个为浅色；打开跟随系统为跟随；与当前状态相同的回调不改变状态。 */
fun nextColorMode(current: ColorMode, changed: AppearanceSwitch, on: Boolean): ColorMode {
    val switches = appearanceSwitches(current)
    if (changed == AppearanceSwitch.DARK && !switches.darkEnabled) return current
    val wasOn = if (changed == AppearanceSwitch.DARK) switches.dark else switches.followSystem
    if (wasOn == on) return current
    if (!on) return ColorMode.LIGHT
    return if (changed == AppearanceSwitch.DARK) ColorMode.DARK else ColorMode.SYSTEM
}

fun dayStartLabel(hour: Int): String =
    if (hour == 0) "0 点（午夜）" else "凌晨 $hour 点"

fun dayStartExample(hour: Int): String =
    if (hour == 0) "过了 0 点即算新的一天" else "凌晨 ${hour - 1}:30 记的数仍算在前一天"

fun dayStartExplanation(hour: Int): String {
    val introduction = if (hour == 0) "一天从午夜开始算。" else "一天从凌晨 $hour 点开始算。"
    return "$introduction${dayStartExample(hour)}。"
}

const val DAY_START_NOTE: String = "只影响之后的新记录，已有记录的日期不变。"

fun taskSummary(active: Int, archived: Int): String {
    if (active == 0 && archived == 0) return "还没有日课"
    return if (archived == 0) "$active 项" else "$active 项 · 归档 $archived"
}

fun scriptureSummary(count: Int): String =
    if (count == 0) "还没有经典" else "$count 部"
