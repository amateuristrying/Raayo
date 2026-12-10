import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Optional connection settings (raayo.properties or -P flags). Empty values run
// the app in clearly labelled preview mode with bundled sample data.
val connection = Properties().apply {
    rootProject.file("raayo.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
fun setting(name: String): String =
    (project.findProperty(name) as String?) ?: connection.getProperty(name) ?: ""

// Release signing for the website APK (.github/workflows/android-release.yml) comes from
// RAAYO_KEYSTORE_PATH, RAAYO_KEYSTORE_PASSWORD, RAAYO_KEY_ALIAS and RAAYO_KEY_PASSWORD.
// Without them, release builds are signed with the debug key so they still install locally.
val releaseKeystore = System.getenv("RAAYO_KEYSTORE_PATH")?.let { file(it) }?.takeIf { it.exists() }

android {
    namespace = "com.raayo.app"
    compileSdk {
        version = release(37) {
            minorApiLevel = 2
        }
    }

    defaultConfig {
        applicationId = "com.raayo.app"
        minSdk = 26
        targetSdk = 36
        // CI passes -PversionCode / -PversionName from the release tag.
        versionCode = (findProperty("versionCode") as String?)?.toInt() ?: 1
        versionName = (findProperty("versionName") as String?) ?: "1.0.0"
        buildConfigField("String", "API_URL", "\"${setting("raayo.apiUrl")}\"")
        buildConfigField("String", "SUPABASE_URL", "\"${setting("raayo.supabaseUrl")}\"")
        buildConfigField("String", "SUPABASE_KEY", "\"${setting("raayo.supabasePublishableKey")}\"")
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = System.getenv("RAAYO_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("RAAYO_KEY_ALIAS")
                keyPassword = System.getenv("RAAYO_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.11.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.compose.material3:material3")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.compose.ui:ui-tooling-preview")

    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")

    testImplementation("junit:junit:4.13.2")
}
