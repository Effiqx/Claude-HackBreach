import React, { useRef, useState } from "react";
import { ShieldCheck, ShieldAlert, ChevronDown, Mail, KeyRound, Globe } from "lucide-react";
import { Button, Input } from "./ui";
import { StepTitle } from "./StepTitle";
import { checkWebsite, type SiteResult, type SiteBreach } from "../lib/checkWebsite";
import type { Breach } from "../lib/checkEmail";
import styles from "./WebsiteStep.module.css";

type Props = {
  /** Breaches from step 1, or null if no email has been scanned. */
  emailBreaches: Breach[] | null;
  email?: string;
  /** Times the password from step 2 appears in leak lists; null if step 2 hasn't been done. */
  passwordCount: number | null;
  onChecked: () => void;
};

const fmt = new Intl.NumberFormat();
const has = (b: SiteBreach, re: RegExp) => b.dataClasses.some((d) => re.test(d));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function inEmailScan(b: SiteBreach, list: Breach[]) {
  return list.some(
    (e) =>
      norm(e.name) === norm(b.name) ||
      (!!e.domain && e.domain.toLowerCase() === b.domain.toLowerCase() && (!e.year || !b.date || e.year === b.date.slice(0, 4))),
  );
}

type Level = "high" | "medium" | "low" | "info";

function verdict(domain: string, emailChecked: boolean, yoursCount: number, yoursWithPw: number, pw: number | null) {
  const pwChecked = pw !== null;
  const pwLeaked = pwChecked && pw > 0;
  const v = (level: Level, text: string) => ({ level, text });
  if (!emailChecked && !pwChecked) return v("info", `Do steps 1 and 2 to see whether your own email and password are at risk on ${domain}.`);
  if (yoursWithPw > 0 && pwLeaked) {
    return v(
      "high",
      `Your email was in a ${domain} breach that included passwords, and the password you checked is in leak lists. If you used that password on ${domain}, treat it as stolen: change it there now, and everywhere else you used it.`,
    );
  }
  if (yoursWithPw > 0 && !pwChecked) {
    return v("high", `Your email was in a ${domain} breach that included passwords. Change your ${domain} password, and do step 2 to check the password you used there.`);
  }
  if (yoursWithPw > 0) {
    return v(
      "medium",
      `Your email was in a ${domain} breach that included passwords. The password you checked isn't in public leak lists, but if it's the one you used on ${domain} at the time of the breach, change it anyway.`,
    );
  }
  if (pwLeaked) {
    return v(
      "high",
      `${yoursCount > 0 ? `Your email was in a ${domain} breach (without passwords), and the` : "The"} password you checked is in leak lists. If you use it on ${domain}, change it there and anywhere else you use it.`,
    );
  }
  if (yoursCount > 0) {
    return v(
      "medium",
      `Your email was in a ${domain} breach, but no passwords were included${pwChecked ? " and your password isn't in leak lists" : ""}. Expect scam emails that mention ${domain}.`,
    );
  }
  if (emailChecked && pwChecked) return v("low", `No sign that your email or the password you checked leaked from ${domain}.`);
  return v(
    "info",
    emailChecked
      ? `Your email isn't in ${domain}'s known breaches. Do step 2 to check your password too.`
      : `The password you checked isn't in leak lists. Do step 1 to check whether your email was in ${domain}'s breaches.`,
  );
}

