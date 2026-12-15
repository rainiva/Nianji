package com.app.nianji.presentation

/** 首次加载不播放行增减过渡；只比较稳定日课标识，不把排序视为增减。 */
fun rowSetChanged(oldIds: List<String>, newIds: List<String>): Boolean {
    if (oldIds.isEmpty()) return false
    val oldSet = oldIds.toSet()
    val newSet = newIds.toSet()
    if (oldSet.size != newSet.size) return true
    return oldIds.any { it !in newSet }
}
