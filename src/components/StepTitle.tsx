import { Check } from "lucide-react";
import styles from "./StepTitle.module.css";

export function StepTitle({ n, title, done }: { n: number; title: string; done?: boolean }) {
  return (
    <h2 className={styles.title}>
      <span className={`${styles.num} ${done ? styles.done : ""}`} aria-label={done ? `Step ${n}, done` : `Step ${n}`}>
        {done ? <Check size={18} strokeWidth={3} /> : n}
      </span>
      <span>{title}</span>
    </h2>
  );
}
