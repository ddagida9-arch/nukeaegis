"""ZERO COST MODE policy (pure unit test, no database).
Settings are read through get_settings() at call time, so the tests only change the environment and clear the
settings cache — before AND after each test, so the integration tests that run later see their own environment."""
import pytest


@pytest.fixture(autouse=True)
def _fresh_settings():
    from app import config
    config.get_settings.cache_clear()
    yield
    config.get_settings.cache_clear()


def _reload(monkeypatch, **env):
    for k in ['ZERO_COST_MODE', 'ENABLE_PAID_API', 'ENABLE_EXTERNAL_AI', 'ENABLE_SERVER_REPORT', 'ANTHROPIC_API_KEY', 'OPEN_METEO_API_KEY']:
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    from app import config, cost
    config.get_settings.cache_clear()
    return cost


def test_defaults_block_everything_paid(monkeypatch):
    c = _reload(monkeypatch, ANTHROPIC_API_KEY='sk-x', OPEN_METEO_API_KEY='om-x')
    assert c.paid_api_allowed() is False and c.external_ai_allowed() is False and c.report_sales_allowed() is False
    assert c.gate_key('open_meteo_api_key', 'om-x') is None          # paid plan key ignored
    assert c.gate_key('kma_apihub_key', 'kma') == 'kma'              # free public key kept
    st = c.status()
    assert st['monthly_cost_estimate_krw'] == 0 and st['cloud_usage']['cloudflare'] is None


def test_feature_flag_alone_is_not_enough(monkeypatch):
    c = _reload(monkeypatch, ENABLE_PAID_API='true', ENABLE_EXTERNAL_AI='true', ANTHROPIC_API_KEY='sk-x')
    assert c.external_ai_allowed() is False                           # master switch still on


def test_explicit_opt_in(monkeypatch):
    c = _reload(monkeypatch, ZERO_COST_MODE='false', ENABLE_PAID_API='true', ENABLE_EXTERNAL_AI='true', ANTHROPIC_API_KEY='sk-x')
    assert c.external_ai_allowed() is True and c.status()['monthly_cost_estimate_krw'] is None
    assert c.status()['warnings']


def test_resources_never_invent(monkeypatch):
    c = _reload(monkeypatch)
    r = c.resources(['/', '/definitely/not/here'])
    assert r['disks'][1]['total_bytes'] is None


def test_claude_is_never_called_in_zero_cost_mode(monkeypatch):
    """Key present + default flags → AIUnavailable before any HTTP request (respx would fail on an unmocked call)."""
    import asyncio

    import httpx
    _reload(monkeypatch, ANTHROPIC_API_KEY='sk-real-looking-key')
    from app.ai import claude
    called = []
    monkeypatch.setattr(httpx.AsyncClient, 'post', lambda *a, **k: called.append(a))
    try:
        asyncio.run(claude.situation_report([{'id': 1}], {}))
        raise AssertionError('expected AIUnavailable')
    except claude.AIUnavailable as e:
        assert 'ZERO COST' in str(e)
    assert called == []