export function WebsiteStep({ emailBreaches, email, passwordCount, onChecked }: Props) {
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SiteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = ref.current?.value ?? site;
    if (!value.trim() || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    ref.current?.blur();
    try {
      setResult(await checkWebsite(value));
      onChecked();
    } catch (err: any) {
      setError(err?.message ?? "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const list = result?.breaches ?? [];
  const withEmails = list.filter((b) => has(b, /email/i));
  const withPasswords = list.filter((b) => has(b, /password/i));
  const together = list.filter((b) => has(b, /email/i) && has(b, /password/i));
  const yours = emailBreaches ? list.filter((b) => inEmailScan(b, emailBreaches)) : [];
  const yoursWithPw = yours.filter((b) => has(b, /password/i));
  const v = result ? verdict(result.domain, emailBreaches != null, yours.length, yoursWithPw.length, passwordCount) : null;

  return (
    <section id="step-3" className={styles.wrap}>
      <StepTitle n={3} title="Check a website" done={!!result} />
      <p className={styles.lede}>
        Enter a site you have an account with. We'll check its breaches against your email from step 1 and your password
        from step 2.
      </p>
      <form className={styles.form} onSubmit={onSubmit} action="#" noValidate>
        <Input
          ref={ref}
          type="text"
          inputMode="url"
          value={site}
          onChange={(e) => setSite(e.target.value)}
          placeholder="e.g. canva.com"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Website address"
          className={styles.input}
        />
        <Button type="submit" size="lg" variant="outline" disabled={busy}>
          {busy ? "Checking…" : "Check website"}
        </Button>
      </form>

      {error && <div className={styles.error}>{error}</div>}

      {result && (
        <div className={styles.combined}>
          <h3 className={styles.combinedTitle}>Your results for {result.domain}</h3>
          <ul className={styles.checks}>
            <li>
              <Mail size={18} />
              <span>
                <b>Email (step 1):</b>{" "}
                {emailBreaches == null
                  ? "Not checked yet."
                  : yours.length > 0
                    ? `${email} was in ${yours.length} of this site's breaches${yoursWithPw.length ? `, ${yoursWithPw.length} with passwords` : ""}.`
                    : `${email} isn't in this site's known breaches.`}
              </span>
            </li>
            <li>
              <KeyRound size={18} />
              <span>
                <b>Password (step 2):</b>{" "}
                {passwordCount == null
                  ? "Not checked yet."
                  : passwordCount > 0
                    ? `Found in leak lists ${fmt.format(passwordCount)} times.`
                    : "Not found in leak lists."}
              </span>
            </li>
            <li>
              <Globe size={18} />
              <span>
                <b>Website:</b>{" "}
                {list.length === 0
                  ? "No known breaches."
                  : `${list.length} known ${list.length === 1 ? "breach" : "breaches"}, ${together.length} leaking emails and passwords together.`}
              </span>
            </li>
          </ul>
          {v && (
            <div className={`${styles.verdict} ${styles[v.level]}`}>
              {v.level === "low" ? <ShieldCheck size={24} /> : <ShieldAlert size={24} />}
              <p>{v.text}</p>
            </div>
          )}
          <p className={styles.small}>
            Leak lists don't record which site a password came from, so this can't prove your password leaked from{" "}
            {result.domain}; it shows the risk if you used it there.
          </p>
        </div>
      )}

      {result && list.length === 0 && (
        <p className={styles.prompt}>
          Neither database lists a breach for this exact address. Check you've typed the site's main address (for example
          "canva.com", not a login page on another domain).
        </p>
      )}

      {result && list.length > 0 && (
        <>
          <h3 className={styles.listTitle}>
            {result.domain}'s breaches: emails leaked in {withEmails.length}, passwords in {withPasswords.length}
          </h3>
          <div className={styles.list}>
            {list.map((b, i) => {
              const mine = emailBreaches ? inEmailScan(b, emailBreaches) : false;
              return (
                <details key={`${b.name}-${i}`} className={styles.row}>
                  <summary className={styles.rowHead}>
                    <span className={styles.rowName}>
                      {b.name}
                      {mine && <span className={styles.mine}>Your email</span>}
                      <span className={styles.rowSub}>{b.records > 0 ? `${fmt.format(b.records)} accounts` : ""}</span>
                    </span>
                    <span className={styles.rowYear}>{b.date.slice(0, 4)}</span>
                    <ChevronDown size={16} className={styles.chev} />
                  </summary>
                  <div className={styles.rowBody}>
                    {b.description && <p>{b.description}</p>}
                    <div className={styles.chips}>
                      {b.dataClasses.map((d) => (
                        <span key={d} className={`${styles.chip} ${/password|email/i.test(d) ? styles.chipHot : ""}`}>
                          {d}
                        </span>
                      ))}
                    </div>
                    <div className={styles.meta}>
                      <span>{b.verified ? "Verified" : "Unverified"}</span>
                      <span>Source: {b.sources.join(" + ")}</span>
                      {b.link && (
                        <a href={b.link} target="_blank" rel="noreferrer">
                          More details
                        </a>
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
          {result.failedSources.length > 0 && (
            <p className={styles.small}>{result.failedSources.join(", ")} didn't respond, so this list may be incomplete.</p>
          )}
        </>
      )}
    </section>
  );
}
