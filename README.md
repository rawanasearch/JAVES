# Packaging JARVIS as an app (Android / iOS / Windows / macOS / Linux)

First deploy to Vercel (see main README). The native apps below are thin shells that open your deployed https site,
so every update you deploy reaches every device automatically, and Supabase login keeps chats in sync.

## Any phone or tablet (no store): PWA
Open the https URL → Android Chrome "Install app" / iPhone Safari "Share → Add to Home Screen".

## Android + iOS (Capacitor)
    npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/android @capacitor/ios
    cp packaging/capacitor.config.json ./capacitor.config.json   # edit server.url to your domain
    npx cap add android && npx cap sync && npx cap open android  # build APK/AAB in Android Studio
    npx cap add ios && npx cap open ios                          # needs a Mac + Xcode
Play Store needs a developer account (one-time US$25); App Store US$99/year.

## Windows / macOS / Linux (Tauri)
    npm create tauri-app@latest   # choose "existing frontend", then set app.windows[0].url to your https domain
    npm run tauri build           # needs Rust; produces .msi / .dmg / .AppImage
(Electron works too; Tauri gives much smaller installers.)

## Notes
- The computer-control agent (`npm run agent`) still runs on the PC itself and listens only on 127.0.0.1;
  phones cannot use it, only browser/phone actions.
- Mic/camera permissions: allow them in the Android/iOS app settings on first use.
