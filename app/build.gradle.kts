plugins {
    id("com.android.application")
}

android {
    namespace = "com.example.everworld"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.example.everworld"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    androidResources {
        noCompress += listOf("glb", "png", "jpg", "json")
    }
}

val syncDistAssets = tasks.register<Sync>("syncDistAssets") {
    val distDir = rootProject.file("dist")
    onlyIf { distDir.exists() && file("${distDir}/index.html").exists() }
    from(distDir)
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

tasks.named("preBuild").configure {
    dependsOn(syncDistAssets)
}
