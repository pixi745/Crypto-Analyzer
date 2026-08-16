"""Tests for the analyzer orchestration, using mocked/sample data (no network)."""

import pytest

from crypto_analyzer import analyzer


def test_generate_sample_chart_is_deterministic():
    a = analyzer.generate_sample_chart("bitcoin", days=30)
    b = analyzer.generate_sample_chart("bitcoin", days=30)
    assert a == b
    assert len(a["prices"]) == 30
    assert len(a["timestamps"]) == 30
    assert all(p > 0 for p in a["prices"])


def test_analyze_falls_back_to_sample(monkeypatch):
    def boom(*args, **kwargs):
        raise analyzer.DataFetchError("network down")

    monkeypatch.setattr(analyzer, "fetch_market_chart", boom)
    result = analyzer.analyze("ethereum", days=20)

    assert result.source == "sample"
    assert result.coin == "ethereum"
    assert len(result.prices) == 20
    assert result.signal in {"BULLISH", "BEARISH", "NEUTRAL"}
    assert result.latest_price == result.prices[-1]


def test_analyze_no_fallback_raises(monkeypatch):
    def boom(*args, **kwargs):
        raise analyzer.DataFetchError("network down")

    monkeypatch.setattr(analyzer, "fetch_market_chart", boom)
    with pytest.raises(analyzer.DataFetchError):
        analyzer.analyze("bitcoin", allow_sample_fallback=False)


def test_analyze_uses_fetched_data(monkeypatch):
    fake = {
        "timestamps": [1, 2, 3, 4, 5],
        "prices": [100.0, 102.0, 101.0, 105.0, 110.0],
    }
    monkeypatch.setattr(analyzer, "fetch_market_chart", lambda *a, **k: fake)
    result = analyzer.analyze("bitcoin", days=5)

    assert result.source == "coingecko"
    assert result.prices == fake["prices"]
    assert result.latest_price == 110.0
    assert result.percent_change == pytest.approx(10.0)
    assert result.to_dict()["coin"] == "bitcoin"


def test_build_signal_bullish():
    signal, rationale = analyzer._build_signal(percent=12.0, rsi=25.0)
    assert signal == "BULLISH"
    assert len(rationale) == 2


def test_build_signal_bearish():
    signal, _ = analyzer._build_signal(percent=-12.0, rsi=80.0)
    assert signal == "BEARISH"


def test_build_signal_neutral():
    signal, _ = analyzer._build_signal(percent=1.0, rsi=50.0)
    assert signal == "NEUTRAL"
