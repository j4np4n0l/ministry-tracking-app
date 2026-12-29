export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: {
    "Cache-Control": "no-store",
    "Clear-Site-Data": '"cache"',
  } });
}
