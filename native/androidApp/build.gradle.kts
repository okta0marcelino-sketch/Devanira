plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.compose)
    alias(libs.plugins.roborazzi.plugin)
}

fun setting(name: String) = providers.gradleProperty("prospectra.$name")

android {
    namespace = "id.lestari.prospectra"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig {
        applicationId = "id.lestari.prospectra"
        minSdk = 26
        targetSdk = 36
        versionCode = setting("versionCode").get().toInt() * 10 + 1
        versionName = setting("versionName").get()
        buildConfigField("String", "ORIGIN", "\"${setting("origin").get()}\"")
    }
    buildFeatures { buildConfig = true; compose = true }
    // The release key stays outside the repository. docs/DEPLOYMENT.md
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
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    testOptions.unitTests.isIncludeAndroidResources = true
    sourceSets["test"].resources.directories += "../shared/src/answers/resources"
    // Also compiled into the watch application.
    sourceSets["main"].kotlin.directories += "src/storage/kotlin"
    lint { warningsAsErrors = false; abortOnError = true }
}

dependencies {
    implementation(project(":shared"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    implementation(libs.compose.navigation.suite)
    implementation(libs.adaptive.navigation)
    implementation(libs.activity.compose)
    implementation(libs.ktor.okhttp)
    implementation(libs.work)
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
