package com.app.nianji.ui.scripture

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
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.application.ChapterRecord
import com.app.nianji.application.ScriptureRecord
import com.app.nianji.application.ScriptureView
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.chapterLabel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.navigation.ScripturePickMode
import com.app.nianji.ui.navigation.ScripturePickResult
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** 经典列表页：支持选择经典、选择经典与品（原地展开品目）与经典管理三种模式，全栈保活自动接续新建经典。 */
@Composable
fun ScripturePickScreen(
    container: AppContainer,
    services: AppServices,
    entryId: Long,
    mode: ScripturePickMode,
    callerEntryId: Long?,
    navigator: NianjiNavigator,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val scope = rememberCoroutineScope()
    val dataVersion by container.dataVersion.collectAsState()

    var scriptures by remember { mutableStateOf<List<ScriptureView>>(emptyList()) }
    var expandedId by remember { mutableStateOf<String?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var headerHeight by remember { mutableStateOf(64.dp) }

    val listState = rememberLazyListState()
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(listState, overscroll) } }

    fun finish(scripture: ScriptureRecord, chapter: ChapterRecord?) {
        val result = ScripturePickResult(
            scriptureId = scripture.id,
            title = scripture.title,
            segmentUnit = scripture.segmentUnit,
            chapterCount = scripture.chapters.size,
            chapterId = chapter?.id,
            chapterOrdinal = chapter?.ordinal,
            chapterTitle = chapter?.title,
        )
        if (callerEntryId != null) {
            navigator.deliverScripturePick(callerEntryId, result)
        }
        onBack()
    }

    fun choose(scripture: ScriptureRecord) {
        when (mode) {
            ScripturePickMode.MANAGE -> navigator.push(NianjiRoute.ScriptureEdit(scriptureId = scripture.id))
            ScripturePickMode.CHAPTER -> {
                expandedId = if (expandedId == scripture.id) null else scripture.id
            }
            ScripturePickMode.SCRIPTURE -> finish(scripture, null)
        }
    }

    suspend fun reloadSuspend(selectCreatedId: String? = null) {
        failure = null
        try {
            val list = services.scriptures.listScriptures()
            scriptures = list
            loaded = true
            if (selectCreatedId != null && mode != ScripturePickMode.MANAGE) {
                val found = list.firstOrNull { it.scripture.id == selectCreatedId }
                if (found != null) choose(found.scripture)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failure = errorMessage(e, ErrorContext.LOAD)
        }
    }

    fun reload() {
        scope.launch { reloadSuspend() }
    }

    val createdDelivery = navigator.pendingScriptureCreated
    LaunchedEffect(dataVersion, createdDelivery, navigator.currentEntry?.id) {
        val createdId = if (
            createdDelivery != null &&
            createdDelivery.targetEntryId == entryId &&
            navigator.currentEntry?.id == entryId
        ) {
            navigator.consumeScriptureCreated(entryId)
        } else {
            null
        }
        reloadSuspend(selectCreatedId = createdId)
    }

    val title = when (mode) {
        ScripturePickMode.MANAGE -> "经典"
        ScripturePickMode.CHAPTER -> "选择经典与品"
        ScripturePickMode.SCRIPTURE -> "选择经典"
    }

    NianjiFogBox(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .nianjiFogSource(listState, overscroll)
                .nianjiSpringOverscroll(overscroll)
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
                item(key = "scripture-load-error") {
                    LoadFailure(message = failure!!, onRetry = { reload() })
                }
            } else if (loaded && scriptures.isEmpty()) {
                item(key = "scripture-empty") {
                    Text(
                        text = "还没有经典。新建一部，填名称、分段单位和段数，品名可以整段粘贴。",
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 12.dp),
                    )
                }
            }

            items(scriptures, key = { it.scripture.id }) { view ->
                val scripture = view.scripture
                NianjiCard {
                    if (mode == ScripturePickMode.MANAGE) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 56.dp)
                                .nianjiClickable(role = Role.Button) { choose(scripture) }
                                .padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            ) {
                                Text(
                                    text = scripture.title,
                                    fontFamily = fonts.name,
                                    fontSize = NianjiDimens.FsName,
                                    color = colors.text,
                                    maxLines = if (stacked) 3 else 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (stacked) {
                                    Text(
                                        text = "${scripture.chapters.size} ${scripture.segmentUnit}",
                                        fontSize = NianjiDimens.FsNote,
                                        color = colors.muted,
                                    )
                                }
                            }
                            if (!stacked) {
                                Text(
                                    text = "${scripture.chapters.size} ${scripture.segmentUnit}",
                                    fontSize = NianjiDimens.FsNote,
                                    color = colors.muted,
                                )
                            }
                            NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
                        }
                    } else {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 56.dp)
                                .nianjiClickable(role = Role.Button) { choose(scripture) }
                                .padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            ) {
                                Text(
                                    text = scripture.title,
                                    fontFamily = fonts.name,
                                    fontSize = NianjiDimens.FsName,
                                    color = colors.text,
                                    maxLines = if (stacked) 3 else 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "${scripture.chapters.size} ${scripture.segmentUnit}",
                                    fontSize = NianjiDimens.FsNote,
                                    color = colors.muted,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.ButtonHeight)
                                    .nianjiInlineActionClickable(
                                        role = Role.Button,
                                        expandHorizontal = 4.dp,
                                        expandVertical = 4.dp,
                                    ) {
                                        navigator.push(NianjiRoute.ScriptureEdit(scriptureId = scripture.id))
                                    }
                                    .padding(horizontal = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(text = "编辑", fontSize = NianjiDimens.FsBody, color = colors.ink)
                            }
                        }
                    }

                    AnimatedVisibility(
                        visible = expandedId == scripture.id,
                        enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                            expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                        exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                            shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                    ) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            NianjiCardRule(insetHorizontal = 0.dp)
                            scripture.chapters.forEach { chapter ->
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                                        .nianjiClickable(role = Role.Button) { finish(scripture, chapter) }
                                        .padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
                                    contentAlignment = Alignment.CenterStart,
                                ) {
                                    Text(
                                        text = chapterLabel(chapter.ordinal, chapter.title, scripture.segmentUnit),
                                        fontSize = NianjiDimens.FsBody,
                                        color = colors.text,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item(key = "scripture-new") {
                NianjiOutlineWideButton(
                    label = "新建经典",
                    icon = NianjiIcons.Plus,
                    onClick = {
                        navigator.push(
                            NianjiRoute.ScriptureEdit(
                                scriptureId = null,
                                callerEntryId = if (mode != ScripturePickMode.MANAGE) entryId else null,
                            ),
                        )
                    },
                    modifier = Modifier.padding(top = NianjiDimens.SpaceS, bottom = NianjiDimens.SpaceL),
                )
            }
        }

        NianjiPageHeader(
            title = title,
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
