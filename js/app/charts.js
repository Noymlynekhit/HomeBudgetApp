// גרפים
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Charts ----------
function renderCategoryChart(catTotals) {
  if (categoryChartInstance) { categoryChartInstance.destroy(); categoryChartInstance = null; }
  const labels = Object.keys(catTotals);
  $('categoryChartEmpty').classList.toggle('hidden', labels.length > 0);
  if (!labels.length) return;
  categoryChartInstance = new Chart($('categoryChart').getContext('2d'), {
    type: 'doughnut',
    data: { labels, datasets: [{ data: Object.values(catTotals), backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]), borderWidth: 2, borderColor: '#fff' }] },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '55%',
      plugins: {
        legend: { position: 'bottom', rtl: true, labels: { font: { family: 'Rubik' }, boxWidth: 12 } },
        tooltip: { rtl: true, callbacks: { label: c => ` ${c.label}: ${money(c.parsed)}` } }
      }
    }
  });
}

function renderTrendChart() {
  const grouped = {};
  transactions.forEach(t => {
    const key = t.monthKey || (t.date ? cycleKeyForDate(t.date, houseConfig.cycleStartDay || 10) : null);
    if (!key) return;
    grouped[key] = grouped[key] || { income: 0, expense: 0 };
    if (t.type === 'income') grouped[key].income += t.amount; else grouped[key].expense += t.amount;
  });
  const labels = Object.keys(grouped).sort().slice(-6);
  if (trendChartInstance) { trendChartInstance.destroy(); trendChartInstance = null; }
  trendChartInstance = new Chart($('trendChart').getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'הכנסות', data: labels.map(k => grouped[k].income), borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,.12)', fill: true, tension: .3 },
        { label: 'הוצאות', data: labels.map(k => grouped[k].expense), borderColor: '#f43f5e', backgroundColor: 'rgba(244,63,94,.12)', fill: true, tension: .3 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { rtl: true, labels: { font: { family: 'Rubik' } } }, tooltip: { rtl: true, callbacks: { label: c => ` ${c.dataset.label}: ${money(c.parsed.y)}` } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => money(v) } } }
    }
  });
}
