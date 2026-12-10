import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { checkPassword } from '@atylab/validation';
import { BusinessError } from '../../common/http/errors';

/** Parámetros Argon2id (OWASP Password Storage Cheat Sheet: m ≥ 19 MiB, t ≥ 2). */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  /** Hash ficticio para igualar tiempos de respuesta cuando el usuario no existe. */
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  async verify(hash: string | null | undefined, password: string): Promise<boolean> {
    if (!hash) {
      this.dummyHash ??= argon2.hash('atylab-dummy-password', ARGON2_OPTIONS);
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      return false;
    }
    return argon2.verify(hash, password).catch(() => false);
  }

  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, ARGON2_OPTIONS);
  }

  /** Valida la política de contraseñas y lanza un error de negocio con el detalle. */
  assertPolicy(password: string, context: { email?: string } = {}) {
    const r = checkPassword(password, context);
    if (!r.valid)
      throw new BusinessError(
        'CLAVE_NO_CUMPLE_POLITICA',
        'La contraseña no cumple la política de seguridad',
        422,
        r.errors,
      );
  }

  /** Genera una contraseña temporal que cumple la política (para restablecimiento por administrador). */
  generateTemporary(): string {
    const sets = [
      'ABCDEFGHJKLMNPQRSTUVWXYZ',
      'abcdefghijkmnopqrstuvwxyz',
      '23456789',
      '#$%&*+-=?@',
    ];
    const all = sets.join('');
    const chars = sets.map((s) => s[randomInt(s.length)]);
    while (chars.length < 16) chars.push(all[randomInt(all.length)]);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }
}
