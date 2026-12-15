package com.app.nianji.ui.theme

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** 界面字号、圆角、四档间距、触控热区与动效时长，与 docs/design/README.md 同源。 */
object NianjiDimens {
    val FsWidgetMicro: TextUnit = 11.sp
    val FsMeta: TextUnit = 12.sp
    val FsNote: TextUnit = 13.sp
    val FsWidgetTitle: TextUnit = 14.sp
    val FsBody: TextUnit = 15.sp
    val FsValue: TextUnit = 17.sp
    val FsName: TextUnit = 18.sp
    val FsDayTitle: TextUnit = 20.sp
    val FsSection: TextUnit = 22.sp
    val FsTabTitle: TextUnit = 26.sp
    val FsTitle: TextUnit = 30.sp
    val FsInput: TextUnit = 32.sp

    val RadiusField: Dp = 8.dp
    val RadiusCard: Dp = 12.dp
    val RadiusSheet: Dp = 16.dp
    val RadiusPill: Dp = 999.dp

    val Gutter: Dp = 20.dp
    val TabGutter: Dp = 16.dp

    val SpaceXs: Dp = 4.dp
    val SpaceS: Dp = 8.dp
    val SpaceM: Dp = 16.dp
    val SpaceL: Dp = 24.dp

    val MinTouch: Dp = 48.dp
    val ChipPitch: Dp = MinTouch + SpaceS
    val ChipGridHeight: Dp = ChipPitch * 3 - SpaceS
    val StepperLarge: Dp = 56.dp
    val ButtonHeight: Dp = 36.dp
    val TodayButtonHeight: Dp = 30.dp
    val TodayButtonMinWidth: Dp = 96.dp
    val TodayCardMinHeight: Dp = 68.dp
    val TodayCardTallMinHeight: Dp = 82.dp
    val FogTail: Dp = 24.dp
    val OutlineIconSize: Dp = 20.dp
    val WideButtonHeight: Dp = 52.dp
    val FieldHeight: Dp = 48.dp
    val Circle: Dp = 13.dp
    val CircleGap: Dp = 4.dp
    val CircleSmall: Dp = 12.dp
    val CircleSmallRowGap: Dp = 8.dp
    val CircleSmallColumnGap: Dp = 9.dp
    val TabBarHeight: Dp = 50.dp
    val PondHomeHeight: Dp = 216.dp
    val PondDetailHeight: Dp = 200.dp

    const val TAB_FADE_MS: Int = 150
    const val FOG_FADE_MS: Int = 180
    const val ROW_SETTLE_MS: Int = 280
    const val ROW_ENTER_EXIT_MS: Int = 250
    const val SEQUENCE_TRACK_MS: Int = 520
    const val SEQUENCE_TRACK_DELAY_MS: Int = 120
    const val EXPAND_MS: Int = 250
    const val EXPAND_FADE_OUT_MS: Int = 100
    const val UNFOLD_MS: Int = 400
    const val HOLD_DELETE_MS: Long = 1000L
    const val NOTICE_MS: Long = 4000L
    const val POND_BLOOM_MS: Int = 420
}
