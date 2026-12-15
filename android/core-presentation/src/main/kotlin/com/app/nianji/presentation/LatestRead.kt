package com.app.nianji.presentation

import kotlinx.coroutines.CancellationException

/** 页面投影只接受最新一次读取；编号在连接服务前递增，旧错误也不能覆盖新视图。 */
class LatestRead<T> {
    private var request: Long = 0L

    suspend fun read(load: suspend (current: () -> Boolean) -> T?): T? {
        val currentRequest = ++request
        val isCurrent = { currentRequest == request }
        return try {
            val result = load(isCurrent)
            if (isCurrent()) result else null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isCurrent()) null else throw e
        }
    }
}
