package com.app.nianji.presentation

import com.app.nianji.application.FreeDayTarget
import com.app.nianji.application.FreeDayView
import com.app.nianji.application.FreeItemInput
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import kotlinx.coroutines.CancellationException

enum class FreeSheetView {
    EDIT,
    CONFIRM_DELETE,
}

private enum class FreeOperation {
    START,
    READ,
    SAVE,
    DELETE,
}

data class ScriptureChoiceWithChapters(
    val id: String,
    val title: String,
    val segmentUnit: String,
    val chapters: List<ChapterChoice>,
) {
    fun toChoice(): ScriptureChoice = ScriptureChoice(id = id, title = title)
}

interface FreeSheetServices {
    suspend fun listScriptures(): List<ScriptureChoiceWithChapters>
    suspend fun scripturesByRecentUse(): List<String>
    suspend fun getFreeChapterDay(scriptureId: String, date: LocalDate): FreeDayView?
    suspend fun replaceFreeChapterDay(target: FreeDayTarget, items: List<FreeItemInput>)
    suspend fun deleteFreeChapterDay(target: FreeDayTarget)
}

data class FreeSheetContext(
    val date: LocalDate,
    val today: LocalDate,
    val dayScriptureIds: List<String>,
    val initialScriptureId: String?,
    val session: Int,
)

data class FreeSheetState(
    val view: FreeSheetView,
    val scriptures: List<ScriptureChoice>,
    val scriptureId: String?,
    val segmentUnit: String,
    val chapters: List<ChapterChoice>,
    val maxChapters: Int,
    val counts: Map<String, Int>,
    val existing: FreeDayView?,
    val existingInstances: Long,
    val totalText: String,
    val action: SaveAction,
    val busy: Boolean,
    val busyText: String,
    val failure: String?,
    val canRetry: Boolean,
    val empty: Boolean,
)

