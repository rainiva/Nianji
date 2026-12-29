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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.ManageRow
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.manageModel
import com.app.nianji.presentation.moveItem
import com.app.nianji.presentation.reorderedIds
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.dragReorderContainer
import com.app.nianji.ui.components.dragReorderItem
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.rememberDragReorderState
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
    onEditTask: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val dataVersion by container.dataVersion.collectAsState()

    var baseActiveRows by remember { mutableStateOf<List<ManageRow>>(emptyList()) }
    var dragOrder by remember { mutableStateOf<List<String>?>(null) }
    var dragInProgress by remember { mutableStateOf(false) }
    var loadedVersion by remember { mutableStateOf<Long?>(null) }
    var readSerial by remember { mutableStateOf(0) }
    var archivedRows by remember { mutableStateOf<List<ManageRow>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var headerHeight by remember { mutableStateOf(64.dp) }

    val listState = rememberLazyListState()
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(listState, overscroll) } }

    suspend fun reloadSuspend(
        preserveError: Boolean = false,
        clearDragOrder: Boolean = false,
    ) {
        val seq = ++readSerial
        try {
            val all = services.tasks.listTasks()
            val currentToday = services.settings.today()
            val day = services.days.dayView(currentToday)
            if (seq != readSerial) return
            val model = manageModel(all, currentToday, day.tasks)
            baseActiveRows = model.active
            if (clearDragOrder || (!dragInProgress && !busy)) dragOrder = null
            archivedRows = model.archived
            loaded = true
            loadedVersion = container.dataVersion.value
            if (!preserveError) failure = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (seq == readSerial) failure = errorMessage(e, ErrorContext.TASK_EDIT)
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

    val activeRows = remember(baseActiveRows, dragOrder) {
        val custom = dragOrder
        if (custom == null || custom.size != baseActiveRows.size) {
            baseActiveRows
        } else {
            val byId = baseActiveRows.associateBy { it.taskId }
            val ordered = custom.mapNotNull { byId[it] }
            if (ordered.size == baseActiveRows.size) ordered else baseActiveRows
        }
    }

    LaunchedEffect(dataVersion, dragInProgress, busy) {
        if (!dragInProgress && !busy && loadedVersion != dataVersion) {
            reloadSuspend()
        }
    }

    fun persistOrder(order: List<String>) {
        val baseIds = baseActiveRows.map { it.taskId }
        if (busy || order == baseIds) {
            dragOrder = null
            return
        }
        busy = true
        failure = null
        scope.launch {
            try {
                val latestTasks = services.tasks.listTasks()
                val latestToday = services.settings.today()
                services.tasks.reorderTasks(reorderedIds(latestTasks, order, latestToday))
                haptics.perform(NianjiHapticKind.LIGHT)
                reloadSuspend(clearDragOrder = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                dragOrder = null
                failure = errorMessage(e, ErrorContext.TASK_EDIT)
                reloadSuspend(preserveError = true, clearDragOrder = true)
            } finally {
                busy = false
            }
        }
    }

    fun moveRow(from: Int, to: Int) {
        if (busy || from == to || to !in activeRows.indices) return
        val order = moveItem(activeRows.map { it.taskId }, from, to)
        dragOrder = order
        persistOrder(order)
    }

    val activeKeys = remember(activeRows) { activeRows.map { it.taskId } }
    val dragState = rememberDragReorderState(
        listState = listState,
        keys = activeKeys,
        enabled = !busy && activeKeys.size > 1,
        onRevert = {
            dragInProgress = false
            dragOrder = null
        },
    )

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

    NianjiFogBox(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        LazyColumn(
            state = listState,
            userScrollEnabled = !dragState.isDragging,
            modifier = Modifier
                .fillMaxSize()
                .nianjiFogSource(listState, overscroll)
                .nianjiSpringOverscroll(overscroll, enabled = !dragState.isDragging)
                .navigationBarsPadding()
                .dragReorderContainer(
                    state = dragState,
                    keys = activeKeys,
                    enabled = !busy && activeKeys.size > 1,
                    onStart = {
                        dragInProgress = true
                        haptics.perform(NianjiHapticKind.LIGHT)
                    },
                    onMove = { from, to ->
                        dragOrder = moveItem(activeKeys, from, to)
                    },
                    onCommit = { _, _ ->
                        dragInProgress = false
                        val nextOrder = dragOrder
                        if (nextOrder != null) persistOrder(nextOrder)
                    },
                    onRevert = {
                        dragInProgress = false
                        dragOrder = null
                    },
                ),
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
                        text = "长按拖动排序",
                        fontSize = NianjiDimens.FsMeta,
                        color = colors.muted,
                        modifier = Modifier.padding(start = 4.dp, top = NianjiDimens.SpaceXs),
                    )
                }
            }
            itemsIndexed(activeRows, key = { _, row -> row.taskId }) { index, row ->
                val isDragged = dragState.draggingKey == row.taskId || dragState.settlingKey == row.taskId
                ManageTaskRowCard(
                    row = row,
                    archived = false,
                    busy = busy,
                    dragging = dragState.isDragging,
                    canMoveUp = index > 0,
                    canMoveDown = index < activeRows.lastIndex,
                    onOpen = { onEditTask(row.taskId) },
                    onUnarchive = { unarchive(row.taskId) },
                    onMoveUp = { moveRow(index, index - 1) },
                    onMoveDown = { moveRow(index, index + 1) },
                    modifier = Modifier
                        .then(if (!isDragged && !reduced) Modifier.animateItem() else Modifier)
                        .dragReorderItem(dragState, row.taskId),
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
                        dragging = dragState.isDragging,
                        canMoveUp = false,
                        canMoveDown = false,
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
        )
    }
}

@Composable
private fun ManageTaskRowCard(
    row: ManageRow,
    archived: Boolean,
    busy: Boolean,
    dragging: Boolean,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    onOpen: () -> Unit,
    onUnarchive: () -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusCard)
    val a11yActions = buildList {
        if (!archived && canMoveUp) add(CustomAccessibilityAction("上移") { if (!busy) onMoveUp(); true })
        if (!archived && canMoveDown) add(CustomAccessibilityAction("下移") { if (!busy) onMoveDown(); true })
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.surface)
            .border(BorderStroke(0.75.dp, colors.cardBorder), shape = shape)
            .then(
                if (dragging) Modifier
                else Modifier.nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpen),
            )
            .semantics {
                if (a11yActions.isNotEmpty()) customActions = a11yActions
            }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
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
                    .nianjiClickable(enabled = !busy && !dragging, role = Role.Button, onClick = onUnarchive)
                    .padding(horizontal = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = "取消归档", fontSize = NianjiDimens.FsBody, color = colors.ink)
            }
        }
        if (!archived) {
            NianjiIcon(
                glyph = NianjiIcons.DragHandle,
                size = 24.dp,
                color = colors.muted,
                modifier = Modifier.alpha(0.45f),
            )
        }
    }
}
