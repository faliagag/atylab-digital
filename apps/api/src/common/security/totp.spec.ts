import { base32Decode, base32Encode, hotp, totp, verifyTotp } from './totp';
import { decrypt, encrypt, sha256Hex } from './crypto';
import { randomBytes } from 'node:crypto';

describe('TOTP (RFC 6238 / RFC 4226)', () => {
  const rfcSecret = Buffer.from('12345678901234567890');
  it('HOTP coincide con vectores RFC 4226', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314'];
    expected.forEach((code, i) => expect(hotp(rfcSecret, i)).toBe(code));
  });
  it('TOTP coincide con vectores RFC 6238 (SHA1, 6 dígitos)', () => {
    const b32 = base32Encode(rfcSecret);
    expect(totp(b32, 59_000)).toBe('287082');
    expect(totp(b32, 1111111109_000)).toBe('081804');
    expect(totp(b32, 2000000000_000)).toBe('279037');
  });
  it('base32 es reversible', () => {
    const buf = randomBytes(20);
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
  });
  it('acepta ventana de ±30 s y rechaza códigos antiguos', () => {
    const b32 = base32Encode(rfcSecret);
    const now = 1_700_000_000_000;
    expect(verifyTotp(b32, totp(b32, now - 30_000), now)).toBe(true);
    expect(verifyTotp(b32, totp(b32, now - 120_000), now)).toBe(false);
    expect(verifyTotp(b32, 'abcdef', now)).toBe(false);
  });
});

describe('Criptografía', () => {
  it('SHA-256 conocido', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
  it('AES-GCM cifra, descifra y detecta manipulación', () => {
    const key = randomBytes(32);
    const enc = encrypt('SECRETO', key);
    expect(decrypt(enc, key)).toBe('SECRETO');
    const parts = enc.split('.');
    parts[3] = Buffer.from('XXXXXXX').toString('base64url');
    expect(() => decrypt(parts.join('.'), key)).toThrow();
  });
});
