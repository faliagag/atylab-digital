-- Registros históricos que nunca se modifican ni eliminan.
CREATE TRIGGER service_prices_immutable BEFORE UPDATE OR DELETE ON "service_prices"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();
CREATE TRIGGER work_order_status_history_immutable BEFORE UPDATE OR DELETE ON "work_order_status_history"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Una versión de cotización ya registrada no se modifica (sus ítems se protegen desde la aplicación
-- mientras la cotización está en borrador; ver QuotationsService).
CREATE TRIGGER quotation_versions_no_delete BEFORE DELETE ON "quotation_versions"
  FOR EACH ROW EXECUTE FUNCTION atylab_prevent_mutation();

-- Montos no negativos y coherencia básica.
ALTER TABLE "service_prices" ADD CONSTRAINT service_prices_price_chk CHECK (price >= 0);
ALTER TABLE "quotation_items" ADD CONSTRAINT quotation_items_qty_chk CHECK (quantity > 0 AND unit_price >= 0 AND discount_pct BETWEEN 0 AND 100);
ALTER TABLE "work_order_items" ADD CONSTRAINT work_order_items_qty_chk CHECK (quantity > 0 AND unit_price >= 0);
ALTER TABLE "invoices" ADD CONSTRAINT invoices_amounts_chk CHECK (net >= 0 AND tax >= 0 AND total >= 0 AND paid >= 0 AND paid <= total);
ALTER TABLE "payments" ADD CONSTRAINT payments_amount_chk CHECK (amount > 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT payment_allocations_amount_chk CHECK (amount > 0);
ALTER TABLE "projects" ADD CONSTRAINT projects_dates_chk CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date);
