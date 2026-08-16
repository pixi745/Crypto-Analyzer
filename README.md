# Crypto-Analyzer

A lightweight cryptocurrency technical-analysis dashboard. It fetches historical
price data from the public [CoinGecko](https://www.coingecko.com/) API, computes
common technical indicators, and renders an interactive web dashboard with a
simple, explainable trading signal.

## Features

- Historical price chart with short/long **simple moving averages** (Chart.js).
- **RSI (14)**, period **volatility**, and total **percent change** metrics.
- An explainable **BULLISH / BEARISH / NEUTRAL** signal with rationale.
- JSON API (`/api/analyze`) backing a modern single-page UI.
- Offline **sample-data fallback** so the app stays usable when the live API is
  unreachable or rate limited.

## Tech stack

- Python 3.12, [Flask](https://flask.palletsprojects.com/)
- [requests](https://requests.readthedocs.io/) for market data
- Vanilla JS + [Chart.js](https://www.chartjs.org/) frontend
- [pytest](https://docs.pytest.org/) for tests

## Getting started

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run the dev server
python app.py
# open http://localhost:5000
```

Set a custom port with the `PORT` environment variable (defaults to `5000`).

### Production-style run

```bash
gunicorn -b 0.0.0.0:5000 app:app
```

## API

| Endpoint | Description |
| --- | --- |
| `GET /` | Dashboard UI |
| `GET /api/health` | Health check (`{"status": "ok"}`) |
| `GET /api/coins` | List of supported coins |
| `GET /api/analyze?coin=bitcoin&days=30` | Full analysis payload for a coin |

Example:

```bash
curl "http://localhost:5000/api/analyze?coin=bitcoin&days=30"
```

## Testing

```bash
source .venv/bin/activate
pytest
```

All tests run offline — network calls are mocked or use the deterministic
sample-data generator.

## Project layout

```
app.py                     # Flask app + JSON API
crypto_analyzer/
  indicators.py            # SMA, EMA, RSI, volatility, percent change
  analyzer.py              # data fetching + analysis orchestration
templates/index.html       # dashboard markup
static/style.css           # dashboard styling
static/app.js              # dashboard logic + charts
tests/                     # pytest suite (offline)
```
