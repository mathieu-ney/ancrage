import com.android.build.api.variant.ApplicationAndroidComponentsExtension

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.google.gms.google-services")
}

// The rules of Ancrage (the "ancrage-core" script of ancrage.html), copied into the app at build time: the copy the widget falls
// back on when it has not fetched the site's yet (see Core.kt)
abstract class ExtractCore : DefaultTask() {
    @get:InputFile abstract val html: RegularFileProperty
    @get:OutputDirectory abstract val outputDir: DirectoryProperty

    @TaskAction
    fun run() {
        val core = Regex("""<script id="ancrage-core">([\s\S]*?)</script>""").find(html.get().asFile.readText())
            ?: throw GradleException("script \"ancrage-core\" introuvable dans ancrage.html")
        outputDir.get().file("core.js").asFile.writeText(core.groupValues[1])
    }
}
val extractCore = tasks.register<ExtractCore>("extractCore") {
    html.set(rootProject.layout.projectDirectory.file("../ancrage.html"))
}
extensions.getByType<ApplicationAndroidComponentsExtension>().onVariants { variant ->
    variant.sources.assets?.addGeneratedSourceDirectory(extractCore, ExtractCore::outputDir)
}

// Release signing: the keystore given by GitHub Actions (see .github/workflows/android.yml); without it, release builds stay unsigned
val keystore = System.getenv("ANCRAGE_KEYSTORE")?.let(::file)?.takeIf { it.exists() }
val run = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

android {
    namespace = "fr.ney.ancrage"
    compileSdk = 36

    defaultConfig {
        applicationId = "fr.ney.ancrage"
        minSdk = 31
        targetSdk = 36
        versionCode = run
        versionName = "1.0.$run"
    }

    signingConfigs {
        if (keystore != null) create("release") {
            storeFile = keystore
            storePassword = System.getenv("ANCRAGE_KEYSTORE_PASSWORD")
            keyAlias = "ancrage"
            keyPassword = System.getenv("ANCRAGE_KEYSTORE_PASSWORD")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:34.4.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.7.4") // Ancrage itself, in Chrome (TWA)
    implementation("androidx.javascriptengine:javascriptengine:1.0.0")
    implementation("androidx.concurrent:concurrent-futures-ktx:1.2.0")
    implementation("androidx.work:work-runtime-ktx:2.10.2")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.2")
}
