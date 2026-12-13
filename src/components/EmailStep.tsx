import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck, ShieldAlert, Search, Lock, KeyRound, Phone, CreditCard, IdCard, ChevronDown } from "lucide-react";
import { Button, Input, Skeleton } from "./ui";
import { StepTitle } from "./StepTitle";
import { checkEmail, type EmailResult, type Breach } from "../lib/checkEmail";
import styles from "./EmailStep.module.css";

const fmt = new Intl.NumberFormat();

function has(types: { name: string }[], words: string[]) {
  return types.some((t) => words.some((w) => t.name.toLowerCase().includes(w)));
}

function nextSteps(r: EmailResult) {
  const t = r.dataTypes;
  const steps: { icon: React.ReactNode; title: string; body: string }[] = [];
  if (has(t, ["password"])) {
    steps.push({
      icon: <KeyRound size={18} />,
      title: "Change exposed passwords",
      body: "Change the password on each affected site, and anywhere else you used the same one. A password manager makes unique passwords easy.",
    });
  }
  steps.push({
    icon: <Lock size={18} />,
    title: "Turn on two-step sign-in",
    body: "Start with your email account, since it can reset everything else, then your bank and main shopping accounts.",
  });
  if (has(t, ["phone", "physical address", "names"])) {
    steps.push({
      icon: <Phone size={18} />,
      title: "Expect targeted scams",
      body: "Scammers use leaked names, numbers and addresses to sound legitimate. Don't trust calls, texts or emails just because they know your details.",
    });
  }
  if (has(t, ["credit card", "bank", "financial", "account balance", "purchase"])) {
    steps.push({
      icon: <CreditCard size={18} />,
      title: "Check your statements",
      body: "Look for charges you don't recognise and ask your bank about a new card if one was exposed. A credit ban or freeze stops anyone opening credit in your name.",
    });
  }
  if (has(t, ["government", "social security", "dates of birth", "passport", "licence", "license"])) {
    steps.push({
      icon: <IdCard size={18} />,
      title: "Guard against identity theft",
      body: "ID details were exposed. Consider a credit ban, and if you're in Australia or New Zealand, IDCARE (idcare.org) gives free one-on-one help.",
    });
  }
  return steps;
}

function BreachRow({ b }: { b: Breach }) {
  return (
    <details className={styles.row}>
      <summary className={styles.rowHead}>
        <span className={styles.rowName}>
          {b.name}
          {b.domain && <span className={styles.rowDomain}>{b.domain}</span>}
        </span>
        <span className={styles.rowYear}>{b.year}</span>
        <ChevronDown size={16} className={styles.chev} />
      </summary>
      <div className={styles.rowBody}>
        {b.description && <p>{b.description}</p>}
        {b.dataClasses.length > 0 && (
          <div className={styles.chips}>
            {b.dataClasses.map((d) => (
              <span key={d} className={`${styles.chip} ${/password/i.test(d) ? styles.chipHot : ""}`}>
                {d}
              </span>
            ))}
          </div>
        )}
        <div className={styles.meta}>
          {b.records > 0 && <span>{fmt.format(b.records)} accounts</span>}
          {b.industry && <span>{b.industry}</span>}
          {b.description && <span>{b.verified ? "Verified breach" : "Unverified"}</span>}
        </div>
      </div>
    </details>
  );
}

type Props = {
  /** Called when a scan starts, with the normalised email being scanned. */
  onScanStart: (email: string) => void;
  /** Called with the finished result, or null when a scan starts or fails. */
  onResult: (r: EmailResult | null) => void;
  onNext: () => void;
};

