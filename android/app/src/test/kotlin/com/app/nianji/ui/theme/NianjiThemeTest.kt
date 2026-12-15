package com.app.nianji.ui.theme

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.IntSize
import com.app.nianji.domain.APP_MAX_FONT_SCALE
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.ui.components.allIconGlyphs
import com.app.nianji.ui.components.holdProgressFraction
import com.app.nianji.ui.components.isInsideHoldBounds
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NianjiThemeTest {
    @Test
    fun resolveFontRolesMapsThreeStylesDeterministically() {
        val standard = resolveFontRoles(FontStyle.STANDARD)
        assertEquals(NianjiKaiFontFamily, standard.title)
        assertEquals(FontFamily.SansSerif, standard.name)
        assertEquals(FontFamily.SansSerif, standard.body)

        val kai = resolveFontRoles(FontStyle.KAI)
        assertEquals(NianjiKaiFontFamily, kai.title)
        assertEquals(NianjiKaiFontFamily, kai.name)
        assertEquals(FontFamily.SansSerif, kai.body)

        val sans = resolveFontRoles(FontStyle.SANS)
        assertEquals(FontFamily.SansSerif, sans.title)
        assertEquals(FontFamily.SansSerif, sans.name)
        assertEquals(FontFamily.SansSerif, sans.body)
    }

    @Test
    fun resolveEffectiveFontScaleClampsSystemAndAppliesPresets() {
        assertEquals(1f, resolveEffectiveFontScale(FontScale.SYSTEM, 0.85f), 0.001f)
        assertEquals(1.35f, resolveEffectiveFontScale(FontScale.SYSTEM, 1.35f), 0.001f)
        assertEquals(APP_MAX_FONT_SCALE, resolveEffectiveFontScale(FontScale.SYSTEM, 2.5f), 0.001f)
        assertEquals(1f, resolveEffectiveFontScale(FontScale.STANDARD, 1.6f), 0.001f)
        assertEquals(1.25f, resolveEffectiveFontScale(FontScale.LARGE, 1f), 0.001f)
        assertEquals(1.8f, resolveEffectiveFontScale(FontScale.MAXIMUM, 1f), 0.001f)
    }

    @Test
    fun allTwentyTwoIconPathsParseCleanlyWithPathParser() {
        val glyphs = allIconGlyphs()
        assertEquals(22, glyphs.size)
        for (glyph in glyphs) {
            if (glyph.stroke.isNotEmpty()) {
                assertTrue(PathParser().parsePathString(glyph.stroke).toNodes().isNotEmpty())
            }
            if (glyph.fill.isNotEmpty()) {
                assertTrue(PathParser().parsePathString(glyph.fill).toNodes().isNotEmpty())
            }
            if (glyph.knock.isNotEmpty()) {
                assertTrue(PathParser().parsePathString(glyph.knock).toNodes().isNotEmpty())
            }
        }
    }

    @Test
    fun holdDeleteProgressAndBoundsStaySafeAgainstEarlyReleaseAndDrift() {
        assertEquals(0f, holdProgressFraction(0L, 1000L), 0.0001f)
        assertEquals(0f, holdProgressFraction(-50_000_000L, 1000L), 0.0001f)
        assertEquals(0.5f, holdProgressFraction(500_000_000L, 1000L), 0.0001f)
        assertEquals(1f, holdProgressFraction(1_000_000_000L, 1000L), 0.0001f)
        assertEquals(1f, holdProgressFraction(1_500_000_000L, 1000L), 0.0001f)

        val bounds = IntSize(300, 120)
        assertTrue(isInsideHoldBounds(Offset(150f, 60f), bounds, 24f))
        assertTrue(isInsideHoldBounds(Offset(-10f, 130f), bounds, 24f))
        assertFalse(isInsideHoldBounds(Offset(-30f, 60f), bounds, 24f))
        assertFalse(isInsideHoldBounds(Offset(150f, 160f), bounds, 24f))
    }
}
