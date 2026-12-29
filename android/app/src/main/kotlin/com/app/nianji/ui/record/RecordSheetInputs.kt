package com.app.nianji.ui.record

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.allSubtasksAtTarget
import com.app.nianji.presentation.parseQuantity
import com.app.nianji.presentation.partTarget
import com.app.nianji.presentation.previousText
import com.app.nianji.presentation.quantityPlaceholder
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.subtaskProgress
import com.app.nianji.presentation.subtaskSum
import com.app.nianji.presentation.targetShortcut
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiCompactOutlineButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

@Composable
internal fun DirectQuantitySection(
    task: DayTask,
    date: LocalDate,
    today: LocalDate,
    quantityText: String,
    error: String?,
    replaceHint: String?,
    enabled: Boolean,
    focusRequester: FocusRequester,
    onValueChange: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    var focused by remember { mutableStateOf(false) }
    val fieldShape = RoundedCornerShape(NianjiDimens.RadiusField)
    val showShortcut = task.target != null && parseQuantity(quantityText).value != task.target
    val prev = previousText(task)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 56.dp)
            .clip(fieldShape)
            .border(
                BorderStroke(
                    width = if (focused) 1.dp else 0.5.dp,
                    color = if (focused) colors.ink else colors.control,
                ),
                shape = fieldShape,
            )
            .pointerInput(focusRequester, enabled) {
                detectTapGestures { if (enabled) focusRequester.requestFocus() }
            }
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (quantityText.isEmpty()) {
                Text(
                    text = quantityPlaceholder(date, today),
                    fontSize = NianjiDimens.FsValue,
                    color = colors.placeholder,
                )
            }
            BasicTextField(
                value = quantityText,
                onValueChange = { if (enabled) onValueChange(it) },
                enabled = enabled,
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                textStyle = LocalTextStyle.current.copy(
                    fontSize = NianjiDimens.FsInput,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                    fontFamily = NianjiTheme.fonts.body,
                ),
                cursorBrush = SolidColor(colors.ink),
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester)
                    .onFocusChanged { focused = it.isFocused },
            )
        }
        Text(
            text = task.unit,
            fontSize = NianjiDimens.FsValue,
            color = colors.muted,
            modifier = Modifier.padding(start = NianjiDimens.SpaceS),
        )
    }

    if (error != null) {
        Text(
            text = error,
            fontSize = NianjiDimens.FsNote,
            color = colors.danger,
            modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
        )
    }

    FieldNote(text = replaceHint, tone = NoteTone.INFO)

    if (showShortcut || prev != null) {
        val targetValue = task.target
        if (stacked) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = NianjiDimens.SpaceM),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            ) {
                if (prev != null) {
                    Text(text = prev, fontSize = NianjiDimens.FsNote, color = colors.muted)
                }
                if (showShortcut && targetValue != null) {
                    NianjiCompactOutlineButton(
                        label = targetShortcut(targetValue),
                        fontSize = NianjiDimens.FsBody,
                        enabled = enabled,
                        onClick = { onValueChange(targetValue.toString()) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        } else {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = NianjiDimens.SpaceM),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = prev.orEmpty(),
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.weight(1f),
                )
                if (showShortcut && targetValue != null) {
                    NianjiCompactOutlineButton(
                        label = targetShortcut(targetValue),
                        fontSize = NianjiDimens.FsBody,
                        enabled = enabled,
                        onClick = { onValueChange(targetValue.toString()) },
                    )
                }
            }
        }
    }
}

