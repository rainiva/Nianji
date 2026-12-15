package com.app.nianji.ui.settings

import com.app.nianji.application.ColorMode
import com.app.nianji.infrastructure.AndroidPrivacyConsent
import com.app.nianji.infrastructure.isAllowedFeedbackUrl
import com.app.nianji.presentation.AppearanceSwitch
import com.app.nianji.presentation.FAQ
import com.app.nianji.presentation.PRIVACY_CONSENT_HIGHLIGHTS
import com.app.nianji.presentation.PRIVACY_CONSENT_SUMMARY
import com.app.nianji.presentation.PRIVACY_CONTACT_EMAIL
import com.app.nianji.presentation.PRIVACY_POLICY_EFFECTIVE_DATE
import com.app.nianji.presentation.PRIVACY_POLICY_SECTIONS
import com.app.nianji.presentation.appearanceSwitches
import com.app.nianji.presentation.feedbackUrl
import com.app.nianji.presentation.nextColorMode
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class Phase5SettingsAndComplianceTest {
    @Test
    fun privacyConsentPersistsAtomicallyRejectsTamperedDateAndFailsGracefully() {
        val dir = Files.createTempDirectory("nianji-consent-test").toFile()
        try {
            val store = AndroidPrivacyConsent(dir)
            assertFalse(store.isAccepted())

            assertTrue(store.accept())
            assertTrue(store.isAccepted())
            assertTrue(AndroidPrivacyConsent(dir).isAccepted())
            assertFalse(File(dir, "privacy_consent_v1.tmp").exists())

            val file = File(dir, "privacy_consent_v1.txt")
            file.writeText("1999-01-01", Charsets.UTF_8)
            assertFalse(store.isAccepted())

            assertTrue(store.accept())
            assertTrue(store.isAccepted())

            // 目标目录被普通文件占用时 accept 应优雅返回 false 而不崩溃。
            val blockedPath = File(dir, "blocked-file")
            blockedPath.writeText("not-a-dir", Charsets.UTF_8)
            val blockedStore = AndroidPrivacyConsent(blockedPath)
            assertFalse(blockedStore.accept())
            assertFalse(blockedStore.isAccepted())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun offlinePrivacyPolicyMatchesCanonicalDocEssentialsAndBundlesAssets() {
        assertTrue(PRIVACY_CONSENT_SUMMARY.contains("不联网"))
        assertTrue(PRIVACY_CONSENT_HIGHLIGHTS.contains("零第三方 SDK"))
        assertTrue(PRIVACY_POLICY_SECTIONS.size >= 7)

        val fullText = PRIVACY_POLICY_SECTIONS.joinToString("\n") { section ->
            section.title + "\n" + section.paragraphs.joinToString("\n")
        }
        assertTrue(fullText.contains(PRIVACY_POLICY_EFFECTIVE_DATE))
        assertTrue(fullText.contains(PRIVACY_CONTACT_EMAIL))
        assertTrue(fullText.contains("阿里云计算有限公司"))
        assertTrue(fullText.contains("深圳市腾讯计算机系统有限公司"))
        assertTrue(fullText.contains("1 年"))
        assertTrue(fullText.contains("7 天"))
        assertTrue(fullText.contains("VIBRATE"))
        assertFalse(fullText.contains("http://"))
        assertFalse(fullText.contains("https://"))
        assertFalse(fullText.contains("ohos."))
        assertFalse(fullText.contains("KEEP_BACKGROUND_RUNNING"))
        assertFalse(fullText.contains("AGC"))
        assertFalse(fullText.contains("鸿蒙"))

        val assetPolicy = File("src/main/assets/privacy-policy.md")
        assertTrue("缺少同步资产 assets/privacy-policy.md", assetPolicy.isFile)
        val sourceDoc = assetPolicy.readText(Charsets.UTF_8)
        assertTrue(sourceDoc.contains(PRIVACY_POLICY_EFFECTIVE_DATE))
        assertTrue(sourceDoc.contains(PRIVACY_CONTACT_EMAIL))

        val oflAsset = File("src/main/assets/fonts/OFL.txt")
        assertTrue("缺少字体许可资产 assets/fonts/OFL.txt", oflAsset.isFile)
        assertTrue(oflAsset.readText(Charsets.UTF_8).contains("SIL OPEN FONT LICENSE"))
    }

    @Test
    fun faqFeedbackUrlAndHostAllowlistRespectOfflineContracts() {
        assertEquals(14, FAQ.size)
        FAQ.forEach { item ->
            assertTrue(item.question.isNotBlank())
            assertTrue(item.answer.isNotBlank())
        }
        assertEquals("https://feedback.ibooks.cc/", feedbackUrl(""))
        assertEquals("https://feedback.ibooks.cc/?v=1.1.0", feedbackUrl("1.1.0"))
        assertEquals("https://feedback.ibooks.cc/?v=1.1.0%20beta", feedbackUrl("1.1.0 beta"))

        assertTrue(isAllowedFeedbackUrl(feedbackUrl("")))
        assertTrue(isAllowedFeedbackUrl(feedbackUrl("1.1.0")))
        assertTrue(isAllowedFeedbackUrl(feedbackUrl("1.1.0 beta")))
        assertFalse(isAllowedFeedbackUrl("http://feedback.ibooks.cc/"))
        assertFalse(isAllowedFeedbackUrl("https://feedback.ibooks.cc.evil.com/?v=1.1.0"))
        assertFalse(isAllowedFeedbackUrl("https://feedback.ibooks.cc@evil.com/?v=1.1.0"))
        assertFalse(isAllowedFeedbackUrl("https://feedback.ibooks.cc:8443/?v=1.1.0"))
        assertFalse(isAllowedFeedbackUrl("https://feedback.ibooks.cc/?v=1.1.0&uid=leak"))
        assertFalse(isAllowedFeedbackUrl("https://feedback.ibooks.cc/admin"))
    }

    @Test
    fun appearanceSwitchTransitionsAndPhase5RoutesWorkDeterministically() {
        assertEquals(ColorMode.LIGHT, nextColorMode(ColorMode.SYSTEM, AppearanceSwitch.FOLLOW_SYSTEM, false))
        assertEquals(ColorMode.SYSTEM, nextColorMode(ColorMode.SYSTEM, AppearanceSwitch.DARK, true))
        assertEquals(ColorMode.DARK, nextColorMode(ColorMode.LIGHT, AppearanceSwitch.DARK, true))
        assertEquals(ColorMode.LIGHT, nextColorMode(ColorMode.DARK, AppearanceSwitch.DARK, false))
        assertEquals(ColorMode.SYSTEM, nextColorMode(ColorMode.DARK, AppearanceSwitch.FOLLOW_SYSTEM, true))
        assertFalse(appearanceSwitches(ColorMode.SYSTEM).darkEnabled)
        assertTrue(appearanceSwitches(ColorMode.LIGHT).darkEnabled)

        val nav = NianjiNavigator()
        nav.push(NianjiRoute.Settings)
        nav.push(NianjiRoute.DayStart)
        assertEquals(NianjiRoute.DayStart, nav.currentRoute)
        assertTrue(nav.pop())

        nav.push(NianjiRoute.FontSettings)
        assertEquals(NianjiRoute.FontSettings, nav.currentRoute)
        assertTrue(nav.pop())

        nav.push(NianjiRoute.Help)
        assertEquals(NianjiRoute.Help, nav.currentRoute)
        assertTrue(nav.pop())

        nav.push(NianjiRoute.About)
        nav.push(NianjiRoute.PrivacyPolicy)
        assertEquals(NianjiRoute.PrivacyPolicy, nav.currentRoute)
        assertTrue(nav.pop())

        nav.push(NianjiRoute.License)
        assertEquals(NianjiRoute.License, nav.currentRoute)
        assertTrue(nav.pop())

        assertEquals(NianjiRoute.About, nav.currentRoute)
        assertTrue(nav.pop())
        assertEquals(NianjiRoute.Settings, nav.currentRoute)
        assertTrue(nav.pop())
        assertNull(nav.currentRoute)
    }
}
