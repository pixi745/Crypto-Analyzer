"""Integration tests for the Flask API using the test client (no network)."""

import pytest

import app as app_module
from crypto_analyzer import analyzer


@pytest.fixture()
def client():
    app_module.app.config.update(TESTING=True)
    return app_module.app.test_client()


def test_health(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok"}


def test_index_page(client):
    resp = client.get("/")
    assert resp.status_code == 200
    assert b"Crypto-Analyzer" in resp.data


def test_coins_endpoint(client):
    resp = client.get("/api/coins")
    assert resp.status_code == 200
    data = resp.get_json()
    assert any(c["id"] == "bitcoin" for c in data)


def test_analyze_endpoint(client, monkeypatch):
    fake = {"timestamps": [1, 2, 3], "prices": [10.0, 11.0, 12.0]}
    monkeypatch.setattr(analyzer, "fetch_market_chart", lambda *a, **k: fake)
    resp = client.get("/api/analyze?coin=bitcoin&days=3")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["coin"] == "bitcoin"
    assert data["latest_price"] == 12.0
    assert "signal" in data


def test_analyze_invalid_days(client):
    resp = client.get("/api/analyze?coin=bitcoin&days=abc")
    assert resp.status_code == 400
