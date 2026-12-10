import {
  ArrowRight,
  Boxes,
  Building2,
  FlaskConical,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Mountain,
  Phone,
  Route,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AREAS, CORREOS, SEDES, WEBMAIL_URL } from '@/features/site/content';

/** Portada pública del laboratorio, con acceso a la intranet (/login) en el mismo dominio. */
export const metadata: Metadata = {
  title: { absolute: 'ATYLAB · Control de calidad de obras civiles y construcción' },
  description:
    'Laboratorio ATYLAB Ltda.: muestreo y ensayo de materiales para obras civiles y de construcción. Áreas acreditadas ante el INN (LE 565, 566, 567 y 568).',
  robots: { index: true, follow: true },
};

const ICONS = { Mountain, Building2, Route, Boxes };

const NAV = [
  ['#empresa', 'Empresa'],
  ['#servicios', 'Servicios'],
  ['#acreditaciones', 'Acreditaciones'],
  ['#contacto', 'Contacto'],
] as const;

function Logo({ light = false }: { light?: boolean }) {
  return (
    <a href="#inicio" className="flex items-center gap-2.5" aria-label="ATYLAB, ir al inicio">
      <span
        className={`grid size-9 place-items-center rounded-lg ${light ? 'bg-white/10 text-white' : 'bg-primary text-white'}`}
      >
        <FlaskConical className="size-5" aria-hidden />
      </span>
      <span className="leading-none">
        <span className={`block font-bold tracking-wide ${light ? 'text-white' : 'text-primary'}`}>
          ATYLAB
        </span>
        <span
          className={`block text-[10px] tracking-[0.2em] ${light ? 'text-white/60' : 'text-muted'}`}
        >
          LABORATORIO
        </span>
      </span>
    </a>
  );
}

