/**
 * Where Raayo can be used. The Android link always serves the APK from the newest
 * GitHub release of this repository: pushing an `android-v*` tag publishes a new
 * one (see .github/workflows/android-release.yml on the Android app's branch).
 */
export const ANDROID_APK_URL =
  "https://github.com/amateuristrying/Raayo/releases/latest/download/raayo-android.apk";

/** Shown next to the Android download. Update when a release changes it noticeably. */
export const ANDROID_APK_META = "Android 8.0+ · APK · 3 MB";

/** Flip to true, and set IOS_URL, once the App Store listing is live. */
export const IOS_LIVE = false;
export const IOS_URL = "";

export const WEB_APP_PATH = "/dashboard";
