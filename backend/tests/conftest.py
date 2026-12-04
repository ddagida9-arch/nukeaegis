"""Integration tests run against a real PostgreSQL+PostGIS and Redis (TEST_DATABASE_URL / TEST_REDIS_URL).
Upstream providers are mocked with respx using fixtures in the providers' documented formats."""
import os
import pathlib

import pytest

os.environ['DATABASE_URL'] = os.environ.get('TEST_DATABASE_URL', 'postgresql+asyncpg://kgdi:kgdi@localhost:5432/kgdi_test')
os.environ['REDIS_URL'] = os.environ.get('TEST_REDIS_URL', 'redis://localhost:6379/15')
os.environ['SECRET_KEY'] = 'test-secret-key-0123456789abcdef'
os.environ['ADMIN_EMAIL'] = 'admin@test.local'
os.environ['ADMIN_PASSWORD'] = 'Admin-Pass-2026!'
os.environ['RATE_LIMIT_PER_MINUTE'] = '100000'
os.environ['HTTP_RETRIES'] = '1'
# the existing payment tests exercise report sales (DEMO mode, no money); production default is ZERO COST MODE (off)
os.environ.setdefault('ZERO_COST_MODE', 'false')
os.environ.setdefault('ENABLE_SERVER_REPORT', 'true')
# the AI test mocks the Claude API (respx) — no real call, no cost; production default keeps AI off
os.environ.setdefault('ENABLE_PAID_API', 'true')
os.environ.setdefault('ENABLE_EXTERNAL_AI', 'true')

FIX = pathlib.Path(__file__).parent / 'fixtures'


@pytest.fixture(scope='session', autouse=True)
async def fresh_db():
    from sqlalchemy import text

    from app import bus, db
    async with db.engine().begin() as c:
        await c.execute(text('DROP SCHEMA public CASCADE'))
        await c.execute(text('CREATE SCHEMA public'))
    await bus.r().flushdb()
    yield
    await bus.close()
    await db.dispose()


@pytest.fixture(scope='session')
async def client(fresh_db):
    import httpx
    from asgi_lifespan import LifespanManager

    from app.main import app
    async with LifespanManager(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as c:
            yield c


@pytest.fixture(scope='session')
async def admin_token(client):
    r = await client.post('/api/auth/login', json={'email': 'admin@test.local', 'password': 'Admin-Pass-2026!'})
    assert r.status_code == 200, r.text
    return r.json()['token']


def fx(name: str) -> bytes:
    return (FIX / name).read_bytes()
