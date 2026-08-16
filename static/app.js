const analyzeBtn = document.getElementById("analyze-btn");
const coinSelect = document.getElementById("coin");
const daysSelect = document.getElementById("days");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");

let chart = null;

function fmtPrice(value) {
  if (value == null) return "—";
  const digits = value >= 1 ? 2 : 6;
  return "$" + Number(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtPercent(value) {
  if (value == null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function setStatus(message, isError = false) {
  if (!message) {
    statusEl.classList.add("hidden");
    return;
  }
  statusEl.textContent = message;
  statusEl.classList.remove("hidden");
  statusEl.classList.toggle("error", isError);
}

function renderChart(data) {
  const labels = data.timestamps.map((ts) =>
    new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })
  );

  const datasets = [
    {
      label: "Price",
      data: data.prices,
      borderColor: "#5b8cff",
      backgroundColor: "rgba(91, 140, 255, 0.12)",
      fill: true,
      tension: 0.25,
      pointRadius: 0,
      borderWidth: 2,
    },
    {
      label: "SMA (short)",
      data: data.sma_short,
      borderColor: "#34d399",
      fill: false,
      tension: 0.25,
      pointRadius: 0,
      borderWidth: 1.5,
    },
    {
      label: "SMA (long)",
      data: data.sma_long,
      borderColor: "#fbbf24",
      fill: false,
      tension: 0.25,
      pointRadius: 0,
      borderWidth: 1.5,
    },
  ];

  const ctx = document.getElementById("price-chart").getContext("2d");
  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#93a0c0" } },
      },
      scales: {
        x: { ticks: { color: "#93a0c0", maxTicksLimit: 8 }, grid: { color: "#232b45" } },
        y: { ticks: { color: "#93a0c0" }, grid: { color: "#232b45" } },
      },
    },
  });
}

function renderResults(data) {
  document.getElementById("latest-price").textContent = fmtPrice(data.latest_price);

  const changeEl = document.getElementById("percent-change");
  changeEl.textContent = fmtPercent(data.percent_change);
  changeEl.classList.remove("up", "down");
  if (data.percent_change > 0) changeEl.classList.add("up");
  else if (data.percent_change < 0) changeEl.classList.add("down");

  document.getElementById("rsi").textContent =
    data.rsi == null ? "—" : data.rsi.toFixed(1);
  document.getElementById("volatility").textContent =
    data.volatility == null ? "—" : data.volatility.toFixed(2) + "%";

  const signalEl = document.getElementById("signal");
  signalEl.textContent = data.signal;
  signalEl.className = "card-value signal " + data.signal;

  const list = document.getElementById("rationale-list");
  list.innerHTML = "";
  data.rationale.forEach((reason) => {
    const li = document.createElement("li");
    li.textContent = reason;
    list.appendChild(li);
  });

  const note = document.getElementById("source-note");
  note.textContent =
    data.source === "sample"
      ? "Note: showing generated sample data (live market API was unreachable)."
      : "Data source: CoinGecko live market data.";

  renderChart(data);
  resultsEl.classList.remove("hidden");
}

async function runAnalysis() {
  const coin = coinSelect.value;
  const days = daysSelect.value;
  setStatus(`Analyzing ${coin} over ${days} days…`);
  analyzeBtn.disabled = true;
  try {
    const resp = await fetch(`/api/analyze?coin=${coin}&days=${days}`);
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || "Request failed");
    }
    setStatus("");
    renderResults(data);
  } catch (err) {
    setStatus(`Error: ${err.message}`, true);
  } finally {
    analyzeBtn.disabled = false;
  }
}

analyzeBtn.addEventListener("click", runAnalysis);
window.addEventListener("DOMContentLoaded", runAnalysis);
