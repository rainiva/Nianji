package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.SequencePreview
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SequenceStart
import kotlinx.coroutines.CancellationException

enum class SequenceSheetView {
    EDIT,
    CONFIRM_DELETE,
    IMPACT,
    STALE,
    CONFLICT,
}

private enum class SequenceOperation {
    SAVE,
    DELETE,
    CONFIRM,
    REFRESH,
    PREVIEW,
}

interface SequenceSheetServices {
    suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int): SequencePreview
    suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean)
    suspend fun dayView(date: LocalDate): DayView
}

data class SequenceSheetContext(
    val task: DayTask,
    val date: LocalDate,
    val today: LocalDate,
    val titles: List<String>,
    val scriptureTitle: String,
    val session: Int,
)

data class SequenceSheetState(
    val view: SequenceSheetView,
    val quantityText: String,
    val preview: SequencePreview?,
    val snapshot: SequencePreview?,
    val conflicts: List<String>,
    val busy: Boolean,
    val busyText: String,
    val failure: String?,
    val canRetry: Boolean,
    val value: Int?,
    val action: SaveAction,
    val impact: ImpactView?,
    val picker: SequencePicker?,
    val deleteNote: String,
)

class SequenceSheetFlow(
    private val context: SequenceSheetContext,
    private val services: SequenceSheetServices,
    private val onDone: (saved: Boolean, session: Int, taskId: String) -> Unit,
    private val onChange: (state: SequenceSheetState) -> Unit,
    private val onSwitchToFree: (date: LocalDate, scriptureId: String) -> Unit,
) {
    var view: SequenceSheetView = SequenceSheetView.EDIT
        private set
    var quantityText: String = ""
        private set
    var preview: SequencePreview? = null
        private set
    var snapshot: SequencePreview? = null
        private set
    var conflicts: List<String> = emptyList()
        private set
    var busy: Boolean = false
        private set
    var failure: String? = null
        private set
    var canRetry: Boolean = false
        private set

    private var busyKind: BusyKind = BusyKind.SAVE
    private var alive: Boolean = true
    private var request: Long = 0L
    private var startPoint: SequenceStart? = null
    private var lastOperation: SequenceOperation = SequenceOperation.PREVIEW

    val state: SequenceSheetState
        get() = SequenceSheetState(
            view = view,
            quantityText = quantityText,
            preview = preview,
            snapshot = snapshot,
            conflicts = conflicts,
            busy = busy,
            busyText = busyText(busyKind),
            failure = failure,
            canRetry = canRetry,
            value = currentValue(),
            action = saveAction(),
            impact = currentImpact(),
            picker = currentPicker(),
            deleteNote = sequenceDeleteNote(
                start = startPoint,
                actual = context.task.actual ?: 0L,
                chapterCount = context.titles.size,
                unit = context.task.unit,
            ),
        )

    private fun changed() {
        if (alive) onChange(state)
    }

    suspend fun start() {
        quantityText = sequencePrefill(
            SequenceTaskBrief(
                actual = context.task.actual,
                target = context.task.target,
                unit = context.task.unit,
            ),
        )
        previewCurrent()
    }

    fun dispose() {
        alive = false
        invalidate()
    }

    private fun invalidate(): Long {
        preview = null
        return ++request
    }

    private fun current(req: Long): Boolean = alive && req == request

    fun close() {
        if (!alive) return
        alive = false
        invalidate()
        onDone(false, context.session, context.task.taskId)
    }

    /** 切换只带回日期与经典；丢弃顺序草稿和迟到读取，不提交锁定的预览。 */
    fun switchToFree() {
        val scriptureId = context.task.scriptureId
        if (!alive || busy || view != SequenceSheetView.IMPACT || currentImpact()?.needsReaffirmation != true || scriptureId == null) {
            return
        }
        dispose()
        onSwitchToFree(context.date, scriptureId)
    }

    private fun currentValue(): Int? = parseChapters(quantityText, context.task.actual != null).value

    private fun saveAction(): SaveAction =
        sequenceSaveAction(context.date, context.today, currentValue(), context.task.unit, context.task.actual != null)

    fun changeQuantity(text: String) {
        if (!alive || busy || view != SequenceSheetView.EDIT) return
        quantityText = text
        failure = null
        preview = null
        changed()
    }

    fun selectChapter(chip: SequenceChapterChip) {
        if (chip.state != SequenceChipState.READ) changeQuantity(chip.quantity.toString())
    }

    fun step(delta: Int) {
        if (!alive || busy || view != SequenceSheetView.EDIT) return
        val current = currentValue() ?: 0
        val next = if (current == 0) 1 else stepChapters(current, delta)
        changeQuantity(next.toString())
    }

    fun requestDelete() {
        if (!alive || busy || view != SequenceSheetView.EDIT || context.task.actual == null) return
        invalidate()
        failure = null
        canRetry = false
        view = SequenceSheetView.CONFIRM_DELETE
        changed()
    }

    suspend fun previewCurrent() {
        if (!alive) return
        val req = invalidate()
        startPoint = null
        val value = currentValue()
        changed()
        loadPreview(if (value != null && value > 0) value else 1, req)
    }

    private suspend fun loadPreview(value: Int, req: Long) {
        try {
            if (!current(req)) return
            val nextPreview = services.previewDay(context.task.taskId, context.date, value)
            if (current(req)) {
                captureStart(nextPreview)
                preview = nextPreview
                changed()
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (current(req)) {
                lastOperation = SequenceOperation.PREVIEW
                handleError(e, req)
            }
        }
    }

    private suspend fun handleError(error: Throwable, req: Long) {
        if (!current(req)) return
        when {
            error is RuleViolation && error.code == "ANCHOR_CONFLICT" -> {
                view = SequenceSheetView.CONFLICT
                failure = null
                conflicts = emptyList()
                canRetry = false
                changed()
                readConflict(req)
                return
            }
            error is RuleViolation && error.code == "STALE_PREVIEW" -> {
                view = SequenceSheetView.STALE
                failure = null
            }
            else -> {
                failure = errorMessage(error, ErrorContext.RECORD)
                canRetry = retryable(error)
            }
        }
        if (current(req)) changed()
    }

    private suspend fun readConflict(req: Long) {
        try {
            val day = services.dayView(context.date)
            if (!current(req)) return
            val task = day.tasks.firstOrNull { it.taskId == context.task.taskId }
            if (task != null && task.sequence != null) {
                conflicts = conflictLines(task.sequence!!.conflicts, context.titles, context.task.unit)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            if (!current(req)) return
            conflicts = emptyList()
            failure = CONFLICT_READ_FAILURE
        }
        changed()
    }

    suspend fun retryConflict() {
        if (!alive || busy || view != SequenceSheetView.CONFLICT) return
        val req = invalidate()
        busy = true
        busyKind = BusyKind.READ
        failure = null
        changed()
        try {
            readConflict(req)
        } finally {
            if (current(req)) {
                busy = false
                changed()
            }
        }
    }

    suspend fun save() {
        if (busy || view != SequenceSheetView.EDIT || !saveAction().enabled) return
        run(SequenceOperation.SAVE)
    }

    suspend fun remove() {
        if (view == SequenceSheetView.CONFIRM_DELETE) run(SequenceOperation.DELETE)
    }

    suspend fun confirmImpact() {
        if (view == SequenceSheetView.IMPACT) run(SequenceOperation.CONFIRM)
    }

    suspend fun refresh() {
        if (view == SequenceSheetView.STALE) run(SequenceOperation.REFRESH)
    }

    suspend fun back() {
        if (!alive || busy) return
        snapshot = null
        failure = null
        view = SequenceSheetView.EDIT
        if (startPoint == null) previewCurrent() else changed()
    }

    suspend fun retry() {
        if (!alive || busy || !canRetry) return
        if (lastOperation == SequenceOperation.PREVIEW) {
            failure = null
            previewCurrent()
        } else {
            run(lastOperation)
        }
    }

    private suspend fun run(operation: SequenceOperation) {
        if (busy || !alive) return
        val cached = preview
        val req = invalidate()
        busy = true
        busyKind = when {
            operation == SequenceOperation.DELETE ||
                (operation == SequenceOperation.CONFIRM && snapshot?.edit?.quantity == 0) -> BusyKind.DELETE
            operation == SequenceOperation.REFRESH -> BusyKind.READ
            else -> BusyKind.SAVE
        }
        failure = null
        lastOperation = operation
        changed()
        try {
            if (!current(req)) return
            var chosen = snapshot
            if (operation != SequenceOperation.CONFIRM) {
                val value = when {
                    operation == SequenceOperation.DELETE -> 0
                    operation == SequenceOperation.REFRESH && chosen != null -> chosen.edit.quantity
                    else -> currentValue()
                } ?: return
                chosen = if (operation == SequenceOperation.SAVE && previewFits(cached, context.task.taskId, context.date, value)) {
                    cached
                } else {
                    services.previewDay(context.task.taskId, context.date, value)
                }
                if (!current(req) || chosen == null) return
                preview = chosen
                captureStart(chosen)
                if (chosen.impact.requiresReaffirmation || showsBookChange(chosen)) {
                    snapshot = chosen
                    view = SequenceSheetView.IMPACT
                    return
                }
                if (operation == SequenceOperation.REFRESH) {
                    snapshot = null
                    view = SequenceSheetView.EDIT
                    return
                }
            }
            if (chosen == null) return
            snapshot = chosen
            services.confirmEdit(chosen, operation == SequenceOperation.CONFIRM && chosen.impact.requiresReaffirmation)
            onDone(true, context.session, context.task.taskId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleError(e, req)
        } finally {
            if (current(req)) {
                busy = false
                changed()
            }
        }
    }

    private fun captureStart(nextPreview: SequencePreview) {
        val day = nextPreview.impact.after.days.firstOrNull { it.date == context.date }
        if (day != null) {
            startPoint = SequenceStart(
                book = day.booksAfterDay - day.booksCompletedOnDay + 1L,
                chapter = day.startChapter,
            )
        }
    }

    private fun currentPicker(): SequencePicker? {
        val start = startPoint ?: return null
        return sequencePicker(start, currentValue() ?: 0, context.titles, context.task.unit)
    }

    private fun currentImpact(): ImpactView? {
        val snap = snapshot ?: return null
        return impactView(snap, context.titles, context.task.unit)
    }
}