export function EmailStep({ onScanStart, onResult, onNext }: Props) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [r, setR] = useState<EmailResult | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  useEffect(() => {
    if (!pending) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [pending]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    // Read straight from the field so iPhone autofill is picked up even if it didn't fire a change event.
    const value = inputRef.current?.value ?? email;
    setEmail(value);
    inputRef.current?.blur();
    const id = ++run.current;
    setPending(true);
    setError(null);
    setR(null);
    setShowAll(false);
    onScanStart(value.trim().toLowerCase());
    onResult(null);
    try {
      const result = await checkEmail(value);
      if (id !== run.current) return;
      setR(result);
      onResult(result);
    } catch (err: any) {
      if (id !== run.current) return;
      setError(err?.message ?? "Something went wrong. Please try again.");
    } finally {
      if (id === run.current) setPending(false);
    }
  };

  const maxCount = r?.dataTypes[0]?.count ?? 1;
  const visible = r ? (showAll ? r.breaches : r.breaches.slice(0, 12)) : [];

  return (
    <>
      <section id="step-1" className={styles.card}>
        <StepTitle n={1} title="Check an email" done={!!r} />
        <p className={styles.lede}>Search billions of records from known data breaches and see exactly what was exposed.</p>
        <form className={styles.form} onSubmit={onSubmit} action="#" noValidate>
          <Input
            ref={inputRef}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={styles.input}
            aria-label="Email address"
          />
          <Button type="submit" size="lg" disabled={pending} className={styles.scan}>
            <Search size={18} /> {pending ? "Scanning…" : "Scan"}
          </Button>
        </form>
        <p className={styles.privacy}>
          Your email is looked up in the free XposedOrNot breach database. This site doesn't store it.
        </p>
      </section>

      {pending && (
        <section className={styles.results}>
          <p className={styles.status} role="status">
            Searching breach records… {elapsed > 0 ? `${elapsed}s` : ""}
            {elapsed >= 10 ? " This is taking longer than usual." : ""}
          </p>
          <Skeleton height={120} />
          <Skeleton height={220} />
        </section>
      )}

      {error && !pending && (
        <section className={styles.results}>
          <div className={styles.errorBox}>{error}</div>
        </section>
      )}

      {r && !pending && r.breaches.length === 0 && (
        <section className={styles.results}>
          <div className={styles.clean}>
            <ShieldCheck size={40} />
            <div>
              <h2>No known breaches found</h2>
              <p>
                <strong>{r.email}</strong> doesn't appear in any breach in the database. That's good news, though new
                breaches surface all the time, so it's worth checking again now and then and keeping unique passwords.
              </p>
            </div>
          </div>
        </section>
      )}

      {r && !pending && r.breaches.length > 0 && (
        <section className={styles.results}>
          <div className={styles.summary}>
            <ShieldAlert size={36} className={styles.alertIcon} />
            <div>
              <p className={styles.summaryEmail}>{r.email}</p>
              <h2>
                Found in <span className={styles.big}>{fmt.format(r.breaches.length)}</span>{" "}
                {r.breaches.length === 1 ? "breach" : "breaches"}
              </h2>
              {r.riskLabel && (
                <p className={styles.risk}>
                  Risk level: <strong>{r.riskLabel}</strong>
                  {r.riskScore !== null && <span> ({r.riskScore}/100)</span>}
                </p>
              )}
            </div>
          </div>

          <div className={styles.grid}>
            {r.dataTypes.length > 0 && (
              <div className={styles.panel}>
                <h3>What was exposed</h3>
                <p className={styles.panelNote}>Number of breaches that included each kind of data</p>
                <ul className={styles.bars}>
                  {r.dataTypes.slice(0, 10).map((d) => (
                    <li key={d.name}>
                      <span className={styles.barLabel}>{d.name}</span>
                      <span className={styles.barTrack}>
                        <span
                          className={`${styles.barFill} ${/password/i.test(d.name) ? styles.barHot : ""}`}
                          style={{ width: `${Math.max(4, (d.count / maxCount) * 100)}%` }}
                        />
                      </span>
                      <span className={styles.barNum}>{d.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className={styles.panel}>
              <h3>What to do now</h3>
              <ol className={styles.steps}>
                {nextSteps(r).map((s) => (
                  <li key={s.title}>
                    <span className={styles.stepIcon}>{s.icon}</span>
                    <div>
                      <strong>{s.title}</strong>
                      <p>{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className={styles.panel}>
            <h3>Breaches, newest first</h3>
            <p className={styles.panelNote}>Tap a breach to see what happened and which of your details were included.</p>
            <div className={styles.list}>
              {visible.map((b, i) => (
                <BreachRow key={`${b.name}-${i}`} b={b} />
              ))}
            </div>
            {r.breaches.length > 12 && (
              <Button variant="outline" onClick={() => setShowAll((v) => !v)} className={styles.more}>
                {showAll ? "Show fewer" : `Show all ${r.breaches.length} breaches`}
              </Button>
            )}
          </div>
        </section>
      )}

      {r && !pending && (
        <div className={styles.next}>
          <Button variant="outline" onClick={onNext}>
            Next: step 2, check a password
          </Button>
        </div>
      )}
    </>
  );
}
