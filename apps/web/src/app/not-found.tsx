import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-center">
      <p className="text-5xl font-bold text-primary">404</p>
      <p className="text-muted">La página solicitada no existe.</p>
      <Link href="/" className="text-secondary hover:underline">
        Volver al inicio
      </Link>
    </div>
  );
}
