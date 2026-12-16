package com.app.nianji.widget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.compose.ui.graphics.toArgb
import com.app.nianji.MainActivity
import com.app.nianji.R
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.WIDGET_UNDO_LABEL
import com.app.nianji.presentation.WidgetCard
import com.app.nianji.presentation.WidgetRow
import com.app.nianji.presentation.widgetProgressPercent
import com.app.nianji.ui.theme.NianjiColorScheme

internal const val ACTION_WIDGET_RECORD: String = "com.app.nianji.widget.ACTION_RECORD"
internal const val ACTION_WIDGET_UNDO: String = "com.app.nianji.widget.ACTION_UNDO"
internal const val ACTION_WIDGET_DAY_ROLLOVER: String = "com.app.nianji.widget.ACTION_DAY_ROLLOVER"

internal const val EXTRA_FROM_WIDGET: String = "com.app.nianji.extra.FROM_WIDGET"
internal const val EXTRA_WIDGET_TASK_ID: String = "com.app.nianji.extra.WIDGET_TASK_ID"
internal const val EXTRA_WIDGET_DATE: String = "com.app.nianji.extra.WIDGET_DATE"

private const val SLOT_OPEN_TODAY: Int = 0
private const val SLOT_OPEN_NEXT: Int = 1
private const val SLOT_RECORD_SMALL: Int = 2
private const val SLOT_UNDO: Int = 3
private const val SLOT_OPEN_SLOT1: Int = 4
private const val SLOT_RECORD_SLOT1: Int = 5
private const val SLOT_OPEN_SLOT2: Int = 6
private const val SLOT_RECORD_SLOT2: Int = 7

/** 固定槽位整数 requestCode：每张卡片每个固定动作位原地覆写复用，零累积、零哈希碰撞。 */
internal fun widgetRequestCode(appWidgetId: Int, slot: Int): Int = appWidgetId * 16 + slot

private fun openAppIntent(context: Context, appWidgetId: Int, slot: Int, taskId: String?): PendingIntent {
    val intent = Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        putExtra(EXTRA_FROM_WIDGET, true)
        if (!taskId.isNullOrEmpty()) {
            putExtra(EXTRA_WIDGET_TASK_ID, taskId)
        }
    }
    return PendingIntent.getActivity(
        context,
        widgetRequestCode(appWidgetId, slot),
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}

