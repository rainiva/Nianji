package com.app.nianji.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import com.app.nianji.application.ColorMode
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.RecordTarget
import com.app.nianji.application.RowVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.PendingCardUndo
import com.app.nianji.presentation.QUICK_UNDO_MS
import com.app.nianji.presentation.QuickUndo
import com.app.nianji.presentation.WIDGET_MIN_REFRESH_MINUTES
import com.app.nianji.presentation.WIDGET_UNDO_MAX_AGE_MS
import com.app.nianji.presentation.WidgetCard
import com.app.nianji.presentation.WidgetRecordRequest
import com.app.nianji.presentation.WidgetSnapshot
import com.app.nianji.presentation.canUndoCardRecord
import com.app.nianji.presentation.cardRecordTask
import com.app.nianji.presentation.loadWidget
import com.app.nianji.presentation.quickUndoOf
import com.app.nianji.presentation.widgetCard
import com.app.nianji.presentation.withUndo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

private const val PUSH_DEBOUNCE_MS: Long = 1000L
private const val ROLLOVER_ALARM_REQUEST_CODE: Int = 60_001

/** 平台侧桌面小组件推送与闹钟端口（解耦 Android 系统服务，支持 JVM 确定性并发测试）。 */
interface WidgetHostPort {
    fun hasAnyWidgets(): Boolean
    fun pushCard(card: WidgetCard, colorMode: ColorMode)
    fun scheduleRollover(refreshMinutes: Int, nowMs: Long)
    fun cancelRollover()
}

/** 协调器所需的最小业务动作端口，由 AppServices 直接适配。 */
interface WidgetActionServices {
    suspend fun today(): LocalDate
    suspend fun dayView(date: LocalDate): DayView
    suspend fun recordTarget(task: DayTask, date: LocalDate): RowVersion?
    suspend fun deleteDailyRecord(target: RecordTarget)
    suspend fun loadSnapshot(): WidgetSnapshot
    fun epochMs(): Long
}

class AppServicesWidgetAdapter(
    private val services: AppServices,
) : WidgetActionServices {
    override suspend fun today(): LocalDate = services.settings.today()
    override suspend fun dayView(date: LocalDate): DayView = services.days.dayView(date)
    override suspend fun recordTarget(task: DayTask, date: LocalDate): RowVersion? =
        services.recordTarget(task, date)

    override suspend fun deleteDailyRecord(target: RecordTarget) {
        services.records.deleteDailyRecord(target)
    }

    override suspend fun loadSnapshot(): WidgetSnapshot =
        loadWidget(services.db, services.clockReading(), services.lunar)

    override fun epochMs(): Long = services.clock.epochMs()
}

class AndroidWidgetHost(context: Context) : WidgetHostPort {
    private val appContext = context.applicationContext

    override fun hasAnyWidgets(): Boolean {
        val manager = AppWidgetManager.getInstance(appContext) ?: return false
        val small = manager.getAppWidgetIds(ComponentName(appContext, TodaySmallWidgetProvider::class.java))
        val medium = manager.getAppWidgetIds(ComponentName(appContext, TodayMediumWidgetProvider::class.java))
        return small.isNotEmpty() || medium.isNotEmpty()
    }

    override fun pushCard(card: WidgetCard, colorMode: ColorMode) {
        val manager = AppWidgetManager.getInstance(appContext) ?: return
        val smallIds = manager.getAppWidgetIds(ComponentName(appContext, TodaySmallWidgetProvider::class.java))
        val mediumIds = manager.getAppWidgetIds(ComponentName(appContext, TodayMediumWidgetProvider::class.java))
        if (smallIds.isEmpty() && mediumIds.isEmpty()) return
        val dark = resolveWidgetDarkTheme(appContext, colorMode)
        for (id in smallIds) {
            runCatching {
                manager.updateAppWidget(id, buildSmallWidgetViews(appContext, card, dark, id))
            }
        }
        for (id in mediumIds) {
            runCatching {
                manager.updateAppWidget(id, buildMediumWidgetViews(appContext, card, dark, id))
            }
        }
    }

