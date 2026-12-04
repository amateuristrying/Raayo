package com.raayo.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.unit.dp
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.PrimaryButton
import com.raayo.app.ui.components.SoftButton
import com.raayo.app.ui.components.ToastHost
import com.raayo.app.ui.landing.InfoSheet
import com.raayo.app.ui.landing.LandingScreen
import com.raayo.app.ui.landing.PhoneSignInScreen
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.nav.RouteHost
import com.raayo.app.ui.screens.CategoryScreen
import com.raayo.app.ui.screens.EventScreen
import com.raayo.app.ui.screens.LearnScreen
import com.raayo.app.ui.screens.MainShell
import com.raayo.app.ui.screens.MarketScreen
import com.raayo.app.ui.screens.MyMarketsScreen
import com.raayo.app.ui.screens.ProposeScreen
import com.raayo.app.ui.screens.ReviewScreen
import com.raayo.app.ui.screens.SavedScreen
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.RaayoTheme

class MainActivity : ComponentActivity() {
    private val app: AppState by viewModels()
    private val pendingRedirect = mutableStateOf<Uri?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        pendingRedirect.value = intent?.data
        setContent { RaayoTheme { Root(app, pendingRedirect.value) { pendingRedirect.value = null } } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        pendingRedirect.value = intent.data
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Root(app: AppState, redirect: Uri?, consumed: () -> Unit) {
    val nav = remember { Navigator(if (app.session != null) Route.Main() else Route.Landing) }
    var googleSheet by androidx.compose.runtime.mutableStateOf(false)
    val context = LocalContext.current

    // Google sign-in returns to raayo://auth/callback.
    LaunchedEffect(redirect) {
        if (redirect != null) {
            app.handleRedirect(redirect)
            consumed()
            if (app.session != null) { app.notify("Signed in. Welcome to Raayo."); nav.reset(Route.Main()) }
        }
    }
    BackHandler(enabled = nav.stack.size > 1) { nav.pop() }
    // From another tab, Back returns Home before leaving the app.
    val onOtherTab = nav.stack.size == 1 && (nav.current as? Route.Main)?.tab?.let { it != com.raayo.app.ui.nav.Tab.HOME } == true
    BackHandler(enabled = onOtherTab) { nav.replaceTop(Route.Main()) }

    // Light status-bar icons on the hero, dark elsewhere.
    val view = androidx.compose.ui.platform.LocalView.current
    val heroScreen = nav.current is Route.Landing || nav.current is Route.Phone
    LaunchedEffect(heroScreen) {
        val window = (view.context as? android.app.Activity)?.window ?: return@LaunchedEffect
        androidx.core.view.WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = !heroScreen
        androidx.core.view.WindowCompat.getInsetsController(window, view).isAppearanceLightNavigationBars = !heroScreen
        window.decorView.setBackgroundColor((if (heroScreen) C.Hero else C.Bg).toArgb())
    }

    Box(Modifier.fillMaxSize()) {
        RouteHost(nav) { route ->
            when (route) {
                Route.Landing -> LandingScreen(
                    onGoogle = {
                        if (app.signInAvailable) context.startActivity(Intent(Intent.ACTION_VIEW, app.googleUrl()))
                        else googleSheet = true
                    },
                    onPhone = { nav.push(Route.Phone) },
                    preview = !app.live,
                )
                Route.Phone -> PhoneSignInScreen(
                    preview = !app.signInAvailable,
                    onBack = { nav.pop() },
                    sendCode = { app.sendCode(it) },
                    verify = { phone, code -> app.verifyCode(phone, code); app.notify("Signed in. Welcome to Raayo."); nav.reset(Route.Main()) },
                    onPreviewVerified = { phone ->
                        app.enterPreview(phone)
                        app.notify("Welcome! You have 1,000 preview points.")
                        nav.reset(Route.Main())
                    },
                )
                is Route.Main -> MainShell(app, nav, route.tab)
                is Route.Market -> MarketScreen(app, nav, route.slug)
                is Route.Event -> EventScreen(app, nav, route.slug)
                is Route.Category -> CategoryScreen(app, nav, route.slug, route.name)
                is Route.Saved -> SavedScreen(app, nav, route.type)
                Route.Propose -> ProposeScreen(app, nav)
                Route.MyMarkets -> MyMarketsScreen(app, nav)
                Route.Review -> ReviewScreen(app, nav)
                Route.Learn -> LearnScreen(nav)
            }
        }
        ToastHost(app.toast)
    }

    if (googleSheet) InfoSheet(
        onDismiss = { googleSheet = false },
        title = "Google sign-in isn't connected yet",
        items = listOf(
            "info" to "This build has no Raayo server or Google sign-in configured, so it runs as a preview on sample data.",
            "eye" to "The preview has every feature: 1,000 points, live pricing, predictions, portfolio and reviewer tools. Nothing leaves your phone.",
        ),
    ) {
        androidx.compose.foundation.layout.Spacer(Modifier.height(18.dp))
        PrimaryButton("Explore the preview", Modifier.fillMaxWidth()) {
            googleSheet = false
            app.enterPreview("Preview (Google)")
            app.notify("Welcome! You have 1,000 preview points.")
            nav.reset(Route.Main())
        }
        androidx.compose.foundation.layout.Spacer(Modifier.height(10.dp))
        SoftButton("Use phone instead", Modifier.fillMaxWidth()) { googleSheet = false; nav.push(Route.Phone) }
    }
}

