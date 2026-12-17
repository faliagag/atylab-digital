-- CreateEnum
CREATE TYPE "service_request_status" AS ENUM ('RECIBIDA', 'EN_REVISION', 'ACEPTADA', 'RECHAZADA', 'ANULADA');

-- CreateTable
CREATE TABLE "service_requests" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "client_id" UUID NOT NULL,
    "project_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "sample_estimate" INTEGER,
    "desired_date" DATE,
    "site_address" VARCHAR(200),
    "contact_phone" VARCHAR(30),
    "status" "service_request_status" NOT NULL DEFAULT 'RECIBIDA',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "response_note" VARCHAR(2000),
    "quotation_id" UUID,
    "cancel_reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_requests_code_key" ON "service_requests"("code");

-- CreateIndex
CREATE INDEX "service_requests_client_id_status_idx" ON "service_requests"("client_id", "status");

-- CreateIndex
CREATE INDEX "service_requests_status_idx" ON "service_requests"("status");

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────────── Reglas en la base ─────────────
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_sample_estimate_check"
  CHECK ("sample_estimate" IS NULL OR "sample_estimate" BETWEEN 1 AND 100000);

CREATE TRIGGER service_requests_no_delete BEFORE DELETE ON "service_requests"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER service_requests_final BEFORE UPDATE ON "service_requests"
  FOR EACH ROW EXECUTE FUNCTION atylab_protect_final_state('ACEPTADA', 'RECHAZADA', 'ANULADA');

-- El cliente, el autor y el contenido de la solicitud no cambian; la cotización vinculada debe
-- ser del mismo cliente.
CREATE OR REPLACE FUNCTION atylab_check_service_request() RETURNS trigger AS $$
DECLARE qc uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.client_id <> OLD.client_id OR NEW.created_by_id <> OLD.created_by_id
     OR NEW.code <> OLD.code OR NEW.description <> OLD.description OR NEW.title <> OLD.title) THEN
    RAISE EXCEPTION 'El contenido de una solicitud no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.quotation_id IS NOT NULL THEN
    SELECT client_id INTO qc FROM quotations WHERE id = NEW.quotation_id;
    IF qc IS DISTINCT FROM NEW.client_id THEN
      RAISE EXCEPTION 'La cotización no pertenece al cliente de la solicitud' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER service_requests_check BEFORE INSERT OR UPDATE ON "service_requests"
  FOR EACH ROW EXECUTE FUNCTION atylab_check_service_request();
