import React, { useRef, useState } from "react";
import { Eye, EyeOff, ShieldCheck, ShieldAlert } from "lucide-react";
import { Button, Input } from "./ui";
import { StepTitle } from "./StepTitle";
import { checkPassword } from "../lib/checkPassword";
import type { Breach } from "../lib/checkEmail";
import styles from "./PasswordStep.module.css";

type Result = { count: number } | { error: string } | null;

const RISK: Record<string, { label: string; note: string; rank: number; hot: boolean }> = {
  plaintext: { label: "Stored as plain text", note: "Readable by anyone with the data", rank: 0, hot: true },
  easytocrack: { label: "Weakly protected", note: "Can usually be cracked quickly", rank: 1, hot: true },
  hardtocrack: { label: "Strongly protected", note: "Hard to crack, still change it", rank: 2, hot: false },
  unknown: { label: "Protection unknown", note: "Assume it may be readable", rank: 3, hot: false },
};

type Props = {
  /** Breaches from step 1, or null if no email has been scanned. */
  breaches: Breach[] | null;
  email?: string;
  /** Reports the leak count of the last checked password (null when cleared or failed). */
  onResult: (count: number | null) => void;
  onNext: () => void;
};

const fmt = new Intl.NumberFormat();

export function PasswordStep({ breaches, email, onResult, onNext }: Props) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [showAll, setShowAll] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = ref.current?.value ?? pw;
    if (!value || busy) return;
    setBusy(true);
    setResult(null);
    onResult(null);
    try {
      const count = await checkPassword(value);
      setResult({ count });
      onResult(count);
    } catch (err: any) {
      setResult({ error: err?.message ?? "Something went wrong. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  const pwBreaches = (breaches ?? [])
    .filter((b) => b.dataClasses.some((d) => /password/i.test(d)))
    .sort(
      (a, b) =>
        (RISK[a.passwordRisk]?.rank ?? 3) - (RISK[b.passwordRisk]?.rank ?? 3) || Number(b.year || 0) - Number(a.year || 0),
    );
  const riskCounts = Object.keys(RISK)
    .map((k) => ({ k, n: pwBreaches.filter((b) => (RISK[b.passwordRisk] ? b.passwordRisk : "unknown") === k).length }))
    .filter((x) => x.n > 0);
  const shown = showAll ? pwBreaches : pwBreaches.slice(0, 10);
  const checked = !!result && "count" in result;

  return (
    <section id="step-2" className={styles.wrap}>
      <StepTitle n={2} title="Check a password" done={checked} />
      <p className={styles.lede}>
        See whether a password has appeared in leaked password lists. Your password never leaves this device: only the
        first 5 characters of a scrambled (hashed) version are sent, which matches hundreds of other passwords.
      </p>
      <form className={styles.form} onSubmit={onSubmit} action="#" noValidate>
        <div className={styles.field}>
          <Input
            ref={ref}
            type={show ? "text" : "password"}
            value={pw}
            onChange={(e) => {
              setPw(e.target.value);
              if (result) {
                setResult(null);
                onResult(null);
              }
            }}
            placeholder="Enter a password"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Password to check"
            className={styles.input}
            data-1p-ignore
            data-lpignore="true"
          />
          <button
            type="button"
            className={styles.eye}
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        <Button type="submit" size="lg" variant="outline" disabled={busy}>
          {busy ? "Checking…" : "Check password"}
        </Button>
      </form>

      {result && "error" in result && <div className={styles.error}>{result.error}</div>}
      {result && "count" in result && result.count > 0 && (
        <div className={`${styles.result} ${styles.bad}`}>
          <ShieldAlert size={28} />
          <div>
            <strong>
              This password has been leaked {fmt.format(result.count)} {result.count === 1 ? "time" : "times"}.
            </strong>
            <p>
              Stop using it everywhere. Attackers try leaked passwords first, so change it on every account that uses it,
              and pick a unique one for each site (a password manager makes this easy).
            </p>
          </div>
        </div>
      )}
      {result && "count" in result && result.count === 0 && (
        <div className={`${styles.result} ${styles.good}`}>
          <ShieldCheck size={28} />
          <div>
            <strong>Not found in any known password leak.</strong>
            <p>
              Good sign, but it doesn't prove the password is strong. Keep it long, unique to one site, and turn on
              two-step sign-in where you can.
            </p>
          </div>
        </div>
      )}
      <p className={styles.small}>Checked against Have I Been Pwned's free Pwned Passwords list. Nothing you type here is saved.</p>

      <div className={styles.where}>
        <h3 className={styles.whereTitle}>Where your passwords were leaked</h3>
        <p className={styles.small}>
          Leaked password lists don't say which site a password came from; they're kept apart from emails on purpose.
          What we can show is which breaches of your email address included your password for that site, and how well
          each site protected it.
        </p>

        {breaches == null && <p className={styles.prompt}>Scan your email in step 1 to see which sites leaked a password linked to it.</p>}

        {breaches != null && pwBreaches.length === 0 && (
          <div className={`${styles.result} ${styles.good}`}>
            <ShieldCheck size={24} />
            <div>
              <strong>No breach of {email || "your email"} is known to have included a password.</strong>
            </div>
          </div>
        )}

        {pwBreaches.length > 0 && (
          <>
            <p className={styles.headline}>
              <strong>{fmt.format(pwBreaches.length)}</strong> {pwBreaches.length === 1 ? "breach" : "breaches"} of{" "}
              {email || "your email"} included your password for that site.
            </p>
            <div className={styles.riskRow}>
              {riskCounts.map(({ k, n }) => (
                <span key={k} className={`${styles.riskChip} ${RISK[k].hot ? styles.riskHot : ""}`}>
                  {RISK[k].label}: {n}
                </span>
              ))}
            </div>
            <ul className={styles.pwList}>
              {shown.map((b, i) => {
                const r = RISK[b.passwordRisk] ?? RISK.unknown;
                return (
                  <li key={`${b.name}-${i}`} className={styles.pwItem}>
                    <div className={styles.pwMain}>
                      <strong>{b.name}</strong>
                      <span className={styles.pwSub}>{[b.domain, b.year].filter(Boolean).join(" · ")}</span>
                    </div>
                    <div className={styles.pwRisk}>
                      <span className={r.hot ? styles.hotText : undefined}>{r.label}</span>
                      <span className={styles.pwSub}>{r.note}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            {pwBreaches.length > 10 && (
              <Button variant="ghost" onClick={() => setShowAll((s) => !s)} className={styles.more}>
                {showAll ? "Show fewer" : `Show all ${pwBreaches.length}`}
              </Button>
            )}
            <p className={styles.small}>
              If you used the same password on any of these sites anywhere else, change it there too, starting with the
              plain-text and weakly protected ones.
            </p>
          </>
        )}
      </div>

      {checked && (
        <div className={styles.next}>
          <Button variant="outline" onClick={onNext}>
            Next: step 3, check a website
          </Button>
        </div>
      )}
    </section>
  );
}
