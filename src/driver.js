// ─── DRIVER PERFORMANCE PAGE ─────────────────────────────────────────────────

let driverData = null;
let truckId = '';
let charts = {};

function fmt(n) {
  if (n >= 1000000) return 'GHS ' + (n/1000000).toFixed(2) + 'M';
  if (n >= 1000) return 'GHS ' + (n/1000).toFixed(0) + 'K';
  return 'GHS ' + n.toLocaleString();
}

async function loadDriver() {
  const params = new URLSearchParams(window.location.search);
  truckId = params.get('id') || '';
  if (!truckId) {
    document.getElementById('driverName').textContent = 'No truck specified';
    return;
  }

  try {
    driverData = await API.get(`/api/trucks/${encodeURIComponent(truckId)}`);
  } catch {
    document.getElementById('driverName').textContent = 'Truck not found';
    return;
  }

  document.getElementById('driverName').textContent = driverData.driver || 'Unknown Driver';
  document.getElementById('driverSubtitle').textContent = `Assigned to ${truckId} · Driver Performance`;

  renderKPIs();
  renderYearlyChart();
  renderEffChart();
  renderYearTable();
  loadDriverFile();
}

// ─── DRIVER ID FILE (ADMIN ONLY) ─────────────────────────────────────────────
// Viewers only ever see the driver's name above. Phone, licence / Ghana Card
// numbers, uploaded documents and previous drivers are fetched from an
// admin-only endpoint, so they never reach a non-admin browser at all.
let driverFile = null;
const MAX_DOC_BYTES = 8 * 1024 * 1024;

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function formatPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : (p || '');
}
function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  return isNaN(d) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtSize(n) {
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

async function loadDriverFile() {
  const section = document.getElementById('driverFile');
  if (!section) return;
  if (!(await checkAdmin())) { section.style.display = 'none'; return; }
  try {
    driverFile = await API.get(`/api/drivers/${encodeURIComponent(truckId)}/details`);
  } catch {
    section.style.display = 'none';
    return;
  }
  section.style.display = '';
  renderDriverFile();
}

function fieldsHtml(rec) {
  const f = (label, v, fmtFn) =>
    `<div><div class="dfield-label">${label}</div><div class="dfield-value${v ? '' : ' none'}">${v ? esc(fmtFn ? fmtFn(v) : v) : 'Not provided'}</div></div>`;
  return `<div class="dfields">${f('Phone', rec.phone, formatPhone)}${f("Driver's Licence", rec.licenseNumber)}${f('Ghana Card', rec.ghanaCardNumber)}</div>`;
}

function docRowHtml(d) {
  const icon = d.mimeType === 'application/pdf' ? 'fa-file-pdf' : 'fa-file-image';
  return `<div class="doc-row">
    <div class="doc-main"><i class="fa-solid ${icon}"></i>
      <div><div class="doc-label">${esc(d.label)}</div>
      <div class="doc-meta">${esc(d.originalName)} · ${fmtSize(d.size)} · ${fmtDate(d.uploadedAt)}</div></div></div>
    <div class="doc-actions">
      <a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener"><i class="fa-solid fa-eye"></i>View</a>
      <button class="btn btn-danger" onclick="deleteDriverDoc('${esc(d.id)}')" title="Delete document"><i class="fa-solid fa-trash"></i></button>
    </div></div>`;
}

function docsHtml(rec) {
  return `<div class="docs-title">ID Documents</div>` +
    (rec.documents.length ? rec.documents.map(docRowHtml).join('') : '<div class="empty-note">No documents uploaded.</div>');
}

function renderDriverFile() {
  const cur = driverFile.current;
  const curEl = document.getElementById('currentDriver');
  if (!cur) {
    curEl.innerHTML = `<div class="card-header"><span class="card-title"><i class="fa-solid fa-id-card"></i>Current Driver</span></div>
      <div class="empty-note">No driver is assigned to this truck. Add a driver name from the truck page to start their file.</div>`;
  } else {
    const labels = driverFile.labels || ['Other'];
    curEl.innerHTML = `<div class="card-header"><span class="card-title"><i class="fa-solid fa-id-card"></i>Current Driver</span></div>
      <div class="dname">${esc(cur.name)}<span class="badge current">Current</span></div>
      ${fieldsHtml(cur)}
      ${docsHtml(cur)}
      <div class="upload-form">
        <select id="docLabel">${labels.map(l => `<option>${esc(l)}</option>`).join('')}</select>
        <input type="file" id="docFile" accept="image/jpeg,image/png,image/webp,application/pdf">
        <button class="btn btn-primary" id="docUploadBtn" onclick="uploadDriverDoc()"><i class="fa-solid fa-upload"></i>Upload</button>
        <div class="upload-hint">JPG, PNG, WEBP or PDF · max 8 MB per file · up to 10 per driver</div>
        <div class="upload-msg" id="docMsg"></div>
      </div>`;
  }

  const former = driverFile.former || [];
  document.getElementById('formerDrivers').innerHTML =
    `<div class="card-header"><span class="card-title"><i class="fa-solid fa-clock-rotate-left"></i>Previous Drivers</span></div>` +
    (former.length
      ? former.map(r => `<details class="former-driver">
          <summary>${esc(r.name)}<span class="badge former">Former driver</span>
            <span style="color:var(--muted);font-weight:400;font-size:0.8rem;margin-left:10px">until ${fmtDate(r.endDate)}</span></summary>
          <div class="former-body">${fieldsHtml(r)}${docsHtml(r)}
            <div style="margin-top:14px"><button class="btn btn-danger" onclick="deleteFormerDriver('${esc(r.id)}', '${esc(r.name).replace(/'/g, '&#39;')}')"><i class="fa-solid fa-trash"></i>Delete this driver's file</button></div>
          </div>
        </details>`).join('')
      : '<div class="empty-note">No previous drivers yet. When you change a truck\'s driver, the old driver\'s details are kept here.</div>');
}

async function uploadDriverDoc() {
  const fileEl = document.getElementById('docFile');
  const msg = document.getElementById('docMsg');
  const btn = document.getElementById('docUploadBtn');
  msg.textContent = '';
  const file = fileEl.files[0];
  if (!file) { msg.textContent = 'Choose a file first.'; return; }
  if (file.size > MAX_DOC_BYTES) { msg.textContent = 'That file is too large (max 8 MB).'; return; }

  const fd = new FormData();
  fd.append('label', document.getElementById('docLabel').value);
  fd.append('file', file);
  btn.disabled = true;
  try {
    await API.postForm(`/api/drivers/${encodeURIComponent(truckId)}/documents`, fd);
    await loadDriverFile();
  } catch (err) {
    msg.textContent = err.message || 'Upload failed';
    btn.disabled = false;
  }
}

async function deleteDriverDoc(id) {
  if (!confirm('Delete this document permanently? This cannot be undone.')) return;
  try {
    await API.del(`/api/drivers/documents/${encodeURIComponent(id)}`);
    await loadDriverFile();
  } catch (err) {
    alert(err.message || 'Could not delete document');
  }
}

async function deleteFormerDriver(id, name) {
  if (!confirm(`Permanently delete ${name}'s whole file — phone, ID numbers and all uploaded documents?\n\nThis cannot be undone.`)) return;
  try {
    await API.del(`/api/drivers/records/${encodeURIComponent(id)}`);
    await loadDriverFile();
  } catch (err) {
    alert(err.message || 'Could not delete driver file');
  }
}

function getYears() {
  if (!driverData?.years) return [];
  return Object.keys(driverData.years).map(Number).sort();
}

function getTotals() {
  const years = driverData?.years || {};
  let gross = 0, exp = 0, net = 0, weeks = 0;
  for (const y in years) {
    gross += years[y].gross || 0;
    exp += years[y].exp || 0;
    net += years[y].net || 0;
    weeks += years[y].weeks || 0;
  }
  return { gross, exp, net, weeks };
}

function renderKPIs() {
  const { gross, exp, net, weeks } = getTotals();
  const eff = gross ? Math.round(net / gross * 100) : 0;
  const avgWeek = weeks ? Math.round(gross / weeks) : 0;

  document.getElementById('kpiStrip').innerHTML = `
    <div class="kpi">
      <div class="kpi-label">Total Gross Earned</div>
      <div class="kpi-value">${fmt(gross)}</div>
      <div class="kpi-sub">${weeks} weeks operated</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Net Income</div>
      <div class="kpi-value">${fmt(net)}</div>
      <div class="kpi-sub">${eff}% efficiency</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Expenditure</div>
      <div class="kpi-value">${fmt(exp)}</div>
      <div class="kpi-sub">${gross ? Math.round(exp/gross*100) : 0}% of gross</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Avg Weekly Gross</div>
      <div class="kpi-value">${fmt(avgWeek)}</div>
      <div class="kpi-sub">Per week average</div>
    </div>
  `;
}

function renderYearlyChart() {
  const years = getYears();
  const data = driverData.years;
  const ctx = document.getElementById('yearlyChart').getContext('2d');
  if (charts.yearly) charts.yearly.destroy();
  charts.yearly = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: years,
      datasets: [
        { label: 'Gross', data: years.map(y => data[y]?.gross || 0), backgroundColor: 'rgba(155,114,255,0.7)', borderColor: '#9b72ff', borderWidth: 1.5, borderRadius: 5 },
        { label: 'Net', data: years.map(y => data[y]?.net || 0), backgroundColor: 'rgba(45,224,138,0.6)', borderColor: '#2de08a', borderWidth: 1.5, borderRadius: 5 },
        { label: 'Exp', data: years.map(y => data[y]?.exp || 0), backgroundColor: 'rgba(224,68,58,0.6)', borderColor: '#e0443a', borderWidth: 1.5, borderRadius: 5 }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: '#9aa4b8', padding: 12, usePointStyle: true } },
        tooltip: { backgroundColor: '#1a1f2b', borderColor: '#252d3d', borderWidth: 1, callbacks: { label: ctx => ` ${ctx.dataset.label}: GHS ${ctx.parsed.y.toLocaleString()}` } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#9aa4b8' } },
        y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#6b7a96', callback: v => 'GHS ' + (v/1000) + 'K' } }
      }
    }
  });
}