private fun actionBroadcastIntent(
    context: Context,
    appWidgetId: Int,
    slot: Int,
    action: String,
    taskId: String,
    date: LocalDate,
): PendingIntent {
    val intent = Intent(context, NianjiWidgetActionReceiver::class.java).apply {
        this.action = action
        putExtra(EXTRA_WIDGET_TASK_ID, taskId)
        putExtra(EXTRA_WIDGET_DATE, date)
    }
    return PendingIntent.getBroadcast(
        context,
        widgetRequestCode(appWidgetId, slot),
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}

/** 构造 2×2 小卡 RemoteViews（S3 宣纸四象限：待办态一键直记 / 进度态 / 空态 + 4 秒撤销条）。 */
internal fun buildSmallWidgetViews(
    context: Context,
    card: WidgetCard,
    dark: Boolean,
    appWidgetId: Int,
): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_today_small)
    val colors = widgetColorScheme(dark)
    val density = context.resources.displayMetrics.density
    val openToday = openAppIntent(context, appWidgetId, SLOT_OPEN_TODAY, null)

    tintMaskImage(views, R.id.widget_small_bg, colors.paper)

    val next = card.next
    val undo = card.undo
    if (next != null && !next.recordLabel.isNullOrEmpty()) {
        views.setViewVisibility(R.id.small_todo_container, View.VISIBLE)
        views.setViewVisibility(R.id.small_progress_container, View.GONE)

        if (undo != null) {
            views.setViewVisibility(R.id.small_todo_meta_row, View.GONE)
            views.setViewVisibility(R.id.small_todo_undo_row, View.VISIBLE)
            views.setTextViewText(R.id.small_todo_undo_text, "已记 ${undo.name}")
            views.setTextColor(R.id.small_todo_undo_text, colors.muted.toArgb())
            tintMaskImage(views, R.id.small_todo_undo_sep, colors.rule)
            views.setTextViewText(R.id.small_todo_undo_btn, WIDGET_UNDO_LABEL)
            views.setTextColor(R.id.small_todo_undo_btn, colors.ink.toArgb())
            views.setContentDescription(R.id.small_todo_undo_btn, "撤销刚记录的${undo.name}")
            views.setOnClickPendingIntent(
                R.id.small_todo_undo_btn,
                actionBroadcastIntent(context, appWidgetId, SLOT_UNDO, ACTION_WIDGET_UNDO, undo.taskId, card.date),
            )
            views.setOnClickPendingIntent(R.id.small_todo_undo_text, openToday)
        } else {
            views.setViewVisibility(R.id.small_todo_meta_row, View.VISIBLE)
            views.setViewVisibility(R.id.small_todo_undo_row, View.GONE)
            views.setTextViewText(R.id.small_todo_count, "今日 ${card.countText}")
            views.setTextColor(R.id.small_todo_count, colors.muted.toArgb())
            views.setTextViewText(R.id.small_todo_date, card.dateText)
            views.setTextColor(R.id.small_todo_date, colors.muted.toArgb())
            views.setOnClickPendingIntent(R.id.small_todo_meta_row, openToday)
        }

        views.setTextViewText(R.id.small_todo_name, next.name)
        views.setTextColor(R.id.small_todo_name, colors.text.toArgb())
        views.setTextViewText(R.id.small_todo_note, card.nextNote.orEmpty())
        views.setTextColor(R.id.small_todo_note, colors.muted.toArgb())
        views.setContentDescription(R.id.small_todo_task_area, next.accessibilityText)
        views.setOnClickPendingIntent(
            R.id.small_todo_task_area,
            openAppIntent(context, appWidgetId, SLOT_OPEN_NEXT, next.taskId),
        )

        tintMaskImage(views, R.id.small_todo_action_bg, colors.inkBorderBtn)
        views.setTextViewText(R.id.small_todo_action_label, next.recordLabel)
        views.setTextColor(R.id.small_todo_action_label, colors.ink.toArgb())
        views.setContentDescription(R.id.small_todo_action_wrap, "${next.name}，${next.recordLabel}")
        views.setOnClickPendingIntent(
            R.id.small_todo_action_wrap,
            actionBroadcastIntent(context, appWidgetId, SLOT_RECORD_SMALL, ACTION_WIDGET_RECORD, next.taskId, card.date),
        )
        return views
    }

    views.setViewVisibility(R.id.small_todo_container, View.GONE)
    views.setViewVisibility(R.id.small_progress_container, View.VISIBLE)
    // 顶部与数字区挂点击与读屏摘要，不包裹底部撤销行，避免撤销态下误触打开应用或抢 TalkBack 焦点。
    views.setContentDescription(R.id.small_prog_top, card.accessibilityText)
    views.setOnClickPendingIntent(R.id.small_prog_top, openToday)

    views.setTextViewText(R.id.small_prog_title, card.title)
    views.setTextColor(R.id.small_prog_title, colors.text.toArgb())
    if (card.dateText.isNotEmpty()) {
        views.setViewVisibility(R.id.small_prog_date, View.VISIBLE)
        views.setTextViewText(R.id.small_prog_date, card.dateText)
        views.setTextColor(R.id.small_prog_date, colors.muted.toArgb())
    } else {
        views.setViewVisibility(R.id.small_prog_date, View.GONE)
    }

    val lotus = card.lotus
    if (lotus != null) {
        views.setViewVisibility(R.id.small_prog_lotus, View.VISIBLE)
        views.setImageViewBitmap(R.id.small_prog_lotus, renderLotusBitmap(lotus, 26f, colors, density))
    } else {
        views.setViewVisibility(R.id.small_prog_lotus, View.GONE)
    }

    if (card.empty) {
        views.setViewVisibility(R.id.small_empty_text, View.VISIBLE)
        views.setViewVisibility(R.id.small_prog_bottom, View.GONE)
        views.setTextViewText(R.id.small_empty_text, card.emptyText.orEmpty())
        views.setTextColor(R.id.small_empty_text, colors.muted.toArgb())
        views.setOnClickPendingIntent(R.id.small_empty_text, openToday)
    } else {
        views.setViewVisibility(R.id.small_empty_text, View.GONE)
        views.setViewVisibility(R.id.small_prog_bottom, View.VISIBLE)
        views.setContentDescription(R.id.small_prog_metrics, "打开念迹今日日课")
        views.setOnClickPendingIntent(R.id.small_prog_metrics, openToday)

        views.setTextViewText(R.id.small_prog_recorded, card.recorded.toString())
        views.setTextColor(R.id.small_prog_recorded, colors.text.toArgb())
        views.setTextViewText(R.id.small_prog_total, "/${card.total}")
        views.setTextColor(R.id.small_prog_total, colors.muted.toArgb())

        val reachedSummary = card.reachedSummary
        if (reachedSummary != null) {
            views.setViewVisibility(R.id.small_prog_reached, View.VISIBLE)
            views.setTextViewText(R.id.small_prog_reached, reachedSummary)
            views.setTextColor(
                R.id.small_prog_reached,
                (if (card.allReached) colors.goldText else colors.muted).toArgb(),
            )
        } else {
            views.setViewVisibility(R.id.small_prog_reached, View.GONE)
        }

        views.setImageViewBitmap(
            R.id.small_prog_track,
            renderProgressBarBitmap(
                percent = widgetProgressPercent(card.recorded, card.total),
                widthDp = 128f,
                heightDp = 3f,
                fillColor = if (card.allReached) colors.goldFill else colors.ink,
                trackColor = colors.rule,
                density = density,
            ),
        )

        if (undo != null) {
            views.setViewVisibility(R.id.small_prog_status, View.GONE)
            views.setViewVisibility(R.id.small_prog_undo_row, View.VISIBLE)
            views.setTextViewText(R.id.small_prog_undo_text, "已记 ${undo.name}")
            views.setTextColor(R.id.small_prog_undo_text, colors.muted.toArgb())
            tintMaskImage(views, R.id.small_prog_undo_sep, colors.rule)
            views.setTextViewText(R.id.small_prog_undo_btn, WIDGET_UNDO_LABEL)
            views.setTextColor(R.id.small_prog_undo_btn, colors.ink.toArgb())
            views.setContentDescription(R.id.small_prog_undo_btn, "撤销刚记录的${undo.name}")
            views.setOnClickPendingIntent(
                R.id.small_prog_undo_btn,
                actionBroadcastIntent(context, appWidgetId, SLOT_UNDO, ACTION_WIDGET_UNDO, undo.taskId, card.date),
            )
            views.setOnClickPendingIntent(R.id.small_prog_undo_text, openToday)
        } else {
            views.setViewVisibility(R.id.small_prog_undo_row, View.GONE)
            views.setViewVisibility(R.id.small_prog_status, View.VISIBLE)
            val statusText = card.remainingText ?: if (card.allReached) "今日全部达标" else "今日已全部记录"
            views.setTextViewText(R.id.small_prog_status, statusText)
            views.setTextColor(
                R.id.small_prog_status,
                (if (card.allReached) colors.goldText else colors.muted).toArgb(),
            )
        }
    }
    return views
}

