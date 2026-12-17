/**
 * Validación de firmas PAdES/CMS en PDF, independiente del proveedor (PSC).
 *
 * La plataforma no firma ni custodia claves: el titular firma el PDF con su propio
 * certificado (dispositivo o servicio de su PSC) y aquí sólo se valida el resultado:
 * integridad criptográfica, cobertura del documento, que el PDF firmado sea el informe
 * emitido, cadena de confianza hasta una autoridad cargada por el administrador, vigencia,
 * revocación por CRL e identidad del firmante (certificado registrado y aprobado).
 *
 * Una firma sólo se declara VÁLIDA si todas las verificaciones resultan conformes; si alguna
 * no se pudo verificar (p. ej. la CRL no está disponible) el resultado es NO CONCLUYENTE.
 */
import { createHash, X509Certificate } from 'node:crypto';
import { webcrypto } from 'node:crypto';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

pkijs.setEngine(
  'node',
  new pkijs.CryptoEngine({ name: 'node', crypto: webcrypto as unknown as Crypto }),
);

export type CheckStatus = 'OK' | 'FALLA' | 'NO_VERIFICADO';
export type ValidationResult = 'VALIDA' | 'INVALIDA' | 'NO_CONCLUYENTE';
export type CheckKey =
  | 'ESTRUCTURA'
  | 'INTEGRIDAD'
  | 'COBERTURA'
  | 'DOCUMENTO'
  | 'CADENA'
  | 'VIGENCIA'
  | 'REVOCACION'
  | 'FIRMANTE';

export interface ValidationCheck {
  key: CheckKey;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface SignerInfo {
  subject: string;
  issuer: string;
  serialNumber: string;
  fingerprint256: string;
  validFrom: string;
  validTo: string;
}

export interface ValidationReport {
  result: ValidationResult;
  checks: ValidationCheck[];
  signer: SignerInfo | null;
  /** Fecha de firma declarada por el firmante (atributo signingTime o /M); no es un sello de tiempo. */
  claimedSigningTime: string | null;
  /** Número de firmas encontradas en el PDF (se valida la última). */
  signatureCount: number;
  subFilter: string | null;
  validatedAt: string;
}

export interface ValidateOptions {
  /** Autoridades de confianza (certificados raíz o intermedios del PSC), en PEM o DER. */
  trustAnchors: Array<string | Buffer>;
  /** El PDF firmado debe comenzar exactamente con estos bytes (el informe emitido vigente). */
  basePdf?: Buffer;
  /** Huellas SHA-256 (hex) de los certificados registrados y aprobados del firmante. */
  signerFingerprints?: string[];
  /** Obtiene una CRL por URL; null si no está disponible. */
  fetchCrl?: (url: string) => Promise<Buffer | null>;
  now?: Date;
}

const LABELS: Record<CheckKey, string> = {
  ESTRUCTURA: 'Firma presente en el PDF',
  INTEGRIDAD: 'Integridad criptográfica',
  COBERTURA: 'Sin cambios posteriores a la firma',
  DOCUMENTO: 'Corresponde al informe emitido',
  CADENA: 'Cadena de confianza',
  VIGENCIA: 'Vigencia de los certificados',
  REVOCACION: 'Revocación (CRL)',
  FIRMANTE: 'Identidad del firmante',
};

const OID_SIGNING_TIME = '1.2.840.113549.1.9.5';
const OID_CRL_DP = '2.5.29.31';

export const fingerprint = (der: Buffer) => createHash('sha256').update(der).digest('hex');

/** Lee un certificado X.509 en PEM o DER. */
export function parseCertificate(input: string | Buffer): X509Certificate {
  return new X509Certificate(input);
}

const toHex = (v: ArrayBuffer | Uint8Array) => Buffer.from(v as Uint8Array).toString('hex');
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

function toPkijs(cert: X509Certificate): pkijs.Certificate {
  const asn = asn1js.fromBER(ab(cert.raw));
  return new pkijs.Certificate({ schema: asn.result });
}

function signerInfo(c: X509Certificate): SignerInfo {
  return {
    subject: c.subject.replace(/\n/g, ', '),
    issuer: c.issuer.replace(/\n/g, ', '),
    serialNumber: c.serialNumber,
    fingerprint256: fingerprint(c.raw),
    validFrom: new Date(c.validFrom).toISOString(),
    validTo: new Date(c.validTo).toISOString(),
  };
}

interface FoundSignature {
  byteRange: [number, number, number, number];
  contents: Buffer;
  subFilter: string | null;
  dictM: string | null;
}

/** Localiza los diccionarios de firma por su /ByteRange (en orden de aparición). */
export function findSignatures(pdf: Buffer): FoundSignature[] {
  const text = pdf.toString('latin1');
  const out: FoundSignature[] = [];
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const br = [m[1], m[2], m[3], m[4]].map(Number) as [number, number, number, number];
    const [a, b, c] = br;
    if (a !== 0 || b <= 0 || c <= b || c > pdf.length) continue;
    if (text[b] !== '<' || text[c - 1] !== '>') continue;
    const hex = text.slice(b + 1, c - 1).replace(/\s/g, '');
    if (!/^[0-9a-fA-F]*$/.test(hex)) continue;
    // Busca /SubFilter y /M en el mismo diccionario (alrededor del /ByteRange)
    const dictStart = text.lastIndexOf('<<', m.index);
    const dictEnd = text.indexOf('>>', c);
    const dict = text.slice(Math.max(0, dictStart), dictEnd > 0 ? dictEnd : c);
    const sf = /\/SubFilter\s*\/([A-Za-z0-9.]+)/.exec(dict);
    const mm = /\/M\s*\(([^)]*)\)/.exec(dict);
    out.push({
      byteRange: br,
      contents: Buffer.from(hex, 'hex'),
      subFilter: sf?.[1] ?? null,
      dictM: mm?.[1] ?? null,
    });
  }
  return out;
}

