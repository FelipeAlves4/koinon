import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { FirstStep } from "@/lib/first-steps";

export function FirstStepsCard({ steps }: { steps: FirstStep[] }) {
  const completed = steps.filter(step => step.done).length;
  return <section className="first-steps" aria-labelledby="first-steps-title">
    <div className="first-steps-head">
      <h3 id="first-steps-title">Primeiros passos</h3>
      <p>{completed} de {steps.length} feitos</p>
    </div>
    <ol className="first-steps-list">
      {steps.map(step => <li key={step.id} className={step.done ? "is-done" : undefined}>
        <span className="first-steps-mark" aria-hidden="true">{step.done && <Check size={16} strokeWidth={3}/>}</span>
        {step.done
          ? <div className="first-steps-item"><strong>{step.title}</strong><span>Feito</span></div>
          : <Link className="first-steps-item" href={step.href}><strong>{step.title}</strong><span>{step.hint}</span><ArrowRight size={16} aria-hidden="true"/></Link>}
      </li>)}
    </ol>
  </section>;
}
