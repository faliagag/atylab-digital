/** Tramos de antigüedad de cuentas por cobrar (días desde el vencimiento). */
export const AGING_BUCKETS = ['vigente', 'd1_30', 'd31_60', 'd61_90', 'd90_mas'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export function agingBucket(dueDate: Date | null, today: Date): AgingBucket {
  if (!dueDate) return 'vigente';
  const days = Math.floor((today.getTime() - dueDate.getTime()) / 86_400_000);
  if (days <= 0) return 'vigente';
  if (days <= 30) return 'd1_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90_mas';
}
