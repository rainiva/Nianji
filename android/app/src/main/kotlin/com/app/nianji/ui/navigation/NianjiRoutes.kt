package com.app.nianji.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.app.nianji.domain.LocalDate

enum class MainTab(val label: String) {
    TODAY("今日"),
    HISTORY("历史"),
    STATS("统计"),
}

enum class ScripturePickMode {
    SCRIPTURE,
    CHAPTER,
    MANAGE,
}

@Immutable
data class ScripturePickResult(
    val scriptureId: String,
    val title: String,
    val segmentUnit: String,
    val chapterCount: Int,
    val chapterId: String? = null,
    val chapterOrdinal: Int? = null,
    val chapterTitle: String? = null,
)

@Immutable
data class NavEntry(
    val id: Long,
    val route: NianjiRoute,
)

@Immutable
data class FreeReopenRequest(
    val date: LocalDate,
    val scriptureId: String,
    val targetTab: MainTab = MainTab.TODAY,
)

@Immutable
data class ScripturePickDelivery(
    val targetEntryId: Long,
    val result: ScripturePickResult,
)

@Immutable
data class ScriptureCreatedDelivery(
    val targetEntryId: Long,
    val scriptureId: String,
)

sealed interface NianjiRoute {
    data object TaskCreate : NianjiRoute
    data class TaskEdit(val taskId: String, val expandMore: Boolean = false) : NianjiRoute
    data object TaskManage : NianjiRoute
    data class ScripturePick(
        val mode: ScripturePickMode,
        val callerEntryId: Long? = null,
    ) : NianjiRoute
    data class ScriptureEdit(
        val scriptureId: String?,
        val callerEntryId: Long? = null,
        val freeReopenDate: LocalDate? = null,
        val freeReopenTab: MainTab = MainTab.TODAY,
    ) : NianjiRoute
    data class Memorials(val startDate: LocalDate) : NianjiRoute
    data object Settings : NianjiRoute
    data object RestoreConfirm : NianjiRoute
    data object DayStart : NianjiRoute
    data object FontSettings : NianjiRoute
    data object Help : NianjiRoute
    data object About : NianjiRoute
    data object PrivacyPolicy : NianjiRoute
    data object License : NianjiRoute
    data object LotusPond : NianjiRoute
    data class StatsTask(val taskId: String) : NianjiRoute
    data class StatsTable(val scriptureId: String) : NianjiRoute
    data object StatsArchived : NianjiRoute
    data object Review : NianjiRoute
}

/**
 * 保活式路由栈控制器：每个入栈页面拥有唯一递增 entryId，压栈时不销毁下层页面组合树；
 * 跨页回传（选经典、新建经典自动选中、新建经典后按原日期重开自由选品）均按 targetEntryId 精确交付。
 */
@Stable
class NianjiNavigator {
    private var nextEntryId: Long = 1L

    var selectedTab by mutableStateOf(MainTab.TODAY)
        private set

    val backStack = mutableStateListOf<NavEntry>()

    internal var onPushed: ((NavEntry) -> Unit)? = null
    internal var onPopped: ((NavEntry) -> Unit)? = null
    internal var onCleared: (() -> Unit)? = null

    var pendingFreeReopen by mutableStateOf<FreeReopenRequest?>(null)
        private set

    var pendingScripturePick by mutableStateOf<ScripturePickDelivery?>(null)
        private set

    var pendingScriptureCreated by mutableStateOf<ScriptureCreatedDelivery?>(null)
        private set

    val currentEntry: NavEntry?
        get() = backStack.lastOrNull()

    val currentRoute: NianjiRoute?
        get() = backStack.lastOrNull()?.route

    fun selectTab(tab: MainTab) {
        selectedTab = tab
    }

    fun push(route: NianjiRoute): Long {
        val id = nextEntryId++
        val entry = NavEntry(id = id, route = route)
        backStack.add(entry)
        onPushed?.invoke(entry)
        return id
    }

    fun pop(): Boolean {
        if (backStack.isEmpty()) return false
        val removed = backStack.removeAt(backStack.lastIndex)
        if (pendingScripturePick?.targetEntryId == removed.id) pendingScripturePick = null
        if (pendingScriptureCreated?.targetEntryId == removed.id) pendingScriptureCreated = null
        onPopped?.invoke(removed)
        return true
    }

    fun popAll() {
        backStack.clear()
        pendingScripturePick = null
        pendingScriptureCreated = null
        pendingFreeReopen = null
        onCleared?.invoke()
    }

    fun deliverScripturePick(targetEntryId: Long, result: ScripturePickResult) {
        pendingScripturePick = ScripturePickDelivery(targetEntryId = targetEntryId, result = result)
    }

    fun consumeScripturePick(entryId: Long): ScripturePickResult? {
        val current = pendingScripturePick ?: return null
        if (current.targetEntryId != entryId) return null
        pendingScripturePick = null
        return current.result
    }

    fun deliverScriptureCreated(targetEntryId: Long, scriptureId: String) {
        pendingScriptureCreated = ScriptureCreatedDelivery(targetEntryId = targetEntryId, scriptureId = scriptureId)
    }

    fun consumeScriptureCreated(entryId: Long): String? {
        val current = pendingScriptureCreated ?: return null
        if (current.targetEntryId != entryId) return null
        pendingScriptureCreated = null
        return current.scriptureId
    }

    fun requestFreeReopen(
        date: LocalDate,
        scriptureId: String,
        targetTab: MainTab = MainTab.TODAY,
    ) {
        pendingFreeReopen = FreeReopenRequest(date = date, scriptureId = scriptureId, targetTab = targetTab)
    }

    fun consumeFreeReopen(targetTab: MainTab? = null): FreeReopenRequest? {
        val current = pendingFreeReopen ?: return null
        if (targetTab != null && current.targetTab != targetTab) return null
        pendingFreeReopen = null
        return current
    }
}

@Composable
fun rememberNianjiNavigator(): NianjiNavigator = remember { NianjiNavigator() }
