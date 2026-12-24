# ArtDesk ID & Cloud Sync Setup Guide

ArtDesk Tahap 3 is wired to **Firebase Authentication** and **Cloud Firestore** (`firebase-applet-config.json` and `firestore.rules`).

## Firebase Console Steps (Enable Additional Sign-In Providers)

By default, **Google Sign-In** is enabled automatically during provisioning. To activate **Email/Password** and **Microsoft OAuth** for ArtDesk ID:

1. Open [Firebase Console](https://console.firebase.google.com/) and select your project (`project-49199ba9-e307-433d-903`).
2. Navigate to **Authentication → Sign-in method**.
3. **Email/Password (ArtDesk ID Registration & Reset)**:
   - Click **Email/Password**, toggle **Enable**, and click **Save**.
   - Email Verification and Forgot Password links automatically use Firebase Auth templates.
4. **Microsoft OAuth**:
   - Click **Add new provider → Microsoft**.
   - Register an app in [Microsoft Entra ID / Azure Portal](https://portal.azure.com/) under **App registrations**.
   - Copy the **Application (client) ID** and **Client secret** into Firebase Console's Microsoft provider settings (never place client secrets inside client code or the Android APK).
   - Add Firebase's provided OAuth redirect URI (`https://project-49199ba9-e307-433d-903.firebaseapp.com/__/auth/handler`) in Azure Portal.
   - Click **Save**.
5. **Authorized Domains**:
   - Under **Authentication → Settings → Authorized domains**, ensure your preview/production domain is listed.

## Firestore Rules & Review
- Hardened owner-only security rules are deployed via `firestore.rules` (enforcing `request.auth.uid == userId`, `email_verified == true` for sync/profile mutations, strict key allowlists, bounded array sizes, and server timestamps).
- Always review and test rules in your Firebase project before broad public distribution.

## Android APK Packaging
- To wrap this project into an Android APK, use Capacitor or an Android WebView shell exposing `window.ArtDeskBridge` (see Tahap 1/2 adapter in `src/lib/androidBridge.ts`).
- Do **not** embed private API secrets or service account JSON files in the APK.
