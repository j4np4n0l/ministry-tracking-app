import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  if (["/api/notifications/cleanup", "/manifest.webmanifest", "/.well-known/assetlinks.json", "/sw.js", "/mobile-offline.html"].includes(request.nextUrl.pathname)) return NextResponse.next();
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/congregation-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
