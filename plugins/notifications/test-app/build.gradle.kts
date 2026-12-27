import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The plugin without Tauri: its unit tests, and a small app to try it on an
// emulator. Building it takes no Rust and no web page. See ../README.md.
buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath("com.android.tools.build:gradle:9.5.2")
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.2.10")
    }
}

apply(plugin = "com.android.application")
apply(plugin = "org.jetbrains.kotlin.android")

repositories {
    google()
    mavenCentral()
}

// As in ../android: -PslimEmailGoogle=true to compile the relay's part too.
val withGoogle = providers.gradleProperty("slimEmailGoogle").orNull == "true"

configure<com.android.build.gradle.AppExtension> {
    namespace = "email.slim.notifications"
    compileSdkVersion(37)
    defaultConfig {
        applicationId = "email.slim.notifications.test"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1"
    }
    sourceSets.getByName("main") {
        manifest.srcFile("src/main/AndroidManifest.xml")
        java.srcDirs("src/main/java", "../android/src/main/java", if (withGoogle) "../android/src/google/java" else "../android/src/nogoogle/java")
        java.filter.exclude("NotificationsPlugin.kt")
        res.srcDirs("../android/src/main/res")
    }
    sourceSets.getByName("test").java.srcDirs("../android/src/test/java")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}

configure<org.jetbrains.kotlin.gradle.dsl.KotlinAndroidProjectExtension> {
    compilerOptions.jvmTarget.set(JvmTarget.JVM_1_8)
}

tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach { exclude("**/NotificationsPlugin.kt") }

dependencies {
    "implementation"("androidx.core:core-ktx:1.15.0")
    "implementation"("com.squareup.okhttp3:okhttp:5.5.1")
    if (withGoogle) {
        "implementation"("com.google.firebase:firebase-messaging:26.0.3")
        "implementation"("com.google.firebase:firebase-common:23.0.0")
        "implementation"("com.google.firebase:firebase-installations:20.0.0")
        "implementation"("com.google.android.gms:play-services-basement:18.9.0")
        "implementation"("com.google.android.gms:play-services-tasks:18.4.1")
    }
    "testImplementation"("junit:junit:4.13.2")
    "testImplementation"("org.json:json:20250517")
    "testImplementation"("com.squareup.okhttp3:mockwebserver3:5.5.1")
    "testImplementation"("com.squareup.okhttp3:okhttp-tls:5.5.1")
}
