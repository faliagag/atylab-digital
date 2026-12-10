import { Logo } from '@/components/logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-primary p-10 text-white lg:flex">
        <Logo />
        <div className="max-w-md space-y-4">
          <h1 className="text-3xl font-semibold leading-tight">Gestión integral del laboratorio</h1>
          <p className="text-white/75">
            Trazabilidad de muestras, ensayos, equipos, informes y calidad ISO/IEC 17025 en una sola
            plataforma segura y auditable.
          </p>
        </div>
        <p className="text-xs text-white/50">
          ATYLAB · Acceso exclusivo para personal autorizado. Toda actividad queda registrada.
        </p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
