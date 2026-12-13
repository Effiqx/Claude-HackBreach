export type SiteBreach = {
  name: string;
  domain: string;
  date: string; // YYYY-MM-DD or YYYY
  records: number;
  dataClasses: string[];
  description: string;
  verified: boolean;
  passwordRisk: string;
  sources: string[];
  link: string;
};

export type SiteResult = { domain: string; breaches: SiteBreach[]; failedSources: string[] };

/** Turns "https://www.Example.com/login?x=1" into "example.com". Returns null if it doesn't look like a website. */
export function normalizeDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^www\d?\./, "");
  s = s.split(/[/?#:]/)[0];
  if (s.includes("@")) s = s.split("@").pop() ?? "";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) || s.length > 253) return null;
  return s;
}

function htmlToText(html: string): string {
  try {
    return (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").trim();
  } catch {
    return html.replace(/<[^>]*>/g, "").trim();
  }
}

async function getJson(url: string, ms = 15000): Promise<any> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const res = await fetch(url, { signal: c.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

const key = (name: string, date: string) => `${name.toLowerCase().replace(/[^a-z0-9]/g, "")}|${date.slice(0, 4)}`;

/** Name without punctuation or digits, e.g. "LinkedIn Scraped Data (2021)" -> "linkedinscrapeddata". */
const stem = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
function commonPrefix(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}
/** Same leak listed under different names by the two databases: same year and names that start the same way. */
function findSame(map: Map<string, SiteBreach>, name: string, date: string): SiteBreach | undefined {
  const exact = map.get(key(name, date));
  if (exact) return exact;
  const s = stem(name);
  const y = date.slice(0, 4);
  for (const b of map.values()) {
    if (b.date.slice(0, 4) !== y || b.sources.includes("XposedOrNot")) continue;
    const t = stem(b.name);
    if (s === t || commonPrefix(s, t) >= Math.min(8, s.length, t.length)) return b;
  }
  return undefined;
}

export async function checkWebsite(rawInput: string): Promise<SiteResult> {
  const domain = normalizeDomain(rawInput);
  if (!domain) throw new Error("Enter a website address, like example.com.");

  const [hibp, xon] = await Promise.allSettled([
    getJson(`https://haveibeenpwned.com/api/v3/breaches?domain=${encodeURIComponent(domain)}`),
    getJson(`https://api.xposedornot.com/v1/breaches?domain=${encodeURIComponent(domain)}`),
  ]);

  const failedSources: string[] = [];
  const merged = new Map<string, SiteBreach>();

  if (hibp.status === "fulfilled" && Array.isArray(hibp.value)) {
    for (const b of hibp.value) {
      if (b?.IsFabricated) continue;
      const date = String(b?.BreachDate ?? "");
      merged.set(key(String(b?.Name ?? ""), date), {
        name: String(b?.Title ?? b?.Name ?? "Unknown"),
        domain: String(b?.Domain ?? domain),
        date,
        records: Number(b?.PwnCount ?? 0),
        dataClasses: Array.isArray(b?.DataClasses) ? b.DataClasses.map(String) : [],
        description: htmlToText(String(b?.Description ?? "")),
        verified: Boolean(b?.IsVerified),
        passwordRisk: "unknown",
        sources: ["Have I Been Pwned"],
        link: `https://haveibeenpwned.com/Breach/${encodeURIComponent(String(b?.Name ?? ""))}`,
      });
    }
  } else failedSources.push("Have I Been Pwned");

  if (xon.status === "fulfilled") {
    const list: any[] = Array.isArray(xon.value?.exposedBreaches) ? xon.value.exposedBreaches : [];
    for (const b of list) {
      const date = String(b?.breachedDate ?? "").slice(0, 10);
      const data: string[] = Array.isArray(b?.exposedData) ? b.exposedData.map(String) : [];
      const existing = findSame(merged, String(b?.breachID ?? ""), date);
      if (existing) {
        existing.sources.push("XposedOrNot");
        existing.dataClasses = [...new Set([...existing.dataClasses, ...data])];
        existing.passwordRisk = String(b?.passwordRisk ?? existing.passwordRisk);
        if (!existing.description) existing.description = String(b?.exposureDescription ?? "").trim();
      } else {
        merged.set(key(String(b?.breachID ?? ""), date), {
          name: String(b?.breachID ?? "Unknown"),
          domain: String(b?.domain ?? domain),
          date: date.slice(0, 4),
          records: Number(b?.exposedRecords ?? 0),
          dataClasses: data,
          description: String(b?.exposureDescription ?? "").trim(),
          verified: Boolean(b?.verified),
          passwordRisk: String(b?.passwordRisk ?? "unknown"),
          sources: ["XposedOrNot"],
          link: /^https:\/\//.test(String(b?.referenceURL ?? "")) ? String(b.referenceURL) : "",
        });
      }
    }
  } else failedSources.push("XposedOrNot");

  if (failedSources.length === 2) throw new Error("Couldn't reach either breach database. Check your connection and try again.");

  const breaches = [...merged.values()].sort((a, b) => b.date.localeCompare(a.date));
  return { domain, breaches, failedSources };
}
