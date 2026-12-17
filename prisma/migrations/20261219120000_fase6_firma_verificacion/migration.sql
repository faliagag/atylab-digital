-- Fase 6: firma electrónica (validación de PDF firmados por su titular) y verificación pública.

-- CreateEnum
CREATE TYPE "SignerCertificateStatus" AS ENUM ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'REVOCADO');

-- CreateEnum
CREATE TYPE "SignatureResult" AS ENUM ('VALIDA', 'INVALIDA', 'NO_CONCLUYENTE');

-- CreateTable
CREATE TABLE "signature_trust_anchors" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "certificate_pem" TEXT NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "subject" VARCHAR(1000) NOT NULL,
    "valid_from" TIMESTAMPTZ(6) NOT NULL,
    "valid_to" TIMESTAMPTZ(6) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "signature_trust_anchors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signer_certificates" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "certificate_pem" TEXT NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "subject" VARCHAR(1000) NOT NULL,
    "issuer" VARCHAR(1000) NOT NULL,
    "serial_number" VARCHAR(100) NOT NULL,
    "valid_from" TIMESTAMPTZ(6) NOT NULL,
    "valid_to" TIMESTAMPTZ(6) NOT NULL,
    "status" "SignerCertificateStatus" NOT NULL DEFAULT 'PENDIENTE',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "signer_certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_signatures" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "signer_id" UUID NOT NULL,
    "signer_certificate_id" UUID,
    "file_id" UUID NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "base_sha256" CHAR(64) NOT NULL,
    "result" "SignatureResult" NOT NULL,
    "checks" JSONB NOT NULL,
    "certificate_subject" VARCHAR(1000),
    "claimed_signing_time" TIMESTAMPTZ(6),
    "validated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "signature_trust_anchors_fingerprint_key" ON "signature_trust_anchors"("fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "signer_certificates_fingerprint_key" ON "signer_certificates"("fingerprint");

-- CreateIndex
CREATE INDEX "signer_certificates_user_id_idx" ON "signer_certificates"("user_id");

-- CreateIndex
CREATE INDEX "signer_certificates_status_idx" ON "signer_certificates"("status");

-- CreateIndex
CREATE INDEX "report_signatures_signer_id_idx" ON "report_signatures"("signer_id");

-- CreateIndex
CREATE UNIQUE INDEX "report_signatures_report_id_sequence_key" ON "report_signatures"("report_id", "sequence");

-- AddForeignKey
ALTER TABLE "signature_trust_anchors" ADD CONSTRAINT "signature_trust_anchors_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signer_certificates" ADD CONSTRAINT "signer_certificates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signer_certificates" ADD CONSTRAINT "signer_certificates_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_signatures" ADD CONSTRAINT "report_signatures_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "test_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_signatures" ADD CONSTRAINT "report_signatures_signer_id_fkey" FOREIGN KEY ("signer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_signatures" ADD CONSTRAINT "report_signatures_signer_certificate_id_fkey" FOREIGN KEY ("signer_certificate_id") REFERENCES "signer_certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_signatures" ADD CONSTRAINT "report_signatures_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===== Protecciones =====
ALTER TABLE "signer_certificates" ADD CONSTRAINT "signer_certificates_reviewer_chk"
  CHECK (reviewed_by_id IS NULL OR reviewed_by_id <> user_id);
ALTER TABLE "signer_certificates" ADD CONSTRAINT "signer_certificates_dates_chk" CHECK (valid_to > valid_from);
ALTER TABLE "report_signatures" ADD CONSTRAINT "report_signatures_sequence_chk" CHECK (sequence > 0);

-- No se eliminan certificados, autoridades ni firmas.
CREATE TRIGGER signer_certificates_no_delete BEFORE DELETE ON "signer_certificates"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER signature_trust_anchors_no_delete BEFORE DELETE ON "signature_trust_anchors"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- El certificado (y quién lo aprobó) no cambia. PENDIENTE → APROBADO/RECHAZADO; APROBADO → REVOCADO.
CREATE OR REPLACE FUNCTION atylab_protect_signer_certificate() RETURNS trigger AS $$
BEGIN
  IF NEW.certificate_pem <> OLD.certificate_pem OR NEW.fingerprint <> OLD.fingerprint OR NEW.user_id <> OLD.user_id THEN
    RAISE EXCEPTION 'El certificado registrado no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'PENDIENTE' AND NEW.status IN ('APROBADO', 'RECHAZADO'))
    OR (OLD.status = 'APROBADO' AND NEW.status = 'REVOCADO')) THEN
    RAISE EXCEPTION 'Transición de estado no permitida para el certificado' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'PENDIENTE' AND (NEW.reviewed_by_id IS DISTINCT FROM OLD.reviewed_by_id
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at) THEN
    RAISE EXCEPTION 'Los datos de aprobación no se modifican' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER signer_certificates_protect BEFORE UPDATE ON "signer_certificates"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_signer_certificate();

-- Autoridad: el certificado no cambia (sólo nombre y activación).
CREATE OR REPLACE FUNCTION atylab_protect_trust_anchor() RETURNS trigger AS $$
BEGIN
  IF NEW.certificate_pem <> OLD.certificate_pem OR NEW.fingerprint <> OLD.fingerprint THEN
    RAISE EXCEPTION 'El certificado de la autoridad no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER signature_trust_anchors_protect BEFORE UPDATE ON "signature_trust_anchors"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_trust_anchor();

-- Firma de informe: no se elimina; el archivo firmado no cambia. Sólo una validación
-- NO_CONCLUYENTE puede revalidarse (resultado, verificaciones y fecha de validación).
CREATE OR REPLACE FUNCTION atylab_protect_report_signature() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las firmas de informes no se eliminan' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.result <> 'NO_CONCLUYENTE' THEN
    RAISE EXCEPTION 'Una firma validada no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.report_id <> OLD.report_id OR NEW.sequence <> OLD.sequence OR NEW.signer_id <> OLD.signer_id
     OR NEW.file_id <> OLD.file_id OR NEW.sha256 <> OLD.sha256 OR NEW.base_sha256 <> OLD.base_sha256
     OR NEW.signer_certificate_id IS DISTINCT FROM OLD.signer_certificate_id
     OR NEW.certificate_subject IS DISTINCT FROM OLD.certificate_subject
     OR NEW.claimed_signing_time IS DISTINCT FROM OLD.claimed_signing_time THEN
    RAISE EXCEPTION 'El PDF firmado y sus datos no se modifican' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_signatures_protect BEFORE UPDATE OR DELETE ON "report_signatures"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_report_signature();

-- Sólo se firman informes emitidos.
CREATE OR REPLACE FUNCTION atylab_check_report_signature() RETURNS trigger AS $$
DECLARE st "ReportStatus";
BEGIN
  SELECT status INTO st FROM test_reports WHERE id = NEW.report_id;
  IF st IS DISTINCT FROM 'EMITIDO' THEN
    RAISE EXCEPTION 'Sólo se firma un informe emitido' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_signatures_check BEFORE INSERT ON "report_signatures"
  FOR EACH ROW EXECUTE FUNCTION atylab_check_report_signature();
