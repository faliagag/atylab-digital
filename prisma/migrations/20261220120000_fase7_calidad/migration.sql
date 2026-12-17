-- Fase 7: sistema de gestión de calidad (no conformidades, acciones correctivas, quejas, riesgos, auditorías internas, revisión por la dirección).
-- CreateEnum
CREATE TYPE "NonconformitySource" AS ENUM ('TRABAJO_NO_CONFORME', 'QUEJA', 'AUDITORIA_INTERNA', 'AUDITORIA_EXTERNA', 'CONTROL_CALIDAD', 'OTRO');

-- CreateEnum
CREATE TYPE "NonconformityStatus" AS ENUM ('ABIERTA', 'EN_TRATAMIENTO', 'CERRADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "CorrectiveActionStatus" AS ENUM ('PENDIENTE', 'IMPLEMENTADA', 'EFICAZ', 'NO_EFICAZ', 'ANULADA');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('RECIBIDA', 'EN_TRATAMIENTO', 'CERRADA');

-- CreateEnum
CREATE TYPE "ComplaintOutcome" AS ENUM ('PROCEDENTE', 'NO_PROCEDENTE');

-- CreateEnum
CREATE TYPE "RiskKind" AS ENUM ('RIESGO', 'OPORTUNIDAD');

-- CreateEnum
CREATE TYPE "RiskCategory" AS ENUM ('IMPARCIALIDAD', 'CONFIDENCIALIDAD', 'TECNICO', 'OPERACIONAL', 'LEGAL', 'OTRO');

-- CreateEnum
CREATE TYPE "RiskStatus" AS ENUM ('ABIERTO', 'EN_TRATAMIENTO', 'CERRADO');

-- CreateEnum
CREATE TYPE "AuditStatus" AS ENUM ('PLANIFICADA', 'EN_EJECUCION', 'CERRADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "FindingType" AS ENUM ('NO_CONFORMIDAD', 'OBSERVACION', 'OPORTUNIDAD_MEJORA');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('BORRADOR', 'APROBADA');

-- CreateTable
CREATE TABLE "nonconformities" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "source" "NonconformitySource" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "area" VARCHAR(80),
    "detected_at" DATE NOT NULL,
    "containment" VARCHAR(4000),
    "impact" VARCHAR(4000),
    "work_suspended" BOOLEAN NOT NULL DEFAULT false,
    "root_cause" VARCHAR(4000),
    "requires_corrective_action" BOOLEAN,
    "status" "NonconformityStatus" NOT NULL DEFAULT 'ABIERTA',
    "close_note" VARCHAR(2000),
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "nonconformities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nonconformity_reports" (
    "nonconformity_id" UUID NOT NULL,
    "report_id" UUID NOT NULL,

    CONSTRAINT "nonconformity_reports_pkey" PRIMARY KEY ("nonconformity_id","report_id")
);

-- CreateTable
CREATE TABLE "corrective_actions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "nonconformity_id" UUID NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "responsible_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "CorrectiveActionStatus" NOT NULL DEFAULT 'PENDIENTE',
    "implementation_note" VARCHAR(2000),
    "implemented_at" TIMESTAMPTZ(6),
    "verification_note" VARCHAR(2000),
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "corrective_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "complaints" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "client_id" UUID,
    "complainant_name" VARCHAR(160) NOT NULL,
    "contact" VARCHAR(200),
    "channel" VARCHAR(60) NOT NULL,
    "received_at" DATE NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "report_id" UUID,
    "handler_id" UUID,
    "acknowledged_at" DATE,
    "investigation" VARCHAR(4000),
    "outcome" "ComplaintOutcome",
    "response" VARCHAR(4000),
    "status" "ComplaintStatus" NOT NULL DEFAULT 'RECIBIDA',
    "nonconformity_id" UUID,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risks" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "kind" "RiskKind" NOT NULL,
    "category" "RiskCategory" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "likelihood" INTEGER NOT NULL,
    "impact" INTEGER NOT NULL,
    "treatment" VARCHAR(4000),
    "residual_likelihood" INTEGER,
    "residual_impact" INTEGER,
    "owner_id" UUID,
    "review_date" DATE,
    "status" "RiskStatus" NOT NULL DEFAULT 'ABIERTO',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "risks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_audits" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "scope" VARCHAR(2000) NOT NULL,
    "criteria" VARCHAR(1000) NOT NULL,
    "area" VARCHAR(80),
    "planned_date" DATE NOT NULL,
    "lead_auditor_id" UUID NOT NULL,
    "auditee_id" UUID,
    "team" VARCHAR(500),
    "status" "AuditStatus" NOT NULL DEFAULT 'PLANIFICADA',
    "started_at" TIMESTAMPTZ(6),
    "conclusions" VARCHAR(4000),
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "internal_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_findings" (
    "id" UUID NOT NULL,
    "audit_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "type" "FindingType" NOT NULL,
    "clause" VARCHAR(60),
    "description" VARCHAR(4000) NOT NULL,
    "evidence" VARCHAR(4000),
    "nonconformity_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "management_reviews" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "review_date" DATE NOT NULL,
    "participants" VARCHAR(1000) NOT NULL,
    "inputs" VARCHAR(8000) NOT NULL,
    "outputs" VARCHAR(8000) NOT NULL,
    "indicators" JSONB,
    "status" "ReviewStatus" NOT NULL DEFAULT 'BORRADOR',
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "management_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nonconformities_code_key" ON "nonconformities"("code");

-- CreateIndex
CREATE INDEX "nonconformities_status_idx" ON "nonconformities"("status");

-- CreateIndex
CREATE INDEX "nonconformity_reports_report_id_idx" ON "nonconformity_reports"("report_id");

-- CreateIndex
CREATE UNIQUE INDEX "corrective_actions_code_key" ON "corrective_actions"("code");

-- CreateIndex
CREATE INDEX "corrective_actions_nonconformity_id_idx" ON "corrective_actions"("nonconformity_id");

-- CreateIndex
CREATE INDEX "corrective_actions_responsible_id_status_idx" ON "corrective_actions"("responsible_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "complaints_code_key" ON "complaints"("code");

-- CreateIndex
CREATE UNIQUE INDEX "complaints_nonconformity_id_key" ON "complaints"("nonconformity_id");

-- CreateIndex
CREATE INDEX "complaints_status_idx" ON "complaints"("status");

-- CreateIndex
CREATE UNIQUE INDEX "risks_code_key" ON "risks"("code");

-- CreateIndex
CREATE INDEX "risks_status_idx" ON "risks"("status");

-- CreateIndex
CREATE UNIQUE INDEX "internal_audits_code_key" ON "internal_audits"("code");

-- CreateIndex
CREATE INDEX "internal_audits_status_idx" ON "internal_audits"("status");

-- CreateIndex
CREATE UNIQUE INDEX "audit_findings_nonconformity_id_key" ON "audit_findings"("nonconformity_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_findings_audit_id_number_key" ON "audit_findings"("audit_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "management_reviews_code_key" ON "management_reviews"("code");

-- AddForeignKey
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformity_reports" ADD CONSTRAINT "nonconformity_reports_nonconformity_id_fkey" FOREIGN KEY ("nonconformity_id") REFERENCES "nonconformities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformity_reports" ADD CONSTRAINT "nonconformity_reports_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "test_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_nonconformity_id_fkey" FOREIGN KEY ("nonconformity_id") REFERENCES "nonconformities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "test_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_handler_id_fkey" FOREIGN KEY ("handler_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_nonconformity_id_fkey" FOREIGN KEY ("nonconformity_id") REFERENCES "nonconformities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risks" ADD CONSTRAINT "risks_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risks" ADD CONSTRAINT "risks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_lead_auditor_id_fkey" FOREIGN KEY ("lead_auditor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_auditee_id_fkey" FOREIGN KEY ("auditee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_findings" ADD CONSTRAINT "audit_findings_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "internal_audits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_findings" ADD CONSTRAINT "audit_findings_nonconformity_id_fkey" FOREIGN KEY ("nonconformity_id") REFERENCES "nonconformities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_findings" ADD CONSTRAINT "audit_findings_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "management_reviews" ADD CONSTRAINT "management_reviews_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "management_reviews" ADD CONSTRAINT "management_reviews_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ===== Protecciones =====
ALTER TABLE "risks" ADD CONSTRAINT "risks_scale_chk" CHECK (
  likelihood BETWEEN 1 AND 5 AND impact BETWEEN 1 AND 5
  AND (residual_likelihood IS NULL OR residual_likelihood BETWEEN 1 AND 5)
  AND (residual_impact IS NULL OR residual_impact BETWEEN 1 AND 5));
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_verifier_chk"
  CHECK (verified_by_id IS NULL OR verified_by_id <> responsible_id);
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_closer_chk"
  CHECK (closed_by_id IS NULL OR created_by_id IS NULL OR closed_by_id <> created_by_id);
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_closer_chk"
  CHECK (closed_by_id IS NULL OR handler_id IS NULL OR closed_by_id <> handler_id);
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_independence_chk"
  CHECK (auditee_id IS NULL OR auditee_id <> lead_auditor_id);
ALTER TABLE "management_reviews" ADD CONSTRAINT "management_reviews_approver_chk"
  CHECK (approved_by_id IS NULL OR created_by_id IS NULL OR approved_by_id <> created_by_id);
ALTER TABLE "audit_findings" ADD CONSTRAINT "audit_findings_number_chk" CHECK (number > 0);

-- Los registros de calidad no se eliminan.
CREATE TRIGGER nonconformities_no_delete BEFORE DELETE ON "nonconformities" FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER corrective_actions_no_delete BEFORE DELETE ON "corrective_actions" FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER complaints_no_delete BEFORE DELETE ON "complaints" FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER risks_no_delete BEFORE DELETE ON "risks" FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER internal_audits_no_delete BEFORE DELETE ON "internal_audits" FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER management_reviews_no_delete BEFORE DELETE ON "management_reviews" FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Estados finales: un registro cerrado, anulado, verificado o aprobado ya no cambia.
CREATE OR REPLACE FUNCTION atylab_protect_final_state() RETURNS trigger AS $$
BEGIN
  IF OLD.status::text = ANY (TG_ARGV) THEN
    RAISE EXCEPTION 'El registro está cerrado y no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER nonconformities_final BEFORE UPDATE ON "nonconformities"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_final_state('CERRADA', 'ANULADA');
CREATE TRIGGER corrective_actions_final BEFORE UPDATE ON "corrective_actions"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_final_state('EFICAZ', 'NO_EFICAZ', 'ANULADA');
CREATE TRIGGER complaints_final BEFORE UPDATE ON "complaints"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_final_state('CERRADA');
CREATE TRIGGER internal_audits_final BEFORE UPDATE ON "internal_audits"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_final_state('CERRADA', 'ANULADA');
CREATE TRIGGER management_reviews_final BEFORE UPDATE ON "management_reviews"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_final_state('APROBADA');

-- Hallazgos: se registran durante la ejecución de la auditoría; después sólo se enlaza su NC.
CREATE OR REPLACE FUNCTION atylab_protect_audit_finding() RETURNS trigger AS $$
DECLARE st "AuditStatus";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Los hallazgos de auditoría no se eliminan' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO st FROM internal_audits WHERE id = NEW.audit_id;
    IF st IS DISTINCT FROM 'EN_EJECUCION' THEN
      RAISE EXCEPTION 'Sólo se registran hallazgos durante la ejecución de la auditoría' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.audit_id <> OLD.audit_id OR NEW.number <> OLD.number OR NEW.type <> OLD.type
     OR NEW.description <> OLD.description OR NEW.clause IS DISTINCT FROM OLD.clause
     OR NEW.evidence IS DISTINCT FROM OLD.evidence
     OR (OLD.nonconformity_id IS NOT NULL AND NEW.nonconformity_id IS DISTINCT FROM OLD.nonconformity_id) THEN
    RAISE EXCEPTION 'Un hallazgo registrado no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_findings_protect BEFORE INSERT OR UPDATE OR DELETE ON "audit_findings"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_audit_finding();

-- Informes afectados: sólo se agregan o quitan mientras la NC no esté cerrada.
CREATE OR REPLACE FUNCTION atylab_protect_nc_reports() RETURNS trigger AS $$
DECLARE st "NonconformityStatus";
BEGIN
  SELECT status INTO st FROM nonconformities WHERE id = COALESCE(NEW.nonconformity_id, OLD.nonconformity_id);
  IF st IN ('CERRADA', 'ANULADA') THEN
    RAISE EXCEPTION 'La no conformidad está cerrada' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER nonconformity_reports_protect BEFORE INSERT OR UPDATE OR DELETE ON "nonconformity_reports"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_nc_reports();
