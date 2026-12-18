package com.jarvis.app
import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.accessibilityservice.AccessibilityService as A

class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        web = WebView(this); setContentView(web)
        web.settings.javaScriptEnabled = true; web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_ALWAYS_ALLOW // lets the pinned JARVIS page (https) reach the user's OWN robot board over plain http:// on the same local Wi-Fi
        web.webViewClient = WebViewClient()
        web.webChromeClient = object : WebChromeClient() { override fun onPermissionRequest(r: PermissionRequest) { r.grant(r.resources) } }
        requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO, android.Manifest.permission.CAMERA), 1)
        // Only the pinned JARVIS site may reach the bridge (see onPageStarted guard below).
        web.addJavascriptInterface(Bridge(), "JarvisNative")
        web.loadUrl(BuildConfig.JARVIS_URL)
    }
    override fun onBackPressed() { if (web.canGoBack()) web.goBack() else super.onBackPressed() }

    inner class Bridge {
        private fun trusted() = (web.url ?: "").startsWith(BuildConfig.JARVIS_URL)
        private fun ask(msg: String): Boolean {
            val l = CountDownLatch(1); var ok = false
            runOnUiThread { AlertDialog.Builder(this@MainActivity).setTitle("JARVIS wants to").setMessage(msg)
                .setPositiveButton("Allow") { _, _ -> ok = true; l.countDown() }.setNegativeButton("Deny") { _, _ -> l.countDown() }
                .setOnCancelListener { l.countDown() }.show() }
            l.await(60, TimeUnit.SECONDS); return ok
        }
        @JavascriptInterface fun run(json: String): String {
            if (!trusted()) return "Blocked: untrusted page"
            val j = try { JSONObject(json) } catch (e: Exception) { return "Bad request" }
            val s = JarvisAccessibility.inst
            val what = j.optString("do")
            if (what == "open_app") {
                val q = j.optString("app").lowercase()
                val pm = packageManager
                val app = pm.getInstalledApplications(0).firstOrNull { pm.getApplicationLabel(it).toString().lowercase().contains(q) }
                val it = app?.let { pm.getLaunchIntentForPackage(it.packageName) } ?: return "No app named '$q'"
                if (!ask("open ${pm.getApplicationLabel(app)}")) return "User denied"
                it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(it); return "Opened ${pm.getApplicationLabel(app)}"
            }
            if (what == "wa_calls" || what == "wa_reply") {
                val l = WaListener.inst
                if (l == null) {
                    runOnUiThread { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
                    return "Notification access is off. Settings opened: enable 'JARVIS WhatsApp alerts', then try again."
                }
                if (what == "wa_calls") return if (ask("read the names in your recent WhatsApp call and message notifications")) WaListener.recent() else "User denied"
                val who = j.optString("to").ifBlank { null }
                val text = j.optString("text").take(500)
                if (text.isBlank()) return "No text to send"
                if (!ask("send this WhatsApp reply" + (if (who != null) " to $who" else "") + ": $text")) return "User denied"
                val r = l.reply(who, text)
                if (r != null) return r
                val a = JarvisAccessibility.inst
                if (a == null) {
                    runOnUiThread { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                    return "Phone control is off. Settings opened: enable 'JARVIS phone control', then try again."
                }
                if (!l.openChat(who)) return "Could not open the chat"
                Thread.sleep(2200)
                val t1 = a.typeText(text)
                Thread.sleep(300)
                return t1 + " / " + a.tapText("Send")
            }
            if (s == null) {
                runOnUiThread { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                return "Phone control is off. Settings opened: enable 'JARVIS phone control', then try again."
            }
            return when (what) {
                "home" -> { s.global(A.GLOBAL_ACTION_HOME); "Went home" }
                "back" -> { s.global(A.GLOBAL_ACTION_BACK); "Went back" }
                "recents" -> { s.global(A.GLOBAL_ACTION_RECENTS); "Opened recents" }
                "read_screen" -> if (ask("read what is on your screen")) s.readScreen() else "User denied"
                "scroll" -> s.scroll(j.optString("dir") != "up")
                "tap_text" -> if (ask("tap '${j.optString("text")}'")) s.tapText(j.optString("text")) else "User denied"
                "type" -> if (ask("type: ${j.optString("text").take(80)}")) s.typeText(j.optString("text")) else "User denied"
                else -> "Unknown action"
            }
        }
    }
}
