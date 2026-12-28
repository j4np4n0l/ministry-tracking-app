import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { sessionCookieOptions } from "./session-options";

export const createClient = cache(async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: sessionCookieOptions,
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Cookie updates may be unavailable in Server Components.
          }
        },
      },
    }
  );
});

// React's request cache shares the verified session within one server render.
export const getCurrentUser = cache(async () => {
  const client = await createClient();
  return client.auth.getUser();
});

export const getViewerPreferences = cache(async (userId: string) => {
  const client = await createClient();
  return client.from("profiles")
    .select("photo_path,accent_color,theme_preference,font_preference,light_accent_color,dark_accent_color")
    .eq("id", userId).maybeSingle();
});
