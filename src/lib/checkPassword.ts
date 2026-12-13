/**
 * Checks a password against Have I Been Pwned's Pwned Passwords list using k-anonymity:
 * only the first 5 characters of its SHA-1 hash leave the browser. The password itself never does.
 * Returns how many times it appears in known leaks (0 = not found).
 */
export async function checkPassword(password: string): Promise<number> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
  } catch (e: any) {
    throw new Error(
      e?.name === "AbortError"
        ? "The password check took too long. Please try again."
        : "Couldn't reach the password database. Check your connection and try again.",
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`The password database returned an error (${res.status}). Please try again.`);

  for (const line of (await res.text()).split("\n")) {
    const [s, count] = line.trim().split(":");
    if (s === suffix) return Number(count) || 0;
  }
  return 0;
}
