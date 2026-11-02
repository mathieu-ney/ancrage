package fr.ney.ancrage

import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin

/* The widget's colours, as the app's stylesheet has them, light and dark: its palette (:root), and tag colours as oklch(L C hue) with
   its lightness and chroma (--tint, --edge, --solid, --tag; a task without a tag is grey, chroma off, as --cm does in the app).
   Every colour of the widget is set from the code with both versions; the theme picked in the app decides which one shows. */
object Colors {
    /** Light and dark versions of a colour, for RemoteViews.setColorInt. */
    data class Pair(val light: Int, val dark: Int) {
        /** As the theme picked in the app has it: both versions, Android choosing by the system's (« system »), or one of them. */
        fun themed() = when (theme) { LIGHT -> Pair(light, light); DARK -> Pair(dark, dark); else -> this }
    }
    const val SYSTEM = "system"
    const val LIGHT = "light"
    const val DARK = "dark"
    var theme = SYSTEM // set from Store before the widget is drawn

    private fun hex(light: Long, dark: Long) = Pair(light.toInt(), dark.toInt())
    val surface = hex(0xFFFFFFFF, 0xFF161A21)
    val surface2 = hex(0xFFF4F6F9, 0xFF1C212A)
    val line = hex(0xFFDCE1E8, 0xFF262C36)
    val line2 = hex(0xFFC5CCD7, 0xFF363E4B)
    val late = hex(0xFFC92F33, 0xFFF97770)
    val lateInk = hex(0xFFFFFFFF, 0xFF1A0D0D)
    val due = hex(0xFF9D6300, 0xFFE1AD63)
    val dueInk = hex(0xFFFFFFFF, 0xFF1A1205)                        // text on the filled chip of a deadline today

    fun tint(hue: Double?) = pair(hue, 0.955, 0.032, 0.27, 0.035)   // card fill
    fun edge(hue: Double?) = pair(hue, 0.84, 0.065, 0.39, 0.06)     // card border
    fun solid(hue: Double?) = pair(hue, 0.50, 0.15, 0.74, 0.13)     // card of the task in progress
    fun tag(hue: Double?) = pair(hue, 0.45, 0.13, 0.80, 0.10)       // state icon
    val solidInk = hex(0xFFFFFFFF, 0xFF0E1116)                      // text on the card in progress
    val ink = hex(0xFF151A24, 0xFFE6E9EF)
    val ink2 = hex(0xFF465063, 0xFFB0B7C4)
    val muted = hex(0xFF7A8394, 0xFF7C8494)

    private fun pair(hue: Double?, l: Double, c: Double, dl: Double, dc: Double): Pair {
        val on = if (hue == null) 0.0 else 1.0
        return Pair(oklch(l, c * on, hue ?: 0.0), oklch(dl, dc * on, hue ?: 0.0))
    }

    private fun oklch(l: Double, c: Double, hue: Double): Int {
        val h = Math.toRadians(hue)
        val a = c * cos(h); val b = c * sin(h)
        val l3 = (l + 0.3963377774 * a + 0.2158037573 * b).pow(3)
        val m3 = (l - 0.1055613458 * a - 0.0638541728 * b).pow(3)
        val s3 = (l - 0.0894841775 * a - 1.2914855480 * b).pow(3)
        val r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3
        val g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3
        val bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3
        return (0xFF shl 24) or (gamma(r) shl 16) or (gamma(g) shl 8) or gamma(bl)
    }

    private fun gamma(x: Double): Int {
        val v = if (x <= 0.0031308) 12.92 * x else 1.055 * x.pow(1 / 2.4) - 0.055
        return (v.coerceIn(0.0, 1.0) * 255 + 0.5).toInt()
    }
}
