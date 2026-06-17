# iOS Native Clerk Bridge (reference / backup)

These files live in the **gitignored** `ios/` native project on the build Mac
(`~/Desktop/queu-spike-capacitor`) and are NOT otherwise tracked. Backed up here
2026-06-17 so the spike's native-auth bridge work isn't single-copy on the Mac.

Source locations on the Mac:
- `ClerkBridgeImpl.swift` -> `ios/App/App/ClerkBridgeImpl.swift`
- `AppDelegate.swift`     -> `ios/App/App/AppDelegate.swift`
- `Podfile`              -> `ios/App/Podfile`

Notes:
- Bridge implements: signIn(password), signUp(password), getToken (session.getToken().jwt),
  getUser, isSignedIn, signOut. Email-code methods are STUBS (not used in spike).
- AppDelegate configures Clerk with the DEV publishable key (pleased-gazelle-83.clerk.accounts.dev)
  and wires the bridge via `ClerkNativePlugin.setClerkBridge`.
- Plugin: @trainon-inc/capacitor-clerk-native@1.24.0 (CocoaPods; podspec-only). Also needs
  clerk-ios SPM (Clerk 0.69.0) added to the App target in Xcode.
- The web/JS side does NOT yet call this bridge (dormant) — that's the next integration.