/** Fecha PDF "D:AAAAMMDDHHmmSS+hh'mm'" → ISO. */
function pdfDate(s: string | null): string | null {
  if (!s) return null;
  const m = /^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/.exec(
    s,
  );
  if (!m) return null;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', se = '00', sign, oh = '00', om = '00'] = m;
  const off = !sign || sign.toUpperCase() === 'Z' ? 'Z' : `${sign}${oh}:${om}`;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${se}${off}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function crlUrls(cert: pkijs.Certificate): string[] {
  const ext = cert.extensions?.find((e) => e.extnID === OID_CRL_DP);
  const parsed = ext?.parsedValue as pkijs.CRLDistributionPoints | undefined;
  const urls: string[] = [];
  for (const dp of parsed?.distributionPoints ?? []) {
    const names = Array.isArray(dp.distributionPoint) ? dp.distributionPoint : [];
    for (const n of names as pkijs.GeneralName[])
      if (n.type === 6 && typeof n.value === 'string' && /^https?:\/\//i.test(n.value))
        urls.push(n.value);
  }
  return urls;
}

function readDerOrPem(buf: Buffer): Buffer {
  const t = buf.subarray(0, 64).toString('latin1');
  if (!t.includes('-----BEGIN')) return buf;
  const b64 = buf
    .toString('latin1')
    .replace(/-----(BEGIN|END)[^-]+-----/g, '')
    .replace(/\s/g, '');
  return Buffer.from(b64, 'base64');
}

type RevocationState = { status: CheckStatus; detail: string };

async function checkRevocation(
  cert: X509Certificate,
  issuer: X509Certificate,
  now: Date,
  fetchCrl?: ValidateOptions['fetchCrl'],
): Promise<RevocationState> {
  const pc = toPkijs(cert);
  const urls = crlUrls(pc);
  const who = cert.subject.split('\n').find((l) => l.startsWith('CN=')) ?? cert.subject;
  if (!urls.length)
    return { status: 'NO_VERIFICADO', detail: `${who}: el certificado no indica una CRL` };
  if (!fetchCrl) return { status: 'NO_VERIFICADO', detail: `${who}: consulta de CRL desactivada` };
  const serial = toHex(pc.serialNumber.valueBlock.valueHexView);
  for (const url of urls) {
    let raw: Buffer | null = null;
    try {
      raw = await fetchCrl(url);
    } catch {
      raw = null;
    }
    if (!raw) continue;
    try {
      const der = readDerOrPem(raw);
      const crl = new pkijs.CertificateRevocationList({
        schema: asn1js.fromBER(ab(der)).result,
      });
      const ok = await crl.verify({ issuerCertificate: toPkijs(issuer) });
      if (!ok) continue;
      const next = crl.nextUpdate?.value;
      if (next && next.getTime() < now.getTime())
        return { status: 'NO_VERIFICADO', detail: `${who}: la CRL publicada está vencida` };
      const revoked = (crl.revokedCertificates ?? []).find(
        (r) => toHex(r.userCertificate.valueBlock.valueHexView) === serial,
      );
      if (revoked)
        return {
          status: 'FALLA',
          detail: `${who}: certificado revocado el ${revoked.revocationDate.value.toISOString()}`,
        };
      return { status: 'OK', detail: `${who}: no figura en la CRL` };
    } catch {
      continue;
    }
  }
  return { status: 'NO_VERIFICADO', detail: `${who}: no se pudo obtener una CRL válida` };
}

/** Construye la cadena desde el certificado del firmante hasta una autoridad de confianza. */
export function buildChain(
  leaf: X509Certificate,
  pool: X509Certificate[],
  anchors: X509Certificate[],
): { chain: X509Certificate[]; trusted: boolean; reason?: string } {
  const chain = [leaf];
  const anchorFps = new Set(anchors.map((a) => fingerprint(a.raw)));
  let cur = leaf;
  for (let depth = 0; depth < 8; depth++) {
    if (anchorFps.has(fingerprint(cur.raw))) return { chain, trusted: true };
    const issuers = [...anchors, ...pool].filter(
      (c) => fingerprint(c.raw) !== fingerprint(cur.raw) && cur.checkIssued(c),
    );
    const issuer = issuers.find((c) => {
      try {
        return cur.verify(c.publicKey);
      } catch {
        return false;
      }
    });
    if (!issuer)
      return {
        chain,
        trusted: false,
        reason: 'El emisor del certificado no es una autoridad de confianza registrada',
      };
    if (!issuer.ca)
      return { chain, trusted: false, reason: 'Un certificado emisor de la cadena no es de CA' };
    chain.push(issuer);
    cur = issuer;
  }
  return { chain, trusted: false, reason: 'La cadena de certificados es demasiado larga' };
}

/** Valida la última firma del PDF. Nunca lanza: los problemas se informan en las verificaciones. */
export async function validatePdfSignature(
  pdf: Buffer,
  opts: ValidateOptions,
): Promise<ValidationReport> {
  const now = opts.now ?? new Date();
  const checks: ValidationCheck[] = [];
  const add = (key: CheckKey, status: CheckStatus, detail: string) =>
    checks.push({ key, label: LABELS[key], status, detail });
  const finish = (
    signer: SignerInfo | null,
    claimed: string | null,
    count: number,
    subFilter: string | null,
  ): ValidationReport => ({
    result: checks.some((c) => c.status === 'FALLA')
      ? 'INVALIDA'
      : checks.some((c) => c.status === 'NO_VERIFICADO')
        ? 'NO_CONCLUYENTE'
        : 'VALIDA',
    checks,
    signer,
    claimedSigningTime: claimed,
    signatureCount: count,
    subFilter,
    validatedAt: now.toISOString(),
  });

  const sigs = findSignatures(pdf);
  if (!sigs.length) {
    add('ESTRUCTURA', 'FALLA', 'El PDF no contiene una firma electrónica');
    return finish(null, null, 0, null);
  }
  const sig = sigs[sigs.length - 1]!;
  const [a, b, c, d] = sig.byteRange;
  const okSub =
    sig.subFilter === null ||
    ['adbe.pkcs7.detached', 'ETSI.CAdES.detached'].includes(sig.subFilter);
  if (!okSub) {
    add('ESTRUCTURA', 'FALLA', `Tipo de firma no admitido: ${sig.subFilter}`);
    return finish(null, null, sigs.length, sig.subFilter);
  }
  add(
    'ESTRUCTURA',
    'OK',
    `${sigs.length} firma(s) en el PDF; se valida la última (${sig.subFilter ?? 'sin SubFilter'})`,
  );

  // Cobertura: la última firma debe abarcar todo el archivo (ningún cambio posterior)
  if (
    c + d === pdf.length ||
    (c + d < pdf.length && /^\s*$/.test(pdf.subarray(c + d).toString('latin1')))
  )
    add('COBERTURA', 'OK', 'La firma abarca el documento completo');
  else
    add(
      'COBERTURA',
      'FALLA',
      `El documento fue modificado después de firmar (${pdf.length - (c + d)} bytes fuera de la firma)`,
    );

  // Documento base: el PDF firmado comienza con los bytes exactos del informe emitido
  if (opts.basePdf) {
    const base = opts.basePdf;
    const sameBase = pdf.length > base.length && pdf.subarray(0, base.length).equals(base);
    const firstOver = sigs.findIndex((s) => s.byteRange[2] > base.length);
    if (sameBase && firstOver >= 0 && firstOver === sigs.length - 1)
      add('DOCUMENTO', 'OK', 'El PDF firmado contiene, sin cambios, el informe emitido vigente');
    else if (sameBase && firstOver !== sigs.length - 1)
      add('DOCUMENTO', 'FALLA', 'El PDF contiene más de una firma nueva sobre el informe vigente');
    else
      add(
        'DOCUMENTO',
        'FALLA',
        'El PDF firmado no corresponde al informe emitido vigente (debe firmarse el PDF descargado, sin modificarlo)',
      );
  }

  const signed = Buffer.concat([pdf.subarray(a, a + b), pdf.subarray(c, c + d)]);
  let sd: pkijs.SignedData;
  try {
    const asn = asn1js.fromBER(ab(sig.contents));
    if (asn.offset === -1) throw new Error('ASN.1');
    const ci = new pkijs.ContentInfo({ schema: asn.result });
    if (ci.contentType !== pkijs.ContentInfo.SIGNED_DATA) throw new Error('tipo');
    sd = new pkijs.SignedData({ schema: ci.content });
  } catch {
    add('INTEGRIDAD', 'FALLA', 'El contenido de la firma no es un CMS válido');
    return finish(null, null, sigs.length, sig.subFilter);
  }

  let leaf: X509Certificate | null = null;
  try {
    const v = await sd.verify({
      signer: 0,
      data: ab(signed),
      extendedMode: true,
      checkChain: false,
    });
    if (v.signerCertificate)
      leaf = new X509Certificate(Buffer.from(v.signerCertificate.toSchema().toBER(false)));
    if (v.signatureVerified)
      add('INTEGRIDAD', 'OK', 'La firma corresponde exactamente al contenido firmado');
    else add('INTEGRIDAD', 'FALLA', 'La firma no corresponde al contenido (documento alterado)');
  } catch (e) {
    const msg = (e as { message?: string })?.message ?? '';
    const cert = (e as { signerCertificate?: pkijs.Certificate })?.signerCertificate;
    if (cert) leaf = new X509Certificate(Buffer.from(cert.toSchema().toBER(false)));
    add(
      'INTEGRIDAD',
      'FALLA',
      `La firma no se pudo verificar${msg ? ` (${msg.slice(0, 160)})` : ''}`,
    );
  }

  // Fecha declarada por el firmante
  let claimed: string | null = null;
  const attr = sd.signerInfos[0]?.signedAttrs?.attributes.find((x) => x.type === OID_SIGNING_TIME);
  const tv = attr?.values?.[0] as { toDate?: () => Date } | undefined;
  if (tv?.toDate) claimed = tv.toDate().toISOString();
  else claimed = pdfDate(sig.dictM);

  if (!leaf) {
    add('CADENA', 'FALLA', 'La firma no incluye el certificado del firmante');
    return finish(null, claimed, sigs.length, sig.subFilter);
  }

  const pool: X509Certificate[] = [];
  for (const x of sd.certificates ?? [])
    if (x instanceof pkijs.Certificate)
      pool.push(new X509Certificate(Buffer.from(x.toSchema().toBER(false))));
  const anchors: X509Certificate[] = [];
  for (const t of opts.trustAnchors) {
    try {
      anchors.push(parseCertificate(t));
    } catch {
      /* autoridad ilegible: se ignora */
    }
  }

  const { chain, trusted, reason } = buildChain(leaf, pool, anchors);
  if (!anchors.length)
    add('CADENA', 'FALLA', 'No hay autoridades de confianza registradas en la plataforma');
  else if (trusted)
    add(
      'CADENA',
      'OK',
      `Emitido por una autoridad de confianza registrada (${chain.length} certificado(s))`,
    );
  else add('CADENA', 'FALLA', reason ?? 'Cadena de confianza no válida');

  const expired = chain.filter(
    (x) =>
      new Date(x.validTo).getTime() < now.getTime() ||
      new Date(x.validFrom).getTime() > now.getTime(),
  );
  if (expired.length)
    add(
      'VIGENCIA',
      'FALLA',
      `Certificado no vigente: ${expired
        .map((x) => (x.subject.split('\n').find((l) => l.startsWith('CN=')) ?? x.subject).slice(3))
        .join(', ')}`,
    );
  else add('VIGENCIA', 'OK', 'Todos los certificados de la cadena están vigentes');

  // Revocación: sólo si la cadena es de confianza (no se consultan URL de certificados ajenos)
  if (trusted) {
    const states: RevocationState[] = [];
    for (let i = 0; i < chain.length - 1; i++)
      states.push(await checkRevocation(chain[i]!, chain[i + 1]!, now, opts.fetchCrl));
    if (chain.length === 1)
      states.push({ status: 'OK', detail: 'El certificado es una autoridad de confianza' });
    const fail = states.find((s) => s.status === 'FALLA');
    const unknown = states.filter((s) => s.status === 'NO_VERIFICADO');
    if (fail) add('REVOCACION', 'FALLA', fail.detail);
    else if (unknown.length)
      add('REVOCACION', 'NO_VERIFICADO', unknown.map((s) => s.detail).join('; '));
    else add('REVOCACION', 'OK', 'Ningún certificado de la cadena está revocado');
  } else add('REVOCACION', 'NO_VERIFICADO', 'No se consulta sin una cadena de confianza');

  if (opts.signerFingerprints) {
    const fp = fingerprint(leaf.raw);
    if (opts.signerFingerprints.includes(fp))
      add('FIRMANTE', 'OK', 'Certificado registrado y aprobado de quien firma');
    else
      add(
        'FIRMANTE',
        'FALLA',
        'El certificado de la firma no es uno registrado y aprobado de quien firma',
      );
  }

  return finish(signerInfo(leaf), claimed, sigs.length, sig.subFilter);
}