function renderEffChart() {
  const years = getYears();
  const data = driverData.years;
  const ctx = document.getElementById('effChart').getContext('2d');
  if (charts.eff) charts.eff.destroy();
  charts.eff = new Chart(ctx, {
    type: 'line',
    data: {
      labels: years,
      datasets: [{
        label: 'Efficiency %',
        data: years.map(y => {
          const g = data[y]?.gross || 0;
          const n = data[y]?.net || 0;
          return g ? Math.round(n / g * 100) : 0;
        }),
        borderColor: '#9b72ff',
        backgroundColor: 'rgba(155,114,255,0.1)',
        borderWidth: 2.5,
        pointBackgroundColor: '#9b72ff',
        pointRadius: 5,
        tension: 0.3,
        fill: true
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: '#1a1f2b', borderColor: '#252d3d', borderWidth: 1 }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#9aa4b8' } },
        y: { max: 100, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#6b7a96', callback: v => v + '%' } }
      }
    }
  });
}

function renderYearTable() {
  const years = getYears();
  const data = driverData.years;
  let html = `<thead><tr><th>Year</th><th>Gross</th><th>Expenditure</th><th>Net</th><th>Weeks</th><th>Efficiency</th></tr></thead><tbody>`;

  let totGross = 0, totExp = 0, totNet = 0, totWeeks = 0;
  years.forEach(y => {
    const e = data[y] || {};
    const eff = e.gross ? Math.round(e.net / e.gross * 100) : 0;
    totGross += e.gross || 0; totExp += e.exp || 0; totNet += e.net || 0; totWeeks += e.weeks || 0;
    html += `<tr>
      <td style="color:var(--label);font-weight:600">${y}</td>
      <td style="color:var(--accent);font-weight:600">${(e.gross||0).toLocaleString()}</td>
      <td style="color:var(--red)">${(e.exp||0).toLocaleString()}</td>
      <td style="color:var(--green);font-weight:700">${(e.net||0).toLocaleString()}</td>
      <td style="color:var(--muted)">${e.weeks||0}</td>
      <td style="color:${eff>80?'var(--green)':eff>60?'var(--accent)':'var(--red)'};font-weight:600">${eff}%</td>
    </tr>`;
  });

  const totEff = totGross ? Math.round(totNet / totGross * 100) : 0;
  html += `<tr style="border-top:2px solid var(--border);font-weight:700">
    <td style="color:var(--text)">TOTAL</td>
    <td style="color:var(--accent)">${totGross.toLocaleString()}</td>
    <td style="color:var(--red)">${totExp.toLocaleString()}</td>
    <td style="color:var(--green)">${totNet.toLocaleString()}</td>
    <td style="color:var(--muted)">${totWeeks}</td>
    <td style="color:${totEff>80?'var(--green)':totEff>60?'var(--accent)':'var(--red)'}">${totEff}%</td>
  </tr></tbody>`;

  document.getElementById('yearTable').innerHTML = html;
}

document.addEventListener('DOMContentLoaded', loadDriver);

// Auto-refresh when tab gains focus
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadDriver();
});
