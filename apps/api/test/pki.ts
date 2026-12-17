/**
 * PKI de PRUEBA para las pruebas automáticas de validación de firmas.
 * Genera una autoridad y certificados ficticios en memoria (nunca se usan fuera de las pruebas)
 * y firma PDF con @signpdf, como lo haría la aplicación de firma del titular.
 */
import { generateKeyPairSync, webcrypto } from 'node:crypto';
import forge from 'node-forge';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import { SignPdf } from '@signpdf/signpdf';
import { P12Signer } from '@signpdf/signer-p12';
import { plainAddPlaceholder } from '@signpdf/placeholder-plain';

pkijs.setEngine(
  'test',
  new pkijs.CryptoEngine({ name: 'test', crypto: webcrypto as unknown as Crypto }),
);

export interface TestCert {
  cert: forge.pki.Certificate;
  key: forge.pki.PrivateKey;
  keyPem: string;
  pem: string;
}

let serial = 1000;
function keys() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    pub: forge.pki.publicKeyFromPem(publicKey),
    key: forge.pki.privateKeyFromPem(privateKey),
    keyPem: privateKey,
  };
}

export function makeCert(opts: {
  cn: string;
  issuer?: TestCert;
  ca?: boolean;
  crlUrl?: string;
  notBefore?: Date;
  notAfter?: Date;
}): TestCert {
  const k = keys();
  const c = forge.pki.createCertificate();
  c.publicKey = k.pub;
  c.serialNumber = (serial++).toString(16).padStart(4, '0');
  c.validity.notBefore = opts.notBefore ?? new Date(Date.now() - 86_400_000);
  c.validity.notAfter = opts.notAfter ?? new Date(Date.now() + 365 * 86_400_000);
  const subject = [
    { name: 'commonName', value: opts.cn },
    { name: 'organizationName', value: 'PSC DE PRUEBA (no válido)' },
  ];
  c.setSubject(subject);
  c.setIssuer(opts.issuer ? opts.issuer.cert.subject.attributes : subject);
  const ext: unknown[] = [
    { name: 'basicConstraints', cA: !!opts.ca, critical: true },
    opts.ca
      ? { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true }
      : { name: 'keyUsage', digitalSignature: true, nonRepudiation: true, critical: true },
    { name: 'subjectKeyIdentifier' },
  ];
  if (opts.crlUrl)
    ext.push({
      name: 'cRLDistributionPoints',
      altNames: [{ type: 6, value: opts.crlUrl }],
    });
  c.setExtensions(ext as never);
  c.sign((opts.issuer?.key ?? k.key) as forge.pki.rsa.PrivateKey, forge.md.sha256.create());
  return { cert: c, key: k.key, keyPem: k.keyPem, pem: forge.pki.certificateToPem(c) };
}

export function p12(signer: TestCert, chain: TestCert[] = []): Buffer {
  const asn = forge.pkcs12.toPkcs12Asn1(
    signer.key,
    [signer.cert, ...chain.map((c) => c.cert)],
    'clave-prueba',
    { algorithm: '3des' },
  );
  return Buffer.from(forge.asn1.toDer(asn).getBytes(), 'binary');
}

/** Firma el PDF agregando una actualización incremental (no altera los bytes originales). */
export async function signPdf(pdf: Buffer, signer: TestCert, chain: TestCert[] = []) {
  const withPh = plainAddPlaceholder({
    pdfBuffer: pdf,
    reason: 'Firma de prueba',
    contactInfo: 'prueba@example.invalid',
    name: 'Firmante de prueba',
    location: 'Prueba',
    signatureLength: 16384,
  });
  const s = new SignPdf();
  return Buffer.from(
    await s.sign(withPh, new P12Signer(p12(signer, chain), { passphrase: 'clave-prueba' })),
  );
}

/** Emite una CRL DER firmada por la autoridad, con los números de serie indicados como revocados. */
export async function makeCrl(
  ca: TestCert,
  revokedSerials: string[] = [],
  nextUpdateMs = 86_400_000,
) {
  const caAsn = asn1js.fromBER(
    new Uint8Array(
      Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(ca.cert)).getBytes(), 'binary'),
    ),
  );
  const caCert = new pkijs.Certificate({ schema: caAsn.result });
  const crl = new pkijs.CertificateRevocationList();
  crl.version = 1;
  crl.issuer = caCert.subject;
  crl.thisUpdate = new pkijs.Time({ type: 0, value: new Date(Date.now() - 60_000) });
  crl.nextUpdate = new pkijs.Time({ type: 0, value: new Date(Date.now() + nextUpdateMs) });
  crl.revokedCertificates = revokedSerials.map(
    (s) =>
      new pkijs.RevokedCertificate({
        userCertificate: new asn1js.Integer({
          valueHex: new Uint8Array(Buffer.from(s, 'hex')).buffer,
        }),
        revocationDate: new pkijs.Time({ type: 0, value: new Date(Date.now() - 30_000) }),
      }),
  );
  const der = Buffer.from(
    ca.keyPem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s/g, ''),
    'base64',
  );
  const key = await webcrypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  await crl.sign(key as unknown as CryptoKey, 'SHA-256');
  return Buffer.from(crl.toSchema(true).toBER(false));
}

export const serialOf = (c: TestCert) => c.cert.serialNumber;
