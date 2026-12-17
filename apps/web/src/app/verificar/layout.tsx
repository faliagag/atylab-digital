import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/logo';

export const metadata: Metadata = {
  title: 'Verificación de informes',
  description: 'Verifique la autenticidad, el estado y las firmas de un informe de ensayo.',
  robots: { index: false, follow: false },
};

/** Portal público de verificación: no requiere iniciar sesión. */
export default function VerifyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between p-4">
          <Link href="/" aria-label="Ir a la portada">
            <Logo />
          </Link>
          <span className="text-sm text-white/80">Verificación de informes</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl p-4 py-8">{children}</main>
    </div>
  );
}
