# Mobile distribution

The web deployment provides the installable iPhone experience and the Android Trusted Web Activity (TWA) content. Authentication and records remain on the existing server. The manifest includes a generic ministry icon. Replace the PNGs in `public/mobile` if you want different branding.

## iPhone

Open the deployed site in Safari, tap Share, then Add to Home Screen. No Apple developer membership is needed. The installed app requires an internet connection for ministry data.

## Android

1. Deploy the web changes first and confirm `/manifest.webmanifest` is publicly accessible.
2. Install Node.js, a JDK and Android SDK. Bubblewrap can offer to install its supported SDK tools during setup.
3. In PowerShell run the following from a separate folder for the Android project.

   ```powershell
   npx.cmd @bubblewrap/cli init --manifest=https://ministry-tracking-app.vercel.app/manifest.webmanifest --directory=android-app
   ```

4. Use package ID `app.ministrytracker.mobile` when prompted. Save the signing keystore and passwords in a secure backup outside Git. Keep the generated project and its version configuration for future releases.
5. Build with `cd android-app` then `npx.cmd @bubblewrap/cli build`. The output includes a signed APK for testing and an AAB for Google Play.
6. In Vercel, set `ANDROID_SIGNING_FINGERPRINTS` to the SHA-256 certificate fingerprint for the APK. For Play distribution add the **app signing** certificate fingerprint from Play Console as a comma-separated value. Redeploy after changing environment variables.
7. Check `https://ministry-tracking-app.vercel.app/.well-known/assetlinks.json` returns the matching package and fingerprints. If verification fails, Android may show browser controls.
8. Create a Play Console app, complete its required testing, privacy and store listing steps, and upload the AAB. Store approval is subject to Google's review.

Never commit keystores, passwords or Supabase secrets. Android TWA uses the installed browser to render the live site and requires connectivity. Android device location and camera permissions need testing on real devices.