    private fun rolloverPendingIntent(): PendingIntent {
        val intent = Intent(appContext, NianjiWidgetActionReceiver::class.java).apply {
            action = ACTION_WIDGET_DAY_ROLLOVER
        }
        return PendingIntent.getBroadcast(
            appContext,
            ROLLOVER_ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    override fun scheduleRollover(refreshMinutes: Int, nowMs: Long) {
        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val triggerAt = nowMs + refreshMinutes.coerceAtLeast(WIDGET_MIN_REFRESH_MINUTES) * 60_000L
        runCatching {
            alarmManager.set(AlarmManager.RTC, triggerAt, rolloverPendingIntent())
        }
    }

    override fun cancelRollover() {
        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        runCatching {
            alarmManager.cancel(rolloverPendingIntent())
        }
    }
}

/**
 * 安卓桌面小组件统一协调器：
 * - 独立 debounceLock 同步管理 1 秒写防抖，避免被 opMutex 延迟到写库后 1 秒反手冲毁 4 秒撤销条；
 * - 区分 pushNow()（显式刷新）与 pushIfIdle()（冷启兜底，绝不冲掉并发进行的 4 秒撤销条）；
 * - 隐私未同意前绝不调用 readyServicesProvider，仅推送「打开念迹」占位态。
 */
class NianjiWidgetCoordinator(
    private val host: WidgetHostPort,
    private val isPrivacyAccepted: () -> Boolean,
    private val readyServicesProvider: suspend () -> WidgetActionServices?,
    private val debounceDelayMs: Long = PUSH_DEBOUNCE_MS,
    private val undoHoldMs: Long = QUICK_UNDO_MS,
    dispatcher: CoroutineDispatcher = Dispatchers.IO,
) {
    private val scope = CoroutineScope(SupervisorJob() + dispatcher)
    private val opMutex = Mutex()
    private val debounceLock = Any()

    private var debounceJob: Job? = null
    private var debounceGen: Long = 0L
    private var undoExpireJob: Job? = null
    private var undoSeq: Long = 0L
    private var pendingUndo: PendingCardUndo? = null

    /** 数据库写监听中调用：同步登记并重排 1 秒防抖，不争抢 opMutex，也不在数据库锁内重入查询。 */
    fun schedulePush() {
        if (!host.hasAnyWidgets()) return
        synchronized(debounceLock) {
            val myGen = ++debounceGen
            debounceJob?.cancel()
            debounceJob = scope.launch {
                delay(debounceDelayMs)
                pushFromDebounce(myGen)
            }
        }
    }

    private fun cancelDebounce(): Long = synchronized(debounceLock) {
        val next = ++debounceGen
        debounceJob?.cancel()
        debounceJob = null
        next
    }

    private fun isDebounceCurrent(gen: Long): Boolean = synchronized(debounceLock) {
        debounceGen == gen
    }

    private suspend fun pushFromDebounce(expectedGen: Long) {
        opMutex.withLock {
            if (!isDebounceCurrent(expectedGen)) return
            clearUndoLocked()
            pushWidgetsLocked(undo = null)
        }
    }

    /** 显式推送最新常规内容并收起未到期的撤销条（用于回前台、切外观/日界、过日界与系统更新）。 */
    suspend fun pushNow() {
        opMutex.withLock {
            cancelDebounce()
            clearUndoLocked()
            pushWidgetsLocked(undo = null)
        }
    }

    /** 启动完成兜底推送：若当前已有小组件记数产生的活跃 4 秒撤销条，则跳过避免瞬间冲毁。 */
    suspend fun pushIfIdle() {
        opMutex.withLock {
            if (pendingUndo != null) return
            cancelDebounce()
            pushWidgetsLocked(undo = null)
        }
    }

    /** 小组件移走后在锁内二次确认已无任何卡片，再安全清理撤销定时器与过日界闹钟。 */
    suspend fun onAllWidgetsRemoved() {
        opMutex.withLock {
            if (host.hasAnyWidgets()) return
            cancelDebounce()
            clearUndoLocked()
            host.cancelRollover()
        }
    }

    fun submitPushNow(): Job = scope.launch { runSafe { pushNow() } }
    fun submitRecordAction(taskId: String, cardDate: LocalDate): Job = scope.launch {
        runSafe { handleRecordAction(taskId, cardDate) }
    }

    fun submitUndoAction(taskId: String, cardDate: LocalDate): Job = scope.launch {
        runSafe { handleUndoAction(taskId, cardDate) }
    }

    fun submitAllWidgetsRemoved(): Job = scope.launch { runSafe { onAllWidgetsRemoved() } }

    private suspend fun runSafe(block: suspend () -> Unit) {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            // 隔离广播后台异常，防止非预期错误拖垮宿主进程。
        }
    }

    /** 处理小组件「记 N」动作：校验隐私、日期与直记守卫，写入后同步取消写监听防抖并 0 秒推 4 秒撤销条。 */
    suspend fun handleRecordAction(taskId: String, cardDate: LocalDate) {
        if (taskId.isEmpty() || cardDate.isEmpty()) return
        opMutex.withLock {
            if (!isPrivacyAccepted()) {
                pushPlaceholderLocked()
                return
            }
            val services = readyServicesProvider()
            if (services == null) {
                pushPlaceholderLocked()
                return
            }
            val today = try {
                services.today()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                null
            }
            val view = if (today != null) {
                try {
                    services.dayView(today)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Throwable) {
                    null
                }
            } else {
                null
            }
            val targetTask = if (today != null) cardRecordTask(today, cardDate, view, taskId) else null
            if (targetTask == null || today == null) {
                val cur = pendingUndo
                val age = if (cur != null) services.epochMs() - cur.recordedAtMs else -1L
                // 手抖快速双击刚记下的同一项时，保留当前有效撤销条而不误抹（已跨日界则立即换天）。
                if (today != null && today == cardDate && cur != null && cur.undo.taskId == taskId && cur.undo.date == cardDate && age in 0L..WIDGET_UNDO_MAX_AGE_MS) {
                    return
                }
                cancelDebounce()
                clearUndoLocked()
                pushWidgetsLocked(undo = null)
                return
            }

            try {
                val version = services.recordTarget(targetTask, today)
                // 写库提交时同步回调的 writeListener 已将防抖登记在 debounceLock 上，此处立即取消防 1 秒后冲毁撤销条。
                cancelDebounce()
                if (version == null) {
                    clearUndoLocked()
                    pushWidgetsLocked(undo = null)
                    return
                }
                val undo = quickUndoOf(targetTask, today, version)
                clearUndoLocked()
                val mySeq = ++undoSeq
                pendingUndo = PendingCardUndo(undo = undo, recordedAtMs = services.epochMs())
                pushWidgetsLocked(undo = undo)
                undoExpireJob = scope.launch {
                    delay(undoHoldMs)
                    expireUndo(mySeq)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                cancelDebounce()
                clearUndoLocked()
                pushWidgetsLocked(undo = null)
            }
        }
    }

    /** 处理小组件「撤销」动作：校验时间窗与行版本后安全删除，若被外部改过或超时则仅刷新卡片。 */
    suspend fun handleUndoAction(taskId: String, cardDate: LocalDate) {
        if (taskId.isEmpty() || cardDate.isEmpty()) return
        opMutex.withLock {
            if (!isPrivacyAccepted()) {
                pushPlaceholderLocked()
                return
            }
            val services = readyServicesProvider()
            if (services == null) {
                pushPlaceholderLocked()
                return
            }
            val currentPending = pendingUndo
            val request = WidgetRecordRequest(taskId = taskId, date = cardDate)
            val nowMs = services.epochMs()
            val allowed = canUndoCardRecord(currentPending, request, nowMs)
            clearUndoLocked()
            if (allowed && currentPending != null) {
                try {
                    services.deleteDailyRecord(
                        RecordTarget(
                            taskId = currentPending.undo.taskId,
                            date = currentPending.undo.date,
                            expected = currentPending.undo.version,
                        ),
                    )
                } catch (e: CancellationException) {
                    throw e
                } catch (_: RuleViolation) {
                    // 期间若在别处被修改（如 STALE_RECORD），绝不强删，仅用最新常规态刷新卡片。
                } catch (_: Throwable) {
                    // 删除失败时保持原记录安全并刷新最新卡片状态。
                }
            }
            cancelDebounce()
            pushWidgetsLocked(undo = null)
        }
    }

    private suspend fun expireUndo(expectedSeq: Long) {
        opMutex.withLock {
            if (undoSeq != expectedSeq) return
            clearUndoLocked()
            pushWidgetsLocked(undo = null)
        }
    }

    private fun clearUndoLocked() {
        undoSeq += 1L
        undoExpireJob?.cancel()
        undoExpireJob = null
        pendingUndo = null
    }

    private suspend fun pushWidgetsLocked(undo: QuickUndo?) {
        if (!host.hasAnyWidgets()) {
            host.cancelRollover()
            return
        }
        if (!isPrivacyAccepted()) {
            host.pushCard(widgetCard(null), ColorMode.SYSTEM)
            host.cancelRollover()
            return
        }
        val services = readyServicesProvider()
        if (services == null) {
            host.pushCard(widgetCard(null), ColorMode.SYSTEM)
            return
        }
        val snapshot = try {
            services.loadSnapshot()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            host.pushCard(widgetCard(null), ColorMode.SYSTEM)
            return
        }

        val shownCard = if (undo == null) snapshot.card else withUndo(snapshot.card, undo)
        val nextRefreshMinutes = if (shownCard.undo != null) {
            WIDGET_MIN_REFRESH_MINUTES
        } else {
            snapshot.refreshMinutes
        }
        host.pushCard(shownCard, snapshot.colorMode)
        host.scheduleRollover(nextRefreshMinutes, services.epochMs())
    }

    private fun pushPlaceholderLocked() {
        if (!host.hasAnyWidgets()) return
        host.pushCard(widgetCard(null), ColorMode.SYSTEM)
    }
}
