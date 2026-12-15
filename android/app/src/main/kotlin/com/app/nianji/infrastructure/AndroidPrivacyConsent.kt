package com.app.nianji.infrastructure

import android.content.Context
import com.app.nianji.presentation.PRIVACY_POLICY_EFFECTIVE_DATE
import java.io.File

private const val CONSENT_FILE_NAME: String = "privacy_consent_v1.txt"
private const val CONSENT_TMP_NAME: String = "privacy_consent_v1.tmp"

/**
 * 首启隐私同意的轻量本机合规标记：
 * 落在应用私有目录单文件，原子替换写入，可在打开业务 SQLite 之前同步判定，
 * 不混入业务备份或数据库恢复覆写范围，也不使用影子偏好存业务设置。
 */
class AndroidPrivacyConsent(
    private val dir: File,
) {
    constructor(context: Context) : this(context.filesDir)

    private val file: File
        get() = File(dir, CONSENT_FILE_NAME)

    fun isAccepted(): Boolean = runCatching {
        val current = file
        current.isFile && current.readText(Charsets.UTF_8).trim() == PRIVACY_POLICY_EFFECTIVE_DATE
    }.getOrDefault(false)

    fun accept(): Boolean = runCatching {
        if (!dir.exists() && !dir.mkdirs()) return false
        val tmp = File(dir, CONSENT_TMP_NAME)
        tmp.writeText(PRIVACY_POLICY_EFFECTIVE_DATE, Charsets.UTF_8)
        val target = file
        if (tmp.renameTo(target)) return true
        // 极端文件系统无法原地覆盖 rename 时先替换内容再清理临时文件。
        target.writeText(PRIVACY_POLICY_EFFECTIVE_DATE, Charsets.UTF_8)
        tmp.delete()
        true
    }.getOrDefault(false)
}

/** 从打包内置资产读取 UTF-8 只读文本（如 fonts/OFL.txt）。 */
fun readAssetUtf8(context: Context, assetPath: String): String =
    context.assets.open(assetPath).bufferedReader(Charsets.UTF_8).use { it.readText() }
