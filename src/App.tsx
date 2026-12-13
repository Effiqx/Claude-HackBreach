import { useRef, useState } from "react";
import { EmailStep } from "./components/EmailStep";
import { PasswordStep } from "./components/PasswordStep";
import { WebsiteStep } from "./components/WebsiteStep";
import type { EmailResult } from "./lib/checkEmail";
import styles from "./App.module.css";

export default function App() {
  const [emailResult, setEmailResult] = useState<EmailResult | null>(null);
  const [passwordCount, setPasswordCount] = useState<number | null>(null);
  const [siteDone, setSiteDone] = useState(false);
  // Bumped when a different email is scanned in step 1, so steps 2 and 3 start fresh.
  const [resetKey, setResetKey] = useState(0);
  const lastEmail = useRef("");

  const onScanStart = (email: string) => {
    if (lastEmail.current && email && email !== lastEmail.current) {
      setResetKey((k) => k + 1);
      setPasswordCount(null);
      setSiteDone(false);
    }
    if (email) lastEmail.current = email;
  };

  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const steps = [
    { n: 1, label: "Email", done: !!emailResult },
    { n: 2, label: "Password", done: passwordCount !== null },
    { n: 3, label: "Website", done: siteDone },
  ];

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.kicker}>HackCheck · personal data exposure check</p>
        <h1 className={styles.title}>Has your data been leaked?</h1>
        <p className={styles.lede}>Three quick checks. Step 3 puts the first two together for any website you use.</p>
        <ol className={styles.stepNav}>
          {steps.map((s) => (
            <li key={s.n}>
              <button type="button" onClick={() => goTo(`step-${s.n}`)} className={s.done ? styles.navDone : undefined}>
                <span>{s.done ? "✓" : s.n}</span> {s.label}
              </button>
            </li>
          ))}
        </ol>
      </header>

      <EmailStep onScanStart={onScanStart} onResult={setEmailResult} onNext={() => goTo("step-2")} />

      <PasswordStep
        key={`pw-${resetKey}`}
        breaches={emailResult ? emailResult.breaches : null}
        email={emailResult?.email}
        onResult={setPasswordCount}
        onNext={() => goTo("step-3")}
      />

      <WebsiteStep
        key={`site-${resetKey}`}
        emailBreaches={emailResult ? emailResult.breaches : null}
        email={emailResult?.email}
        passwordCount={passwordCount}
        onChecked={() => setSiteDone(true)}
      />

      <footer className={styles.footer}>
        Breach data from{" "}
        <a href="https://xposedornot.com" target="_blank" rel="noreferrer">
          XposedOrNot
        </a>{" "}
        and{" "}
        <a href="https://haveibeenpwned.com" target="_blank" rel="noreferrer">
          Have I Been Pwned
        </a>
        . Nothing you enter is stored by this site.
      </footer>
    </main>
  );
}
