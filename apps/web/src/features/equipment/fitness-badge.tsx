import { Badge } from '@/components/ui/badge';
import type { Fitness } from './types';

/** Aptitud calculada del equipo: estado operativo y calibración/verificación vigentes. */
export function FitnessBadge({ fitness }: { fitness: Fitness }) {
  return fitness.apto ? (
    <Badge tone="success">Apto</Badge>
  ) : (
    <Badge tone="danger" title={fitness.motivos.join(' · ')}>
      No apto
    </Badge>
  );
}
