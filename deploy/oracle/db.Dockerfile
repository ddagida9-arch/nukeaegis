# PostgreSQL 16 + PostGIS 3 + pgRouting for ARM64 (Oracle Ampere A1) and x86-64.
# The postgis/postgis image is published for amd64 only (checked 2026-11-24), so this builds on the official
# multi-arch postgres image, which already contains the PGDG apt repository with PostGIS and pgRouting packages.
FROM postgres:16-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-16-postgis-3 postgresql-16-pgrouting \
 && rm -rf /var/lib/apt/lists/*
# migrations run CREATE EXTENSION IF NOT EXISTS postgis / pgrouting themselves (backend/migrations)
