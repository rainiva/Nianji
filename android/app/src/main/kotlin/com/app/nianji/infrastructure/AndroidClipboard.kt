package com.app.nianji.infrastructure

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context

/** 将纯文本写入系统剪贴板（报数纸笺专用），返回是否写入成功。 */
fun copyPlainTextToClipboard(context: Context, label: String, text: String): Boolean = runCatching {
    val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        ?: return false
    manager.setPrimaryClip(ClipData.newPlainText(label, text))
    true
}.getOrDefault(false)
