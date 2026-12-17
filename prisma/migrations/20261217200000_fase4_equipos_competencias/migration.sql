-- CreateEnum
CREATE TYPE "equipment_status" AS ENUM ('OPERATIVO', 'FUERA_DE_SERVICIO', 'DADO_DE_BAJA');

-- CreateEnum
CREATE TYPE "conformity_result" AS ENUM ('CONFORME', 'NO_CONFORME');

-- CreateEnum
CREATE TYPE "calibration_status" AS ENUM ('REGISTRADA', 'APROBADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "maintenance_type" AS ENUM ('PREVENTIVA', 'CORRECTIVA');

-- CreateEnum
CREATE TYPE "authorization_status" AS ENUM ('VIGENTE', 'SUSPENDIDA', 'REVOCADA');

-- CreateTable
CREATE TABLE "equipment" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "brand" VARCHAR(80),
    "model" VARCHAR(80),
    "serial_number" VARCHAR(80),
    "measuring_range" VARCHAR(200),
    "resolution" VARCHAR(80),
    "branch_id" UUID,
    "location" VARCHAR(120),
    "responsible_id" UUID,
    "status" "equipment_status" NOT NULL DEFAULT 'OPERATIVO',
    "status_reason" VARCHAR(1000),
    "requires_calibration" BOOLEAN NOT NULL DEFAULT true,
    "calibration_interval_days" INTEGER,
    "requires_verification" BOOLEAN NOT NULL DEFAULT false,
    "verification_interval_days" INTEGER,
    "maintenance_interval_days" INTEGER,
    "acceptance_criteria" VARCHAR(2000),
    "notes" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_calibrations" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "certificate_number" VARCHAR(80) NOT NULL,
    "provider" VARCHAR(200) NOT NULL,
    "calibrated_at" DATE NOT NULL,
    "due_at" DATE NOT NULL,
    "result" "conformity_result" NOT NULL,
    "evaluation" VARCHAR(2000),
    "status" "calibration_status" NOT NULL DEFAULT 'REGISTRADA',
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "equipment_calibrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_verifications" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "performed_at" DATE NOT NULL,
    "next_due_at" DATE,
    "result" "conformity_result" NOT NULL,
    "details" VARCHAR(2000) NOT NULL,
    "performed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_maintenances" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "type" "maintenance_type" NOT NULL,
    "performed_at" DATE NOT NULL,
    "performed_by" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "next_due_at" DATE,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_maintenances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_run_equipment" (
    "test_run_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "calibration_id" UUID,
    "calibration_due_at" DATE,
    "verification_due_at" DATE,

    CONSTRAINT "test_run_equipment_pkey" PRIMARY KEY ("test_run_id","equipment_id")
);

-- CreateTable
CREATE TABLE "personnel_authorizations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "method_id" UUID NOT NULL,
    "status" "authorization_status" NOT NULL DEFAULT 'VIGENTE',
    "basis" VARCHAR(2000) NOT NULL,
    "authorized_at" DATE NOT NULL,
    "valid_until" DATE,
    "granted_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "revoke_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "personnel_authorizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "personnel_trainings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "provider" VARCHAR(200),
    "completed_at" DATE NOT NULL,
    "hours" DECIMAL(6,1),
    "notes" VARCHAR(1000),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "personnel_trainings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "equipment_code_key" ON "equipment"("code");

-- CreateIndex
CREATE INDEX "equipment_status_idx" ON "equipment"("status");

-- CreateIndex
CREATE INDEX "equipment_branch_id_idx" ON "equipment"("branch_id");

-- CreateIndex
CREATE INDEX "equipment_calibrations_equipment_id_status_due_at_idx" ON "equipment_calibrations"("equipment_id", "status", "due_at");

-- CreateIndex
CREATE INDEX "equipment_verifications_equipment_id_performed_at_idx" ON "equipment_verifications"("equipment_id", "performed_at");

-- CreateIndex
CREATE INDEX "equipment_maintenances_equipment_id_performed_at_idx" ON "equipment_maintenances"("equipment_id", "performed_at");

-- CreateIndex
CREATE INDEX "test_run_equipment_equipment_id_idx" ON "test_run_equipment"("equipment_id");

-- CreateIndex
CREATE INDEX "personnel_authorizations_user_id_method_id_status_idx" ON "personnel_authorizations"("user_id", "method_id", "status");

