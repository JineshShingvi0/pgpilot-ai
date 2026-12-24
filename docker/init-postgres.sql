CREATE ROLE pgpilot_readonly WITH LOGIN PASSWORD 'PgPilotRead';
GRANT CONNECT ON DATABASE pgpilot_db TO pgpilot_readonly;
GRANT USAGE ON SCHEMA public TO pgpilot_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO pgpilot_readonly;
ALTER DEFAULT PRIVILEGES FOR ROLE pgpilot_user IN SCHEMA public
    GRANT SELECT ON TABLES TO pgpilot_readonly;
