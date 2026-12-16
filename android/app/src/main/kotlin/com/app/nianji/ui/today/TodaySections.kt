package com.app.nianji.ui.today

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.application.DayTask
import com.app.nianji.application.FreeDayLine
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.archiveConfirm
import com.app.nianji.presentation.backupNoteIsError
import com.app.nianji.presentation.freeSummaryLine
import com.app.nianji.presentation.freeSummaryRows
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.ConfirmSheetBody
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

@Composable
internal fun EmptyTodayBlock(
    busy: Boolean,
    restoreNotice: String?,
    onCreateTask: () -> Unit,
    onRestoreBackup: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 56.dp),
    ) {
        LotusMarkCanvas(
            state = LotusState.EMPTY,
            label = "还没有日课",
            markSize = 64.dp,
            seamColor = colors.paper,
        )
        Text(
            text = "从一项日课开始",
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            modifier = Modifier.padding(top = NianjiDimens.SpaceL, bottom = NianjiDimens.SpaceM),
        )
        Text(
            text = "建好每日功课，做完回来记一笔。",
            fontSize = NianjiDimens.FsValue,
            lineHeight = (NianjiDimens.FsValue.value * 1.7f).sp,
            color = colors.text,
            modifier = Modifier.padding(bottom = NianjiDimens.SpaceL),
        )
        NianjiPrimaryButton(
            label = "新建日课",
            enabled = !busy,
            onClick = onCreateTask,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceM))
        NianjiOutlineWideButton(
            label = "从备份恢复",
            enabled = !busy,
            onClick = onRestoreBackup,
        )
        if (restoreNotice != null) {
            FieldNote(
                text = restoreNotice,
                tone = if (backupNoteIsError(restoreNotice)) NoteTone.ERROR else NoteTone.INK,
                topGap = NianjiDimens.SpaceM,
            )
        }
    }
}

@Composable
internal fun TodayFreeSection(
    freeDays: List<FreeDayLine>,
    busy: Boolean,
    onOpenFree: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val cardShape = RoundedCornerShape(NianjiDimens.RadiusCard)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceM),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        Text(
            text = "今天的自由选品",
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
        )
        freeDays.forEach { line ->
            val rows = freeSummaryRows(line)
            val spoken = freeSummaryLine(line)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.TodayCardMinHeight)
                    .clip(cardShape)
                    .background(colors.surface)
                    .border(BorderStroke(0.75.dp, colors.cardBorder), shape = cardShape)
                    .nianjiClickable(enabled = !busy, role = Role.Button) { onOpenFree(line.scriptureId) }
                    .semantics(mergeDescendants = true) { contentDescription = spoken }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
            ) {
                if (stacked) {
                    Text(
                        text = rows.scriptureTitle,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsName,
                        color = colors.text,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = rows.countText,
                            fontSize = NianjiDimens.FsBody,
                            fontWeight = FontWeight.Medium,
                            color = colors.text,
                        )
                        NianjiIcon(glyph = NianjiIcons.Chevron, size = 15.dp, color = colors.muted)
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = rows.scriptureTitle,
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.text,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = NianjiDimens.SpaceS),
                        )
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = rows.countText,
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.text,
                                maxLines = 1,
                            )
                            NianjiIcon(glyph = NianjiIcons.Chevron, size = 15.dp, color = colors.muted)
                        }
                    }
                }
                if (rows.detail.isNotEmpty()) {
                    Text(
                        text = rows.detail,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        maxLines = if (stacked) Int.MAX_VALUE else 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/** 今日页左滑「归档」动作的二次确认半屏面板。 */
@Composable
internal fun TodayArchiveConfirmSheet(
    candidate: DayTask,
    archiveDate: LocalDate,
    archiveToday: LocalDate,
    lastRecordDate: LocalDate?,
    busy: Boolean,
    failure: String?,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    val colors = NianjiTheme.colors
    NianjiModalSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = colors.surface,
        dismissible = !busy,
    ) {
        val fullConfirm = archiveConfirm(
            name = candidate.name,
            archivedFrom = archiveDate,
            today = archiveToday,
            lastRecordDate = lastRecordDate,
        )
        val splitIdx = fullConfirm.indexOf('？')
        val titleText = if (splitIdx > 0) fullConfirm.substring(0, splitIdx + 1) else "归档「${candidate.name}」？"
        val noteText = if (splitIdx > 0 && splitIdx + 1 < fullConfirm.length) {
            fullConfirm.substring(splitIdx + 1)
        } else {
            fullConfirm
        }
        ConfirmSheetBody(
            title = titleText,
            note = noteText,
            confirmLabel = "归档",
            canAct = !busy,
            failure = failure,
            onCancel = { if (!busy) onDismiss() },
            onConfirm = onConfirm,
        )
    }
}
