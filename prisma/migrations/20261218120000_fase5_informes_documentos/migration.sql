-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('BORRADOR', 'EMITIDO', 'REEMPLAZADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('MANUAL', 'PROCEDIMIENTO', 'INSTRUCTIVO', 'FORMULARIO', 'REGISTRO', 'EXTERNO');

-- CreateEnum
CREATE TYPE "DocumentVersionStatus" AS ENUM ('BORRADOR', 'VIGENTE', 'OBSOLETA', 'RECHAZADA');

-- CreateTable
CREATE TABLE "stored_files" (
    "id" UUID NOT NULL,
    "storage_key" VARCHAR(200) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(120) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_reports" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "work_order_id" UUID NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'BORRADOR',
    "title" VARCHAR(200) NOT NULL,
    "observations" VARCHAR(4000),
    "prepared_by_id" UUID,
    "prepared_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issued_by_id" UUID,
    "issued_at" TIMESTAMPTZ(6),
    "file_id" UUID,
    "sha256" CHAR(64),
    "verification_code" VARCHAR(20) NOT NULL,
    "supersedes_id" UUID,
    "revision_reason" VARCHAR(1000),
    "cancel_reason" VARCHAR(1000),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "test_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_report_runs" (
    "report_id" UUID NOT NULL,
    "test_run_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "test_report_runs_pkey" PRIMARY KEY ("report_id","test_run_id")
);

-- CreateTable
CREATE TABLE "controlled_documents" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "type" "DocumentType" NOT NULL,
    "area" VARCHAR(80),
    "owner_id" UUID,
    "review_months" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "controlled_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "file_id" UUID NOT NULL,
    "change_summary" VARCHAR(1000) NOT NULL,
    "status" "DocumentVersionStatus" NOT NULL DEFAULT 'BORRADOR',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "effective_at" DATE,
    "obsoleted_at" TIMESTAMPTZ(6),
    "reject_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_storage_key_key" ON "stored_files"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "test_reports_verification_code_key" ON "test_reports"("verification_code");

-- CreateIndex
CREATE UNIQUE INDEX "test_reports_supersedes_id_key" ON "test_reports"("supersedes_id");

-- CreateIndex
CREATE INDEX "test_reports_work_order_id_idx" ON "test_reports"("work_order_id");

-- CreateIndex
CREATE INDEX "test_reports_status_idx" ON "test_reports"("status");

-- CreateIndex
CREATE UNIQUE INDEX "test_reports_code_revision_key" ON "test_reports"("code", "revision");

-- CreateIndex
CREATE INDEX "test_report_runs_test_run_id_idx" ON "test_report_runs"("test_run_id");

-- CreateIndex
CREATE UNIQUE INDEX "controlled_documents_code_key" ON "controlled_documents"("code");

-- CreateIndex
CREATE INDEX "controlled_documents_type_idx" ON "controlled_documents"("type");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_number_key" ON "document_versions"("document_id", "number");

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_prepared_by_id_fkey" FOREIGN KEY ("prepared_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "test_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_report_runs" ADD CONSTRAINT "test_report_runs_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "test_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_report_runs" ADD CONSTRAINT "test_report_runs_test_run_id_fkey" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controlled_documents" ADD CONSTRAINT "controlled_documents_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "controlled_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =============================================================================
-- Protecciones de integridad (Fase 5)
-- =============================================================================

ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_size_chk" CHECK (size > 0);
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_revision_chk" CHECK (revision >= 0);
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_issued_chk"
  CHECK (status = 'BORRADOR' OR status = 'ANULADO' OR (file_id IS NOT NULL AND sha256 IS NOT NULL AND issued_at IS NOT NULL));
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_number_chk" CHECK (number > 0);
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_approver_chk"
  CHECK (approved_by_id IS NULL OR approved_by_id <> created_by_id);
ALTER TABLE "controlled_documents" ADD CONSTRAINT "controlled_documents_review_chk"
  CHECK (review_months IS NULL OR review_months BETWEEN 1 AND 120);

-- Una sola versión vigente por documento.
CREATE UNIQUE INDEX "document_versions_vigente_uq" ON "document_versions" ("document_id") WHERE status = 'VIGENTE';

-- Archivos almacenados: inmutables (el contenido se identifica por su SHA-256).
CREATE TRIGGER stored_files_immutable BEFORE UPDATE OR DELETE ON "stored_files"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER test_reports_no_delete BEFORE DELETE ON "test_reports"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER controlled_documents_no_delete BEFORE DELETE ON "controlled_documents"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Informe emitido: su contenido queda congelado. Sólo puede pasar a REEMPLAZADO o ANULADO.
CREATE OR REPLACE FUNCTION atylab_protect_report() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('ANULADO', 'REEMPLAZADO') THEN
    RAISE EXCEPTION 'Un informe anulado o reemplazado no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'EMITIDO' AND (
       NEW.status NOT IN ('EMITIDO', 'REEMPLAZADO', 'ANULADO')
    OR NEW.code <> OLD.code OR NEW.revision <> OLD.revision OR NEW.work_order_id <> OLD.work_order_id
    OR NEW.title <> OLD.title OR NEW.observations IS DISTINCT FROM OLD.observations
    OR NEW.file_id IS DISTINCT FROM OLD.file_id OR NEW.sha256 IS DISTINCT FROM OLD.sha256
    OR NEW.issued_by_id IS DISTINCT FROM OLD.issued_by_id OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
    OR NEW.verification_code <> OLD.verification_code
    OR NEW.prepared_by_id IS DISTINCT FROM OLD.prepared_by_id) THEN
    RAISE EXCEPTION 'Un informe emitido es inmutable: emita una nueva revisión' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'EMITIDO' AND OLD.status = 'BORRADOR' AND NEW.issued_by_id = NEW.prepared_by_id THEN
    RAISE EXCEPTION 'El informe lo emite una persona distinta de quien lo preparó' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER test_reports_protect BEFORE UPDATE ON "test_reports"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_report();

-- Los ensayos de un informe sólo cambian mientras está en borrador.
CREATE OR REPLACE FUNCTION atylab_protect_report_runs() RETURNS trigger AS $$
DECLARE st "ReportStatus";
BEGIN
  SELECT status INTO st FROM test_reports WHERE id = COALESCE(NEW.report_id, OLD.report_id);
  IF st IS DISTINCT FROM 'BORRADOR' THEN
    RAISE EXCEPTION 'Los ensayos de un informe emitido no se modifican' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER test_report_runs_protect BEFORE INSERT OR UPDATE OR DELETE ON "test_report_runs"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_report_runs();

-- Versiones de documentos: una versión aprobada no cambia de contenido; sólo VIGENTE → OBSOLETA.
CREATE OR REPLACE FUNCTION atylab_protect_document_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las versiones de documentos no se eliminan' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.file_id <> OLD.file_id OR NEW.number <> OLD.number OR NEW.document_id <> OLD.document_id
     OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id THEN
    RAISE EXCEPTION 'El contenido de una versión de documento no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('OBSOLETA', 'RECHAZADA') OR (OLD.status = 'VIGENTE' AND NEW.status NOT IN ('VIGENTE', 'OBSOLETA')) THEN
    RAISE EXCEPTION 'Transición de estado no permitida para la versión del documento' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'VIGENTE' AND (NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.change_summary <> OLD.change_summary) THEN
    RAISE EXCEPTION 'Los datos de aprobación no se modifican' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER document_versions_protect BEFORE UPDATE OR DELETE ON "document_versions"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_document_version();
