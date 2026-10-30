package fr.ney.ancrage

import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin

/* Tag and space colours as the app draws them: oklch(L C hue) with the lightness and chroma of its stylesheet
   (--tag-l / --tag-c, --solid-l / --solid-c), light and dark. */
object Colors {
    fun tag(hue: Double, dark: Boolean) = if (dark) oklch(0.80, 0.10, hue) else oklch(0.45, 0.13, hue)
    fun solid(hue: Double, dark: Boolean) = if (dark) oklch(0.74, 0.13, hue) else oklch(0.50, 0.15, hue)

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