class FreeSheetFlow(
    private val context: FreeSheetContext,
    private val services: FreeSheetServices,
    private val onDone: (saved: Boolean, session: Int) -> Unit,
    private val onChange: (state: FreeSheetState) -> Unit,
) {
    private var alive: Boolean = true
    private var request: Long = 0L
    private var writing: Boolean = false
    private var ready: Boolean = false
    private var loaded: Boolean = false
    private var stale: Boolean = false
    private var operation: FreeOperation = FreeOperation.START
    private var all: List<ScriptureChoiceWithChapters> = emptyList()
    private var scriptures: List<ScriptureChoice> = emptyList()
    private var scriptureId: String? = null
    private var chapters: List<ChapterChoice> = emptyList()
    private var counts: Map<String, Int> = emptyMap()
    private var existing: FreeDayView? = null
    private var view: FreeSheetView = FreeSheetView.EDIT
    private var busy: Boolean = false
    private var failure: String? = null
    private var canRetry: Boolean = false

    val isWriting: Boolean
        get() = writing

    val state: FreeSheetState
        get() {
            val baseAction = freeSaveAction(context.date, context.today, counts.size, existing != null)
            val action = baseAction.copy(enabled = baseAction.enabled && ready && !busy)
            var maxChapters = chapters.size
            for (choice in scriptures) {
                val found = all.firstOrNull { it.id == choice.id }
                if (found != null && found.chapters.size > maxChapters) {
                    maxChapters = found.chapters.size
                }
            }
            val unit = all.firstOrNull { it.id == scriptureId }?.segmentUnit ?: ""
            val existingInstances = existing?.items?.fold(0L) { sum, item -> sum + item.repeatCount.toLong() } ?: 0L
            val kind = when (operation) {
                FreeOperation.DELETE -> BusyKind.DELETE
                FreeOperation.SAVE -> BusyKind.SAVE
                else -> BusyKind.READ
            }
            return FreeSheetState(
                view = view,
                scriptures = scriptures,
                scriptureId = scriptureId,
                segmentUnit = unit,
                chapters = chapters,
                maxChapters = maxChapters,
                counts = counts.toMap(),
                existing = existing,
                existingInstances = existingInstances,
                totalText = freeTotalText(counts),
                action = action,
                busy = busy,
                busyText = busyText(kind),
                failure = failure,
                canRetry = canRetry,
                empty = loaded && all.isEmpty(),
            )
        }

    private fun changed() {
        if (alive) onChange(state)
    }

    private fun current(req: Long): Boolean = alive && request == req

    fun dispose() {
        alive = false
        request++
    }

    fun close() {
        if (!alive) return
        dispose()
        onDone(false, context.session)
    }

    private fun failed(error: Throwable) {
        failure = errorMessage(error, ErrorContext.RECORD)
        canRetry = retryable(error)
    }

    suspend fun start() {
        if (!alive || writing) return
        val req = ++request
        operation = FreeOperation.START
        busy = true
        ready = false
        failure = null
        canRetry = false
        changed()
        try {
            val list = services.listScriptures()
            if (!current(req)) return
            val recent = services.scripturesByRecentUse()
            if (!current(req)) return
            all = list
            loaded = true
            val available = if (context.date > context.today) {
                list.filter { it.id in context.dayScriptureIds }
            } else {
                list
            }
            scriptures = orderScriptures(available.map { it.toChoice() }, recent, context.dayScriptureIds)
            busy = false
            val initial = scriptures.firstOrNull { it.id == context.initialScriptureId }
            val chosen = initial ?: scriptures.firstOrNull()
            if (chosen != null) selectScripture(chosen.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (current(req)) failed(e)
        } finally {
            if (current(req)) {
                busy = false
                changed()
            }
        }
    }

    suspend fun selectScripture(id: String) {
        if (!alive || writing) return
        val chosen = all.firstOrNull { item -> item.id == id && scriptures.any { it.id == id } } ?: return
        scriptureId = id
        chapters = chosen.chapters
        stale = false
        readDay()
    }

    private suspend fun readDay() {
        val id = scriptureId
        if (!alive || id == null) return
        val req = ++request
        operation = FreeOperation.READ
        view = FreeSheetView.EDIT
        ready = false
        existing = null
        counts = emptyMap()
        busy = true
        failure = null
        canRetry = false
        changed()
        try {
            val day = services.getFreeChapterDay(id, context.date)
            if (!current(req)) return
            existing = day
            counts = prefillCounts(day)
            ready = !(context.date > context.today && day == null)
            if (!ready) failure = FREE_FUTURE_MISSING
            else if (stale) failure = FREE_STALE_RECORD
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (current(req)) failed(e)
        } finally {
            if (current(req)) {
                busy = false
                changed()
            }
        }
    }

    fun toggle(chapterId: String) {
        if (!alive || busy || !ready || view != FreeSheetView.EDIT) return
        counts = toggleChapter(counts, chapterId)
        failure = null
        canRetry = false
        changed()
    }

    fun step(chapterId: String, delta: Int) {
        if (!alive || busy || !ready || view != FreeSheetView.EDIT) return
        counts = stepCount(counts, chapterId, delta)
        failure = null
        canRetry = false
        changed()
    }

    suspend fun primary() {
        if (!alive || view != FreeSheetView.EDIT || !state.action.enabled) return
        write(deleting = false)
    }

    fun requestDelete() {
        if (!alive || busy || !ready || view != FreeSheetView.EDIT || existing == null) return
        view = FreeSheetView.CONFIRM_DELETE
        failure = null
        canRetry = false
        changed()
    }

    fun cancelDelete() {
        if (!alive || busy || view != FreeSheetView.CONFIRM_DELETE) return
        view = FreeSheetView.EDIT
        failure = null
        canRetry = false
        changed()
    }

    suspend fun confirmDelete() {
        if (view == FreeSheetView.CONFIRM_DELETE) write(deleting = true)
    }

    suspend fun retry() {
        if (!alive || busy || !canRetry) return
        when (operation) {
            FreeOperation.START -> start()
            FreeOperation.READ -> readDay()
            FreeOperation.SAVE -> write(deleting = false)
            FreeOperation.DELETE -> write(deleting = true)
        }
    }

    private suspend fun write(deleting: Boolean) {
        val id = scriptureId
        if (!alive || busy || !ready || id == null) return
        val req = ++request
        val target = FreeDayTarget(
            scriptureId = id,
            date = context.date,
            expected = existing?.version,
        )
        val items = freeItems(chapters, counts)
        operation = if (deleting) FreeOperation.DELETE else FreeOperation.SAVE
        writing = true
        busy = true
        failure = null
        canRetry = false
        changed()
        var reloadAfterStale = false
        try {
            if (deleting) services.deleteFreeChapterDay(target)
            else services.replaceFreeChapterDay(target, items)
            onDone(true, context.session)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!current(req)) return
            if (e is RuleViolation && e.code == "STALE_RECORD") {
                stale = true
                reloadAfterStale = true
            } else {
                failed(e)
            }
        } finally {
            writing = false
            if (!reloadAfterStale && current(req)) {
                busy = false
                changed()
            }
        }
        if (reloadAfterStale && current(req)) {
            readDay()
        }
    }
}
