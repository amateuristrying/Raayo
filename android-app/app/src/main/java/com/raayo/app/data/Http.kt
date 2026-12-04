package com.raayo.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Minimal JSON-over-HTTPS client on the platform stack; no third-party networking. */
internal object Http {
    class Response(val status: Int, val body: JSONObject?)

    suspend fun request(
        url: String,
        method: String = "GET",
        body: JSONObject? = null,
        headers: Map<String, String> = emptyMap(),
    ): Response = withContext(Dispatchers.IO) {
        val connection = try {
            (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 10_000
                readTimeout = 15_000
                instanceFollowRedirects = false
                useCaches = false
                setRequestProperty("Accept", "application/json")
                headers.forEach { (k, v) -> setRequestProperty(k, v) }
                if (body != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    outputStream.use { it.write(body.toString().toByteArray()) }
                }
            }
        } catch (_: IOException) {
            throw RaayoException(0, "NETWORK", "Couldn't reach Raayo. Check your connection and try again.")
        }
        try {
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use { it.readText().take(2_000_000) }.orEmpty()
            Response(status, text.takeIf { it.isNotBlank() }?.let { runCatching { JSONObject(it) }.getOrNull() })
        } catch (_: IOException) {
            throw RaayoException(0, "NETWORK", "Couldn't reach Raayo. Check your connection and try again.")
        } finally {
            connection.disconnect()
        }
    }
}

internal fun JSONObject.str(key: String): String? = if (isNull(key) || !has(key)) null else optString(key)