/** 构造 2×4 中卡 RemoteViews（变体 B 纯宣纸悬空双栏 + 4 秒撤销条 + 智能递补）。 */
internal fun buildMediumWidgetViews(
    context: Context,
    card: WidgetCard,
    dark: Boolean,
    appWidgetId: Int,
): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_today_medium)
    val colors = widgetColorScheme(dark)
    val density = context.resources.displayMetrics.density
    val openToday = openAppIntent(context, appWidgetId, SLOT_OPEN_TODAY, null)

    tintMaskImage(views, R.id.widget_medium_bg, colors.paper)
    views.setTextViewText(R.id.medium_title, card.title)
    views.setTextColor(R.id.medium_title, colors.text.toArgb())
    // 点击打开应用仅挂在左侧标题与常规状态区，绝不包裹右侧撤销按钮防误触冲毁撤销条。
    views.setOnClickPendingIntent(R.id.medium_head_left, openToday)

    val undo = card.undo
    if (undo != null) {
        views.setViewVisibility(R.id.medium_date, View.GONE)
        views.setViewVisibility(R.id.medium_head_status_group, View.GONE)
        views.setViewVisibility(R.id.medium_head_undo_group, View.VISIBLE)
        views.setTextViewText(R.id.medium_undo_text, "已记 ${undo.name}")
        views.setTextColor(R.id.medium_undo_text, colors.muted.toArgb())
        tintMaskImage(views, R.id.medium_undo_sep, colors.rule)
        views.setTextViewText(R.id.medium_undo_btn, WIDGET_UNDO_LABEL)
        views.setTextColor(R.id.medium_undo_btn, colors.ink.toArgb())
        views.setContentDescription(R.id.medium_undo_btn, "撤销刚记录的${undo.name}")
        views.setOnClickPendingIntent(
            R.id.medium_undo_btn,
            actionBroadcastIntent(context, appWidgetId, SLOT_UNDO, ACTION_WIDGET_UNDO, undo.taskId, card.date),
        )
        views.setOnClickPendingIntent(R.id.medium_undo_text, openToday)
    } else {
        views.setViewVisibility(R.id.medium_head_undo_group, View.GONE)
        views.setViewVisibility(R.id.medium_head_status_group, View.VISIBLE)
        views.setOnClickPendingIntent(R.id.medium_head_status_group, openToday)
        if (card.dateText.isNotEmpty()) {
            views.setViewVisibility(R.id.medium_date, View.VISIBLE)
            views.setTextViewText(R.id.medium_date, card.dateText)
            views.setTextColor(R.id.medium_date, colors.muted.toArgb())
        } else {
            views.setViewVisibility(R.id.medium_date, View.GONE)
        }
        val lotus = card.lotus
        if (lotus != null) {
            views.setViewVisibility(R.id.medium_head_lotus, View.VISIBLE)
            views.setImageViewBitmap(R.id.medium_head_lotus, renderLotusBitmap(lotus, 16f, colors, density))
        } else {
            views.setViewVisibility(R.id.medium_head_lotus, View.GONE)
        }
        if (!card.empty) {
            views.setViewVisibility(R.id.medium_head_status, View.VISIBLE)
            views.setTextViewText(R.id.medium_head_status, card.mediumStatus)
            views.setTextColor(
                R.id.medium_head_status,
                (if (card.allReached) colors.goldText else colors.text).toArgb(),
            )
        } else {
            views.setViewVisibility(R.id.medium_head_status, View.GONE)
        }
    }

    when {
        card.empty -> {
            views.setViewVisibility(R.id.medium_empty_text, View.VISIBLE)
            views.setViewVisibility(R.id.medium_settled_banner, View.GONE)
            views.setViewVisibility(R.id.medium_columns, View.GONE)
            views.setTextViewText(R.id.medium_empty_text, card.emptyText.orEmpty())
            views.setTextColor(R.id.medium_empty_text, colors.muted.toArgb())
            views.setContentDescription(R.id.medium_empty_text, card.accessibilityText)
            views.setOnClickPendingIntent(R.id.medium_empty_text, openToday)
        }

        card.rows.isEmpty() -> {
            views.setViewVisibility(R.id.medium_empty_text, View.GONE)
            views.setViewVisibility(R.id.medium_settled_banner, View.VISIBLE)
            views.setViewVisibility(R.id.medium_columns, View.GONE)
            views.setContentDescription(R.id.medium_settled_banner, card.accessibilityText)
            views.setOnClickPendingIntent(R.id.medium_settled_banner, openToday)

            val lotus = card.lotus
            if (lotus != null) {
                views.setViewVisibility(R.id.medium_settled_lotus, View.VISIBLE)
                views.setImageViewBitmap(R.id.medium_settled_lotus, renderLotusBitmap(lotus, 34f, colors, density))
            } else {
                views.setViewVisibility(R.id.medium_settled_lotus, View.GONE)
            }
            views.setTextViewText(
                R.id.medium_settled_title,
                if (card.allReached) "今日全部达标" else "今日已全部记录",
            )
            views.setTextColor(
                R.id.medium_settled_title,
                (if (card.allReached) colors.goldText else colors.text).toArgb(),
            )
            views.setTextViewText(R.id.medium_settled_sub, card.smallSummary)
            views.setTextColor(R.id.medium_settled_sub, colors.muted.toArgb())
            views.setTextViewText(R.id.medium_settled_recorded, card.recorded.toString())
            views.setTextColor(R.id.medium_settled_recorded, colors.text.toArgb())
            views.setTextViewText(R.id.medium_settled_total, "/${card.total}")
            views.setTextColor(R.id.medium_settled_total, colors.muted.toArgb())
        }

        else -> {
            views.setViewVisibility(R.id.medium_empty_text, View.GONE)
            views.setViewVisibility(R.id.medium_settled_banner, View.GONE)
            views.setViewVisibility(R.id.medium_columns, View.VISIBLE)
            tintMaskImage(views, R.id.medium_divider, colors.hairline)

            bindMediumSlot(
                context = context,
                views = views,
                row = card.rows[0],
                cardDate = card.date,
                colors = colors,
                appWidgetId = appWidgetId,
                openSlot = SLOT_OPEN_SLOT1,
                recordSlot = SLOT_RECORD_SLOT1,
                infoId = R.id.medium_slot1_info,
                nameId = R.id.medium_slot1_name,
                subId = R.id.medium_slot1_sub,
                btnWrapId = R.id.medium_slot1_btn_wrap,
                btnBgId = R.id.medium_slot1_btn_bg,
                btnLabelId = R.id.medium_slot1_btn_label,
            )

            if (card.rows.size >= 2) {
                views.setViewVisibility(R.id.medium_slot2, View.VISIBLE)
                views.setViewVisibility(R.id.medium_progress_slot, View.GONE)
                bindMediumSlot(
                    context = context,
                    views = views,
                    row = card.rows[1],
                    cardDate = card.date,
                    colors = colors,
                    appWidgetId = appWidgetId,
                    openSlot = SLOT_OPEN_SLOT2,
                    recordSlot = SLOT_RECORD_SLOT2,
                    infoId = R.id.medium_slot2_info,
                    nameId = R.id.medium_slot2_name,
                    subId = R.id.medium_slot2_sub,
                    btnWrapId = R.id.medium_slot2_btn_wrap,
                    btnBgId = R.id.medium_slot2_btn_bg,
                    btnLabelId = R.id.medium_slot2_btn_label,
                )
            } else {
                views.setViewVisibility(R.id.medium_slot2, View.GONE)
                views.setViewVisibility(R.id.medium_progress_slot, View.VISIBLE)
                views.setContentDescription(R.id.medium_progress_slot, card.accessibilityText)
                views.setOnClickPendingIntent(R.id.medium_progress_slot, openToday)
                views.setTextViewText(R.id.medium_prog_label, "今日进度")
                views.setTextColor(R.id.medium_prog_label, colors.muted.toArgb())
                val lotus = card.lotus
                if (lotus != null) {
                    views.setViewVisibility(R.id.medium_prog_lotus, View.VISIBLE)
                    views.setImageViewBitmap(R.id.medium_prog_lotus, renderLotusBitmap(lotus, 22f, colors, density))
                } else {
                    views.setViewVisibility(R.id.medium_prog_lotus, View.GONE)
                }
                views.setTextViewText(R.id.medium_prog_recorded, card.recorded.toString())
                views.setTextColor(R.id.medium_prog_recorded, colors.text.toArgb())
                views.setTextViewText(R.id.medium_prog_total, "/${card.total}")
                views.setTextColor(R.id.medium_prog_total, colors.muted.toArgb())
                views.setImageViewBitmap(
                    R.id.medium_prog_track,
                    renderProgressBarBitmap(
                        percent = widgetProgressPercent(card.recorded, card.total),
                        widthDp = 128f,
                        heightDp = 3f,
                        fillColor = if (card.allReached) colors.goldFill else colors.ink,
                        trackColor = colors.rule,
                        density = density,
                    ),
                )
                views.setTextViewText(R.id.medium_prog_summary, card.smallSummary)
                views.setTextColor(
                    R.id.medium_prog_summary,
                    (if (card.allReached) colors.goldText else colors.muted).toArgb(),
                )
            }
        }
    }
    return views
}

