"""Technical indicators for price series analysis.

All functions operate on plain Python lists of floats so they can be unit
tested without any network access or heavy dependencies.
"""

from __future__ import annotations

from typing import List, Optional


def simple_moving_average(prices: List[float], window: int) -> List[Optional[float]]:
    """Return the simple moving average for each point in ``prices``.

    The first ``window - 1`` entries are ``None`` because there is not yet
    enough history to compute an average.
    """
    if window <= 0:
        raise ValueError("window must be a positive integer")

    result: List[Optional[float]] = []
    running_sum = 0.0
    for i, price in enumerate(prices):
        running_sum += price
        if i >= window:
            running_sum -= prices[i - window]
        if i >= window - 1:
            result.append(running_sum / window)
        else:
            result.append(None)
    return result


def exponential_moving_average(prices: List[float], window: int) -> List[Optional[float]]:
    """Return the exponential moving average for each point in ``prices``."""
    if window <= 0:
        raise ValueError("window must be a positive integer")
    if not prices:
        return []

    multiplier = 2 / (window + 1)
    result: List[Optional[float]] = [None] * len(prices)
    # Seed the EMA with the SMA of the first ``window`` values.
    if len(prices) < window:
        return result

    seed = sum(prices[:window]) / window
    result[window - 1] = seed
    ema = seed
    for i in range(window, len(prices)):
        ema = (prices[i] - ema) * multiplier + ema
        result[i] = ema
    return result


def relative_strength_index(prices: List[float], period: int = 14) -> Optional[float]:
    """Return the latest Relative Strength Index (RSI) value, 0-100.

    Returns ``None`` when there is insufficient data.
    """
    if period <= 0:
        raise ValueError("period must be a positive integer")
    if len(prices) <= period:
        return None

    gains = 0.0
    losses = 0.0
    for i in range(1, period + 1):
        change = prices[i] - prices[i - 1]
        if change >= 0:
            gains += change
        else:
            losses -= change

    avg_gain = gains / period
    avg_loss = losses / period

    # Wilder's smoothing for the remainder of the series.
    for i in range(period + 1, len(prices)):
        change = prices[i] - prices[i - 1]
        gain = max(change, 0.0)
        loss = max(-change, 0.0)
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period

    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100.0 - (100.0 / (1.0 + rs))


def volatility(prices: List[float]) -> Optional[float]:
    """Return the annualized-style volatility as the stdev of daily returns (%).

    Uses the population standard deviation of simple returns, expressed as a
    percentage. Returns ``None`` when there are fewer than two data points.
    """
    if len(prices) < 2:
        return None

    returns = []
    for i in range(1, len(prices)):
        prev = prices[i - 1]
        if prev == 0:
            continue
        returns.append((prices[i] - prev) / prev)

    if not returns:
        return None

    mean = sum(returns) / len(returns)
    variance = sum((r - mean) ** 2 for r in returns) / len(returns)
    return (variance ** 0.5) * 100.0


def percent_change(prices: List[float]) -> Optional[float]:
    """Return the total percentage change from the first to last price."""
    if len(prices) < 2 or prices[0] == 0:
        return None
    return (prices[-1] - prices[0]) / prices[0] * 100.0
