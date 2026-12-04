# PostgreSQL 16 + PostGIS 3.4 + pgRouting (evacuation routing). The postgis image is based on the official
# postgres Debian image, which ships the PGDG apt repository that provides postgresql-16-pgrouting.
FROM postgis/postgis:16-3.4
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-16-pgrouting \
 && rm -rf /var/lib/apt/lists/*