@Composable
internal fun SubtaskQuantitySection(
    task: DayTask,
    date: LocalDate,
    today: LocalDate,
    subtaskTexts: List<String>,
    replaceHint: String?,
    enabled: Boolean,
    onChangeAt: (Int, String) -> Unit,
    onFillAllTargets: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val sum = subtaskSum(subtaskTexts)
    val progress = subtaskProgress(sum, task.target, task.unit, date, today)
    val fieldShape = RoundedCornerShape(NianjiDimens.RadiusField)

    task.subtasks.forEachIndexed { index, line ->
        var focused by remember(line.key) { mutableStateOf(false) }
        val lineFocusRequester = remember(line.key) { FocusRequester() }
        val text = subtaskTexts.getOrElse(index) { "" }
        val inputBox: @Composable (Modifier) -> Unit = { mod ->
            Row(
                modifier = mod
                    .defaultMinSize(minHeight = NianjiDimens.FieldHeight)
                    .clip(fieldShape)
                    .border(
                        BorderStroke(
                            width = if (focused) 1.dp else 0.5.dp,
                            color = if (focused) colors.ink else colors.control,
                        ),
                        shape = fieldShape,
                    )
                    .pointerInput(lineFocusRequester, enabled) {
                        detectTapGestures { if (enabled) lineFocusRequester.requestFocus() }
                    }
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                    if (text.isEmpty()) {
                        Text(
                            text = "0",
                            fontSize = NianjiDimens.FsValue,
                            color = colors.placeholder,
                            textAlign = TextAlign.End,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    BasicTextField(
                        value = text,
                        onValueChange = { if (enabled) onChangeAt(index, it) },
                        enabled = enabled,
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        textStyle = LocalTextStyle.current.copy(
                            fontSize = NianjiDimens.FsValue,
                            fontWeight = FontWeight.Medium,
                            color = colors.text,
                            textAlign = TextAlign.End,
                            fontFamily = NianjiTheme.fonts.body,
                        ),
                        cursorBrush = SolidColor(colors.ink),
                        modifier = Modifier
                            .fillMaxWidth()
                            .focusRequester(lineFocusRequester)
                            .onFocusChanged { focused = it.isFocused },
                    )
                }
            }
        }

        Column(modifier = Modifier.fillMaxWidth()) {
            if (stacked) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                        Text(
                            text = line.name,
                            fontSize = NianjiDimens.FsBody,
                            fontWeight = FontWeight.Medium,
                            color = colors.text,
                        )
                        Text(
                            text = partTarget(line.target, task.unit),
                            fontSize = NianjiDimens.FsMeta,
                            color = colors.muted,
                        )
                    }
                    inputBox(Modifier.fillMaxWidth())
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        Text(
                            text = line.name,
                            fontSize = NianjiDimens.FsBody,
                            fontWeight = FontWeight.Medium,
                            color = colors.text,
                        )
                        Text(
                            text = partTarget(line.target, task.unit),
                            fontSize = NianjiDimens.FsMeta,
                            color = colors.muted,
                        )
                    }
                    inputBox(Modifier.width(112.dp))
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(0.5.dp)
                    .background(colors.rule),
            )
        }
    }

    FieldNote(text = replaceHint, tone = NoteTone.INFO)

    val showFillAll = !allSubtasksAtTarget(task.subtasks, subtaskTexts)
    if (stacked) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceM),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            Text(
                text = progress.text,
                fontSize = NianjiDimens.FsNote,
                fontWeight = FontWeight.Medium,
                color = if (progress.reached) colors.ink else colors.label,
            )
            if (showFillAll) {
                NianjiCompactOutlineButton(
                    label = "全部按目标",
                    fontSize = NianjiDimens.FsBody,
                    enabled = enabled,
                    onClick = onFillAllTargets,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    } else {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceM),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = progress.text,
                fontSize = NianjiDimens.FsNote,
                fontWeight = FontWeight.Medium,
                color = if (progress.reached) colors.ink else colors.label,
                modifier = Modifier.weight(1f),
            )
            if (showFillAll) {
                NianjiCompactOutlineButton(
                    label = "全部按目标",
                    fontSize = NianjiDimens.FsBody,
                    enabled = enabled,
                    onClick = onFillAllTargets,
                )
            }
        }
    }

    if (sum.error != null) {
        Text(
            text = sum.error!!,
            fontSize = NianjiDimens.FsNote,
            color = colors.danger,
            modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
        )
    }
}
