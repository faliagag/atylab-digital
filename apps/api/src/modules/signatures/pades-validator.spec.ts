import PDFDocument from 'pdfkit';
import { makeCert, makeCrl, serialOf, signPdf, type TestCert } from '../../../test/pki';
import { fingerprint, parseCertificate, validatePdfSignature } from './pades-validator';

function pdf(text: string): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ compress: false });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.text(text);
    doc.end();
  });
}

const CRL_URL = 'http://crl.prueba.invalid/ca.crl';
let ca: TestCert;
let signer: TestCert;
let other: TestCert;
let base: Buffer;
let signed: Buffer;
let crl: Buffer;

const fp = (c: TestCert) => fingerprint(parseCertificate(c.pem).raw);

beforeAll(async () => {
  ca = makeCert({ cn: 'CA de prueba', ca: true });
  signer = makeCert({ cn: 'Firmante Uno', issuer: ca, crlUrl: CRL_URL });
  other = makeCert({ cn: 'Otra persona', issuer: ca, crlUrl: CRL_URL });
  base = await pdf('Informe de prueba ATY-INF-2026-00001');
  signed = await signPdf(base, signer, [ca]);
  crl = await makeCrl(ca);
});

const fetchCrl = async (url: string) => (url === CRL_URL ? crl : null);

describe('validatePdfSignature', () => {
  it('declara VÁLIDA una firma íntegra, de confianza, vigente, no revocada y del firmante', async () => {
    const r = await validatePdfSignature(signed, {
      trustAnchors: [ca.pem],
      basePdf: base,
      signerFingerprints: [fp(signer)],
      fetchCrl,
    });
    expect(r.checks.filter((c) => c.status !== 'OK')).toEqual([]);
    expect(r.result).toBe('VALIDA');
    expect(r.signer?.subject).toContain('CN=Firmante Uno');
    expect(r.claimedSigningTime).not.toBeNull();
  });

  it('PDF sin firma → INVÁLIDA', async () => {
    const r = await validatePdfSignature(base, { trustAnchors: [ca.pem] });
    expect(r.result).toBe('INVALIDA');
    expect(r.checks[0]!.key).toBe('ESTRUCTURA');
  });

  it('detecta un byte alterado dentro del contenido firmado', async () => {
    const t = Buffer.from(signed);
    const i = t.indexOf('/Producer');
    expect(i).toBeGreaterThan(0);
    t[i + 3] = 'X'.charCodeAt(0);
    const r = await validatePdfSignature(t, { trustAnchors: [ca.pem], fetchCrl });
    expect(r.result).toBe('INVALIDA');
    expect(r.checks.find((c) => c.key === 'INTEGRIDAD')?.status).toBe('FALLA');
  });

  it('detecta cambios agregados después de firmar', async () => {
    const t = Buffer.concat([signed, Buffer.from('\n1 0 obj\n<< /Evil true >>\nendobj\n')]);
    const r = await validatePdfSignature(t, { trustAnchors: [ca.pem], fetchCrl });
    expect(r.checks.find((c) => c.key === 'COBERTURA')?.status).toBe('FALLA');
    expect(r.result).toBe('INVALIDA');
  });

  it('rechaza un PDF firmado que no es el informe emitido', async () => {
    const otherPdf = await signPdf(await pdf('Otro documento'), signer, [ca]);
    const r = await validatePdfSignature(otherPdf, {
      trustAnchors: [ca.pem],
      basePdf: base,
      fetchCrl,
    });
    expect(r.checks.find((c) => c.key === 'DOCUMENTO')?.status).toBe('FALLA');
  });

  it('autoridad no registrada → cadena FALLA', async () => {
    const foreign = makeCert({ cn: 'Otra CA', ca: true });
    const r = await validatePdfSignature(signed, { trustAnchors: [foreign.pem], fetchCrl });
    expect(r.checks.find((c) => c.key === 'CADENA')?.status).toBe('FALLA');
    expect(r.result).toBe('INVALIDA');
  });

  it('certificado de otra persona → firmante FALLA', async () => {
    const r = await validatePdfSignature(signed, {
      trustAnchors: [ca.pem],
      signerFingerprints: [fp(other)],
      fetchCrl,
    });
    expect(r.checks.find((c) => c.key === 'FIRMANTE')?.status).toBe('FALLA');
  });

  it('certificado revocado → INVÁLIDA', async () => {
    const revoked = await makeCrl(ca, [serialOf(signer)]);
    const r = await validatePdfSignature(signed, {
      trustAnchors: [ca.pem],
      fetchCrl: async () => revoked,
    });
    expect(r.checks.find((c) => c.key === 'REVOCACION')?.status).toBe('FALLA');
    expect(r.result).toBe('INVALIDA');
  });

  it('CRL no disponible → NO CONCLUYENTE (nunca válida)', async () => {
    const r = await validatePdfSignature(signed, {
      trustAnchors: [ca.pem],
      fetchCrl: async () => null,
    });
    expect(r.result).toBe('NO_CONCLUYENTE');
  });

  it('CRL firmada por otra autoridad no se acepta', async () => {
    const foreign = makeCert({ cn: 'Otra CA', ca: true });
    const fake = await makeCrl(foreign);
    const r = await validatePdfSignature(signed, {
      trustAnchors: [ca.pem],
      fetchCrl: async () => fake,
    });
    expect(r.checks.find((c) => c.key === 'REVOCACION')?.status).toBe('NO_VERIFICADO');
  });

  it('certificado vencido → vigencia FALLA', async () => {
    const old = makeCert({
      cn: 'Vencido',
      issuer: ca,
      notBefore: new Date(Date.now() - 400 * 86_400_000),
      notAfter: new Date(Date.now() - 86_400_000),
    });
    const s = await signPdf(base, old, [ca]);
    const r = await validatePdfSignature(s, { trustAnchors: [ca.pem], fetchCrl });
    expect(r.checks.find((c) => c.key === 'VIGENCIA')?.status).toBe('FALLA');
  });

  it('segunda firma sobre un PDF ya firmado: valida la nueva sobre el firmado vigente', async () => {
    const second = await signPdf(signed, other, [ca]);
    const r = await validatePdfSignature(second, {
      trustAnchors: [ca.pem],
      basePdf: signed,
      signerFingerprints: [fp(other)],
      fetchCrl,
    });
    expect(r.signatureCount).toBe(2);
    expect(r.result).toBe('VALIDA');
  });
});
