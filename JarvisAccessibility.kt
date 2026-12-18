package com.jarvis.app
import android.accessibilityservice.AccessibilityService
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class JarvisAccessibility : AccessibilityService() {
    companion object { var inst: JarvisAccessibility? = null }
    override fun onServiceConnected() { inst = this }
    override fun onDestroy() { inst = null; super.onDestroy() }
    override fun onAccessibilityEvent(e: AccessibilityEvent?) {}
    override fun onInterrupt() {}
    private fun walk(n: AccessibilityNodeInfo?, out: MutableList<AccessibilityNodeInfo>) {
        if (n == null) return; out.add(n); for (i in 0 until n.childCount) walk(n.getChild(i), out)
    }
    private fun all(): List<AccessibilityNodeInfo> { val l = mutableListOf<AccessibilityNodeInfo>(); walk(rootInActiveWindow, l); return l }
    fun readScreen(): String = all().mapNotNull { n ->
        val t = (n.text ?: n.contentDescription)?.toString(); if (t.isNullOrBlank()) null
        else (if (n.isClickable) "[tap] " else "") + t.take(120) }.distinct().take(120).joinToString("\n").ifEmpty { "(nothing readable on screen)" }
    private fun clickable(n: AccessibilityNodeInfo?): AccessibilityNodeInfo? { var c = n; while (c != null && !c.isClickable) c = c.parent; return c }
    fun tapText(q: String): String {
        val hit = all().firstOrNull { ((it.text ?: it.contentDescription)?.toString() ?: "").contains(q, true) } ?: return "No element with text '$q'"
        return if (clickable(hit)?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true) "Tapped '$q'" else "Found '$q' but it is not tappable"
    }
    fun typeText(t: String): String {
        val f = all().firstOrNull { it.isFocused && it.isEditable } ?: all().firstOrNull { it.isEditable } ?: return "No text field on screen"
        if (f.isPassword) return "Refused: password field"
        val b = Bundle(); b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, t)
        return if (f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b)) "Typed" else "Could not type"
    }
    fun scroll(down: Boolean): String {
        val s = all().firstOrNull { it.isScrollable } ?: return "Nothing scrollable"
        return if (s.performAction(if (down) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD)) "Scrolled" else "Cannot scroll"
    }
    fun global(a: Int) = performGlobalAction(a)
}