export default function Home() {
  return (
    <div className="bg-white text-foreground">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav aria-label="Secciones" className="hidden gap-7 text-sm font-medium md:flex">
            {NAV.map(([href, label]) => (
              <a key={href} href={href} className="text-slate-600 hover:text-primary">
                {label}
              </a>
            ))}
          </nav>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
          >
            <Lock className="size-4" aria-hidden /> Intranet
          </Link>
        </div>
      </header>

      <main>
        <section id="inicio" className="relative overflow-hidden bg-primary text-white">
          <div className="grid-bg absolute inset-0" aria-hidden />
          <div
            className="absolute -right-40 -top-40 size-[520px] rounded-full bg-secondary/30 blur-3xl"
            aria-hidden
          />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-[1.4fr_1fr] md:py-28">
            <div>
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs font-medium">
                <ShieldCheck className="size-3.5" aria-hidden /> Acreditado INN — LE 565, 566, 567,
                568
              </p>
              <h1 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">
                Control de calidad que construye confianza.
              </h1>
              <p className="mt-5 max-w-xl text-lg text-white/80">
                Más de 30 años respaldando obras civiles y de construcción en Chile con ensayos
                acreditados.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="#contacto"
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-primary hover:bg-white/90"
                >
                  Contáctenos <ArrowRight className="size-4" aria-hidden />
                </a>
                <a
                  href="#servicios"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold hover:bg-white/10"
                >
                  Ver servicios
                </a>
              </div>
            </div>
            <div className="self-center rounded-2xl border border-white/15 bg-white/5 p-6 backdrop-blur">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/60">
                Institución oficial de control de calidad (IOCT)
              </p>
              <p className="mt-2 text-sm text-white/85">
                Resolución exenta Nº 475, MINVU, 22-02-2021.
              </p>
              <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-white/15 pt-6">
                <div>
                  <dt className="text-xs text-white/60">Áreas acreditadas</dt>
                  <dd className="text-3xl font-bold">4</dd>
                </div>
                <div>
                  <dt className="text-xs text-white/60">Sedes</dt>
                  <dd className="text-3xl font-bold">{SEDES.length}</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <section id="empresa" className="mx-auto max-w-6xl px-5 py-20">
          <p className="text-sm font-semibold uppercase tracking-widest text-secondary">
            Nuestra empresa
          </p>
          <h2 className="mt-2 max-w-2xl text-3xl font-bold text-primary">
            Control de calidad de obras civiles y de construcción en general.
          </h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Scale,
                title: 'Nosotros',
                text: 'Realizamos actividades de muestreo y ensayo de materiales con total independencia de las empresas a las que prestamos servicio, lo que garantiza la objetividad de cada resultado.',
              },
              {
                icon: Users,
                title: 'Gestión',
                text: 'Nuestro personal competente opera bajo procedimientos, instructivos y políticas de un sistema de gestión riguroso, con compromiso de confidencialidad e imparcialidad.',
              },
              {
                icon: Lock,
                title: 'Confidencialidad',
                text: 'ATYLAB declara su compromiso con la gestión responsable de toda la información obtenida o creada durante sus actividades, protegiendo los datos de sus clientes.',
              },
            ].map(({ icon: Icon, title, text }) => (
              <article key={title} className="rounded-2xl border border-slate-200 p-6">
                <Icon className="size-6 text-secondary" aria-hidden />
                <h3 className="mt-4 text-lg font-semibold text-primary">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed">{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="servicios" className="bg-background">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <p className="text-sm font-semibold uppercase tracking-widest text-secondary">
              Nuestros servicios
            </p>
            <h2 className="mt-2 text-3xl font-bold text-primary">Áreas de ensayo</h2>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
              {AREAS.map((a, i) => {
                const Icon = ICONS[a.icon];
                return (
                  <article
                    key={a.le}
                    className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200"
                  >
                    <div className="flex items-center justify-between">
                      <Icon className="size-7 text-primary" aria-hidden />
                      <span className="text-xs font-semibold text-muted">0{i + 1}</span>
                    </div>
                    <h3 className="mt-5 font-semibold text-primary">{a.name}</h3>
                    <p className="mt-1 text-xs font-medium text-secondary">Acreditado · {a.le}</p>
                  </article>
                );
              })}
              <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                <div className="flex items-center justify-between">
                  <FlaskConical className="size-7 text-primary" aria-hidden />
                  <span className="text-xs font-semibold text-muted">05</span>
                </div>
                <h3 className="mt-5 font-semibold text-primary">Otros servicios</h3>
                <p className="mt-1 text-xs text-muted">Consúltenos por su requerimiento.</p>
              </article>
            </div>
          </div>
        </section>

        <section id="acreditaciones" className="mx-auto max-w-6xl px-5 py-20">
          <div className="grid gap-10 md:grid-cols-2 md:items-center">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-secondary">
                Acreditaciones INN
              </p>
              <h2 className="mt-2 text-3xl font-bold text-primary">
                Cuatro áreas acreditadas ante el Sistema Nacional de Acreditación de Chile.
              </h2>
              <p className="mt-4 text-sm">
                El alcance vigente de cada acreditación puede consultarse en el sitio del Instituto
                Nacional de Normalización.
              </p>
              <a
                href="https://www.inn.cl/"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-secondary hover:underline"
              >
                Ir al sitio del INN <ArrowRight className="size-4" aria-hidden />
              </a>
            </div>
            <ul className="grid grid-cols-2 gap-4">
              {AREAS.map((a) => (
                <li key={a.le} className="rounded-2xl border border-slate-200 p-5">
                  <p className="text-2xl font-bold text-primary">{a.le}</p>
                  <p className="mt-1 text-sm">Área {a.name} (Construcción)</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="intranet" className="bg-primary text-white">
          <div className="mx-auto grid max-w-6xl gap-6 px-5 py-16 md:grid-cols-[1fr_1fr_1fr] md:items-center">
            <div>
              <h2 className="text-2xl font-bold">Intranet ATYLAB</h2>
              <p className="mt-2 text-sm text-white/75">Acceso exclusivo para nuestro equipo.</p>
            </div>
            <Link
              href="/login"
              className="group rounded-2xl bg-white p-6 text-primary hover:shadow-lg"
            >
              <ShieldCheck className="size-6 text-secondary" aria-hidden />
              <p className="mt-3 font-semibold">ATYLAB DIGITAL</p>
              <p className="mt-1 text-sm text-slate-600">
                Plataforma de gestión del laboratorio: órdenes, muestras, ensayos y finanzas.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-secondary">
                Ingresar{' '}
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
            <a
              href={WEBMAIL_URL}
              className="group rounded-2xl border border-white/20 p-6 hover:bg-white/5"
            >
              <Mail className="size-6" aria-hidden />
              <p className="mt-3 font-semibold">Correo corporativo</p>
              <p className="mt-1 text-sm text-white/75">Webmail y recursos internos.</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold">
                Ingresar{' '}
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
              </span>
            </a>
          </div>
        </section>

        <section id="contacto" className="mx-auto max-w-6xl px-5 py-20">
          <p className="text-sm font-semibold uppercase tracking-widest text-secondary">
            Contáctenos
          </p>
          <h2 className="mt-2 text-3xl font-bold text-primary">Sedes</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {SEDES.map((s) => (
              <article key={s.name} className="rounded-2xl border border-slate-200 p-6">
                <h3 className="font-semibold text-primary">{s.name}</h3>
                {'address' in s && (
                  <p className="mt-3 flex gap-2 text-sm">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden /> {s.address}
                  </p>
                )}
                <ul className="mt-3 space-y-2 text-sm">
                  {s.phones.map((p) => (
                    <li key={p.tel} className="flex items-center gap-2">
                      <Phone className="size-4 text-muted" aria-hidden />
                      <a href={`tel:${p.tel}`} className="hover:text-secondary">
                        {p.label}
                      </a>
                      {'wa' in p && (
                        <a
                          href={`https://wa.me/${p.wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-1 inline-flex items-center gap-1 rounded bg-green-50 px-1.5 py-0.5 text-xs font-medium text-green-700 hover:bg-green-100"
                          aria-label={`WhatsApp ${s.name}`}
                        >
                          <MessageCircle className="size-3" aria-hidden /> WhatsApp
                        </a>
                      )}
                    </li>
                  ))}
                  <li className="flex items-center gap-2">
                    <Mail className="size-4 text-muted" aria-hidden />
                    <a href={`mailto:${s.email}`} className="hover:text-secondary">
                      {s.email}
                    </a>
                  </li>
                </ul>
              </article>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 rounded-2xl bg-background px-6 py-4 text-sm">
            {CORREOS.map((c) => (
              <span key={c.email}>
                <span className="text-muted">{c.area}: </span>
                <a href={`mailto:${c.email}`} className="font-medium hover:text-secondary">
                  {c.email}
                </a>
              </span>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-muted md:flex-row md:items-center md:justify-between">
          <Logo />
          <p>Laboratorio ATYLAB Ltda. · Talca, Linares y San Fernando</p>
          <Link href="/login" className="font-medium text-primary hover:underline">
            Intranet
          </Link>
        </div>
      </footer>
    </div>
  );
}
