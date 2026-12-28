// Supabase limits each response. Fetch every page before calculating summaries or map pins.
export async function collectPages<T>(query: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>) {
  const data: T[] = [];
  const first = await query(0, 499);
  if (first.error) throw new Error(first.error.message);
  data.push(...(first.data ?? []));
  if (data.length < 500) return { data, error: null };
  for (let from = 500; ; from += 2000) {
    // Keep requests bounded while reducing round trips for larger directories.
    const results = await Promise.all(Array.from({ length: 4 }, (_, i) =>
      query(from + i * 500, from + i * 500 + 499)));
    for (const result of results) {
      if (result.error) throw new Error(result.error.message);
      data.push(...(result.data ?? []));
      if ((result.data?.length ?? 0) < 500) return { data, error: null };
    }
  }
}