-- CreateIndex
CREATE INDEX "personnel_trainings_user_id_completed_at_idx" ON "personnel_trainings"("user_id", "completed_at");

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_calibrations" ADD CONSTRAINT "equipment_calibrations_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_calibrations" ADD CONSTRAINT "equipment_calibrations_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_calibrations" ADD CONSTRAINT "equipment_calibrations_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_verifications" ADD CONSTRAINT "equipment_verifications_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_verifications" ADD CONSTRAINT "equipment_verifications_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_maintenances" ADD CONSTRAINT "equipment_maintenances_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_maintenances" ADD CONSTRAINT "equipment_maintenances_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_run_equipment" ADD CONSTRAINT "test_run_equipment_test_run_id_fkey" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_run_equipment" ADD CONSTRAINT "test_run_equipment_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_run_equipment" ADD CONSTRAINT "test_run_equipment_calibration_id_fkey" FOREIGN KEY ("calibration_id") REFERENCES "equipment_calibrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_authorizations" ADD CONSTRAINT "personnel_authorizations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_authorizations" ADD CONSTRAINT "personnel_authorizations_method_id_fkey" FOREIGN KEY ("method_id") REFERENCES "test_methods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_authorizations" ADD CONSTRAINT "personnel_authorizations_granted_by_id_fkey" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_authorizations" ADD CONSTRAINT "personnel_authorizations_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_trainings" ADD CONSTRAINT "personnel_trainings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_trainings" ADD CONSTRAINT "personnel_trainings_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =============================================================================
-- Reglas de integridad e inmutabilidad (Fase 4)
-- =============================================================================

ALTER TABLE "equipment" ADD CONSTRAINT equipment_intervals_positive CHECK (
  (calibration_interval_days IS NULL OR calibration_interval_days > 0)
  AND (verification_interval_days IS NULL OR verification_interval_days > 0)
  AND (maintenance_interval_days IS NULL OR maintenance_interval_days > 0));
ALTER TABLE "equipment_calibrations" ADD CONSTRAINT calibration_dates CHECK (due_at > calibrated_at);
ALTER TABLE "equipment_verifications" ADD CONSTRAINT verification_dates CHECK (next_due_at IS NULL OR next_due_at > performed_at);
ALTER TABLE "personnel_authorizations" ADD CONSTRAINT authorization_dates CHECK (valid_until IS NULL OR valid_until >= authorized_at);
ALTER TABLE "personnel_authorizations" ADD CONSTRAINT authorization_not_self CHECK (granted_by_id <> user_id);
ALTER TABLE "personnel_trainings" ADD CONSTRAINT training_hours CHECK (hours IS NULL OR hours > 0);

-- Una sola autorización vigente o suspendida por persona y método.
CREATE UNIQUE INDEX personnel_authorizations_active_uq ON "personnel_authorizations" (user_id, method_id)
  WHERE status <> 'REVOCADA';

-- Los equipos no se eliminan (se dan de baja).
CREATE TRIGGER equipment_no_delete BEFORE DELETE ON "equipment"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Verificaciones, mantenimientos y formación son registros históricos inmutables.
CREATE TRIGGER equipment_verifications_immutable BEFORE UPDATE OR DELETE ON "equipment_verifications"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER equipment_maintenances_immutable BEFORE UPDATE OR DELETE ON "equipment_maintenances"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER personnel_trainings_immutable BEFORE UPDATE OR DELETE ON "personnel_trainings"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Una calibración aprobada o anulada no se modifica ni se elimina.
CREATE OR REPLACE FUNCTION atylab_protect_calibration() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las calibraciones no se eliminan: anule el registro con un motivo' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'REGISTRADA' THEN
    RAISE EXCEPTION 'Una calibración aprobada o anulada no se puede modificar' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'APROBADA' AND NEW.approved_by_id = NEW.recorded_by_id THEN
    RAISE EXCEPTION 'La calibración debe aprobarla una persona distinta de quien la registró' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER equipment_calibrations_protect BEFORE UPDATE OR DELETE ON "equipment_calibrations"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_calibration();

-- Una autorización revocada es definitiva; los datos de otorgamiento no cambian.
CREATE OR REPLACE FUNCTION atylab_protect_authorization() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las autorizaciones no se eliminan: revóquelas con un motivo' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'REVOCADA'
     OR NEW.user_id <> OLD.user_id OR NEW.method_id <> OLD.method_id OR NEW.granted_by_id <> OLD.granted_by_id
     OR NEW.authorized_at <> OLD.authorized_at OR NEW.basis IS DISTINCT FROM OLD.basis THEN
    RAISE EXCEPTION 'Una autorización otorgada sólo puede suspenderse, reactivarse o revocarse' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER personnel_authorizations_protect BEFORE UPDATE OR DELETE ON "personnel_authorizations"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_authorization();

-- Los equipos de un ensayo aprobado quedan congelados.
CREATE OR REPLACE FUNCTION atylab_protect_run_equipment() RETURNS trigger AS $$
DECLARE st test_run_status;
BEGIN
  SELECT status INTO st FROM test_runs WHERE id = COALESCE(NEW.test_run_id, OLD.test_run_id);
  IF st = 'APROBADO' THEN
    RAISE EXCEPTION 'Los equipos de un ensayo aprobado no se pueden modificar' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;
CREATE TRIGGER test_run_equipment_protect BEFORE INSERT OR UPDATE OR DELETE ON "test_run_equipment"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_run_equipment();
