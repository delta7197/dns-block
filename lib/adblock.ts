const HOSTS_LINE = /^(?:\d{1,3}\.){3}\d{1,3}\s+(\S+)$/;
const BARE_DOMAIN = /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/i;

export interface MergeResult {
  lines: string[];
  total: number;
  duplicates: number;
}

export function normalizeRuleLine(line: string): string | null {
  const value = line.trim();
  if (!value) return null;
  if (value.startsWith('!') || value.startsWith('#')) return null;

  const hosts = value.match(HOSTS_LINE);
  if (hosts) return `||${hosts[1]}^`;

  if (BARE_DOMAIN.test(value)) return `||${value}^`;

  return value;
}

export function mergeRuleLists(texts: string[]): MergeResult {
  const lines: string[] = [];
  const seen = new Set<string>();
  let total = 0;

  for (const text of texts) {
    for (const raw of text.split('\n')) {
      const line = normalizeRuleLine(raw);
      if (line === null) continue;

      total++;
      if (seen.has(line)) continue;

      seen.add(line);
      lines.push(line);
    }
  }

  return { lines, total, duplicates: total - lines.length };
}

export function assertNoFetchErrors(
  errors: { url: string; error: string }[],
): void {
  if (errors.length === 0) return;

  const detail = errors.map((e) => `${e.url}: ${e.error}`).join('\n');
  throw new Error(`${errors.length} nguồn list tải thất bại:\n${detail}`);
}

export function assertSourceBodies(
  items: { url: string; data?: string }[],
): void {
  for (const { url, data } of items) {
    const body = (data ?? '').trim();
    if (!body) throw new Error(`${url}: body rỗng`);
    if (body.startsWith('<')) {
      throw new Error(`${url}: body HTML thay vì danh sách rule`);
    }
  }
}
