import { summarizeBreaches, type EmailResult } from "../../shared/summarizeBreaches.js";

export type { EmailResult, Breach } from "../../shared/summarizeBreaches.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function fetchWithTimeout(url: string, init: RequestInit, ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

class FinalError extends Error {}

/** Ask XposedOrNot straight from the browser (it allows this). */
async function direct(email: string, note: { s: string }): Promise<EmailResult> {
  const res = await fetchWithTimeout(
    `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`,
    { method: "GET", credentials: "omit", referrerPolicy: "no-referrer" },
    15000,
  );
  note.s = `direct:${res.status}`;
  if (res.status === 404) return { ...summarizeBreaches(email, null), source: "direct" };
  if (res.status === 429) throw new FinalError("Too many checks in a short time. Wait a few seconds and try again.");
  if (!res.ok) throw new Error(`direct ${res.status}`);
  let data: unknown;
  try {
    data = JSON.parse(await res.text());
  } catch {
    note.s += ":notjson";
    throw new Error("direct not json");
  }
  const out = summarizeBreaches(email, data);
  note.s += `:${out.breaches.length}`;
  return { ...out, source: "direct" };
}

/** Backup: this site's own server, which also cross-checks with a second lookup. */
async function viaServer(email: string, diag: string): Promise<EmailResult> {
  const res = await fetchWithTimeout(
    "/api/breach/check",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, diag: diag.slice(0, 300) }),
    },
    25000,
  );
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new Error(body?.error ?? `The scan failed (error ${res.status}). Please try again.`);
  if (!body || !Array.isArray(body.breaches)) throw new Error("Got an unexpected answer from the scanner. Please try again.");
  return body as EmailResult;
}

export async function checkEmail(rawEmail: string): Promise<EmailResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error("Enter a valid email address, like you@example.com.");
  const note = { s: "direct:none" };
  let first: EmailResult | null = null;
  try {
    first = await direct(email, note);
    // Only trust a direct answer outright when it found breaches; an empty answer is double-checked.
    if (first.breaches.length > 0) return first;
  } catch (e: any) {
    if (e instanceof FinalError) throw e;
    note.s += `:err:${e?.name ?? ""}`;
  }
  try {
    const second = await viaServer(email, note.s);
    return first && first.breaches.length >= second.breaches.length ? first : second;
  } catch (e: any) {
    if (first) return first;
    if (e?.name === "AbortError") throw new Error("The scan took too long and was stopped. Check your connection and try again.");
    if (e instanceof TypeError) {
      throw new Error("Couldn't reach the breach database. Check your internet connection, or turn off any VPN or content blocker, and try again.");
    }
    throw e;
  }
}
