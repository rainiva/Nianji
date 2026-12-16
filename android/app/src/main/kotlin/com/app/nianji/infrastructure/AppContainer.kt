package com.app.nianji.infrastructure

import android.content.Context
import com.app.nianji.application.BackupService
import com.app.nianji.application.ColorMode
import com.app.nianji.application.DATABASE_NAME
import com.app.nianji.application.DEFAULT_ONE_HAND_MODE
import com.app.nianji.application.DailyNoteService
import com.app.nianji.application.DailyRecordService
import com.app.nianji.application.DayQueryService
import com.app.nianji.application.DayTask
import com.app.nianji.application.FreeChapterService
import com.app.nianji.application.RecordTarget
import com.app.nianji.application.ReviewService
import com.app.nianji.application.RowVersion
import com.app.nianji.application.ScriptureService
import com.app.nianji.application.SequenceService
import com.app.nianji.application.SerialDatabase
import com.app.nianji.application.Settings
import com.app.nianji.application.SettingsService
import com.app.nianji.application.StatsService
import com.app.nianji.application.TaskService
import com.app.nianji.application.prepareDatabase
import com.app.nianji.domain.DEFAULT_DAY_START_HOUR
import com.app.nianji.domain.DEFAULT_FONT_SCALE
import com.app.nianji.domain.DEFAULT_FONT_STYLE
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.ClockReading
import com.app.nianji.presentation.EntryMode
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.targetRecord
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private val FALLBACK_SETTINGS = Settings(
    dayStartHour = DEFAULT_DAY_START_HOUR,
    oneHandMode = DEFAULT_ONE_HAND_MODE,
    colorMode = ColorMode.SYSTEM,
    fontStyle = DEFAULT_FONT_STYLE,
    fontScale = DEFAULT_FONT_SCALE,
    lunarMarks = true,
)

/** 应用内唯一一套业务服务，全部共用同一个串行排队数据库。 */
class AppServices(
    val db: SerialDatabase,
    private val sqlite: AndroidSqliteDatabase,
    val backupStore: AndroidBackupStore,
    val clock: AndroidClock,
    val lunar: AndroidLunarCalendar,
) {
    private val ids = UuidGenerator()
    val settings: SettingsService = SettingsService(db, clock)
    val tasks: TaskService = TaskService(db, ids, clock, settings)
    val scriptures: ScriptureService = ScriptureService(db, ids, clock)
    val sequences: SequenceService = SequenceService(db, ids, clock, settings)
    val freeDays: FreeChapterService = FreeChapterService(db, ids, clock, settings)
    val records: DailyRecordService = DailyRecordService(db, ids, clock, settings)
    val notes: DailyNoteService = DailyNoteService(db, clock, settings)
    val days: DayQueryService = DayQueryService(db, settings, lunar)
    val stats: StatsService = StatsService(db, settings, lunar)
    val reviews: ReviewService = ReviewService(db, settings, lunar)
    val backups: BackupService = BackupService(db, AndroidDigest(), backupStore, clock)

    /** 今日页与后续桌面小组件共用的“按目标记录”规范写入口。 */
    suspend fun recordTarget(task: DayTask, date: LocalDate): RowVersion? {
        val target = RecordTarget(taskId = task.taskId, date = date, expected = task.version)
        val record = targetRecord(task)
        return if (record.mode == EntryMode.SUBTASK) {
            records.replaceDailySubtasks(target, record.values)
        } else {
            records.setDailyQuantity(target, record.quantity)
        }
    }

    /** 按本机时钟与设置构造今日页抬头读数。 */
    fun clockReading(): ClockReading = clock.localClockReading()

    fun close() {
        sqlite.close()
    }
}

sealed interface AppStartState {
    data object Loading : AppStartState
    data class Ready(val services: AppServices) : AppStartState
    data class Failed(val message: String) : AppStartState
}

data class WidgetLaunchRequest(
    val serial: Long,
    val taskId: String?,
)

/**
 * 安卓端应用级容器：负责 IO 线程打开串行库、启动挂起快照清结算、全局外观设置流与原子写版本广播。
 * 写监听回调仅做原子计数更新，绝不在 SerialDatabase 锁内同步重入数据库。
 */
