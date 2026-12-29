package com.app.nianji.ui.scripture

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ChapterDraft
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.SEGMENT_UNITS
import com.app.nianji.presentation.ScriptureField
import com.app.nianji.presentation.ScriptureFieldError
import com.app.nianji.presentation.buildScriptureSpec
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.lockHint
import com.app.nianji.presentation.pasteMismatch
import com.app.nianji.presentation.pastedTitles
import com.app.nianji.presentation.resizeTitles
import com.app.nianji.presentation.scriptureDeleteBlocked
import com.app.nianji.presentation.scriptureDeleteConfirm
import com.app.nianji.presentation.scriptureDeleteNote
import com.app.nianji.presentation.scriptureDeleteTitle
import com.app.nianji.presentation.shownUnit
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.ActionRow
import com.app.nianji.ui.components.ConfirmSheetBody
import com.app.nianji.ui.components.FieldLabel
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.nianjiFooterTopShadow
import com.app.nianji.ui.components.NianjiTextField
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.UnitChip
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val PURE_DIGITS = Regex("^\\d+$")

/** 新建/编辑经典整页表单：支持分段单位快捷片、段数记忆缩放、整段粘贴品名、锁定保护与按住删除。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScriptureEditScreen(
    services: AppServices,
    scriptureId: String?,
    onBack: () -> Unit,
    onSavedCreated: ((String) -> Unit)? = null,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    var title by remember(scriptureId) { mutableStateOf("") }
    var unit by remember(scriptureId) { mutableStateOf("品") }
    var countText by remember(scriptureId) { mutableStateOf("") }
    var customUnit by remember(scriptureId) { mutableStateOf(false) }
    var draft by remember(scriptureId) { mutableStateOf(ChapterDraft(emptyList(), emptyList())) }
    var locked by remember(scriptureId) { mutableStateOf(false) }
    var deleteBlocked by remember(scriptureId) { mutableStateOf<String?>(null) }
    var freeDays by remember(scriptureId) { mutableIntStateOf(0) }
    var ready by remember(scriptureId) { mutableStateOf(scriptureId == null) }
    var busy by remember(scriptureId) { mutableStateOf(false) }
    var pasteShown by remember(scriptureId) { mutableStateOf(false) }
    var pasteText by remember(scriptureId) { mutableStateOf("") }
    var pasteError by remember(scriptureId) { mutableStateOf<String?>(null) }
    var fieldError by remember(scriptureId) { mutableStateOf<ScriptureFieldError?>(null) }
    var failure by remember(scriptureId) { mutableStateOf<String?>(null) }
    var deleteShown by remember(scriptureId) { mutableStateOf(false) }
    var headerHeight by remember(scriptureId) { mutableStateOf(64.dp) }

    BackHandler(enabled = busy) {}

    fun load() {
        if (scriptureId == null) {
            ready = true
            return
        }
        scope.launch {
            failure = null
            try {
                val view = services.scriptures.getScripture(scriptureId)
                title = view.scripture.title
                unit = view.scripture.segmentUnit
                countText = view.scripture.chapters.size.toString()
                customUnit = unit !in SEGMENT_UNITS
                locked = view.locked
                val usage = services.scriptures.getUsage(scriptureId)
                val today = services.settings.today()
                deleteBlocked = scriptureDeleteBlocked(usage.tasks, today)
                freeDays = usage.freeDays
                draft = ChapterDraft(
                    titles = view.scripture.chapters.map { it.title },
                    edited = List(view.scripture.chapters.size) { true },
                )
                ready = true
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.LOAD)
            }
        }
    }

    LaunchedEffect(scriptureId) {
        load()
    }

    fun errorFor(field: ScriptureField): String? =
        if (fieldError?.field == field) fieldError?.message else null

    fun resize(nextCount: String, nextUnit: String) {
        val trimmed = nextCount.trim()
        val parsed = if (PURE_DIGITS.matches(trimmed)) trimmed.toIntOrNull() ?: 0 else 0
        draft = resizeTitles(draft, parsed, nextUnit)
    }

    fun rename(index: Int, nextTitle: String) {
        val titles = draft.titles.toMutableList()
        val edited = draft.edited.toMutableList()
        if (index in titles.indices) {
            titles[index] = nextTitle
            edited[index] = true
            draft = draft.copy(titles = titles, edited = edited)
        }
    }

    fun applyPaste() {
        val titles = pastedTitles(pasteText)
        if (titles.isEmpty()) {
            pasteError = "请先粘贴${shownUnit(unit)}名"
            return
        }
        pasteError = null
        if (locked && titles.size != draft.titles.size) {
            pasteError = pasteMismatch(draft.titles.size)
            return
        }
        draft = ChapterDraft(titles = titles, edited = List(titles.size) { true })
        countText = titles.size.toString()
        pasteShown = false
    }

    fun save() {
        if (busy || !ready) return
        val res = buildScriptureSpec(title, unit, countText, draft.titles)
        fieldError = res.error
        failure = null
        val spec = res.spec ?: return
        busy = true
        scope.launch {
            try {
                if (scriptureId == null) {
                    val createdId = services.scriptures.createScripture(spec)
                    haptics.perform(NianjiHapticKind.CONFIRM)
                    onSavedCreated?.invoke(createdId)
                    onBack()
                } else {
                    services.scriptures.updateScripture(scriptureId, spec)
                    haptics.perform(NianjiHapticKind.CONFIRM)
                    onBack()
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.SCRIPTURE)
            } finally {
                busy = false
            }
        }
    }

    fun deleteScripture() {
        val id = scriptureId ?: return
        if (deleteBlocked != null || busy || !ready) return
        busy = true
        failure = null
        scope.launch {
            try {
                services.scriptures.deleteScripture(id)
                haptics.perform(NianjiHapticKind.CONFIRM)
                deleteShown = false
                onBack()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.SCRIPTURE)
            } finally {
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .imePadding(),
    ) {
        val overscroll = rememberNianjiSpringOverscroll()
        val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
        NianjiFogBox(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .nianjiFogSource(scrollState, overscroll)
                    .nianjiSpringOverscroll(overscroll)
                    .verticalScroll(scrollState)
                    .padding(horizontal = NianjiDimens.Gutter),
            ) {
                Spacer(modifier = Modifier.height(headerHeight + 4.dp))

                if (locked) {
                    FieldNote(
                        text = lockHint(true),
                        tone = NoteTone.INFO,
                        topGap = 0.dp,
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                    )
                }

                Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
                    FieldLabel(title = "名称")
                    NianjiTextField(
                        value = title,
                        onValueChange = { if (ready && !busy) title = it },
                        placeholder = "如：法华经",
                        enabled = ready && !busy,
                    )
                    FieldNote(text = errorFor(ScriptureField.TITLE), tone = NoteTone.ERROR)
                }

                ScriptureUnitField(
                    locked = locked,
                    ready = ready,
                    busy = busy,
                    unit = unit,
                    customUnit = customUnit,
                    unitError = errorFor(ScriptureField.UNIT),
                    onSelectChoice = { choice ->
                        customUnit = false
                        unit = choice
                        resize(countText, choice)
                    },
                    onSelectCustom = {
                        customUnit = true
                        unit = ""
                        resize(countText, "")
                    },
                    onCustomUnitChange = { value ->
                        if (!locked && ready && !busy) {
                            unit = value
                            resize(countText, value)
                        }
                    },
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = NianjiDimens.SpaceM)
                        .alpha(if (locked) 0.7f else 1f),
                ) {
                    FieldLabel(title = "段数", detail = if (locked) " · 已锁定" else "")
                    NianjiTextField(
                        value = countText,
                        onValueChange = { value ->
                            if (!locked && ready && !busy) {
                                countText = value
                                resize(value, unit)
                            }
                        },
                        placeholder = "填写段数",
                        numeric = true,
                        enabled = !locked && ready && !busy,
                    )
                    FieldNote(text = errorFor(ScriptureField.COUNT), tone = NoteTone.ERROR)
                }

                val displayUnit = shownUnit(unit)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "各${displayUnit}名称，可逐个修改",
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.label,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .nianjiInlineActionClickable(
                                enabled = ready && !busy,
                                role = Role.Button,
                                expandHorizontal = 8.dp,
                                expandVertical = 6.dp,
                            ) { pasteShown = !pasteShown },
                        contentAlignment = Alignment.CenterEnd,
                    ) {
                        Text(text = "粘贴${displayUnit}名", fontSize = NianjiDimens.FsBody, color = colors.ink)
                    }
                }

                ScripturePastePanel(
                    pasteShown = pasteShown,
                    displayUnit = displayUnit,
                    pasteText = pasteText,
                    pasteError = pasteError,
                    enabled = ready && !busy,
                    onPasteTextChange = { pasteText = it },
                    onApplyPaste = { applyPaste() },
                )

                FieldNote(text = errorFor(ScriptureField.CHAPTERS), tone = NoteTone.ERROR)

                draft.titles.forEachIndexed { index, chTitle ->
                    val label = "第${index + 1}$displayUnit"
                    if (stacked) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = NianjiDimens.SpaceS),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            Text(text = label, fontSize = NianjiDimens.FsNote, color = colors.muted)
                            NianjiTextField(
                                value = chTitle,
                                onValueChange = { if (ready && !busy) rename(index, it) },
                                enabled = ready && !busy,
                            )
                        }
                    } else {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = NianjiDimens.SpaceS),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = label,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.muted,
                                modifier = Modifier.width(56.dp),
                            )
                            NianjiTextField(
                                value = chTitle,
                                onValueChange = { if (ready && !busy) rename(index, it) },
                                enabled = ready && !busy,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                if (scriptureId != null && ready) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = NianjiDimens.SpaceL),
                    ) {
                        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                        if (deleteBlocked == null) {
                            ActionRow(
                                title = "删除这部经典",
                                note = scriptureDeleteNote(freeDays),
                                danger = true,
                                enabled = ready && !busy,
                                onOpen = {
                                    failure = null
                                    deleteShown = true
                                },
                            )
                        } else {
                            Text(
                                text = deleteBlocked!!,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.muted,
                                modifier = Modifier.padding(vertical = NianjiDimens.SpaceM),
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))
            }

            NianjiPageHeader(
                title = if (scriptureId == null) "新建经典" else "编辑经典",
                onBack = onBack,
                canBack = !busy,
                fog = true,
                topFog = topFog,
                onHeaderHeight = { headerHeight = it },
            )
        }

        val raised = scrollState.canScrollForward
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .nianjiFooterTopShadow(raised)
                .background(colors.paper)
                .navigationBarsPadding()
                .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = 12.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            if (!ready && failure != null) {
                LoadFailure(message = failure!!, onRetry = { load() })
            } else if (!deleteShown && failure != null) {
                FieldNote(text = failure, tone = NoteTone.ERROR, topGap = 0.dp)
            }
            NianjiPrimaryButton(
                label = "保存",
                enabled = ready && !busy,
                onClick = { save() },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    if (deleteShown) {
        NianjiModalSheet(
            onDismissRequest = { if (!busy) deleteShown = false },
            containerColor = colors.surface,
            dismissible = !busy,
        ) {
            ConfirmSheetBody(
                title = scriptureDeleteTitle(title),
                note = scriptureDeleteConfirm(freeDays),
                confirmLabel = "确认删除",
                danger = true,
                hold = freeDays > 0,
                canAct = !busy,
                failure = failure,
                onCancel = { if (!busy) deleteShown = false },
                onConfirm = { deleteScripture() },
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ScriptureUnitField(
    locked: Boolean,
    ready: Boolean,
    busy: Boolean,
    unit: String,
    customUnit: Boolean,
    unitError: String?,
    onSelectChoice: (String) -> Unit,
    onSelectCustom: () -> Unit,
    onCustomUnitChange: (String) -> Unit,
) {
    val reduced = NianjiTheme.reducedMotion
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = NianjiDimens.SpaceM)
            .alpha(if (locked) 0.7f else 1f),
    ) {
        FieldLabel(title = "分段单位", detail = if (locked) " · 已锁定" else "")
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            SEGMENT_UNITS.forEach { choice ->
                UnitChip(
                    label = choice,
                    selected = !customUnit && unit == choice,
                    enabled = !locked && ready && !busy,
                    onSelect = { onSelectChoice(choice) },
                )
            }
            UnitChip(
                label = "自填",
                selected = customUnit,
                enabled = !locked && ready && !busy,
                onSelect = onSelectCustom,
            )
        }
        AnimatedVisibility(
            visible = customUnit,
            enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
        ) {
            NianjiTextField(
                value = unit,
                onValueChange = onCustomUnitChange,
                placeholder = "填写单位",
                enabled = !locked && ready && !busy,
                modifier = Modifier.padding(top = NianjiDimens.SpaceS),
            )
        }
        FieldNote(text = unitError, tone = NoteTone.ERROR)
    }
}

@Composable
private fun ScripturePastePanel(
    pasteShown: Boolean,
    displayUnit: String,
    pasteText: String,
    pasteError: String?,
    enabled: Boolean,
    onPasteTextChange: (String) -> Unit,
    onApplyPaste: () -> Unit,
) {
    val reduced = NianjiTheme.reducedMotion
    AnimatedVisibility(
        visible = pasteShown,
        enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
            expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
        exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
            shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = NianjiDimens.SpaceM),
        ) {
            NianjiTextField(
                value = pasteText,
                onValueChange = onPasteTextChange,
                placeholder = "一行一个${displayUnit}名，空行会忽略",
                singleLine = false,
                enabled = enabled,
                modifier = Modifier.height(160.dp),
            )
            FieldNote(text = pasteError, tone = NoteTone.ERROR)
            NianjiOutlineWideButton(
                label = "填入",
                enabled = enabled,
                onClick = onApplyPaste,
                modifier = Modifier.padding(top = NianjiDimens.SpaceM),
            )
        }
    }
}
