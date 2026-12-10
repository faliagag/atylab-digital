-- CreateEnum
CREATE TYPE "sample_status" AS ENUM ('RECIBIDA', 'EN_ENSAYO', 'ENSAYADA', 'DESCARTADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "sample_condition" AS ENUM ('ADECUADA', 'CON_OBSERVACIONES', 'NO_ADECUADA');

-- CreateEnum
CREATE TYPE "sample_event_type" AS ENUM ('RECEPCION', 'TRASLADO', 'INICIO_ENSAYO', 'FIN_ENSAYO', 'ALMACENAMIENTO', 'DESCARTE', 'ANULACION', 'OBSERVACION');

-- CreateEnum
CREATE TYPE "method_version_status" AS ENUM ('BORRADOR', 'VIGENTE', 'OBSOLETA');

-- CreateEnum
CREATE TYPE "test_run_status" AS ENUM ('PENDIENTE', 'EN_PROCESO', 'REGISTRADO', 'APROBADO', 'RECHAZADO', 'ANULADO');

-- CreateTable
CREATE TABLE "sample_types" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "material" VARCHAR(80) NOT NULL,
    "description" VARCHAR(2000),
    "requirements" VARCHAR(2000),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sample_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "samples" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "work_order_id" UUID NOT NULL,
    "work_order_item_id" UUID,
    "client_id" UUID NOT NULL,
    "project_id" UUID,
    "branch_id" UUID,
    "sample_type_id" UUID NOT NULL,
    "description" VARCHAR(1000) NOT NULL,
    "client_reference" VARCHAR(120),
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" VARCHAR(30) NOT NULL,
    "sampling_date" TIMESTAMPTZ(6),
    "sampling_location" VARCHAR(300),
    "sampled_by" VARCHAR(160),
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "received_by_id" UUID NOT NULL,
    "delivered_by" VARCHAR(160),
    "condition" "sample_condition" NOT NULL,
    "condition_notes" VARCHAR(1000),
    "storage_location" VARCHAR(120),
    "status" "sample_status" NOT NULL DEFAULT 'RECIBIDA',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "samples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sample_events" (
    "id" UUID NOT NULL,
    "sample_id" UUID NOT NULL,
    "type" "sample_event_type" NOT NULL,
    "location" VARCHAR(120),
    "notes" VARCHAR(1000),
    "user_id" UUID,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sample_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_methods" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "area" VARCHAR(80) NOT NULL,
    "norm_reference" VARCHAR(300),
    "description" VARCHAR(2000),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "test_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_method_versions" (
    "id" UUID NOT NULL,
    "method_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "method_version_status" NOT NULL DEFAULT 'BORRADOR',
    "definition" JSONB NOT NULL,
    "change_reason" VARCHAR(1000),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),

    CONSTRAINT "test_method_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_runs" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "sample_id" UUID NOT NULL,
    "method_version_id" UUID NOT NULL,
    "status" "test_run_status" NOT NULL DEFAULT 'PENDIENTE',
    "assigned_to_id" UUID,
    "performed_by_id" UUID,
    "started_at" TIMESTAMPTZ(6),
    "recorded_at" TIMESTAMPTZ(6),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "review_note" VARCHAR(1000),
    "inputs" JSONB,
    "trace" JSONB,
    "conditions" VARCHAR(1000),
    "observations" VARCHAR(2000),
    "supersedes_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "test_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_results" (
    "id" UUID NOT NULL,
    "test_run_id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "unit" VARCHAR(30),
    "value" DECIMAL(24,10) NOT NULL,
    "decimals" INTEGER NOT NULL,
    "reported" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "test_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sample_types_code_key" ON "sample_types"("code");

-- CreateIndex
CREATE UNIQUE INDEX "samples_code_key" ON "samples"("code");

-- CreateIndex
CREATE INDEX "samples_work_order_id_idx" ON "samples"("work_order_id");

-- CreateIndex
CREATE INDEX "samples_client_id_idx" ON "samples"("client_id");

-- CreateIndex
CREATE INDEX "samples_status_idx" ON "samples"("status");

-- CreateIndex
CREATE INDEX "sample_events_sample_id_occurred_at_idx" ON "sample_events"("sample_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "test_methods_code_key" ON "test_methods"("code");

-- CreateIndex
CREATE UNIQUE INDEX "test_method_versions_method_id_number_key" ON "test_method_versions"("method_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "test_runs_code_key" ON "test_runs"("code");

-- CreateIndex
CREATE UNIQUE INDEX "test_runs_supersedes_id_key" ON "test_runs"("supersedes_id");

-- CreateIndex
CREATE INDEX "test_runs_sample_id_idx" ON "test_runs"("sample_id");

-- CreateIndex
CREATE INDEX "test_runs_status_idx" ON "test_runs"("status");

-- CreateIndex
CREATE INDEX "test_runs_assigned_to_id_status_idx" ON "test_runs"("assigned_to_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "test_results_test_run_id_key_key" ON "test_results"("test_run_id", "key");

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_work_order_item_id_fkey" FOREIGN KEY ("work_order_item_id") REFERENCES "work_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_sample_type_id_fkey" FOREIGN KEY ("sample_type_id") REFERENCES "sample_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sample_events" ADD CONSTRAINT "sample_events_sample_id_fkey" FOREIGN KEY ("sample_id") REFERENCES "samples"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sample_events" ADD CONSTRAINT "sample_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_method_versions" ADD CONSTRAINT "test_method_versions_method_id_fkey" FOREIGN KEY ("method_id") REFERENCES "test_methods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_sample_id_fkey" FOREIGN KEY ("sample_id") REFERENCES "samples"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_method_version_id_fkey" FOREIGN KEY ("method_version_id") REFERENCES "test_method_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "test_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_test_run_id_fkey" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══ Integridad de datos técnicos (ISO/IEC 17025: registros técnicos protegidos) ═══

-- Cadena de custodia: inmutable.
CREATE TRIGGER sample_events_immutable BEFORE UPDATE OR DELETE ON "sample_events"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Muestras y ensayos no se eliminan (se anulan con motivo).
CREATE TRIGGER samples_no_delete BEFORE DELETE ON "samples"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER test_runs_no_delete BEFORE DELETE ON "test_runs"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Una versión de método publicada (vigente u obsoleta) congela su definición.
CREATE OR REPLACE FUNCTION atylab_protect_method_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'BORRADOR' THEN
      RAISE EXCEPTION 'Una versión de método publicada no se puede eliminar' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'BORRADOR' AND (
       NEW.definition IS DISTINCT FROM OLD.definition OR NEW.number <> OLD.number OR NEW.method_id <> OLD.method_id
       OR (OLD.status = 'OBSOLETA' AND NEW.status <> 'OBSOLETA')
       OR (OLD.status = 'VIGENTE' AND NEW.status = 'BORRADOR')) THEN
    RAISE EXCEPTION 'Una versión de método publicada no se puede modificar' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER test_method_versions_protect BEFORE UPDATE OR DELETE ON "test_method_versions"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_method_version();

-- Un ensayo aprobado congela sus datos, su método y sus resultados.
CREATE OR REPLACE FUNCTION atylab_protect_approved_run() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'APROBADO' AND (
       NEW.status <> 'APROBADO' OR NEW.inputs IS DISTINCT FROM OLD.inputs OR NEW.trace IS DISTINCT FROM OLD.trace
       OR NEW.method_version_id <> OLD.method_version_id OR NEW.sample_id <> OLD.sample_id
       OR NEW.performed_by_id IS DISTINCT FROM OLD.performed_by_id OR NEW.reviewed_by_id IS DISTINCT FROM OLD.reviewed_by_id) THEN
    RAISE EXCEPTION 'Un ensayo aprobado no se puede modificar: registre una corrección' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER test_runs_protect_approved BEFORE UPDATE ON "test_runs"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_approved_run();

CREATE OR REPLACE FUNCTION atylab_protect_approved_result() RETURNS trigger AS $$
DECLARE run_status text;
BEGIN
  SELECT status INTO run_status FROM test_runs WHERE id = COALESCE(OLD.test_run_id, NEW.test_run_id);
  IF run_status = 'APROBADO' THEN
    RAISE EXCEPTION 'Los resultados de un ensayo aprobado no se pueden modificar' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER test_results_protect BEFORE INSERT OR UPDATE OR DELETE ON "test_results"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_approved_result();

ALTER TABLE "samples" ADD CONSTRAINT samples_quantity_chk CHECK (quantity > 0);
ALTER TABLE "test_method_versions" ADD CONSTRAINT test_method_versions_number_chk CHECK (number > 0);