private fun bindMediumSlot(
    context: Context,
    views: RemoteViews,
    row: WidgetRow,
    cardDate: LocalDate,
    colors: NianjiColorScheme,
    appWidgetId: Int,
    openSlot: Int,
    recordSlot: Int,
    infoId: Int,
    nameId: Int,
    subId: Int,
    btnWrapId: Int,
    btnBgId: Int,
    btnLabelId: Int,
) {
    views.setTextViewText(nameId, row.name)
    views.setTextColor(nameId, colors.text.toArgb())
    views.setTextViewText(subId, row.subtitle)
    views.setTextColor(subId, colors.muted.toArgb())
    views.setContentDescription(infoId, row.accessibilityText)
    val openTask = openAppIntent(context, appWidgetId, openSlot, row.taskId)
    views.setOnClickPendingIntent(infoId, openTask)

    val isOneTap = !row.recordLabel.isNullOrEmpty()
    tintMaskImage(views, btnBgId, if (isOneTap) colors.inkBorderBtn else colors.cardBorder)
    views.setTextViewText(btnLabelId, row.actionLabel)
    views.setTextColor(btnLabelId, (if (isOneTap) colors.ink else colors.text).toArgb())
    views.setContentDescription(btnWrapId, "${row.name}，${row.actionLabel}")
    views.setOnClickPendingIntent(
        btnWrapId,
        if (isOneTap) {
            actionBroadcastIntent(context, appWidgetId, recordSlot, ACTION_WIDGET_RECORD, row.taskId, cardDate)
        } else {
            openTask
        },
    )
}
