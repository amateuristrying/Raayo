package com.raayo.app.state

import android.app.Application
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.raayo.app.BuildConfig
import com.raayo.app.data.ApiRepository
import com.raayo.app.data.Auth
import com.raayo.app.data.PreviewRepository
import com.raayo.app.data.Profile
import com.raayo.app.data.RaayoException
import com.raayo.app.data.Repository
import com.raayo.app.data.SavedItem
import com.raayo.app.data.SavedType
import com.raayo.app.data.Session
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant

data class Toast(val id: Long, val message: String, val error: Boolean)

class AppState(app: Application) : AndroidViewModel(app) {
    val auth = Auth(app)
    /** Live when a Raayo API is configured at build time; otherwise the labelled preview. */
    val live = BuildConfig.API_URL.isNotEmpty()
    private val previewRepo by lazy { PreviewRepository(app) }
    private val apiRepo by lazy { ApiRepository(auth) }

    var session by mutableStateOf(auth.session); private set
    var profile by mutableStateOf<Profile?>(null); private set
    var balance by mutableStateOf<Long?>(null); private set
    var saved by mutableStateOf<List<SavedItem>>(emptyList()); private set
    var toast by mutableStateOf<Toast?>(null); private set
    /** Increments after every successful prediction so open screens refresh. */
    var tradeTick by mutableStateOf(0); private set

    val repo: Repository get() = if (!live || session?.preview == true) previewRepo else apiRepo
    val previewing get() = repo.preview
    val signInAvailable get() = auth.configured && live

    init { if (session != null) refreshAccount() }

    fun notify(message: String, error: Boolean = false) {
        val t = Toast(System.nanoTime(), message, error)
        toast = t
        viewModelScope.launch { delay(3200); if (toast?.id == t.id) toast = null }
    }

    fun fail(e: Throwable) = notify((e as? RaayoException)?.message ?: "Something went wrong. Please try again.", error = true)

    // ── Sign-in ──
    suspend fun sendCode(phone: String) = auth.sendCode(phone)

    suspend fun verifyCode(phone: String, code: String) {
        auth.verifyCode(phone, code)
        onSignedIn()
    }

    fun googleUrl(): Uri = auth.googleUrl()

    fun handleRedirect(uri: Uri) {
        try {
            if (auth.completeRedirect(uri) != null) onSignedIn()
        } catch (e: RaayoException) { fail(e) }
    }

    fun enterPreview(contact: String = "Preview account") {
        auth.startPreview(contact)
        onSignedIn()
    }

    private fun onSignedIn() {
        session = auth.session
        refreshAccount()
    }

    fun signOut() {
        viewModelScope.launch {
            auth.signOut()
            session = null; profile = null; balance = null; saved = emptyList()
        }
    }

    fun refreshAccount() {
        if (auth.session == null) return
        viewModelScope.launch {
            try {
                profile = repo.profile()
                balance = repo.wallet()
                saved = repo.saved()
            } catch (e: RaayoException) {
                if (e.status == 401) { auth.clear(); session = null } else fail(e)
            }
        }
    }

    suspend fun rename(name: String?) {
        profile = repo.updateName(name)
    }

    fun onPredicted(newBalance: Long) {
        balance = newBalance
        tradeTick++
    }

    fun isSaved(type: SavedType, id: String) = saved.any { it.type == type && it.id == id }

    fun toggleSaved(type: SavedType, id: String, slug: String, title: String, status: String? = null) {
        val before = saved
        val on = !isSaved(type, id)
        saved = if (on) listOf(SavedItem(type, id, slug, title, status, Instant.now())) + saved else saved.filterNot { it.type == type && it.id == id }
        viewModelScope.launch {
            try { repo.setSaved(type, id, on) } catch (e: Throwable) { saved = before; fail(e) }
        }
    }

    fun resetPreview() {
        previewRepo.reset()
        refreshAccount()
        notify("Preview reset. You have 1,000 points again.")
    }

    val currentSession: Session? get() = session
}
