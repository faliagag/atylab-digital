-- Ejecutar como atylab_owner DESPUÉS de cada `prisma migrate deploy`.
-- Quita UPDATE/DELETE/TRUNCATE sobre tablas de evidencia inalterable al usuario de aplicación.
-- (Además existe un trigger que bloquea esas operaciones para cualquier rol.)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atylab_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs, login_events FROM atylab_app;
    GRANT SELECT, INSERT ON audit_logs, login_events TO atylab_app;
  END IF;
END $$;
