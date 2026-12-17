import { Global, Injectable, Module } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BusinessError } from '../http/errors';
import { PrismaService, type Tx } from '../prisma/prisma.service';

/** Tipos de archivo admitidos, identificados por su contenido (no por la extensión declarada). */
const TYPES = {
  pdf: { mime: 'application/pdf', ext: ['pdf'] },
  png: { mime: 'image/png', ext: ['png'] },
  jpg: { mime: 'image/jpeg', ext: ['jpg', 'jpeg'] },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: ['docx'],
  },
  xlsx: {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ext: ['xlsx'],
  },
  pptx: {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: ['pptx'],
  },
} as const;

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/**
 * Valida el tipo real del archivo por sus primeros bytes y que coincida con la extensión.
 * Los formatos de Office modernos son ZIP: se exige además la extensión correspondiente.
 */
export function detectFileType(buffer: Buffer, originalName: string): string {
  const ext = path.extname(originalName).slice(1).toLowerCase();
  const head = buffer.subarray(0, 8);
  let kind: keyof typeof TYPES | null = null;
  if (head.subarray(0, 5).toString('latin1') === '%PDF-') kind = 'pdf';
  else if (head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) kind = 'png';
  else if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) kind = 'jpg';
  else if (head.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    kind = (['docx', 'xlsx', 'pptx'] as const).find((k) => k === ext) ?? null;
    // Un ZIP de Office contiene siempre [Content_Types].xml
    if (kind && !buffer.includes('[Content_Types].xml')) kind = null;
  }
  if (!kind || !(TYPES[kind].ext as readonly string[]).includes(ext))
    throw new BusinessError(
      'TIPO_ARCHIVO_NO_PERMITIDO',
      'Tipo de archivo no permitido. Se aceptan PDF, Word, Excel, PowerPoint, PNG y JPG.',
    );
  return TYPES[kind].mime;
}

export function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Almacenamiento de archivos en disco local (volumen dedicado en Docker).
 * Cada archivo se escribe una vez con un nombre aleatorio y su SHA-256 queda en la base:
 * al leerlo se verifica la integridad. El almacenamiento S3 compatible queda pendiente.
 */
@Injectable()
export class StorageService {
  readonly root = path.resolve(process.env.FILES_DIR ?? path.join(process.cwd(), 'storage'));

  constructor(private readonly prisma: PrismaService) {}

  async save(
    tx: Tx,
    buffer: Buffer,
    meta: { originalName: string; mimeType: string; createdById?: string | null },
  ) {
    if (!buffer.length) throw new BusinessError('ARCHIVO_VACIO', 'El archivo está vacío');
    const now = new Date();
    const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
    const target = path.join(this.root, key);
    await mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    await writeFile(tmp, buffer, { flag: 'wx', mode: 0o640 });
    await rename(tmp, target);
    return tx.storedFile.create({
      data: {
        storageKey: key,
        originalName: meta.originalName.slice(0, 255),
        mimeType: meta.mimeType,
        size: buffer.length,
        sha256: sha256(buffer),
        createdById: meta.createdById ?? null,
      },
    });
  }

  /** Lee el archivo y verifica que su contenido no haya cambiado desde que se guardó. */
  async read(fileId: string) {
    const f = await this.prisma.storedFile.findUniqueOrThrow({ where: { id: fileId } });
    const target = path.join(this.root, f.storageKey);
    if (!target.startsWith(this.root + path.sep))
      throw new BusinessError('ARCHIVO_INVALIDO', 'Ruta de archivo inválida');
    let buffer: Buffer;
    try {
      buffer = await readFile(target);
    } catch {
      throw new BusinessError(
        'ARCHIVO_NO_DISPONIBLE',
        'El archivo no está disponible en el almacenamiento',
      );
    }
    if (sha256(buffer) !== f.sha256)
      throw new BusinessError(
        'INTEGRIDAD_ARCHIVO',
        'El archivo almacenado no coincide con su huella registrada. Contacte al administrador.',
      );
    return { file: f, buffer };
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
