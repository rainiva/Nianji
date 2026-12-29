import java.io.File
import java.util.Properties
import java.util.zip.ZipFile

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
        create("staging") {
            initWith(getByName("release"))
            signingConfig = signingConfigs.getByName("debug")
            matchingFallbacks += listOf("release")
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
    debugImplementation(libs.androidx.compose.ui.test.manifest)
    testImplementation(libs.junit)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.runner)
}

fun registerDexRegisterGuard(
    taskName: String,
    assembleTask: String,
    apkPath: String,
    onlyAppPackage: Boolean,
    maxAllowedRegs: Int = 220,
) {
    tasks.register(taskName) {
        dependsOn(assembleTask)
        doLast {
            val apk = layout.buildDirectory.file(apkPath).get().asFile
            if (!apk.isFile) throw GradleException("APK not found for DEX register check: ${apk.path}")
            val btDir = File(android.sdkDirectory, "build-tools/${android.buildToolsVersion}")
            val exeName = if (System.getProperty("os.name").lowercase().contains("win")) "dexdump.exe" else "dexdump"
            val dexdump = File(btDir, exeName)
            if (!dexdump.isFile) throw GradleException("dexdump not found: ${dexdump.path}")

            val tempDir = File(temporaryDir, "dex").apply {
                if (exists()) deleteRecursively()
                mkdirs()
            }
            val violations = mutableListOf<String>()
            var highestRegs = 0
            var highestTarget = ""
            val anyClassRe = Regex("""Class descriptor\s+:\s+'L([^;]+);'""")
            val nameRe = Regex("""name\s+:\s+'([^']+)'""")
            val regsRe = Regex("""registers\s+:\s+(\d+)""")

            ZipFile(apk).use { zip ->
                val entries = zip.entries()
                while (entries.hasMoreElements()) {
                    val entry = entries.nextElement()
                    if (!entry.name.matches(Regex("""classes\d*\.dex"""))) continue
                    val dexFile = File(tempDir, entry.name)
                    zip.getInputStream(entry).use { input -> dexFile.outputStream().use { input.copyTo(it) } }
                    val proc = ProcessBuilder(dexdump.absolutePath, "-d", dexFile.absolutePath)
                        .redirectErrorStream(true)
                        .start()
                    var curClass = ""
                    var curMethod = ""
                    proc.inputStream.bufferedReader().useLines { lines ->
                        for (line in lines) {
                            val cm = anyClassRe.find(line)
                            if (cm != null) {
                                val desc = cm.groupValues[1]
                                curClass = if (!onlyAppPackage || desc.startsWith("com/app/nianji/")) desc else ""
                                continue
                            }
                            if (curClass.isEmpty()) continue
                            val nm = nameRe.find(line)
                            if (nm != null) {
                                curMethod = nm.groupValues[1]
                                continue
                            }
                            val rm = regsRe.find(line)
                            if (rm != null) {
                                val regs = rm.groupValues[1].toInt()
                                if (regs > highestRegs) {
                                    highestRegs = regs
                                    highestTarget = "$curClass.$curMethod"
                                }
                                if (regs > maxAllowedRegs) {
                                    violations += "$curClass.$curMethod -> $regs regs (limit $maxAllowedRegs)"
                                }
                            }
                        }
                    }
                    val exit = proc.waitFor()
                    if (exit != 0) throw GradleException("dexdump exited with $exit on ${entry.name}")
                }
            }
            tempDir.deleteRecursively()
            logger.lifecycle("[$taskName] max DEX registers = $highestRegs ($highestTarget), limit = $maxAllowedRegs")
            if (violations.isNotEmpty()) {
                throw GradleException(
                    "DEX register limit exceeded (Android ART rejects >=256 regs):\n" +
                        violations.joinToString("\n"),
                )
            }
        }
    }
}

registerDexRegisterGuard(
    taskName = "verifyDebugDexRegisters",
    assembleTask = "assembleDebug",
    apkPath = "outputs/apk/debug/app-debug.apk",
    onlyAppPackage = true,
)
registerDexRegisterGuard(
    taskName = "verifyStagingDexRegisters",
    assembleTask = "assembleStaging",
    apkPath = "outputs/apk/staging/app-staging.apk",
    onlyAppPackage = false,
)
