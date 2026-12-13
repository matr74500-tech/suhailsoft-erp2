// Supabase can cap a response below the requested range. Never cache a partial catalog.
export async function catalogPages<T>(
  load: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>,
  key: (row: T) => string,
) {
  const rows: T[] = [];
  const seen = new Set<string>();
  let total: number | null = null;
  for (;;) {
    const { data, error, count } = await load(rows.length, rows.length + 999);
    if (error || !data) throw error ?? new Error("تعذّر تحميل المخزون");
    if (total !== null && count !== null && total !== count)
      throw new Error("تغيّر المخزون أثناء التحميل");
    total = count ?? total;
    for (const row of data) {
      const id = key(row);
      if (!id || seen.has(id)) throw new Error("تكررت بيانات المخزون أثناء التحميل");
      seen.add(id);
      rows.push(row);
    }
    if (total === rows.length || (total === null && !data.length))
      return { data: rows, error: null };
    if (!data.length || (total !== null && rows.length > total))
      throw new Error("لم يكتمل تحميل المخزون");
  }
}
