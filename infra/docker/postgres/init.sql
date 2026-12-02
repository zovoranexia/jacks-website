-- Runs once when the Postgres container is first created.
-- Persist UTC at the DB level; business logic converts to Asia/Dili at the edges.
ALTER DATABASE jackstl SET timezone TO 'UTC';

-- Shadow database for `prisma migrate dev`
SELECT 'CREATE DATABASE jackstl_shadow OWNER jackstl'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'jackstl_shadow')\gexec

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
