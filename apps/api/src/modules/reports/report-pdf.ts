import PDFDocument from 'pdfkit';
import { formatDateTime, formatDay, formatDecimal, formatRut } from '@atylab/validation';

export interface ReportPdfData {
  draft: boolean;
  code: string;
  revision: number;
  title: string;
  observations: string | null;
  verificationCode: string;
  /** URL del portal público de verificación de este informe (null en borradores). */
  verificationUrl: string | null;
  /** Código QR (PNG) con la URL de verificación. */
  qrPng: Buffer | null;
  issuedAt: Date | null;
  issuedBy: string | null;
  preparedBy: string | null;
  supersedes: { code: string; revision: number; reason: string | null } | null;
  organization: {
    legalName: string;
    tradeName?: string;
    rut?: string;
    address?: string;
    commune?: string;
    city?: string;
    phone?: string;
    email?: string;
    website?: string;
  };
  statement: string;
  client: { legalName: string; rut: string | null };
  project: string | null;
  workOrder: string;
  samples: {
    code: string;
    description: string;
    clientReference: string | null;
    type: string;
    receivedAt: Date;
    samplingDate: Date | null;
    samplingLocation: string | null;
    condition: string;
    runs: {
      code: string;
      method: string;
      normReference: string | null;
      methodVersion: number;
      recordedAt: Date | null;
      performedBy: string | null;
      reviewedBy: string | null;
      reviewedAt: Date | null;
      conditions: string | null;
      observations: string | null;
      supersedes: string | null;
      results: { label: string; value: string; decimals: number; unit: string | null }[];
      equipment: { code: string; name: string; certificate: string | null; dueAt: Date | null }[];
    }[];
  }[];
}

