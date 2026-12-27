plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

val store = System.getenv("ANDROID_KEYSTORE_FILE")?.let(::file)?.takeIf { it.exists() }
android {
    namespace = "app.beamodel"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.beamodel"
        minSdk = 28
        targetSdk = 36
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = "1.0.$versionCode"
    }
    signingConfigs { if (store != null) create("propia") { storeFile = store; storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD"); keyAlias = "beamodel"; keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD"); storeType = "pkcs12" } }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // Sin firma propia se usa la de pruebas: sirve para instalar, pero no para actualizar encima
            signingConfig = signingConfigs.findByName("propia") ?: signingConfigs.getByName("debug")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildFeatures { buildConfig = true }
    lint { abortOnError = true; checkReleaseBuilds = true; disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi", "SetJavaScriptEnabled", "ObsoleteSdkInt") }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.fragment:fragment-ktx:1.8.9")
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.work:work-runtime-ktx:2.10.5")
    implementation("androidx.biometric:biometric:1.1.0")
}
