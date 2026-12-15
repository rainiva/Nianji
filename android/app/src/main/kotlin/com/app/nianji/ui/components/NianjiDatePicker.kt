package com.app.nianji.ui.components

import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.addDays
import com.app.nianji.domain.daysBetween
import com.app.nianji.ui.theme.NianjiTheme

private const val UTC_EPOCH_DATE: LocalDate = "1970-01-01"
private const val MILLIS_PER_DAY: Long = 86_400_000L

internal fun localDateToUtcMidnightMillis(date: LocalDate): Long =
    daysBetween(UTC_EPOCH_DATE, date).toLong() * MILLIS_PER_DAY

internal fun utcMidnightMillisToLocalDate(millis: Long): LocalDate =
    addDays(UTC_EPOCH_DATE, Math.floorDiv(millis, MILLIS_PER_DAY).toInt())

internal fun normalizeDateRange(minDate: LocalDate, maxDate: LocalDate): Pair<LocalDate, LocalDate> =
    if (minDate <= maxDate) minDate to maxDate else maxDate to maxDate

/** 宣纸配色日期选择对话框，自动兼容异常早时钟，仅允许选择规范闭区间内的日期。 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NianjiDatePickerDialog(
    initialDate: LocalDate,
    minDate: LocalDate,
    maxDate: LocalDate,
    onDismiss: () -> Unit,
    onConfirm: (LocalDate) -> Unit,
) {
    val colors = NianjiTheme.colors
    val (safeMin, safeMax) = remember(minDate, maxDate) { normalizeDateRange(minDate, maxDate) }
    val minMillis = remember(safeMin) { localDateToUtcMidnightMillis(safeMin) }
    val maxMillis = remember(safeMax) { localDateToUtcMidnightMillis(safeMax) }
    val clampedInitial = remember(initialDate, safeMin, safeMax) {
        when {
            initialDate < safeMin -> safeMin
            initialDate > safeMax -> safeMax
            else -> initialDate
        }
    }
    val minYear = safeMin.substring(0, 4).toInt()
    val maxYear = safeMax.substring(0, 4).toInt()
    val selectable = remember(minMillis, maxMillis, minYear, maxYear) {
        object : SelectableDates {
            override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                utcTimeMillis in minMillis..maxMillis

            override fun isSelectableYear(year: Int): Boolean =
                year in minYear..maxYear
        }
    }
    val state = rememberDatePickerState(
        initialSelectedDateMillis = localDateToUtcMidnightMillis(clampedInitial),
        yearRange = minYear..maxYear,
        selectableDates = selectable,
    )

    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(
                onClick = {
                    val selected = state.selectedDateMillis
                    if (selected != null) onConfirm(utcMidnightMillisToLocalDate(selected))
                    else onDismiss()
                },
            ) {
                Text(text = "确定", color = colors.ink)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(text = "取消", color = colors.muted)
            }
        },
        colors = DatePickerDefaults.colors(containerColor = colors.surface),
    ) {
        DatePicker(
            state = state,
            colors = DatePickerDefaults.colors(
                containerColor = colors.surface,
                titleContentColor = colors.muted,
                headlineContentColor = colors.text,
                weekdayContentColor = colors.muted,
                subheadContentColor = colors.label,
                navigationContentColor = colors.text,
                yearContentColor = colors.text,
                currentYearContentColor = colors.ink,
                selectedYearContentColor = colors.onInk,
                selectedYearContainerColor = colors.inkFill,
                dayContentColor = colors.text,
                disabledDayContentColor = colors.placeholder,
                selectedDayContentColor = colors.onInk,
                selectedDayContainerColor = colors.inkFill,
                todayContentColor = colors.ink,
                todayDateBorderColor = colors.inkBorderBtn,
                dividerColor = Color.Transparent,
            ),
        )
    }
}
