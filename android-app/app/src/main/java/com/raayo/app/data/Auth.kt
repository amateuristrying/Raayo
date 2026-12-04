package com.raayo.app.data

import android.content.Context
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.raayo.app.BuildConfig
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class Session(
    val accessToken: String,
    val refreshToken: String,
    val expiresAtMs: Long,
    val contact: String,
    val preview: Boolean = false,
)

/**
 * Supabase Auth over its public REST endpoints, using only the publishable key.
 * The Raayo API verifies every access token with Supabase itself, so nothing on
 * the device is trusted by the server. Tokens are stored encrypted with a
 * hardware-backed Android Keystore key and excluded from backups.
 */
class Auth(private val context: Context) {
    private val base = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val key = BuildConfig.SUPABASE_KEY
    val configured = base.isNotEmpty() && key.isNotEmpty()
    private val prefs = context.getSharedPreferences("raayo_session", Context.MODE_PRIVATE)
    private val mutex = Mutex()

    var session: Session? = load(); private set

    // ── Phone OTP ──
    suspend fun sendCode(phone: String) {
        call("otp", JSONObject().put("phone", phone).put("create_user", true))
    }

    suspend fun verifyCode(phone: String, code: String): Session =
        store(call("verify", JSONObject().put("type", "sms").put("phone", phone).put("token", code)), phone)

    // ── Google (OAuth through the system browser, returned to raayo://auth/callback) ──
    fun googleUrl(): Uri = Uri.parse("$base/auth/v1/authorize").buildUpon()
        .appendQueryParameter("provider", "google")
        .appendQueryParameter("redirect_to", CALLBACK)
        .build()

    /** Handles raayo://auth/callback#access_token=…&refresh_token=…&expires_in=… */
    fun completeRedirect(uri: Uri): Session? {
        if (uri.scheme != "raayo" || uri.host != "auth") return null
        val params = (uri.encodedFragment ?: uri.encodedQuery ?: return null)
            .split('&').mapNotNull { part -> part.split('=', limit = 2).takeIf { it.size == 2 }?.let { Uri.decode(it[0]) to Uri.decode(it[1]) } }
            .toMap()
        if (params["error"] != null) throw RaayoException(400, "AUTH", "Google sign-in was cancelled or refused.")
        val access = params["access_token"] ?: return null
        val refresh = params["refresh_token"] ?: return null
        val expires = params["expires_in"]?.toLongOrNull() ?: 3600
        return Session(access, refresh, System.currentTimeMillis() + expires * 1000, "Google account").also { save(it) }
    }

    /** A local, clearly labelled preview session for builds without a configured backend. */
    fun startPreview(contact: String): Session =
        Session("preview", "preview", Long.MAX_VALUE, contact, preview = true).also { save(it) }

    suspend fun accessToken(force: Boolean = false): String? = mutex.withLock {
        val current = session ?: return null
        if (current.preview) return current.accessToken
        if (!force && current.expiresAtMs - System.currentTimeMillis() > 60_000) return current.accessToken
        return try {
            store(call("token?grant_type=refresh_token", JSONObject().put("refresh_token", current.refreshToken)), current.contact).accessToken
        } catch (e: RaayoException) {
            if (e.status in 400..499) clear()
            null
        }
    }

    suspend fun signOut() {
        val current = session
        clear()
        if (current != null && !current.preview && configured)
            runCatching { Http.request("$base/auth/v1/logout", "POST", JSONObject(), mapOf("apikey" to key, "Authorization" to "Bearer ${current.accessToken}")) }
    }

    fun clear() {
        session = null
        prefs.edit().clear().apply()
    }

    private suspend fun call(path: String, body: JSONObject): JSONObject {
        if (!configured) throw RaayoException(503, "AUTH_UNCONFIGURED", "Sign-in isn't connected in this build.")
        val r = Http.request("$base/auth/v1/$path", "POST", body, mapOf("apikey" to key))
        if (r.status in 200..299) return r.body ?: JSONObject()
        val code = r.body?.str("error_code").orEmpty()
        throw RaayoException(
            r.status, code.ifEmpty { "AUTH" },
            when {
                code == "otp_expired" -> "That code is wrong or has expired. Request a new one."
                code == "sms_send_failed" -> "We couldn't send a text to that number."
                code == "phone_provider_disabled" -> "Phone sign-in isn't enabled for this project yet."
                r.status == 429 || code == "over_sms_send_rate_limit" -> "Too many attempts. Wait a minute and try again."
                path == "verify" -> "That code didn't work. Check it and try again."
                else -> "Sign-in failed. Please try again."
            },
        )
    }

    private fun store(json: JSONObject, contact: String): Session {
        val access = json.str("access_token") ?: throw RaayoException(500, "AUTH", "Sign-in failed. Please try again.")
        val s = Session(
            access,
            json.optString("refresh_token"),
            System.currentTimeMillis() + json.optLong("expires_in", 3600) * 1000,
            json.optJSONObject("user")?.str("phone")?.let { "+$it" } ?: json.optJSONObject("user")?.str("email") ?: contact,
        )
        save(s)
        return s
    }

    private fun save(s: Session) {
        session = s
        val plain = JSONObject().put("a", s.accessToken).put("r", s.refreshToken).put("e", s.expiresAtMs).put("c", s.contact).put("p", s.preview).toString()
        prefs.edit().putString("s", encrypt(plain)).apply()
    }

    private fun load(): Session? = runCatching {
        val o = JSONObject(decrypt(prefs.getString("s", null) ?: return null))
        Session(o.getString("a"), o.getString("r"), o.getLong("e"), o.getString("c"), o.optBoolean("p"))
    }.getOrElse { prefs.edit().clear().apply(); null }

    // ── Keystore AES-GCM ──
    private fun secretKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
        }.generateKey()
    }

    private fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, secretKey()) }
        val out = cipher.iv + cipher.doFinal(plain.toByteArray())
        return Base64.encodeToString(out, Base64.NO_WRAP)
    }

    private fun decrypt(encoded: String): String {
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        }
        return String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)))
    }

    companion object {
        const val CALLBACK = "raayo://auth/callback"
        private const val ALIAS = "raayo_session_key"
    }
}
