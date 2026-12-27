import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Google's libraries for the relay aren't all free software: docs/notifications-android.md, "Licences".
// So they are left out, and the relay is never offered, unless a build asks for them with -PslimEmailGoogle=true.
val withGoogle = providers.gradleProperty("slimEmailGoogle").orNull == "true"

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "email.slim.notifications"
    compileSdk = 37

    defaultConfig {
        minSdk = 26
        consumerProguardFiles("consumer-rules.pro")
    }

    sourceSets.getByName("main").java.srcDir(if (withGoogle) "src/google/java" else "src/nogoogle/java")

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.6.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
    if (withGoogle) {
        implementation("com.google.firebase:firebase-messaging:26.0.3")
        implementation("com.google.firebase:firebase-common:23.0.0")
        implementation("com.google.firebase:firebase-installations:20.0.0")
        implementation("com.google.android.gms:play-services-basement:18.9.0")
        implementation("com.google.android.gms:play-services-tasks:18.4.1")
    }
    implementation(project(":tauri-android"))
}
