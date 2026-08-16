"""Unit tests for the technical indicator functions (no network)."""

import math

import pytest

from crypto_analyzer import indicators


def test_simple_moving_average_basic():
    prices = [1, 2, 3, 4, 5]
    sma = indicators.simple_moving_average(prices, 3)
    assert sma[0] is None
    assert sma[1] is None
    assert sma[2] == pytest.approx(2.0)
    assert sma[3] == pytest.approx(3.0)
    assert sma[4] == pytest.approx(4.0)


def test_simple_moving_average_window_one():
    prices = [10, 20, 30]
    assert indicators.simple_moving_average(prices, 1) == [10, 20, 30]


def test_simple_moving_average_invalid_window():
    with pytest.raises(ValueError):
        indicators.simple_moving_average([1, 2, 3], 0)


def test_exponential_moving_average_seed_and_progression():
    prices = [1, 2, 3, 4, 5, 6]
    ema = indicators.exponential_moving_average(prices, 3)
    assert ema[0] is None and ema[1] is None
    # Seed is SMA of first 3 = 2.0
    assert ema[2] == pytest.approx(2.0)
    # multiplier = 2/(3+1) = 0.5; next = (4-2)*0.5 + 2 = 3.0
    assert ema[3] == pytest.approx(3.0)
    assert ema[4] == pytest.approx(4.0)


def test_ema_short_series_returns_none():
    assert indicators.exponential_moving_average([1, 2], 5) == [None, None]


def test_rsi_all_gains_is_100():
    prices = list(range(1, 20))  # strictly increasing
    assert indicators.relative_strength_index(prices, period=14) == pytest.approx(100.0)


def test_rsi_all_losses_is_low():
    prices = list(range(20, 1, -1))  # strictly decreasing
    rsi = indicators.relative_strength_index(prices, period=14)
    assert rsi is not None
    assert rsi == pytest.approx(0.0, abs=1e-9)


def test_rsi_insufficient_data():
    assert indicators.relative_strength_index([1, 2, 3], period=14) is None


def test_volatility_constant_prices_is_zero():
    assert indicators.volatility([5, 5, 5, 5]) == pytest.approx(0.0)


def test_volatility_none_for_short_series():
    assert indicators.volatility([5]) is None


def test_volatility_positive_for_varying_prices():
    vol = indicators.volatility([100, 110, 90, 105])
    assert vol is not None and vol > 0


def test_percent_change():
    assert indicators.percent_change([100, 150]) == pytest.approx(50.0)
    assert indicators.percent_change([100, 50]) == pytest.approx(-50.0)


def test_percent_change_edge_cases():
    assert indicators.percent_change([100]) is None
    assert indicators.percent_change([0, 50]) is None
