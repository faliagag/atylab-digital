-- CreateIndex
CREATE INDEX "invoices_issue_date_idx" ON "invoices"("issue_date");

-- CreateIndex
CREATE INDEX "quotations_sent_at_idx" ON "quotations"("sent_at");

-- CreateIndex
CREATE INDEX "quotations_decided_at_idx" ON "quotations"("decided_at");

-- CreateIndex
CREATE INDEX "samples_received_at_idx" ON "samples"("received_at");

-- CreateIndex
CREATE INDEX "test_reports_issued_at_idx" ON "test_reports"("issued_at");

-- CreateIndex
CREATE INDEX "test_runs_reviewed_at_idx" ON "test_runs"("reviewed_at");

