# Firma electrónica avanzada (FEA) — diseño y requisitos

Estado: **diseño (Fase 0)**. Implementación en la **Fase 6**. Nada de este módulo está operativo todavía y la plataforma **no** declara firmas válidas.

## Marco legal (a confirmar con asesoría legal antes de producción)

- Ley N° 19.799 sobre documentos electrónicos, firma electrónica y servicios de certificación, y su reglamento ([BCN](https://www.bcn.cl/leychile/navegar?idLey=19799), [reglamento](https://www.bcn.cl/leychile/navegar?idNorma=201668)).
- La FEA debe emitirse por un **Prestador de Servicios de Certificación (PSC) acreditado** por la Entidad Acreditadora de la Subsecretaría de Economía ([ChileAtiende, ficha 3664](https://www.chileatiende.gob.cl/fichas/3664)).
- Pendiente Fase 6: revisar modificaciones normativas recientes publicadas en el Diario Oficial y la nómina vigente de PSC acreditados en la fuente oficial. **No se incluye aquí una lista de proveedores** para no publicar información no verificada.

## Principios no negociables

1. Una imagen de firma **no** es FEA. Autenticarse en la plataforma o "aceptar" un documento **no** es firmar.
2. Cada firmante usa **su propio certificado**. La plataforma **nunca** almacena ni solicita claves privadas.
3. Una firma se declara válida sólo tras validar: integridad criptográfica, cadena de confianza, vigencia, revocación (OCSP/CRL) e identidad del firmante.
4. El PDF firmado es el documento oficial y **nunca** se modifica; toda corrección genera una nueva versión del informe.

## Flujo objetivo (sección 13.3)

Informe aprobado → versión congelada → SHA-256 → solicitud de firma → autenticación del titular ante su PSC/dispositivo → firma PAdES → validación del PDF firmado → evidencia → emisión → URL y QR de verificación (identificador aleatorio no secuencial).

## Arquitectura del adaptador (`packages/signature-engine`)

```ts
interface SignatureProvider {
  id: string; // p. ej. 'token-pkcs11', 'remoto-<psc>'
  capabilities(): { pades: boolean; remote: boolean; token: boolean; timestamp: boolean };
  requestSignature(input: {
    documentSha256: string;
    pdf: Buffer;
    signerId: string;
  }): Promise<SignatureSession>;
  completeSignature(sessionId: string): Promise<{ signedPdf: Buffer; evidence: RawEvidence }>;
}
interface SignatureValidator {
  // independiente del proveedor
  validate(pdf: Buffer): Promise<ValidationReport>; // integridad, cadena, OCSP/CRL, TSA, cambios posteriores
}
```

Mecanismos a evaluar en Fase 6 (no todos los certificados permiten todos): firma con token criptográfico/dispositivo del titular (aplicación local o del PSC), firma remota/centralizada ofrecida por el PSC, y sellado de tiempo (TSA) cuando esté disponible.

## Estados de validación que distinguirá la plataforma

Firma criptográficamente válida · certificado vigente · certificado revocado · certificado expirado · validación desconocida/no concluyente · documento modificado después de firmar.

## Insumos externos necesarios (los debe entregar ATYLAB)

| Insumo                                                                                                                         | Para qué                          |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| PSC acreditado elegido y tipo de certificado de cada firmante (token, remoto)                                                  | Definir el adaptador real         |
| Documentación técnica oficial del PSC (API de firma remota, SDK o aplicación) y ambiente de pruebas con credenciales de prueba | Implementar y probar sin simular  |
| Certificados raíz/intermedios del PSC y URLs OCSP/CRL                                                                          | Validación de cadena y revocación |
| Servicio de sellado de tiempo (si se contrata)                                                                                 | Evidencia temporal confiable      |
| Política de publicación de informes en `verificar.atylab.cl` (qué datos mostrar, si se permite descarga)                       | Portal público                    |
