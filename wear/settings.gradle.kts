// LinkDash für Wear OS – eigenständiges Gradle-Projekt (gebaut von GitHub Actions)
// Google-Spiegel von Maven Central zuerst: Maven Central drosselt GitHub-Runner gelegentlich (HTTP 429).
// (pluginManagement muss als erster Block in dieser Datei stehen.)
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}
val centralMirror = "https://maven-central.storage-download.googleapis.com/maven2/"

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven(centralMirror)
        mavenCentral()
    }
}
rootProject.name = "LinkDashWear"
include(":app")
