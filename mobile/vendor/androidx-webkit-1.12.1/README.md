# Vendored: androidx.webkit WebViewAssetLoader (exact pin)

- Artifact: `androidx.webkit:webkit:1.12.1` (exact pin, no range)
- Source: https://dl.google.com/dl/android/maven2/androidx/webkit/webkit/1.12.1/webkit-1.12.1.aar
- AAR sha256 (matches Google's published .sha256):
  `18a0a51ad129e0c8563f031d46c8a7e61169f56ae84e562a0d75686941262111`
- License: Apache-2.0 (see LICENSE.txt, copied from the AAR)
- Audit: only the `WebViewAssetLoader` classes + `internal/AssetHelper`
  are vendored (12,763-byte jar subset of the 173,950-byte AAR); their
  only external references are `androidx.annotation` compile-time
  annotations (not needed at runtime). No telemetry, no network code,
  no new permissions. `AssetsPathHandler` serves APK assets read-only
  under https://appassets.androidplatform.net/assets/ .
- Subset jar sha256:
  `56422dcdd775aeca982da8a18491a9510ac1b2e83991f7832818da2f6776b285`
