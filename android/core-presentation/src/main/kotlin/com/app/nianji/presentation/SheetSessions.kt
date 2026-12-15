package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.domain.LocalDate

enum class SheetKind {
    TASK,
    FREE,
    NOTE,
}

data class SheetRequest(
    val id: Int,
    val kind: SheetKind,
    val date: LocalDate,
    val task: DayTask? = null,
    val scriptureId: String? = null,
    val dayScriptureIds: List<String> = emptyList(),
)

data class SheetCloseDecision(
    val open: SheetRequest?,
    val create: SheetRequest?,
)

/** 新建返回只能重开原日期；取消或宿主已离场时不分配新请求。 */
fun reopenAfterCreate(origin: SheetRequest, result: String?, alive: Boolean): SheetRequest? {
    if (!alive || result.isNullOrEmpty()) return null
    return SheetRequest(
        id = origin.id + 1,
        kind = SheetKind.FREE,
        date = origin.date,
        task = null,
        scriptureId = result,
        dayScriptureIds = origin.dayScriptureIds,
    )
}

/** 唯一会话编号同时守护异步读取、保存回调与系统关闭回调。 */
class SheetSessions {
    private var serial: Int = 0
    var current: Int? = null
        private set
    var pending: SheetRequest? = null
        private set
    var shown: Boolean = false
        private set

    /** 已有面板时只暂存请求；旧面板完成清理之前不能分配下一会话。 */
    fun open(request: SheetRequest): Int? {
        if (current != null) {
            pending = request
            shown = false
            return null
        }
        val next = ++serial
        current = next
        shown = true
        return next
    }

    fun close(session: Int): Boolean {
        if (current != session) return false
        shown = false
        return true
    }

    /** 必须先清理旧组件状态，再取走 pending；重复或迟到的回调没有副作用。 */
    fun disappear(session: Int, cleanup: () -> Unit): SheetRequest? {
        if (current != session) return null
        cleanup()
        current = null
        shown = false
        val next = pending
        pending = null
        return next
    }

    /** 清理先于导航；新打开请求优先于旧面板的新建意图。 */
    fun finishClose(
        session: Int,
        alive: Boolean,
        createSession: Int?,
        origin: SheetRequest?,
        cleanup: () -> Unit,
    ): SheetCloseDecision? {
        if (!alive || current != session) return null
        val nextPending = disappear(session, cleanup)
        return SheetCloseDecision(
            open = nextPending,
            create = if (nextPending == null && createSession == session) origin else null,
        )
    }
}
