plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Version = Version von LinkDash (package.json im Hauptordner), im Release per -PappVersion=…
val appVersion: String = (findProperty("appVersion") as String?)
    ?: Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(rootProject.file("../package.json").readText())?.groupValues?.get(1)
    ?: "0.0.0"
fun versionCodeOf(v: String): Int {
    val p = v.split('.').map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
    return p.getOrElse(0) { 0 } * 10000 + p.getOrElse(1) { 0 } * 100 + p.getOrElse(2) { 0 }
}

// Signatur: im Release über die Secrets ANDROID_KEYSTORE_BASE64/…_PASSWORD (JKS oder PKCS12), sonst Debug-Schlüssel
val keystorePath: String? = System.getenv("WEAR_KEYSTORE")?.takeIf { it.isNotBlank() && file(it).exists() }

android {
    namespace = "io.github.hyper22022.linkdash.wear"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.hyper22022.linkdash.wear"
        minSdk = 30 // Wear OS 3+
        targetSdk = 35
        versionName = appVersion
        versionCode = versionCodeOf(appVersion)
    }

    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("WEAR_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("WEAR_KEY_ALIAS") ?: "linkdash"
                keyPassword = System.getenv("WEAR_KEY_PASSWORD") ?: System.getenv("WEAR_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName(if (keystorePath != null) "release" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
    }
    lint {
        checkReleaseBuilds = false
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui:1.7.5")
    implementation("androidx.compose.foundation:foundation:1.7.5")
    implementation("androidx.wear.compose:compose-material:1.4.1")
    implementation("androidx.wear.compose:compose-foundation:1.4.1")
    implementation("androidx.wear.compose:compose-navigation:1.4.1")
    implementation("androidx.wear:wear-input:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
