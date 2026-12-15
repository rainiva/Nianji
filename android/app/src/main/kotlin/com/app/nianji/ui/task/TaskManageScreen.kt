package com.app.nianji.ui.task

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.application.TaskRecord
import com.app.nianji.domain.LocalDate
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.ManageRow
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.manageModel
import com.app.nianji.presentation.moveItem
import com.app.nianji.presentation.reorderedIds
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** 日课管理页：在修与已归档分组润玉轻卡，支持立即持久化调序、取消归档与点击进入编辑。 */
@Composable
fun TaskManageScreen(
    container: AppContainer,
    services: AppServices,
    onBack: () -> Unit,
    onCreateTask: () -> Unit,
    onEditTask: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val dataVersion by container.dataVersion.collectAsState()

    var tasks by remember { mutableStateOf<List<TaskRecord>>(emptyList()) }
    var today by remember { mutableStateOf<LocalDate>("") }
    var activeRows by remember { mutableStateOf<List<ManageRow>>(emptyList()) }
    var archivedRows by remember { mutableStateOf<List<ManageRow>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var headerHeight by remember { mutableStateOf(64.dp) }

    val listState = rememberLazyListState()
    val topFog by remember {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 6 }
    }

    suspend fun reloadSuspend(preserveError: Boolean = false) {
        try {
            val all = services.tasks.listTasks()
            val currentToday = services.settings.today()
            val day = services.days.dayView(currentToday)
            val model = manageModel(all, currentToday, day.tasks)
            tasks = all
            today = currentToday
            activeRows = model.active
            archivedRows = model.archived
            loaded = true
            if (!preserveError) failure = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failure = errorMessage(e, ErrorContext.TASK_EDIT)
        }
    }

    fun reload() {
        scope.launch {
            busy = true
            try {
                reloadSuspend()
            } finally {
                busy = false
            }
        }
    }

    LaunchedEffect(dataVersion) {
        reloadSuspend()
    }

    fun moveRow(from: Int, to: Int) {
        if (busy || from == to || to !in activeRows.indices) return
        val order = moveItem(activeRows.map { it.taskId }, from, to)
        val byId = activeRows.associateBy { it.taskId }
        activeRows = order.mapNotNull { byId[it] }
        busy = true
        failure = null
        scope.launch {
            try {
                services.tasks.reorderTasks(reorderedIds(tasks, order, today))
                haptics.perform(NianjiHapticKind.LIGHT)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.TASK_EDIT)
                reloadSuspend(preserveError = true)
            } finally {
                busy = false
            }
        }
    }

    fun unarchive(taskId: String) {
        if (busy) return
        busy = true
        failure = null
        scope.launch {
            try {
                services.tasks.unarchiveTask(taskId)
                haptics.perform(NianjiHapticKind.CONFIRM)
                reloadSuspend()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.TASK_EDIT)
            } finally {
                busy = false
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .navigationBarsPadding(),
            contentPadding = PaddingValues(
                start = NianjiDimens.TabGutter,
                end = NianjiDimens.TabGutter,
                top = headerHeight + NianjiDimens.SpaceXs,
                bottom = 28.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            if (failure != null) {
                item(key = "manage-failure") {
                    LoadFailure(
                        message = failure!!,
                        canRetry = !busy,
                        onRetry = { reload() },
                    )
                }
            }
            if (loaded && failure == null && activeRows.isEmpty() && archivedRows.isEmpty()) {
                item(key = "manage-empty") {
                    Text(
                        text = "还没有日课",
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                        modifier = Modifier.padding(top = 24.dp, start = 4.dp),
                    )
                }
            }
            if (activeRows.size > 1) {
                item(key = "manage-hint") {
                    Text(
                        text = "点右侧箭头调整今日显示顺序",
                        fontSize = NianjiDimens.FsMeta,
                        color = colors.muted,
                        modifier = Modifier.padding(start = 4.dp, top = NianjiDimens.SpaceXs),
                    )
                }
            }
            itemsIndexed(activeRows, key = { _, row -> row.taskId }) { index, row ->
                ManageTaskRowCard(
                    row = row,
                    archived = false,
                    busy = busy,
                    canMoveUp = index > 0,
                    canMoveDown = index < activeRows.lastIndex,
                    showReorder = activeRows.size > 1,
                    onOpen = { onEditTask(row.taskId) },
                    onUnarchive = { unarchive(row.taskId) },
                    onMoveUp = { moveRow(index, index - 1) },
                    onMoveDown = { moveRow(index, index + 1) },
                )
            }
            if (archivedRows.isNotEmpty()) {
                item(key = "archived-heading") {
                    Text(
                        text = "已归档",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        modifier = Modifier.padding(start = 4.dp, top = 16.dp),
                    )
                }
                itemsIndexed(archivedRows, key = { _, row -> row.taskId }) { _, row ->
                    ManageTaskRowCard(
                        row = row,
                        archived = true,
                        busy = busy,
                        canMoveUp = false,
                        canMoveDown = false,
                        showReorder = false,
                        onOpen = { onEditTask(row.taskId) },
                        onUnarchive = { unarchive(row.taskId) },
                        onMoveUp = {},
                        onMoveDown = {},
                    )
                }
            }
        }

        NianjiPageHeader(
            title = "日课管理",
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
            trailing = {
                HeaderIconButton(
                    glyph = NianjiIcons.Plus,
                    contentDescription = "新建日课",
                    onClick = onCreateTask,
                    enabled = !busy,
                )
            },
        )
    }
}

@Composable
private fun ManageTaskRowCard(
    row: ManageRow,
    archived: Boolean,
    busy: Boolean,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    showReorder: Boolean,
    onOpen: () -> Unit,
    onUnarchive: () -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusCard)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.surface)
            .border(BorderStroke(0.75.dp, colors.cardBorder), shape = shape)
            .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpen)
            .padding(start = 16.dp, end = if (showReorder) 6.dp else 16.dp, top = 10.dp, bottom = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .semantics(mergeDescendants = true) {
                    contentDescription = if (row.note.isEmpty()) row.name else "${row.name}，${row.note}"
                },
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
        ) {
            Text(
                text = row.name,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsName,
                color = if (archived) colors.muted else colors.text,
                maxLines = if (stacked) 3 else 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (row.note.isNotEmpty()) {
                Text(
                    text = row.note,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
            }
        }
        if (row.canUnarchive) {
            Box(
                modifier = Modifier
                    .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                    .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                    .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onUnarchive)
                    .padding(horizontal = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = "取消归档", fontSize = NianjiDimens.FsBody, color = colors.ink)
            }
        }
        if (showReorder) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .nianjiClickable(enabled = !busy && canMoveUp, role = Role.Button, onClick = onMoveUp)
                        .semantics { contentDescription = "上移 ${row.name}" },
                    contentAlignment = Alignment.Center,
                ) {
                    NianjiIcon(
                        glyph = NianjiIcons.Expand,
                        size = 18.dp,
                        color = if (canMoveUp) colors.text else colors.rule,
                        rotationDegrees = 180f,
                    )
                }
                Box(
                    modifier = Modifier
                        .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .nianjiClickable(enabled = !busy && canMoveDown, role = Role.Button, onClick = onMoveDown)
                        .semantics { contentDescription = "下移 ${row.name}" },
                    contentAlignment = Alignment.Center,
                ) {
                    NianjiIcon(
                        glyph = NianjiIcons.Expand,
                        size = 18.dp,
                        color = if (canMoveDown) colors.text else colors.rule,
                    )
                }
            }
        }
    }
}
