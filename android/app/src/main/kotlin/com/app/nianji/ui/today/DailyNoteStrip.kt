package com.app.nianji.ui.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 宣纸通底无卡落款块：承载当日一行回向与备注，点击原地呼出 NoteSheet 编辑。 */
@Composable
fun DailyNoteStrip(
    content: String,
    busy: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .clip(RoundedCornerShape(NianjiDimens.RadiusCard))
            .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpen)
            .semantics(mergeDescendants = true) {
                contentDescription = "回向与备注，$content"
            }
            .padding(horizontal = 4.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
    ) {
        Text(
            text = "回向与备注",
            fontSize = NianjiDimens.FsMeta,
            color = colors.muted,
        )
        Text(
            text = content,
            fontFamily = fonts.name,
            fontSize = NianjiDimens.FsBody,
            lineHeight = (NianjiDimens.FsBody.value * 1.65f).sp,
            color = colors.label,
        )
    }
}
