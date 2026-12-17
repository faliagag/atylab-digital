import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { runSeed } from '../src/database/seed';

export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // El límite de tasa de login no debe interferir con estas pruebas funcionales.
    .overrideProvider(ThrottlerStorage)
    .useValue({
      increment: async () => ({
        totalHits: 1,
        timeToExpire: 60,
        isBlocked: false,
        timeToBlockExpire: 0,
      }),
    })
    .compile();
  const app = moduleRef.createNestApplication();
  setupApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  await runSeed(prisma, () => undefined);
  return { app, prisma };
}

/** Cliente HTTP con cookies y token CSRF (simula al navegador). */
export class Browser {
  cookies: Record<string, string> = {};
  constructor(private readonly app: INestApplication) {}

  private store(res: request.Response) {
    const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
    for (const c of raw ?? []) {
      const [pair] = c.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx);
      const value = pair.slice(idx + 1);
      if (value === '' || /Expires=Thu, 01 Jan 1970/.test(c)) delete this.cookies[name];
      else this.cookies[name] = value;
    }
    return res;
  }

  get cookieHeader() {
    return Object.entries(this.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  cookie(name: string) {
    return this.cookies[name];
  }

  async get(path: string) {
    return this.store(
      await request(this.app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Cookie', this.cookieHeader),
    );
  }

  async send(
    method: 'post' | 'patch' | 'put' | 'delete',
    path: string,
    body?: object,
    opts: { csrf?: boolean } = {},
  ) {
    let req = request(this.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Cookie', this.cookieHeader);
    if (opts.csrf !== false && this.cookies.atylab_csrf)
      req = req.set('x-csrf-token', this.cookies.atylab_csrf);
    return this.store(await req.send(body ?? {}));
  }

  /** GET que devuelve el cuerpo binario (PDF u otro archivo) en `body` como Buffer. */
  async getRaw(path: string) {
    return this.store(
      await request(this.app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Cookie', this.cookieHeader)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        }),
    );
  }

  /** POST multipart con un archivo y campos de texto. */
  async upload(
    path: string,
    file: { name: string; content: Buffer },
    fields: Record<string, string>,
  ) {
    let req = request(this.app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('Cookie', this.cookieHeader)
      .set('x-csrf-token', this.cookies.atylab_csrf ?? '');
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return this.store(await req.attach('file', file.content, file.name));
  }

  login(email: string, password: string) {
    return this.send('post', '/auth/login', { email, password });
  }
}
