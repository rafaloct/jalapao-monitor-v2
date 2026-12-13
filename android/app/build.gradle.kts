plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "br.gov.to.jalapao.jalapao_monitor"
    compileSdk = flutter.compileSdkVersion
    // integration_test exige NDK 28; o NDK 28 é retrocompatível com os demais plugins.
    ndkVersion = "28.2.13676358"

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "br.gov.to.jalapao.jalapao_monitor"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        // J-6: instrumentation runner para `gradlew assembleAndroidTest` —
        // exigido para rodar integration_test no AWS Device Farm (INSTRUMENTATION).
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // #39: flavors isolam staging de produção — APK staging instala como
    // pacote separado (.staging) com Hive/secure-storage próprios, evitando
    // contaminação de estado entre ambientes no mesmo tablet.
    // Com flavors obrigatórios, `flutter run`/`flutter build` exigem sempre
    // `--flavor staging|production` (ver docs/operations/ENVIRONMENTS.md §3).
    flavorDimensions += "env"
    productFlavors {
        create("staging") {
            dimension = "env"
            applicationIdSuffix = ".staging"
        }
        create("production") {
            dimension = "env"
        }
        // E2E da cadeia (docs/operations/E2E_CHAIN.md): pacote .e2e próprio —
        // Hive, secure storage e outbox separados do app de campo instalado no
        // mesmo tablet. Fala só com o PocketBase local via `adb reverse`.
        // Não altera os flavors staging/production.
        create("e2e") {
            dimension = "env"
            applicationIdSuffix = ".e2e"
            versionNameSuffix = "-e2e"
        }
    }

    buildTypes {
        release {
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

flutter {
    source = "../.."
}

// J-6: nenhuma dependência androidTest explícita — androidx.test runner/rules/
// junit chegam transitivamente via api() do plugin
// dev.flutter.plugins.integration_test. Declarar versões explícitas quebra a
// resolução consistente do Gradle (constraint strictly do classpath do app).
