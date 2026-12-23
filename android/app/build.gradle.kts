plugins { id("com.android.application") }

// La app muestra los mismos archivos que la versión web
val copiarWeb = tasks.register<Copy>("copiarWeb") {
    from(rootDir.parentFile) { include("index.html", "app/**", "lib/**", "fuentes/**", "licencias/**") }
    into(layout.buildDirectory.dir("web/www"))
}

android {
    namespace = "com.nataliagonza.retoque3d"
    compileSdk = 34

    defaultConfig {
        // No cambiar nunca: Android reconoce la app por este nombre y por la firma
        applicationId = "com.nataliagonza.retoque3d"
        minSdk = 29
        targetSdk = 34
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0.$versionCode"
    }

    val llave = System.getenv("LLAVE_ARCHIVO")
    if (llave != null) {
        signingConfigs.create("propia") {
            storeFile = file(llave)
            storePassword = System.getenv("LLAVE_CLAVE")
            keyAlias = "retoque3d"
            keyPassword = System.getenv("LLAVE_CLAVE")
        }
    }
    buildTypes { release { isMinifyEnabled = false; signingConfig = signingConfigs.findByName("propia") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("web"))
    lint { checkReleaseBuilds = false }
}

tasks.named("preBuild") { dependsOn(copiarWeb) }
