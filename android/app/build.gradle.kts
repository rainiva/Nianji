import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.isFile) {
        keystorePropsFile.bufferedReader(Charsets.UTF_8).use { load(it) }
    }
}
val releaseStorePath = keystoreProps.getProperty("storeFile")?.trim().orEmpty()
val releaseKeyAlias = keystoreProps.getProperty("keyAlias")?.trim().orEmpty()
val releaseStorePassword = keystoreProps.getProperty("storePassword").orEmpty()
val releaseKeyPassword = keystoreProps.getProperty("keyPassword").orEmpty()
val hasReleaseSigning = if (keystorePropsFile.isFile) {
    val missing = buildList {
        if (releaseStorePath.isEmpty()) add("storeFile")
        if (releaseKeyAlias.isEmpty()) add("keyAlias")
        if (releaseStorePassword.isEmpty()) add("storePassword")
        if (releaseKeyPassword.isEmpty()) add("keyPassword")
    }
    if (missing.isNotEmpty()) {
        throw GradleException("android/keystore.properties 缺少必填字段: ${missing.joinToString(", ")}")
    }
    val storeTarget = rootProject.file(releaseStorePath)
    if (!storeTarget.isFile) {
        throw GradleException("android/keystore.properties 指定的签名文件不存在: ${storeTarget.path}")
    }
    true
} else {
    false
}

android {
    namespace = "com.app.nianji"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.app.nianji"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                this.storeFile = rootProject.file(releaseStorePath)
                this.storePassword = releaseStorePassword
                this.keyAlias = releaseKeyAlias
                this.keyPassword = releaseKeyPassword
                this.enableV1Signing = false
                this.enableV2Signing = true
                this.enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    kotlinOptions {
        jvmTarget = "21"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(project(":core-domain"))
    implementation(project(":core-application"))
    implementation(project(":core-presentation"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.kotlinx.coroutines.android)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)

    debugImplementation(libs.androidx.compose.ui.tooling)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.runner)
}
