"""Crypto-Analyzer web application.

Serves a single-page dashboard and a JSON analysis API backed by the
``crypto_analyzer`` package.
"""

from __future__ import annotations

import os

from flask import Flask, jsonify, render_template, request

from crypto_analyzer.analyzer import SUPPORTED_COINS, analyze

app = Flask(__name__)


@app.route("/")
def index():
    return render_template("index.html", coins=SUPPORTED_COINS)


@app.route("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/api/coins")
def coins():
    return jsonify(
        [{"id": cid, "label": label} for cid, label in SUPPORTED_COINS.items()]
    )


@app.route("/api/analyze")
def api_analyze():
    coin = request.args.get("coin", "bitcoin")
    try:
        days = int(request.args.get("days", 30))
    except ValueError:
        return jsonify({"error": "days must be an integer"}), 400
    days = max(1, min(days, 365))

    try:
        result = analyze(coin, days=days)
    except Exception as exc:  # noqa: BLE001 - surface a clean API error
        return jsonify({"error": str(exc)}), 502

    return jsonify(result.to_dict())


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)