const CONDITION: Record<string, string> = {
  ADECUADA: 'Adecuada',
  CON_OBSERVACIONES: 'Con observaciones',
  NO_ADECUADA: 'No adecuada',
};
const PRIMARY = '#1B3A5C';
const MUTED = '#5B6B7C';
const day = (d: Date | null) =>
  d
    ? new Intl.DateTimeFormat('es-CL', {
        timeZone: 'America/Santiago',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
        .format(d)
        .replace(/\//g, '-')
    : '—';

/**
 * Genera el PDF del informe de ensayo. Sólo texto e información registrada en el sistema:
 * no agrega firmas ni sellos (la firma electrónica se incorpora con un proveedor acreditado).
 */
export function renderReportPdf(data: ReportPdfData): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 50, bottom: 70, left: 50, right: 50 },
    bufferPages: true,
    info: {
      Title: `Informe de ensayo ${data.code} rev. ${data.revision}`,
      Author: data.organization.legalName,
      Subject: data.title,
      Creator: 'ATYLAB DIGITAL',
      Producer: 'ATYLAB DIGITAL',
      CreationDate: data.issuedAt ?? new Date(0),
      ModDate: data.issuedAt ?? new Date(0),
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - 100;
  const org = data.organization;

  // Encabezado
  doc
    .fillColor(PRIMARY)
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(org.tradeName || org.legalName);
  doc.font('Helvetica').fontSize(8).fillColor(MUTED);
  const orgLines = [
    org.tradeName ? org.legalName : null,
    org.rut ? `RUT ${formatRut(org.rut)}` : null,
    [org.address, org.commune, org.city].filter(Boolean).join(', ') || null,
    [org.phone, org.email, org.website].filter(Boolean).join(' · ') || null,
  ].filter(Boolean) as string[];
  orgLines.forEach((l) => doc.text(l));
  doc.moveDown(0.8);
  doc
    .fillColor(PRIMARY)
    .font('Helvetica-Bold')
    .fontSize(16)
    .text('INFORME DE ENSAYO', { align: 'center' });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#000')
    .text(`${data.code}  ·  Revisión ${data.revision}`, { align: 'center' });
  doc.moveDown(0.6);

  const facts = (rows: [string, string | null | undefined][]) => {
    for (const [k, v] of rows) {
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(k, 50, y, { width: 130 });
      doc
        .font('Helvetica')
        .fillColor('#000')
        .text(v || '—', 185, y, { width: width - 135 });
      doc.moveDown(0.15);
    }
  };
  const section = (t: string, keep = 160) => {
    if (doc.y > doc.page.height - keep) doc.addPage();
    doc.moveDown(0.6);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(PRIMARY).text(t, 50);
    doc
      .moveTo(50, doc.y + 2)
      .lineTo(50 + width, doc.y + 2)
      .strokeColor('#C9D3DD')
      .lineWidth(0.7)
      .stroke();
    doc.moveDown(0.5);
  };

  facts([
    ['Asunto', data.title],
    [
      'Cliente',
      `${data.client.legalName}${data.client.rut ? ` (RUT ${formatRut(data.client.rut)})` : ''}`,
    ],
    ['Obra', data.project],
    ['Orden de trabajo', data.workOrder],
    ['Fecha de emisión', data.issuedAt ? day(data.issuedAt) : 'Borrador sin emitir'],
    ['Código de verificación', data.verificationCode],
  ]);
  if (data.supersedes) {
    doc.moveDown(0.4);
    doc
      .font('Helvetica-Oblique')
      .fontSize(9)
      .fillColor('#8A5A00')
      .text(
        `Este informe reemplaza al informe ${data.supersedes.code} revisión ${data.supersedes.revision}.` +
          (data.supersedes.reason ? ` Motivo: ${data.supersedes.reason}` : ''),
        50,
        doc.y,
        { width },
      );
  }

  for (const s of data.samples) {
    section(`Muestra ${s.code}`, 300);
    facts([
      ['Identificación', [s.description, s.clientReference].filter(Boolean).join(' · ')],
      ['Tipo de muestra', s.type],
      [
        'Muestreo',
        [s.samplingDate ? formatDateTime(s.samplingDate) : null, s.samplingLocation]
          .filter(Boolean)
          .join(' · ') || null,
      ],
      [
        'Recepción',
        `${formatDateTime(s.receivedAt)} · condición ${CONDITION[s.condition] ?? s.condition}`,
      ],
    ]);
    for (const r of s.runs) {
      if (doc.y > doc.page.height - 200) doc.addPage();
      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#000')
        .text(r.method, 50, doc.y, { width });
      doc.moveDown(0.2);
      facts([
        ['Referencia del método', r.normReference],
        [
          'Ensayo',
          `${r.code} · versión del método ${r.methodVersion}${r.supersedes ? ` · corrige a ${r.supersedes}` : ''}`,
        ],
        [
          'Ejecutado',
          [r.performedBy, r.recordedAt ? formatDateTime(r.recordedAt) : null]
            .filter(Boolean)
            .join(' · ') || null,
        ],
        [
          'Revisado',
          [r.reviewedBy, r.reviewedAt ? formatDateTime(r.reviewedAt) : null]
            .filter(Boolean)
            .join(' · ') || null,
        ],
        ['Condiciones', r.conditions],
      ]);
      // Tabla de resultados
      doc.moveDown(0.3);
      const cols = [50, 330, 450];
      let y = doc.y;
      doc.rect(50, y - 2, width, 16).fill('#EEF2F6');
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(9);
      doc.text('Resultado', cols[0]! + 4, y + 2);
      doc.text('Valor', cols[1]!, y + 2, { width: 110, align: 'right' });
      doc.text('Unidad', cols[2]! + 8, y + 2);
      y += 18;
      doc.font('Helvetica').fillColor('#000');
      for (const x of r.results) {
        doc.text(x.label, cols[0]! + 4, y, { width: 270 });
        doc
          .font('Helvetica-Bold')
          .text(formatDecimal(x.value, x.decimals), cols[1]!, y, { width: 110, align: 'right' });
        doc.font('Helvetica').text(x.unit ?? '', cols[2]! + 8, y);
        y += 15;
      }
      doc.y = y + 2;
      if (r.equipment.length) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(MUTED)
          .text('Equipos utilizados', 50, doc.y);
        doc.font('Helvetica').fillColor('#000');
        for (const e of r.equipment)
          doc.text(
            `${e.code} · ${e.name}${e.certificate ? ` · certificado ${e.certificate}, vigente hasta ${formatDay(e.dueAt)}` : ''}`,
            { width },
          );
      }
      if (r.observations) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(MUTED)
          .text('Observaciones del ensayo', 50, doc.y + 4);
        doc.font('Helvetica').fillColor('#000').text(r.observations, { width });
      }
    }
  }

  if (data.observations) {
    section('Observaciones');
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#000')
      .text(data.observations, 50, doc.y, { width });
  }

  section('Emisión');
  facts([
    ['Preparado por', data.preparedBy],
    ['Emitido por', data.issuedBy ? `${data.issuedBy} · ${formatDateTime(data.issuedAt)}` : null],
  ]);
  doc.moveDown(0.4);
  if (data.verificationUrl) {
    if (doc.y > doc.page.height - 170) doc.addPage();
    const top = doc.y;
    const qr = 78;
    if (data.qrPng) doc.image(data.qrPng, 50, top, { width: qr, height: qr });
    const x = data.qrPng ? 50 + qr + 12 : 50;
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#000')
      .text('Verificación', x, top + 4, { width: width - (x - 50) });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(MUTED)
      .text(
        'Verifique la autenticidad de este informe, su estado vigente y sus firmas electrónicas en:',
        { width: width - (x - 50) },
      )
      .fillColor(PRIMARY)
      .text(data.verificationUrl, { width: width - (x - 50), link: data.verificationUrl })
      .fillColor(MUTED)
      .text(`Código de verificación: ${data.verificationCode}`, { width: width - (x - 50) });
    doc.y = Math.max(doc.y, top + qr) + 6;
  }
  doc
    .font('Helvetica-Oblique')
    .fontSize(8)
    .fillColor(MUTED)
    .text(data.statement || '', 50, doc.y, { width });

  // Pie de página y marca de borrador en cada página
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    if (data.draft) {
      doc.save();
      doc.rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] });
      doc
        .font('Helvetica-Bold')
        .fontSize(60)
        .fillColor('#C0392B')
        .opacity(0.15)
        .text('BORRADOR', 0, doc.page.height / 2 - 40, {
          width: doc.page.width,
          align: 'center',
          lineBreak: false,
        });
      doc.restore();
      doc.opacity(1);
    }
    const bottom = doc.page.height - 45;
    doc.page.margins.bottom = 0;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(
        `${data.code} rev. ${data.revision}${data.draft ? ' · BORRADOR SIN VALIDEZ' : ''}`,
        50,
        bottom,
        {
          width: width / 2,
          lineBreak: false,
        },
      )
      .text(`Página ${i - range.start + 1} de ${range.count}`, 50 + width / 2, bottom, {
        width: width / 2,
        align: 'right',
        lineBreak: false,
      });
  }
  doc.end();
  return done;
}
