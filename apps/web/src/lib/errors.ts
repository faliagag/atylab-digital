import { toast } from 'sonner';
import { ApiError } from './api';

/** Muestra el error de la API en un toast, incluyendo detalles de validación. */
export function toastError(err: unknown, fallback = 'No se pudo completar la operación') {
  if (err instanceof ApiError) {
    const details = err.details;
    toast.error(err.message, { description: details.length ? details.join(' · ') : undefined });
  } else toast.error(fallback);
}