class AppContainer(
    private val context: Context,
    private val databaseName: String = DATABASE_NAME,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val startMutex = Mutex()
    private var settingsRefreshJob: Job? = null

    private val _startState = MutableStateFlow<AppStartState>(AppStartState.Loading)
    val startState: StateFlow<AppStartState> = _startState.asStateFlow()

    private val _settings = MutableStateFlow(FALLBACK_SETTINGS)
    val settings: StateFlow<Settings> = _settings.asStateFlow()

    private val _dataVersion = MutableStateFlow(0L)
    val dataVersion: StateFlow<Long> = _dataVersion.asStateFlow()

    private val _foregroundTick = MutableStateFlow(0L)
    val foregroundTick: StateFlow<Long> = _foregroundTick.asStateFlow()

    private val _widgetLaunch = MutableStateFlow<WidgetLaunchRequest?>(null)
    val widgetLaunch: StateFlow<WidgetLaunchRequest?> = _widgetLaunch.asStateFlow()

    private var launchSerial: Long = 0L
    private var widgetSchedulePush: () -> Unit = {}
    private var widgetPushNow: suspend () -> Unit = {}
    private var widgetPushIfIdle: suspend () -> Unit = {}

    fun bindWidgetHooks(
        onSchedule: () -> Unit,
        onPushNow: suspend () -> Unit,
        onPushIfIdle: suspend () -> Unit,
    ) {
        widgetSchedulePush = onSchedule
        widgetPushNow = onPushNow
        widgetPushIfIdle = onPushIfIdle
    }

    fun requestWidgetLaunch(taskId: String?) {
        val next = ++launchSerial
        _widgetLaunch.value = WidgetLaunchRequest(serial = next, taskId = taskId?.ifEmpty { null })
    }

    fun consumeWidgetLaunch(serial: Long) {
        if (_widgetLaunch.value?.serial == serial) {
            _widgetLaunch.value = null
        }
    }

    /** 供桌面小组件广播等待冷启数据库就绪；若上次启动失败则原地重试自愈。 */
    suspend fun awaitReadyServices(): AppServices? {
        startLocked(forceRetry = true)
        return (_startState.value as? AppStartState.Ready)?.services
    }

    fun ensureStarted() {
        if (_startState.value is AppStartState.Ready) return
        scope.launch { startLocked(forceRetry = false) }
    }

    fun retryStart() {
        scope.launch { startLocked(forceRetry = true) }
    }

    fun onForeground() {
        _foregroundTick.update { it + 1L }
        val ready = _startState.value as? AppStartState.Ready ?: return
        scheduleSettingsSync(ready.services)
        scope.launch { widgetPushNow() }
    }

    fun notifySettingsChanged() {
        val ready = _startState.value as? AppStartState.Ready ?: return
        scheduleSettingsSync(ready.services)
    }

    /** 恢复完成并落盘恢复前快照后，主动同步最新设置并再次广播数据版本刷新各页与桌面小组件。 */
    suspend fun syncSettingsNow(): Boolean {
        val ready = _startState.value as? AppStartState.Ready ?: return false
        settingsRefreshJob?.cancel()
        val synced = try {
            val latest = ready.services.settings.getSettings()
            _settings.value = latest
            true
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            false
        }
        _dataVersion.update { it + 1L }
        scope.launch { widgetPushNow() }
        return synced
    }

    private suspend fun startLocked(forceRetry: Boolean) {
        startMutex.withLock {
            val current = _startState.value
            if (current is AppStartState.Ready) return
            if (!forceRetry && current is AppStartState.Failed) return
            _startState.value = AppStartState.Loading
            var sqlite: AndroidSqliteDatabase? = null
            try {
                val services = withContext(Dispatchers.IO) {
                    val opened = AndroidSqliteDatabase.open(context, databaseName)
                    sqlite = opened
                    val serial = SerialDatabase(opened)
                    prepareDatabase(serial, UuidGenerator())
                    val created = AppServices(
                        db = serial,
                        sqlite = opened,
                        backupStore = AndroidBackupStore(context),
                        clock = AndroidClock(),
                        lunar = AndroidLunarCalendar(),
                    )
                    try {
                        created.backups.settlePendingSnapshot()
                    } catch (error: CancellationException) {
                        throw error
                    } catch (_: Throwable) {
                        // 挂起快照清理失败不阻塞正常打开主界面，下次启动或备份时继续尝试。
                    }
                    created
                }
                _settings.value = services.settings.getSettings()
                services.db.addWriteListener {
                    _dataVersion.update { it + 1L }
                    widgetSchedulePush()
                }
                _startState.value = AppStartState.Ready(services)
                scope.launch { widgetPushIfIdle() }
            } catch (error: CancellationException) {
                sqlite?.close()
                throw error
            } catch (error: Throwable) {
                sqlite?.close()
                _startState.value = AppStartState.Failed(errorMessage(error, ErrorContext.LOAD))
            }
        }
    }

    private fun scheduleSettingsSync(services: AppServices) {
        scope.launch {
            settingsRefreshJob?.cancel()
            settingsRefreshJob = scope.launch {
                try {
                    _settings.value = services.settings.getSettings()
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Throwable) {
                    // 保持上一次已生效的外观设置，避免前台切换偶发读取失败闪退。
                }
            }
        }
    }
}
