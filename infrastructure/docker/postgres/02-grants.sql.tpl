-- Privilegios del usuario de aplicación (ejecutar como superusuario sobre la BD de ATYLAB).
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO atylab_app;
GRANT ALL ON SCHEMA public TO atylab_owner;

-- Tablas y secuencias que cree atylab_owner (migraciones) quedan disponibles para la app.
ALTER DEFAULT PRIVILEGES FOR ROLE atylab_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO atylab_app;
ALTER DEFAULT PRIVILEGES FOR ROLE atylab_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO atylab_app;
