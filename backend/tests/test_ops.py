"""Integrated operations: connection-status classification, per-run history (trigger), worker heartbeat, admin RBAC."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from app import bus, db
from app.routers import status as S
from tests.conftest import fx

H = lambda t: {'Authorization': f'Bearer {t}'}  # noqa: E731


class Src:
    def __init__(self, **k):
        d = dict(config={}, enabled=True, requires_key=False, last_status=None, last_success_at=None, interval_s=600)
        d.update(k)
        self.__dict__.update(d)


def test_classify_and_rollup():
    now = datetime.now(timezone.utc)
    assert S.classify(Src(config={'kind': 'pending'}), now, False) == 'pending'
    assert S.classify(Src(enabled=False), now, False) == 'disabled'
    assert S.classify(Src(enabled=False, config={'manual': True}), now, False) == 'no_data'
    assert S.classify(Src(enabled=False, config={'manual': True}, last_success_at=now), now, False) == 'manual'
    assert S.classify(Src(requires_key=True), now, False) == 'not_configured'
    assert S.classify(Src(last_status='error', last_success_at=now), now, True) == 'error'
    assert S.classify(Src(), now, True) == 'no_data'
    assert S.classify(Src(last_status='ok', last_success_at=now - timedelta(minutes=29)), now, True) == 'connected'
    assert S.classify(Src(last_status='ok', last_success_at=now - timedelta(minutes=31)), now, True) == 'stale'
    assert S.roll_up(['error', 'connected']) == 'connected' and S.roll_up(['pending', 'error']) == 'error' and S.roll_up([]) == 'no_data'
    assert S.module_of('kma_aws', 'weather') == 'weather' and S.module_of('rad_cap', 'radiation') == 'radiation'
    assert S.module_of('mois_shelter_file', 'shelter') == 'shelters' and S.module_of('usgs_eq', 'disaster') == 'situation'


async def test_status_endpoint_and_run_history(client, admin_token):
    r = (await client.get('/api/status')).json()
    by = {s['key']: s for s in r['sources']}
    assert by['mois_shelter_openapi']['state'] == 'pending' and '미구현' in by['mois_shelter_openapi']['state_ko']
    assert by['firms']['state'] in ('not_configured', 'disabled') and by['firms']['key_configured'] is False
    assert {m['key'] for m in r['modules']} == {'situation', 'weather', 'scenario', 'radiation', 'evacuation', 'shelters'}
    assert by['road_network']['module'] == 'evacuation' and by['model_outputs']['module'] == 'scenario'
    assert 'api_key_enc' not in str(r)                                            # secrets never leave the server
    # every collector run is logged by the trigger — here through the shelter CSV upload path
    await client.post('/api/admin/shelters/import', files={'file': ('shelters.csv', fx('shelters.csv'), 'text/csv')}, headers=H(admin_token))
    h = (await client.get('/api/admin/status/history', params={'key': 'shelter_csv'}, headers=H(admin_token))).json()
    assert h['summary'][0]['runs'] >= 1 and h['summary'][0]['success_rate'] is not None and h['recent'][0]['source_key'] == 'shelter_csv'
    r = (await client.get('/api/status')).json()
    sc = next(s for s in r['sources'] if s['key'] == 'shelter_csv')
    assert sc['state'] in ('manual', 'connected') and sc['last_success_at']
    # an error is shown as error, with the message
    async with db.engine().begin() as c:
        await c.execute(text("UPDATE data_sources SET enabled = true, last_run_at = now(), last_status = 'error', last_error = 'HTTP 503' WHERE key = 'usgs_eq'"))
    r = (await client.get('/api/status')).json()
    us = next(s for s in r['sources'] if s['key'] == 'usgs_eq')
    assert us['state'] == 'error' and us['last_error'] == 'HTTP 503'
    h = (await client.get('/api/admin/status/history', params={'key': 'usgs_eq'}, headers=H(admin_token))).json()
    assert h['recent'][0]['status'] == 'error' and h['summary'][0]['errors'] >= 1
    assert (await client.get('/api/admin/status/history')).status_code == 401
    async with db.engine().begin() as c:
        await c.execute(text("DELETE FROM shelters WHERE source_id = (SELECT id FROM data_sources WHERE key = 'shelter_csv')"))
        await c.execute(text("UPDATE data_sources SET last_status = NULL, last_error = NULL WHERE key = 'usgs_eq'"))


async def test_worker_heartbeat_in_health(client):
    await bus.r().delete('worker:heartbeat')
    h = (await client.get('/api/health')).json()
    assert h['worker']['alive'] is False
    await bus.r().set('worker:heartbeat', datetime.now(timezone.utc).isoformat(), ex=60)
    h = (await client.get('/api/health')).json()
    assert h['worker']['alive'] is True
    r = (await client.get('/api/status')).json()
    assert r['infra']['worker']['alive'] is True and r['infra']['redis'] is True
    await bus.r().set('worker:heartbeat', (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(), ex=60)
    assert (await client.get('/api/health')).json()['worker']['alive'] is False
