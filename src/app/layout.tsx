
import type { Metadata } from "next";
import { Geist, Geist_Mono, Lato, Playfair_Display, Dancing_Script } from "next/font/google";
import { getCurrentUser, getViewerPreferences } from "@/lib/supabase/server";
import { isFontChoice } from "@/lib/font-options";
import { LocationSharingProvider } from "@/components/location-sharing-provider";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});
const lato = Lato({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-lato", preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair", preload: false });
const dancingScript = Dancing_Script({ subsets: ["latin"], variable: "--font-dancing-script", preload: false });

export const metadata: Metadata = {
  title: "JW Field Ministry",
  description: "JW Field Ministry for congregation field ministry coordination",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "JW Field Ministry", statusBarStyle: "default" },
  icons: { icon: "/api/congregation-icon", apple: "/api/congregation-icon?size=180" },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    data: { user },
  } = await getCurrentUser();

  let accentColor = "#2563EB";
  let themeMode = "system";
  let font = "geist";
  let lightColor: string | null = null;
  let darkColor: string | null = null;

  if (user) {
    const { data: profile } = await getViewerPreferences(user.id);

    if (profile) {
      accentColor = profile.accent_color || accentColor;
      themeMode = profile.theme_preference || themeMode;
    }
    const preferences = profile;
    if (isFontChoice(preferences?.font_preference)) font = preferences.font_preference;
    lightColor = preferences?.light_accent_color ?? null;
    darkColor = preferences?.dark_accent_color ?? null;
  }

  const initialTheme = JSON.stringify({
    color: accentColor,
    mode: themeMode,
    lightColor: lightColor || accentColor,
    darkColor: darkColor || "#7C3AED",
  });

  const themeScript = `
    (() => {
      const preferences = ${initialTheme};

      const dark =
        preferences.mode === "dark" ||
        (preferences.mode === "system" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);

      document.documentElement.classList.toggle("dark", dark);

      document.documentElement.style.setProperty(
        "--accent-color",
        dark ? preferences.darkColor : preferences.lightColor
      );
    })();
  `;

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${lato.variable} ${playfair.variable} ${dancingScript.variable}`}
      data-font={font}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        <RegisterServiceWorker />
        <LocationSharingProvider>{children}</LocationSharingProvider>
      </body>
    </html>
  );
}
