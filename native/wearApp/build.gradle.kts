plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.compose)
    alias(libs.plugins.roborazzi.plugin)
}

fun setting(name: String) = providers.gradleProperty("prospectra.$name")

android {
    namespace = "id.lestari.prospectra.wear"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig {
        // The same id and key as the phone, or the two cannot talk to each other.
        applicationId = "id.lestari.prospectra"
        minSdk = 30
        targetSdk = 36
        versionCode = setting("versionCode").get().toInt() * 10 + 2
        versionName = setting("versionName").get()
        buildConfigField("String", "ORIGIN", "\"${setting("origin").get()}\"")
    }
    buildFeatures { buildConfig = true; compose = true }
    val key = setting("keystore").orNull
    signingConfigs {
        if (key != null) create("release") {
            storeFile = file(key)
            storePassword = setting("keystorePassword").get()
            keyAlias = setting("keyAlias").get()
            keyPassword = setting("keystorePassword").get()
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "../androidApp/proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    testOptions.unitTests.isIncludeAndroidResources = true
    sourceSets["test"].resources.directories += "../shared/src/answers/resources"
    // The vault and the file store are the phone's.
    sourceSets["main"].kotlin.directories += "../androidApp/src/storage/kotlin"
}

dependencies {
    implementation(project(":shared"))
    implementation(platform(libs.compose.bom))
    implementation(libs.wear.material3)
    implementation(libs.wear.foundation)
    implementation(libs.wear.remote)
    implementation(libs.wear.tiles)
    implementation(libs.wear.protolayout)
    implementation(libs.concurrent.futures)
    implementation(libs.coroutines.guava)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.activity.compose)
    implementation(libs.ktor.okhttp)
    implementation(libs.play.wearable)
    implementation(libs.coroutines.play)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.test)
    debugImplementation(libs.compose.test.manifest)
    testImplementation(libs.junit)
    testImplementation(libs.ktor.mock)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
}
