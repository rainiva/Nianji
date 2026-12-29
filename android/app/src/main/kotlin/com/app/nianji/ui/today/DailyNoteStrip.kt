package com.app.nianji.ui.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiFlatRowClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 宣纸通底无卡落款块：承载当日回向与备注，左缘严齐卡片，点击正文原地呼出 NoteSheet 编辑。 */
@Composable
fun DailyNoteStrip(
    content: String,
    busy: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
    ) {
        Text(
            text = "回向与备注",
            fontSize = NianjiDimens.FsMeta,
            color = colors.muted,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .nianjiFlatRowClickable(enabled = !busy, role = Role.Button, onClick = onOpen)
                .semantics(mergeDescendants = true) {
                    contentDescription = "回向与备注，$content"
                }
                .padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = content,
                fontSize = NianjiDimens.FsBody,
                lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                color = colors.text,
                modifier = Modifier.weight(1f),
            )
            NianjiIcon(glyph = NianjiIcons.Chevron, size = 16.dp, color = colors.muted, fixed = true)
        }
    }
}
