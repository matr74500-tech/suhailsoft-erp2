# Add project specific ProGuard rules here.
# Capacitor and AndroidX rules are merged via AAR consumer proguard files.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
