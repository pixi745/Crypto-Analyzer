"""Fetch cryptocurrency market data and produce an analysis summary."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import requests

from . import indicators

COINGECKO_BASE = "https://api.coingecko.com/api/v3"
REQUEST_TIMEOUT = 20

# A small curated set of well-known coins for the UI selector.
SUPPORTED_COINS: Dict[str, str] = {
    "bitcoin": "Bitcoin (BTC)",
    "ethereum": "Ethereum (ETH)",
    "solana": "Solana (SOL)",
    "cardano": "Cardano (ADA)",
    "dogecoin": "Dogecoin (DOGE)",
    "ripple": "XRP (XRP)",
}


class DataFetchError(RuntimeError):
    """Raised when market data cannot be retrieved."""


@dataclass
class Analysis:
    coin: str
    coin_label: str
    days: int
    source: str
    currency: str
    timestamps: List[int]
    prices: List[float]
    latest_price: float
    percent_change: Optional[float]
    sma_short: List[Optional[float]]
    sma_long: List[Optional[float]]
    ema: List[Optional[float]]
    rsi: Optional[float]
    volatility: Optional[float]
    signal: str
    rationale: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return {
            "coin": self.coin,
            "coin_label": self.coin_label,
            "days": self.days,
            "source": self.source,
            "currency": self.currency,
            "timestamps": self.timestamps,
            "prices": self.prices,
            "latest_price": self.latest_price,
            "percent_change": self.percent_change,
            "sma_short": self.sma_short,
            "sma_long": self.sma_long,
            "ema": self.ema,
            "rsi": self.rsi,
            "volatility": self.volatility,
            "signal": self.signal,
            "rationale": self.rationale,
        }


def fetch_market_chart(
    coin: str, days: int = 30, currency: str = "usd"
) -> Dict[str, List]:
    """Fetch historical price data from CoinGecko.

    Returns a dict with ``timestamps`` (ms) and ``prices``. Raises
    ``DataFetchError`` on any network or parsing problem.
    """
    url = f"{COINGECKO_BASE}/coins/{coin}/market_chart"
    params = {"vs_currency": currency, "days": days}
    try:
        resp = requests.get(url, params=params, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        payload = resp.json()
    except (requests.RequestException, ValueError) as exc:  # ValueError => bad JSON
        raise DataFetchError(f"Could not fetch data for '{coin}': {exc}") from exc

    raw_prices = payload.get("prices")
    if not raw_prices:
        raise DataFetchError(f"No price data returned for '{coin}'.")

    timestamps = [int(point[0]) for point in raw_prices]
    prices = [float(point[1]) for point in raw_prices]
    return {"timestamps": timestamps, "prices": prices}


def generate_sample_chart(coin: str, days: int = 30) -> Dict[str, List]:
    """Generate deterministic synthetic price data as an offline fallback.

    This keeps the app (and demos) functional when the external API is
    unreachable or rate limited. Data is clearly labeled as sample data.
    """
    seed = sum(ord(c) for c in coin)
    base = 100 + (seed % 500)
    now_ms = int(time.time() * 1000)
    day_ms = 24 * 60 * 60 * 1000

    timestamps: List[int] = []
    prices: List[float] = []
    price = float(base)
    for i in range(days):
        # Deterministic pseudo-random walk driven by trig functions.
        drift = math.sin((i + seed) / 6.0) * base * 0.03
        wobble = math.cos((i * 1.7 + seed) / 3.0) * base * 0.015
        price = max(1.0, price + drift * 0.4 + wobble)
        timestamps.append(now_ms - (days - 1 - i) * day_ms)
        prices.append(round(price, 4))
    return {"timestamps": timestamps, "prices": prices}


def _build_signal(
    percent: Optional[float], rsi: Optional[float]
) -> (str, List[str]):
    """Derive a simple, explainable trading signal from indicators."""
    rationale: List[str] = []
    score = 0

    if rsi is not None:
        if rsi < 30:
            score += 1
            rationale.append(f"RSI {rsi:.1f} is below 30 (oversold).")
        elif rsi > 70:
            score -= 1
            rationale.append(f"RSI {rsi:.1f} is above 70 (overbought).")
        else:
            rationale.append(f"RSI {rsi:.1f} is neutral.")

    if percent is not None:
        if percent > 5:
            score += 1
            rationale.append(f"Price is up {percent:.1f}% over the period (uptrend).")
        elif percent < -5:
            score -= 1
            rationale.append(f"Price is down {percent:.1f}% over the period (downtrend).")
        else:
            rationale.append(f"Price is roughly flat ({percent:.1f}%).")

    if score >= 1:
        signal = "BULLISH"
    elif score <= -1:
        signal = "BEARISH"
    else:
        signal = "NEUTRAL"
    return signal, rationale


def analyze(
    coin: str,
    days: int = 30,
    currency: str = "usd",
    allow_sample_fallback: bool = True,
) -> Analysis:
    """Fetch data for ``coin`` and compute a full analysis."""
    coin = coin.lower().strip()
    source = "coingecko"
    try:
        chart = fetch_market_chart(coin, days=days, currency=currency)
    except DataFetchError:
        if not allow_sample_fallback:
            raise
        chart = generate_sample_chart(coin, days=days)
        source = "sample"

    prices = chart["prices"]
    timestamps = chart["timestamps"]

    short_window = max(2, min(7, len(prices)))
    long_window = max(3, min(21, len(prices)))

    analysis = Analysis(
        coin=coin,
        coin_label=SUPPORTED_COINS.get(coin, coin.title()),
        days=days,
        source=source,
        currency=currency,
        timestamps=timestamps,
        prices=prices,
        latest_price=prices[-1],
        percent_change=indicators.percent_change(prices),
        sma_short=indicators.simple_moving_average(prices, short_window),
        sma_long=indicators.simple_moving_average(prices, long_window),
        ema=indicators.exponential_moving_average(prices, short_window),
        rsi=indicators.relative_strength_index(prices),
        volatility=indicators.volatility(prices),
        signal="NEUTRAL",
    )

    signal, rationale = _build_signal(analysis.percent_change, analysis.rsi)
    analysis.signal = signal
    analysis.rationale = rationale
    return analysis
