// Keep sign-in cookies across browser and app restarts. Supabase refreshes
// sessions while valid; explicit sign-out still removes the cookies.
export const sessionCookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  maxAge: 400 * 24 * 60 * 60,
};
