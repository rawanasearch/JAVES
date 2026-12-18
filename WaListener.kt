package com.jarvis.app

import android.app.Notification
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.speech.tts.TextToSpeech
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Watches WhatsApp notifications on THIS phone (you grant "notification access"). No WhatsApp API or key is used.
// It announces who is calling, remembers recent callers, and can send a reply you approved.
class WaListener : NotificationListenerService() {
    data class Ev(val kind: String, val who: String, val time: Long)

    companion object {
        var inst: WaListener? = null
        private val events = ArrayList<Ev>()
        fun recent(): String = synchronized(events) {
            if (events.isEmpty()) "No WhatsApp calls or messages seen since the listener started"
            else events.takeLast(10).joinToString("\n") {
                "${it.kind} from ${it.who} at ${SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(it.time))}"
            }
        }
    }

    private var tts: TextToSpeech? = null

    override fun onListenerConnected() {
        inst = this
        tts = TextToSpeech(this) { st -> if (st == TextToSpeech.SUCCESS) tts?.language = Locale.getDefault() }
    }

    override fun onListenerDisconnected() {
        inst = null
        tts?.shutdown()
        tts = null
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (!sbn.packageName.startsWith("com.whatsapp")) return
        val n = sbn.notification
        if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        val who = n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: return
        val text = n.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        val call = n.category == Notification.CATEGORY_CALL || text.contains("call", true)
        val kind = when {
            call && text.contains("missed", true) -> "missed call"
            call && text.contains("ongoing", true) -> return
            call -> "incoming call"
            else -> "message"
        }
        synchronized(events) {
            events.add(Ev(kind, who, sbn.postTime))
            if (events.size > 40) events.removeAt(0)
        }
        if (kind != "message") tts?.speak("WhatsApp $kind from $who", TextToSpeech.QUEUE_ADD, null, "wa")
    }

    private fun find(who: String?): StatusBarNotification? = try {
        activeNotifications.filter {
            it.packageName.startsWith("com.whatsapp") &&
                (who == null || it.notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.contains(who, true) == true)
        }.maxByOrNull { it.postTime }
    } catch (e: Exception) { null }

    /** Sends the reply through the notification's own inline-reply action. Returns null when there is none. */
    fun reply(who: String?, text: String): String? {
        val t = find(who) ?: return "No WhatsApp notification from that contact is showing right now"
        val act = t.notification.actions?.firstOrNull { !it.remoteInputs.isNullOrEmpty() } ?: return null
        val ri = act.remoteInputs ?: return null
        val i = Intent()
        val b = Bundle()
        b.putCharSequence(ri[0].resultKey, text)
        RemoteInput.addResultsToIntent(ri, i, b)
        return try {
            act.actionIntent.send(this, 0, i)
            "Reply sent to ${t.notification.extras.getCharSequence(Notification.EXTRA_TITLE)}"
        } catch (e: Exception) { "Could not send: ${e.message}" }
    }

    fun openChat(who: String?): Boolean {
        val t = find(who) ?: return false
        return try { t.notification.contentIntent?.send(); true } catch (e: Exception) { false }
    }
}
