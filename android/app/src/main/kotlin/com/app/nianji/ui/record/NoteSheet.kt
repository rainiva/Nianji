package com.app.nianji.ui.record

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.domain.LocalDate
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.isNoteOverLimit
import com.app.nianji.presentation.noteCountText
import com.app.nianji.presentation.noteDeleteConfirm
import com.app.nianji.presentation.noteSheetTitle
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiDangerOutlineButton
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiSoftButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SheetHeader
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** 每日一行回向与备注半屏编辑面板，今日页与历史页共用。 */
@Composable
fun NoteSheetContent(
    services: AppServices,
    date: LocalDate,
    today: LocalDate,
    initialNote: String?,
    session: Int,
    onBusyChange: (Boolean) -> Unit = {},
    onDone: (saved: Boolean, session: Int) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val focusManager = LocalFocusManager.current
    val inputFocusRequester = remember(session) { FocusRequester() }
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()

    var draft by remember(session) { mutableStateOf(initialNote.orEmpty()) }
    var confirmingDelete by remember(session) { mutableStateOf(false) }
    var busy by remember(session) { mutableStateOf(false) }
    var failure by remember(session) { mutableStateOf<String?>(null) }

    val hasSavedNote = !initialNote.isNullOrBlank()
    val overLimit = isNoteOverLimit(draft)

    fun save() {
        if (busy || overLimit) return
        busy = true
        onBusyChange(true)
        failure = null
        scope.launch {
            try {
                services.notes.setNote(date, draft)
                haptics.perform(NianjiHapticKind.CONFIRM)
                onDone(true, session)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.NOTE)
            } finally {
                busy = false
                onBusyChange(false)
            }
        }
    }

    fun deleteNote() {
        if (busy) return
        busy = true
        onBusyChange(true)
        failure = null
        scope.launch {
            try {
                services.notes.deleteNote(date)
                haptics.perform(NianjiHapticKind.CONFIRM)
                onDone(true, session)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.NOTE)
            } finally {
                busy = false
                onBusyChange(false)
            }
        }
    }

    val headerBlock: @Composable () -> Unit = {
        if (!confirmingDelete) {
            SheetHeader(
                title = noteSheetTitle(date, today),
                onClose = { onDone(false, session) },
                showDelete = hasSavedNote,
                deleteLabel = "删除回向与备注",
                onDelete = {
                    focusManager.clearFocus()
                    confirmingDelete = true
                    failure = null
                },
                busy = busy || confirmingDelete,
                bottomGap = NianjiDimens.SpaceM,
            )
        }
    }

    val contentBlock: @Composable () -> Unit = {
        AnimatedContent(
            targetState = confirmingDelete,
            transitionSpec = {
                fadeIn(tween(if (reduced) 0 else 180)) togetherWith fadeOut(tween(if (reduced) 0 else 120))
            },
            label = "noteSheetMode",
        ) { inConfirm ->
            if (inConfirm) {
                val confirm = noteDeleteConfirm(date, today, initialNote ?: draft)
                val confirmActive = !busy && confirmingDelete
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                ) {
                    Text(
                        text = confirm.title,
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsSection,
                        color = colors.text,
                    )
                    Text(
                        text = confirm.quote,
                        fontSize = NianjiDimens.FsBody,
                        lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                        color = colors.muted,
                    )
                    FieldNote(text = failure, tone = NoteTone.ERROR)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = NianjiDimens.SpaceS),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    ) {
                        NianjiDangerOutlineButton(
                            label = confirm.confirmLabel,
                            enabled = confirmActive,
                            borderWidth = 1.dp,
                            onClick = { deleteNote() },
                            modifier = Modifier.weight(1f),
                        )
                        NianjiSoftButton(
                            label = confirm.cancelLabel,
                            enabled = confirmActive,
                            onClick = {
                                confirmingDelete = false
                                failure = null
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            } else {
                val editorActive = !busy && !confirmingDelete
                Column(modifier = Modifier.fillMaxWidth()) {
                    if (!stacked) headerBlock()
                    val fieldShape = RoundedCornerShape(NianjiDimens.RadiusField)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 112.dp)
                            .clip(fieldShape)
                            .background(colors.paper)
                            .border(
                                BorderStroke(0.75.dp, if (overLimit) colors.danger else colors.control),
                                shape = fieldShape,
                            )
                            .pointerInput(inputFocusRequester, editorActive) {
                                detectTapGestures { if (editorActive) inputFocusRequester.requestFocus() }
                            }
                            .padding(12.dp),
                    ) {
                        if (draft.isEmpty()) {
                            Text(
                                text = "记一句回向或简短备忘",
                                fontSize = NianjiDimens.FsBody,
                                lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                                color = colors.placeholder,
                            )
                        }
                        BasicTextField(
                            value = draft,
                            onValueChange = {
                                if (editorActive) {
                                    draft = it
                                    failure = null
                                }
                            },
                            enabled = editorActive,
                            textStyle = LocalTextStyle.current.copy(
                                fontSize = NianjiDimens.FsBody,
                                lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                                color = colors.text,
                                fontFamily = fonts.body,
                            ),
                            cursorBrush = SolidColor(colors.ink),
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 88.dp)
                                .focusRequester(inputFocusRequester),
                        )
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = NianjiDimens.SpaceS),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        Text(
                            text = noteCountText(draft),
                            fontSize = NianjiDimens.FsMeta,
                            color = if (overLimit) colors.danger else colors.muted,
                        )
                    }
                    FieldNote(text = failure, tone = NoteTone.ERROR)
                    Spacer(modifier = Modifier.height(NianjiDimens.SpaceS))
                    NianjiPrimaryButton(
                        label = "保存",
                        enabled = editorActive && !overLimit,
                        onClick = { save() },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }

    if (stacked) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceS, bottom = 28.dp),
        ) {
            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NianjiDimens.Gutter)) {
                headerBlock()
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = NianjiDimens.Gutter),
            ) {
                contentBlock()
            }
        }
    } else {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = NianjiDimens.SpaceS, bottom = 28.dp),
        ) {
            contentBlock()
        }
    }
}
