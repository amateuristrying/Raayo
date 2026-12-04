package com.raayo.app.ui.landing

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.raayo.app.data.RaayoException
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.Spinner
import com.raayo.app.ui.motion.ConfettiBurst
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.motion.pop
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.motion.shake
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.font
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val countries = listOf("+91" to "India", "+1" to "United States", "+44" to "United Kingdom", "+971" to "UAE", "+65" to "Singapore", "+61" to "Australia")

/**
 * Phone sign-in. Live builds send a real SMS code through Supabase Auth; preview
 * builds say plainly that no text is sent and accept the published code 123456.
 */
@Composable
fun PhoneSignInScreen(
    preview: Boolean,
    onBack: () -> Unit,
    sendCode: suspend (String) -> Unit,
    verify: suspend (String, String) -> Unit,
    onPreviewVerified: (String) -> Unit,
) {
    var step by remember { mutableIntStateOf(0) }
    var country by remember { mutableStateOf("+91") }
    var number by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var celebrate by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()
    val e164 = country + number
    val valid = if (country == "+91") number.length == 10 && number[0] in "6789" else number.length in 6..14
    val send: () -> Unit = {
        if (valid && !busy) {
            busy = true
            scope.launch {
                try { if (!preview) sendCode(e164) else delay(500); step = 1 } catch (e: RaayoException) { error = e.message } finally { busy = false }
            }
        }
    }

    Box(Modifier.fillMaxSize()) {
        HeroBackdrop()
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().padding(horizontal = 24.dp)) {
            Spacer(Modifier.height(12.dp))
            Box(Modifier.size(44.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).pressable { if (step == 1) { step = 0; error = null } else onBack() },
                contentAlignment = Alignment.Center) { Ico("arrow-left", size = 22.dp, tint = Color.White) }
            Spacer(Modifier.height(28.dp))
            AnimatedContent(step, transitionSpec = {
                val dir = if (targetState > initialState) 1 else -1
                (slideInHorizontally(tween(480, easing = Ease.ExpoOut)) { it * dir / 2 } + fadeIn(tween(300))) togetherWith
                    (slideOutHorizontally(tween(380)) { -it * dir / 3 } + fadeOut(tween(200)))
            }, label = "step", modifier = Modifier.weight(1f)) { s ->
                if (s == 0) Column {
                    Text("What's your number?", style = font(32.sp, FontWeight.SemiBold, Color.White, tracking = (-0.02).em))
                    Spacer(Modifier.height(8.dp))
                    Text("We'll text you a 6-digit code to sign in.", style = font(16.sp, color = C.HeroSoft))
                    Spacer(Modifier.height(36.dp))
                    PhoneField(country, { country = it; number = number.take(if (it == "+91") 10 else 14) }, number,
                        { number = it.filter(Char::isDigit).take(if (country == "+91") 10 else 14); error = null }, valid, send)
                    if (preview) PreviewNote("Preview build: no text message is sent. On the next step, enter 123456.")
                    error?.let { Spacer(Modifier.height(14.dp)); Text(it, style = font(14.sp, FontWeight.Medium, Color(0xFFFFB4B8))) }
                } else Column {
                    Text("Enter the code", style = font(32.sp, FontWeight.SemiBold, Color.White, tracking = (-0.02).em))
                    Spacer(Modifier.height(8.dp))
                    Text("Sent to $country ${number.chunked(5).joinToString(" ")}", style = font(16.sp, color = C.HeroSoft))
                    Spacer(Modifier.height(36.dp))
                    CodeEntry(busy, error, onChange = { error = null }) { code ->
                        busy = true
                        scope.launch {
                            try {
                                if (preview) {
                                    delay(650)
                                    if (code != "123456") throw RaayoException(400, "OTP", "That code didn't work. In preview, the code is 123456.")
                                    celebrate++; delay(900); onPreviewVerified(e164)
                                } else {
                                    verify(e164, code); celebrate++
                                }
                            } catch (e: RaayoException) { error = e.message } finally { busy = false }
                        }
                    }
                    Spacer(Modifier.height(24.dp))
                    Resend(onResend = {
                        scope.launch { try { if (!preview) sendCode(e164) } catch (e: RaayoException) { error = e.message } }
                    })
                }
            }
            if (step == 0) {
                Row(
                    Modifier.fillMaxWidth().height(60.dp).clip(CircleShape).background(Color.White.copy(alpha = if (valid) 1f else 0.35f))
                        .pressable(enabled = valid && !busy, onClick = send),
                    horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (busy) Spinner(C.HeroInk) else Text("Send code", style = font(18.sp, FontWeight.SemiBold, C.HeroInk))
                }
                Spacer(Modifier.height(20.dp))
            }
        }
        ConfettiBurst(celebrate)
    }
}

