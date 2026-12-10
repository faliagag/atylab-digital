import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ATYLAB · Control de calidad de obras civiles y construcción',
  description:
    'Laboratorio ATYLAB Ltda.: muestreo y ensayo de materiales para obras civiles y de construcción. Áreas acreditadas ante el INN (LE 565, 566, 567 y 568).',
  metadataBase: new URL('https://www.atylab.cl'),
  openGraph: { locale: 'es_CL', siteName: 'ATYLAB', type: 'website' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CL">
      <body className="antialiased">{children}</body>
    </html>
  );
}
