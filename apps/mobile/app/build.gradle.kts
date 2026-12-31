plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "pe.wasilimpia"
    compileSdk = 35

    defaultConfig {
        applicationId = "pe.wasilimpia"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    buildFeatures {
        compose = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.09.02")
    implementation(composeBom)
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    // Persistencia local y trabajo en segundo plano (stack acordado con Zair).
    // Se usan al implementar ubicación en vivo del conductor y cola sin conexión.
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    // Mapa real con OpenStreetMap (gratis, sin clave de API). Los tiles
    // MAPNIK se descargan por internet; ver ui/MapaReal.kt.
    implementation("org.osmdroid:osmdroid-android:6.1.18")
    // Tests unitarios JVM (src/test): JUnit y org.json real, porque el
    // org.json del android.jar es un stub que lanza en la JVM.
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