@Composable
private fun PhoneField(country: String, onCountry: (String) -> Unit, number: String, onNumber: (String) -> Unit, valid: Boolean, onSubmit: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(350); focus.requestFocus() }
    val line by animateFloatAsState(if (valid) 1f else 0.35f, tween(400), label = "line")
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box {
            Row(
                Modifier.height(56.dp).clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.12f)).pressable { menu = true }.padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(country, style = font(22.sp, FontWeight.SemiBold, Color.White))
                Spacer(Modifier.width(4.dp))
                Ico("chevron-down", size = 18.dp, tint = Color.White)
            }
            DropdownMenu(menu, { menu = false }, containerColor = Color.White) {
                countries.forEach { (code, name) ->
                    DropdownMenuItem(text = { Text("$name  $code", style = font(15.sp, color = C.Ink)) }, onClick = { onCountry(code); menu = false })
                }
            }
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            BasicTextField(
                number, onNumber,
                textStyle = font(30.sp, FontWeight.Medium, Color.White, tracking = 0.04.em),
                cursorBrush = SolidColor(Color.White),
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { onSubmit() }),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
                decorationBox = { inner ->
                    if (number.isEmpty()) Text(if (country == "+91") "98765 43210" else "Phone number", style = font(30.sp, color = Color.White.copy(alpha = 0.28f)))
                    inner()
                },
            )
            Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth().height(2.dp).background(Color.White.copy(alpha = 0.18f))) {
                Box(Modifier.fillMaxWidth(line).height(2.dp).background(Color.White))
            }
        }
    }
}

@Composable
private fun CodeEntry(busy: Boolean, error: String?, onChange: () -> Unit, onComplete: (String) -> Unit) {
    var code by remember { mutableStateOf("") }
    var shakes by remember { mutableIntStateOf(0) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(400); focus.requestFocus() }
    LaunchedEffect(error) { if (error != null) { shakes++; code = "" } }
    val blink by rememberInfiniteTransition(label = "caret").animateFloat(0f, 1f, infiniteRepeatable(tween(530), RepeatMode.Reverse), label = "b")
    Box {
        BasicTextField(
            code, { v -> val d = v.filter(Char::isDigit).take(6); code = d; onChange(); if (d.length == 6 && !busy) onComplete(d) },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            textStyle = font(1.sp, color = Color.Transparent), cursorBrush = SolidColor(Color.Transparent),
            modifier = Modifier.size(1.dp).focusRequester(focus),
        )
        Row(Modifier.fillMaxWidth().shake(shakes).pressable(haptic = false) { focus.requestFocus() }, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(6) { i ->
                val ch = code.getOrNull(i)
                val active = i == code.length && !busy
                val border by animateFloatAsState(if (active || ch != null) 1f else 0.3f, label = "bd")
                Box(
                    Modifier.weight(1f).height(64.dp).pop(ch).clip(RoundedCornerShape(16.dp))
                        .background(Color.White.copy(alpha = if (ch != null) 0.16f else 0.08f))
                        .border(2.dp, (if (error != null) Color(0xFFFF8A8F) else Color.White).copy(alpha = border), RoundedCornerShape(16.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    if (ch != null) Text(ch.toString(), style = font(28.sp, FontWeight.SemiBold, Color.White))
                    else if (active) Box(Modifier.width(2.dp).height(28.dp).graphicsLayer { alpha = blink }.background(Color.White))
                }
            }
        }
    }
    Spacer(Modifier.height(18.dp))
    Box(Modifier.height(24.dp)) {
        if (busy) Row(verticalAlignment = Alignment.CenterVertically) { Spinner(Color.White, 18.dp); Spacer(Modifier.width(10.dp)); Text("Checking...", style = font(15.sp, color = C.HeroSoft)) }
        else error?.let { Text(it, style = font(14.sp, FontWeight.Medium, Color(0xFFFFB4B8))) }
    }
}

@Composable
private fun Resend(onResend: () -> Unit) {
    var left by remember { mutableIntStateOf(30) }
    LaunchedEffect(left) { if (left > 0) { delay(1000); left-- } }
    Text(
        if (left > 0) "Resend code in 0:${left.toString().padStart(2, '0')}" else "Resend code",
        style = font(15.sp, FontWeight.SemiBold, if (left > 0) C.HeroSoft.copy(alpha = 0.7f) else Color.White),
        modifier = Modifier.pressable(enabled = left == 0) { onResend(); left = 30 },
    )
}

@Composable
private fun PreviewNote(text: String) {
    val p = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(500); p.animateTo(1f, spring(0.7f, 300f)) }
    Row(
        Modifier.padding(top = 24.dp).graphicsLayer { alpha = p.value; translationY = (1 - p.value) * 20.dp.toPx() }
            .clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.12f)).padding(14.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Ico("info", size = 18.dp, tint = Color.White)
        Spacer(Modifier.width(10.dp))
        Text(text, style = font(14.sp, color = Color.White, lineHeight = 20.sp))
    }
}
