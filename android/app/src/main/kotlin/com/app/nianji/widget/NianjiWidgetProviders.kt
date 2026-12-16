package com.app.nianji.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.app.nianji.NianjiApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

private const val RECEIVER_TIMEOUT_MS: Long = 8_000L

/**
 * 在应用级工作 Job 上以有限时间等待并结束 BroadcastReceiver.goAsync()：
 * 超时只结束广播等待避免 ANR，绝不取消已经开始写库并推送的 Coordinator 任务。
 */
private fun awaitBroadcastJob(receiver: BroadcastReceiver, job: Job) {
    val pendingResult = receiver.goAsync()
    CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
        try {
            withTimeoutOrNull(RECEIVER_TIMEOUT_MS) {
                job.join()
            }
        } finally {
            pendingResult.finish()
        }
    }
}

private fun widgetCoordinatorOf(context: Context): NianjiWidgetCoordinator? =
    (context.applicationContext as? NianjiApp)?.widgetCoordinator

/** 2×2 桌面小组件提供者（S3 宣纸四象限：一点即记下一项 / 进度与莲花 / 4 秒撤销）。 */
class TodaySmallWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        awaitBroadcastJob(this, coordinator.submitPushNow())
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        awaitBroadcastJob(this, coordinator.submitPushNow())
    }

    override fun onDisabled(context: Context) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        awaitBroadcastJob(this, coordinator.submitAllWidgetsRemoved())
    }
}

/** 2×4 桌面小组件提供者（变体 B 纯宣纸悬空双栏：智能递补 2 项待办 + 4 秒撤销 + 圆满横幅）。 */
class TodayMediumWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        awaitBroadcastJob(this, coordinator.submitPushNow())
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        awaitBroadcastJob(this, coordinator.submitPushNow())
    }

    override fun onDisabled(context: Context) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        awaitBroadcastJob(this, coordinator.submitAllWidgetsRemoved())
    }
}

/**
 * 仅限本应用内部调起（android:exported="false"）的小组件动作接收器：
 * 杜绝外部应用伪造广播触发记数或撤销；所有动作提交到应用级 Coordinator 串行执行。
 */
class NianjiWidgetActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val coordinator = widgetCoordinatorOf(context) ?: return
        when (intent.action) {
            ACTION_WIDGET_RECORD -> {
                val taskId = intent.getStringExtra(EXTRA_WIDGET_TASK_ID).orEmpty()
                val date = intent.getStringExtra(EXTRA_WIDGET_DATE).orEmpty()
                awaitBroadcastJob(this, coordinator.submitRecordAction(taskId, date))
            }

            ACTION_WIDGET_UNDO -> {
                val taskId = intent.getStringExtra(EXTRA_WIDGET_TASK_ID).orEmpty()
                val date = intent.getStringExtra(EXTRA_WIDGET_DATE).orEmpty()
                awaitBroadcastJob(this, coordinator.submitUndoAction(taskId, date))
            }

            ACTION_WIDGET_DAY_ROLLOVER -> {
                awaitBroadcastJob(this, coordinator.submitPushNow())
            }
        }
    }
}
