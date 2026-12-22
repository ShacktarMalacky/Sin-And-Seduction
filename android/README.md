# Eclipse Nocturna for Android (test build)

This standalone Android project wraps the existing original single-player web campaign in a native Android WebView shell. It does not include Europa Universalis IV assets or code.

## Build a debug APK

From the repository root, with JDK 17, Android SDK 35, and Gradle 8.9 installed:

```sh
gradle --no-daemon -p android assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. The GitHub Actions workflow builds the same APK and uploads it as an artifact for each relevant push or pull request.

## Notes

- The campaign UI is bundled from `app/src/main/resources/static`; its save remains in the WebView's local browser storage on that Android installation.
- Internet access is needed for the game's Three.js CDN dependency.
- This is an unsigned debug APK for testing, not a Play Store release. It has not been device-tested or signed for production.
