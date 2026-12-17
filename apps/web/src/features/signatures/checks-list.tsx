import { CheckCircle2, CircleHelp, XCircle } from 'lucide-react';
import type { ValidationCheck } from './types';

const ICON = {
  OK: <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Conforme" />,
  FALLA: <XCircle className="size-4 shrink-0 text-danger" aria-label="No conforme" />,
  NO_VERIFICADO: <CircleHelp className="size-4 shrink-0 text-warning" aria-label="No verificado" />,
};

/** Lista de verificaciones de una firma, con su resultado y detalle. */
export function ChecksList({ checks }: { checks: ValidationCheck[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {checks.map((c) => (
        <li key={c.key} className="flex gap-2">
          {ICON[c.status]}
          <span>
            <span className="font-medium">{c.label}.</span>{' '}
            <span className="text-muted">{c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
