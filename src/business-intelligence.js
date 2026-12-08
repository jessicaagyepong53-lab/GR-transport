(() => {
  const BASE = '/api/business-intelligence';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let groups = [];
  let reports = [];
  let options = { trucks: [], products: [] };
  let selectedCategory = 'performance';
  let selectedReport = 'overall-performance';
  let currentReportId = null;
  let currentReport = null;
  let chart = null;
  let historyRows = [];
  let historyHasMore = false;
  let selectedHistory = new Set();
  let historyTimer = null;
  let assistantHistoryItems = [];
  let assistantHistoryHasMore = false;
  let assistantHistoryTimer = null;
  let promptProofreadTimer = null;
  let promptProofreadController = null;
  let promptProofreadSequence = 0;
  let latestProofread = null;

  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const isImageGenerationQuestion = question =>
    /\b(?:create|generate|draw|make|illustrate|paint)\b[\s\S]{0,80}\b(?:images?|pictures?|photos?|illustrations?|artworks?|graphics?|posters?)\b/i.test(question);

  function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.add('show');
    window.setTimeout(() => toast.classList.remove('show'), 4200);
  }

  function showNotice(message) {
    const notice = $('notice');
    notice.textContent = message;
    notice.classList.add('show');
  }

  function clearNotice() {
    $('notice').textContent = '';
    $('notice').classList.remove('show');
  }

  function explainFailure(error, action) {
    const detail = typeof error?.message === 'string' ? error.message.trim() : '';
    const prefix = `Could not ${action}.`;
    if (/failed to fetch|networkerror|load failed|internet connection/i.test(detail)) {
      return `${prefix} GR-Transport could not reach its server. Check your connection and make sure the application is online, then try again.`;
    }
    if (/database connection failed/i.test(detail)) {
      return `${prefix} The application could not reach its database, so it could not read or save the requested information. Contact your administrator.`;
    }
    if (/^internal server error$/i.test(detail) || /\b(?:HTTP\s*)?5\d\d\b|failed\s+\(5\d\d\)/i.test(detail)) {
      if (action.startsWith('download the ')) {
        return `${prefix} GR-Transport could not prepare the file. Your saved report is still in Report History; try again or use Print / Save as PDF.`;
      }
      if (action === 'generate the report') {
        return `${prefix} GR-Transport hit a problem while preparing the analysis, so the page did not receive the report. Check Report History in case it was saved before the error, then try again. If it keeps happening, send this message to your administrator.`;
      }
      if (action === 'get an answer') {
        return `${prefix} GR-Transport hit a problem while preparing the answer. Your question did not change any records. Try again, or contact your administrator if it continues.`;
      }
      return `${prefix} The server ran into a problem while processing this request. Try again; if it keeps happening, send this message to your administrator.`;
    }
    if (/unexpected token|not valid json|json at position/i.test(detail)) {
      return `${prefix} The server returned a response this page could not read. Reload the page and try again.`;
    }
    if (/local AI model .* unavailable|ollama pull/i.test(detail)) {
      return `${prefix} ${detail}`;
    }
    if (/local image generation is not installed|local image generator/i.test(detail)) {
      return `${prefix} ${detail}`;
    }
    if (/local AI.*could not be reached/i.test(detail)) {
      return `${prefix} The local AI service is not responding. Start Ollama on the computer running GR-Transport, then try again.`;
    }
    if (/local AI.*timed out/i.test(detail)) {
      return `${prefix} The AI took too long to respond. Try again${/answer/i.test(action) ? ' with a shorter question' : ''}.`;
    }
    if (/unreadable response|invalid (?:answer|result) format|no proofreading result/i.test(detail)) {
      return `${prefix} The AI sent a response this page could not read. Try again; your saved records have not been changed.`;
    }
    if (/report not found|one or both reports were not found/i.test(detail)) {
      return `${prefix} That saved report is no longer available. Refresh the report history and select a report that is still listed.`;
    }
    if (/admin authentication required|HTTP 401/i.test(detail)) {
      return `${prefix} Your administrator login may have expired. Sign in again with the Login button, then retry.`;
    }
    if (!detail) {
      return `${prefix} The application did not provide a reason. Try again, and contact your administrator if the problem continues.`;
    }
    return `${prefix} ${detail}`;
  }

  function schedulePromptProofread() {
    window.clearTimeout(promptProofreadTimer);
    promptProofreadSequence++;
    const sequence = promptProofreadSequence;
    if (promptProofreadController) {
      promptProofreadController.abort();
      promptProofreadController = null;
    }
    latestProofread = null;
    $('proofreadIssues').replaceChildren();
    $('proofreadIssues').hidden = true;
    $('applyProofread').hidden = true;
    const text = $('prompt').value.trim();
    const panel = $('proofreadPanel');
    if (!text) {
      panel.hidden = true;
      $('proofreadStatus').textContent = '';
      return;
    }
    panel.hidden = false;
    if (text.length > 1000) {
      $('proofreadStatus').textContent = 'AI proofreading is limited to 1,000 characters. Shorten the prompt to check it.';
      return;
    }
    $('proofreadStatus').textContent = 'Local AI proofreading will start when you pause typing…';
    promptProofreadTimer = window.setTimeout(() => proofreadPrompt(text, sequence), 800);
  }

  async function proofreadPrompt(text, sequence) {
    const controller = new AbortController();
    promptProofreadController = controller;
    $('proofreadStatus').textContent = 'Checking spelling and grammar with the local AI…';
    try {
      const response = await fetch(`${API.base}${BASE}/proofread`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({ text })
      });
      const result = await response.json().catch(() => ({ error: response.statusText }));
      if (!response.ok) throw new Error(result.error || response.statusText);
      if (sequence !== promptProofreadSequence || text !== $('prompt').value.trim()) return;

      latestProofread = { ...result, originalText: text };
      const issues = Array.isArray(result.issues) ? result.issues : [];
      $('proofreadStatus').textContent = issues.length
        ? `AI found ${issues.length} possible spelling or grammar issue${issues.length === 1 ? '' : 's'}. Review before applying.`
        : 'AI found no spelling or grammar issues.';
      const list = $('proofreadIssues');
      list.replaceChildren(...issues.map(issue => {
        const item = document.createElement('li');
        item.textContent = `${issue.type}: "${issue.original}" → "${issue.suggestion}"${issue.explanation ? ` — ${issue.explanation}` : ''}`;
        return item;
      }));
      list.hidden = issues.length === 0;
      $('applyProofread').hidden = !issues.length || result.correctedText === text;
    } catch (error) {
      if (controller.signal.aborted || sequence !== promptProofreadSequence) return;
      $('proofreadStatus').textContent = explainFailure(error, 'check spelling and grammar');
    } finally {
      if (promptProofreadController === controller) promptProofreadController = null;
    }
  }

  function applyProofread() {
    if (!latestProofread || latestProofread.originalText !== $('prompt').value.trim()) return;
    $('prompt').value = latestProofread.correctedText;
    $('prompt').focus();
    schedulePromptProofread();
  }

  function closeAnswerOutput() {
    const panel = $('answerPanel');
    panel.hidden = true;
    panel.replaceChildren();
    $('assistantStatus').textContent = '';
  }

  function closeReportOutput() {
    const preview = $('reportPreview');
    if (chart) chart.destroy();
    chart = null;
    preview.replaceChildren();
    preview.style.display = 'none';
    currentReport = null;
    currentReportId = null;
  }

  function formatMoney(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'Not available';
    return `GHS ${Number(value).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatMetric(value, format) {
    if (value === null || value === undefined) return 'Not available';
    if (format === 'currency') return formatMoney(value);
    if (format === 'percent') return `${Number(value).toFixed(1)}%`;
    if (format === 'count') return Number(value).toLocaleString('en-GH');
    return String(value);
  }

  function localDate(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function getCurrentRange(period) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start = new Date(today);
    if (period === 'weekly') {
      start.setDate(today.getDate() - ((today.getDay() || 7) - 1));
    } else if (period === 'monthly') {
      start.setDate(1);
    } else if (period === 'quarterly') {
      start.setMonth(Math.floor(today.getMonth() / 3) * 3, 1);
    } else if (period === 'half-yearly') {
      start.setMonth(today.getMonth() < 6 ? 0 : 6, 1);
    } else if (period === 'annually') {
      start.setMonth(0, 1);
    }
    return { start: localDate(start), end: localDate(today) };
  }

  function previousRange(startValue, endValue) {
    const start = new Date(`${startValue}T00:00:00`);
    const end = new Date(`${endValue}T00:00:00`);
    const length = Math.max(1, Math.round((end - start) / 86400000) + 1);
    const previousEnd = new Date(start);
    previousEnd.setDate(start.getDate() - 1);
    const previousStart = new Date(previousEnd);
    previousStart.setDate(previousEnd.getDate() - length + 1);
    return { start: localDate(previousStart), end: localDate(previousEnd) };
  }

  function setDefaultDates() {
    const range = getCurrentRange($('period').value);
    $('startDate').value = range.start;
    $('endDate').value = range.end;
    setComparisonDates();
  }

  function setComparisonDates() {
    const period = $('period').value;
    if (!$('startDate').value || !$('endDate').value) return;
    const start = new Date(`${$('startDate').value}T00:00:00`);
    const end = new Date(`${$('endDate').value}T00:00:00`);
    let comparison;
    const months = { monthly: -1, quarterly: -3, 'half-yearly': -6, annually: -12 }[period];
    if (period === 'daily') {
      start.setDate(start.getDate() - 1);
      comparison = { start: localDate(start), end: localDate(start) };
    } else if (period === 'weekly') {
      start.setDate(start.getDate() - 7);
      end.setDate(end.getDate() - 7);
      comparison = { start: localDate(start), end: localDate(end) };
    } else if (months !== undefined) {
      const shift = date => {
        const shifted = new Date(date);
        const day = shifted.getDate();
        shifted.setDate(1);
        shifted.setMonth(shifted.getMonth() + months);
        const lastDay = new Date(shifted.getFullYear(), shifted.getMonth() + 1, 0).getDate();
        shifted.setDate(Math.min(day, lastDay));
        return localDate(shifted);
      };
      comparison = { start: shift(start), end: shift(end) };
    } else {
      comparison = previousRange($('startDate').value, $('endDate').value);
    }
    $('comparisonStart').value = comparison.start;
    $('comparisonEnd').value = comparison.end;
  }

  function renderCategoryTabs() {
    const tabs = [{ id: 'all', label: 'All reports' }, ...groups.map(group => ({ id: group.id, label: group.label }))];
    $('categoryTabs').innerHTML = tabs.map(item => `
      <button class="category-tab ${selectedCategory === item.id ? 'active' : ''}" data-category="${escapeHtml(item.id)}" type="button">
        ${escapeHtml(item.label)}
      </button>`).join('');
  }

  function renderReportChoices() {
    const query = $('reportSearch').value.trim().toLowerCase();
    const candidates = reports.filter(item =>
      (selectedCategory === 'all' || item.category === selectedCategory) &&
      (!query || `${item.title} ${item.categoryLabel}`.toLowerCase().includes(query))
    );
    $('reportList').innerHTML = candidates.length
      ? candidates.map(item => `
        <button class="report-choice ${selectedReport === item.id ? 'selected' : ''}" data-report="${escapeHtml(item.id)}" type="button">
          ${escapeHtml(item.title)}
        </button>`).join('')
      : '<div class="history-empty">No report types match this search.</div>';
    const definition = reports.find(item => item.id === selectedReport);
    $('selectedReport').textContent = definition ? `${definition.categoryLabel} · ${definition.title}` : '';
  }

  function renderHistoryCategories() {
    $('historyCategory').innerHTML = '<option value="">All categories</option>' +
      groups.map(group => `<option value="${escapeHtml(group.id)}">${escapeHtml(group.label)}</option>`).join('');
  }

  function updateProductOptions() {
    const unit = $('businessUnit').value;
    const priorValue = $('product').value;
    const candidates = unit === 'fleet'
      ? options.trucks
      : unit === 'equipment'
        ? options.products
        : [...options.trucks, ...options.products];
    const defaultLabel = unit === 'fleet'
      ? 'All fleet trucks'
      : unit === 'equipment'
        ? 'All equipment services'
        : 'All available services';
    $('product').innerHTML = `<option value="all">${defaultLabel}</option>` + candidates.map(item =>
      `<option value="${escapeHtml(item.value)}">${escapeHtml(item.label)}</option>`
    ).join('');
    if ([...$('product').options].some(item => item.value === priorValue)) $('product').value = priorValue;
  }

  async function loadHistory(append = false) {
    const params = new URLSearchParams();
    params.set('skip', append ? String(historyRows.length) : '0');
    params.set('limit', '50');
    if ($('historySearch').value.trim()) params.set('search', $('historySearch').value.trim());
    if ($('historyCategory').value) params.set('category', $('historyCategory').value);
    if ($('historyStart').value) params.set('periodFrom', $('historyStart').value);
    if ($('historyEnd').value) params.set('periodTo', $('historyEnd').value);
    try {
      const result = await API.get(`${BASE}/history?${params.toString()}`);
      historyRows = append ? [...historyRows, ...result.items] : result.items;
      historyHasMore = result.hasMore;
      renderHistory();
    } catch (error) {
      $('historyList').innerHTML = `<div class="history-empty">${escapeHtml(explainFailure(error, 'load saved reports'))}</div>`;
    }
  }

  async function loadAssistantHistory(append = false) {
    const params = new URLSearchParams();
    params.set('skip', append ? String(assistantHistoryItems.length) : '0');
    params.set('limit', '50');
    if ($('assistantHistorySearch').value.trim()) {
      params.set('search', $('assistantHistorySearch').value.trim());
    }
    try {
      const result = await API.get(`${BASE}/assistant-history?${params.toString()}`);
      assistantHistoryItems = append ? [...assistantHistoryItems, ...result.items] : result.items;
      assistantHistoryHasMore = result.hasMore;
      renderAssistantHistory();
    } catch (error) {
      $('assistantHistoryList').innerHTML = `<div class="history-empty">${escapeHtml(explainFailure(error, 'load chat history'))}</div>`;
      $('loadMoreAssistantHistory').hidden = true;
    }
  }

  function renderAssistantHistory() {
    const list = $('assistantHistoryList');
    if (!assistantHistoryItems.length) {
      list.innerHTML = '<div class="history-empty">No saved questions yet. Your questions and answers will appear here.</div>';
      $('loadMoreAssistantHistory').hidden = true;
      return;
    }
    list.innerHTML = assistantHistoryItems.map(item => `
      <div class="history-item assistant-history-item">
        <button class="assistant-history-open" type="button" data-assistant-history-open="${escapeHtml(item.id)}">
          <strong>${escapeHtml(item.question)}</strong>
          <span>${escapeHtml(item.topic)} · ${escapeHtml(item.savedAt ? new Date(item.savedAt).toLocaleString() : '')}</span>
        </button>
        <button class="assistant-history-delete" type="button" data-assistant-history-delete="${escapeHtml(item.id)}"
          title="Delete saved question" aria-label="Delete saved question: ${escapeHtml(item.question)}">
          <i class="fa-solid fa-trash" aria-hidden="true"></i>
        </button>
      </div>`).join('');
    $('loadMoreAssistantHistory').hidden = !assistantHistoryHasMore;
  }

  async function openAssistantHistory(id) {
    try {
      const saved = await API.get(`${BASE}/assistant-history/${encodeURIComponent(id)}`);
      $('prompt').value = saved.question;
      clearNotice();
      await askDataQuestion(saved);
    } catch (error) {
      showNotice(explainFailure(error, 'open this saved answer'));
    }
  }

  async function deleteAssistantHistoryItem(id) {
    const item = assistantHistoryItems.find(entry => entry.id === id);
    if (!item || !window.confirm(`Delete this saved question and answer?\n\n${item.question}`)) return;
    try {
      await API.del(`${BASE}/assistant-history/${encodeURIComponent(id)}`);
      assistantHistoryItems = assistantHistoryItems.filter(entry => entry.id !== id);
      renderAssistantHistory();
      showToast('Saved question deleted.');
    } catch (error) {
      showNotice(explainFailure(error, 'delete this saved answer'));
    }
  }

  async function clearAssistantHistory() {
    if (!window.confirm('Delete all saved questions and answers? This cannot be undone.')) return;
    try {
      await API.del(`${BASE}/assistant-history`);
      assistantHistoryItems = [];
      assistantHistoryHasMore = false;
      renderAssistantHistory();
      showToast('Chat history cleared.');
    } catch (error) {
      showNotice(explainFailure(error, 'clear chat history'));
    }
  }

  function startNewAssistantChat() {
    clearNotice();
    $('prompt').value = '';
    closeAnswerOutput();
    schedulePromptProofread();
    $('prompt').focus();
    $('prompt').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function renderHistory() {
    const list = $('historyList');
    if (!historyRows.length) {
      list.innerHTML = '<div class="history-empty">No saved reports match these filters.</div>';
      $('compareHistory').disabled = true;
      return;
    }
    list.innerHTML = historyRows.map(item => {
      const period = item.parameters?.startDate && item.parameters?.endDate
        ? `${item.parameters.startDate} – ${item.parameters.endDate}`
        : 'Period unavailable';
      const generated = item.generatedAt ? new Date(item.generatedAt).toLocaleString() : '';
      return `
        <div class="history-item">
          <input class="history-check" type="checkbox" data-select-history="${escapeHtml(item.id)}"
            aria-label="Select ${escapeHtml(item.title)} for comparison" ${selectedHistory.has(item.id) ? 'checked' : ''}>
          <div>
            <div class="history-title">${escapeHtml(item.title)}</div>
            <div class="history-meta">${escapeHtml(item.category)} · ${escapeHtml(period)} · ${escapeHtml(generated)}</div>
          </div>
          <div class="history-actions">
            <button class="icon-button" data-history-action="open" data-id="${escapeHtml(item.id)}" title="Open report"><i class="fa-solid fa-eye"></i></button>
            <button class="icon-button" data-history-action="docx" data-id="${escapeHtml(item.id)}" title="Download Word"><i class="fa-solid fa-file-word"></i></button>
            <button class="icon-button" data-history-action="xlsx" data-id="${escapeHtml(item.id)}" title="Download Excel"><i class="fa-solid fa-file-excel"></i></button>
            <button class="icon-button" data-history-action="delete" data-id="${escapeHtml(item.id)}" title="Delete report"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`;
    }).join('') + (historyHasMore ? '<button class="button" id="loadMoreHistory" type="button">Load older reports</button>' : '');
    $('compareHistory').disabled = selectedHistory.size !== 2;
  }

  function renderTable(headers, rows) {
    if (!rows.length) return '<p class="hint">No rows are available for this period.</p>';
    return `<div class="table-wrap"><table class="report-table"><thead><tr>${headers.map(item => `<th>${escapeHtml(item)}</th>`).join('')}</tr></thead><tbody>${rows.map(row =>
      `<tr>${row.map(value => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`
    ).join('')}</tbody></table></div>`;
  }

  function flattenFramework(framework) {
    if (!framework) return '';
    const renderValue = value => {
      if (Array.isArray(value)) {
        return value.length
          ? `<ul>${value.map(item => `<li>${typeof item === 'object' && item !== null
            ? Object.entries(item).map(([key, inner]) => `<strong>${escapeHtml(key.replace(/([A-Z])/g, ' $1'))}:</strong> ${escapeHtml(typeof inner === 'object' ? JSON.stringify(inner) : inner)}`).join(' · ')
            : escapeHtml(item)}</li>`).join('')}</ul>`
          : 'No items classified from the available evidence.';
      }
      if (value && typeof value === 'object') {
        return `<ul>${Object.entries(value).map(([key, inner]) => `<li><strong>${escapeHtml(key.replace(/([A-Z])/g, ' $1'))}:</strong> ${renderValue(inner)}</li>`).join('')}</ul>`;
      }
      return escapeHtml(value ?? '');
    };
    const blocks = Object.entries(framework).filter(([key]) => key !== 'name').map(([key, value]) => {
      const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase());
      return `<div class="framework-block"><strong>${escapeHtml(label)}</strong><span>${renderValue(value)}</span></div>`;
    });
    return `<div class="framework-grid">${blocks.join('')}</div>`;
  }

  function renderBcgMatrix(framework) {
    const quadrants = framework?.quadrants || {};
    const quadrantNames = [
      ['stars', 'Stars'], ['cashCows', 'Cash Cows'],
      ['questionMarks', 'Question Marks'], ['dogs', 'Dogs']
    ];
    const cells = quadrantNames.map(([key, label]) => `
      <div class="framework-block"><strong>${escapeHtml(label)}</strong>
        <span>${quadrants[key]?.length ? escapeHtml(JSON.stringify(quadrants[key])) : 'Not classified: relative market share and market growth data are not available.'}</span>
      </div>`).join('');
    const portfolio = quadrants.unclassified || [];
    return `<div class="framework-grid">${cells}</div>
      <p class="hint" style="margin-top:10px">${escapeHtml(framework.explanation || '')}</p>
      ${portfolio.length ? renderTable(['Internal unit','Share of recorded fleet revenue','Operating net'], portfolio.map(item => [
        item.unit,
        item.internalRevenueShare === null ? 'Not available' : `${Number(item.internalRevenueShare).toFixed(1)}%`,
        formatMoney(item.operatingNet)
      ])) : ''}`;
  }

  function renderParagraphs(items, fallback) {
    const paragraphs = items?.length ? items : [fallback];
    return paragraphs.map(item => `<p>${escapeHtml(item)}</p>`).join('');
  }

  function renderBullets(items, fallback) {
    const values = items?.length ? items : [fallback];
    return `<ul>${values.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
  }

  function renderMetricCards(metrics) {
    return metrics.length
      ? `<div class="metric-grid">${metrics.map(item => `
          <div class="metric-card">
            <div class="metric-label">${escapeHtml(item.label)}</div>
            <div class="metric-value">${escapeHtml(formatMetric(item.value, item.format))}</div>
            <div class="metric-note">${escapeHtml(item.note || 'Calculated from the selected records')}</div>
          </div>`).join('')}</div>`
      : '<p class="report-empty">No key metrics are available for this report.</p>';
  }

  function renderDataScope(report) {
    const parameters = report.parameters || {};
    const overview = report.dataOverview && typeof report.dataOverview === 'object'
      ? report.dataOverview
      : {};
    const metrics = report.metrics || [];
    const businessUnit = parameters.businessUnit || 'all';
    const sourceIsKnown = ['weekly', 'monthly', 'yearly', 'none'].includes(overview.fleetSource);
    const metricValue = key => metrics.find(item => item.key === key)?.value;
    const storedCount = (key, fallbackKey) => {
      const saved = overview[key];
      const fallback = fallbackKey ? metricValue(fallbackKey) : undefined;
      if (typeof saved === 'number' && Number.isFinite(saved) &&
          !(saved === 0 && (!sourceIsKnown || Number(fallback) > 0))) {
        return saved;
      }
      return typeof fallback === 'number' && Number.isFinite(fallback) ? fallback : null;
    };
    const countText = value => value === null
      ? 'Not recorded in saved report'
      : Number(value).toLocaleString('en-GH');
    const product = parameters.product || 'all';
    const productLabel = product === 'all'
      ? 'All available products, services, and units'
      : product.startsWith('truck:')
        ? `Truck ${product.slice(6)}`
        : product.startsWith('category:')
          ? `${product.slice(9)} equipment category`
          : product;
    const sourceLabels = {
      weekly: 'Weekly operating records',
      monthly: 'Monthly operating records',
      yearly: 'Annual operating records'
    };
    const sourceText = businessUnit === 'equipment'
      ? 'Not included in the selected business unit'
      : sourceLabels[overview.fleetSource] ||
        (overview.fleetSource === 'none' ? 'No matching fleet records' :
          sourceIsKnown ? 'No matching fleet records' : 'Not recorded in saved report');
    const periodText = parameters.startDate && parameters.endDate
      ? `${parameters.startDate} to ${parameters.endDate}`
      : 'Not recorded in saved report';
    const notIncluded = 'Not included in the selected business unit';
    const fleetRows = businessUnit === 'equipment'
      ? notIncluded
      : countText(storedCount('fleetRows', 'fleetRecords'));
    const truckCount = businessUnit === 'equipment'
      ? notIncluded
      : countText(storedCount('trucks', 'truckCount'));
    const equipmentCount = key => businessUnit === 'fleet'
      ? notIncluded
      : countText(storedCount(key));
    const paymentCount = Array.isArray(report.salaryPayments)
      ? report.salaryPayments.length
      : storedCount('salaryPayments');
    const taxCount = businessUnit === 'equipment'
      ? notIncluded
      : countText(storedCount('taxRecords'));
    const sourceNote = businessUnit === 'equipment'
      ? notIncluded
      : overview.fleetSourceNote || (overview.fleetSource === 'none'
        ? 'No weekly, monthly, or annual fleet records matched this period.'
        : sourceIsKnown
          ? 'Records were selected at the available source granularity for this period.'
          : 'Source details are unavailable in this saved report. Regenerate it to capture complete scope metadata.');
    const rows = [
      ['Reporting period', periodText],
      ['Business unit', ({ all: 'Fleet Transport and Equipment Hire', fleet: 'Fleet Transport', equipment: 'Equipment Hire' })[businessUnit] || businessUnit],
      ['Product, service, or unit', productLabel],
      ['Fleet data source', sourceText],
      ['Fleet records used', fleetRows],
      ['Truck units represented', truckCount],
      ['Equipment Hire contracts in scope', equipmentCount('equipmentContracts')],
      ['Dated Equipment Hire payments', equipmentCount('equipmentPayments')],
      ['Equipment units in register', equipmentCount('equipmentUnits')],
      ['Maintenance entries in period', equipmentCount('maintenanceEntries')],
      ['Dated supervisor salary payments', businessUnit === 'equipment' ? notIncluded : countText(paymentCount)],
      ['Tax records in period', taxCount],
      ['Fleet source note', sourceNote]
    ];
    return renderTable(['Data item', 'Coverage'], rows);
  }

  function renderReport(report, id) {
    currentReport = report;
    currentReportId = id;
    const preview = $('reportPreview');
    const parameters = report.parameters || {};
    const metrics = report.metrics || [];
    const narrative = report.narrative || {};
    const generatedAt = new Date(report.generatedAt || Date.now()).toLocaleString();
    const businessUnits = {
      all: 'Combined · Fleet Transport and Equipment Hire',
      fleet: 'Fleet Transport · trucks only',
      equipment: 'Equipment Hire only'
    };
    const businessUnit = businessUnits[parameters.businessUnit] || parameters.businessUnit || 'Not specified';
    const coverSummary = narrative.executiveSummary?.[0] || report.findings?.[0] ||
      'A review of the records available for the selected scope.';
    preview.innerHTML = `
      <div class="preview-actions">
        <button class="button" id="printReport"><i class="fa-solid fa-print"></i>Print Full Report / Save PDF</button>
        <button class="button" id="downloadDocx"><i class="fa-solid fa-file-word"></i>Word</button>
        <button class="button" id="downloadXlsx"><i class="fa-solid fa-file-excel"></i>Excel</button>
        <button class="button" id="regenerate"><i class="fa-solid fa-rotate"></i>Generate Again</button>
        <button class="button" id="closeReport" type="button"><i class="fa-solid fa-xmark"></i>Close Report</button>
      </div>
      <header class="report-cover">
        <div class="report-cover-brand">
          <span class="report-brand-mark" aria-hidden="true">GR</span>
          <div class="report-brand-text"><strong>GR-TRANSPORT</strong><span>Business Intelligence</span></div>
          <span class="report-classification">Confidential · Internal use</span>
        </div>
        <div class="report-cover-main">
          <div class="report-kicker">${escapeHtml(report.category || 'Management report')}</div>
          <h2 class="report-title">${escapeHtml(report.title)}</h2>
          <p class="report-cover-caption">${escapeHtml(coverSummary)}</p>
          ${parameters.prompt ? `<p class="report-request"><strong>Request:</strong> ${escapeHtml(parameters.prompt)}</p>` : ''}
        </div>
        <div class="report-cover-meta">
          <div><span>Reporting period</span><strong>${escapeHtml(parameters.startDate || 'Not specified')} – ${escapeHtml(parameters.endDate || 'Not specified')}</strong></div>
          <div><span>Business unit</span><strong>${escapeHtml(businessUnit)}</strong></div>
          <div><span>Generated</span><strong>${escapeHtml(generatedAt)}</strong></div>
        </div>
      </header>
      <section class="report-section"><h3>Executive Summary</h3>${renderParagraphs(narrative.executiveSummary, (report.findings || []).join(' ') || 'No findings are available for the selected period.')}</section>
      <section class="report-section"><h3>Introduction and Scope</h3>${renderParagraphs(narrative.introduction, `This report covers ${parameters.startDate} to ${parameters.endDate} for ${parameters.businessUnit}.`)}</section>
      <section class="report-section"><h3>Data Overview and Methodology</h3>${renderParagraphs(narrative.methodology, 'Fleet source details are not recorded in this saved report. Regenerate the report to capture complete scope metadata.')}</section>
      <section class="report-section"><h3>Key Performance Indicators</h3>
        ${renderMetricCards(metrics)}
      </section>
      <section class="report-section"><h3>Trend Analysis</h3><div class="hint" id="trendNote"></div><div style="height:300px;position:relative;margin-top:12px"><canvas id="trendChart"></canvas></div></section>
      ${report.comparison?.metrics?.length ? `<section class="report-section"><h3>Period Comparison</h3><p>${escapeHtml(report.comparison.text || '')}</p>
        ${renderTable(['Metric','Current period','Comparison period','Change'], report.comparison.metrics.map(item => [
          item.label, formatMoney(item.current), formatMoney(item.previous), formatMoney(item.delta)
        ]))}</section>` : ''}
      ${report.records?.length ? `<section class="report-section"><h3>Performance Detail</h3>
        ${renderTable(['Unit','Driver','Revenue','Expenses','Operating net','Margin','Days worked','Revenue / day'], report.records.map(item => [
          item.unit, item.driver || '—', formatMoney(item.revenue), formatMoney(item.expenses), formatMoney(item.operatingNet),
          item.marginPercent === null || item.marginPercent === undefined ? 'Not available' : `${Number(item.marginPercent).toFixed(1)}%`,
          item.daysWorked ?? '—', formatMoney(item.revenuePerDay)
        ]))}</section>` : ''}
      ${report.salaryPayments?.length ? `<section class="report-section"><h3>Supervisor Salary Payments</h3>
        <p>These are the dated payment records included in the report period. Annual totals without dated entries are not assigned invented payment dates.</p>
        ${renderTable(['Date paid','Amount','Note'], report.salaryPayments.map(item => [item.datePaid, formatMoney(item.amount), item.note || '—']))}</section>` : ''}
      ${report.customers?.length && report.reportType === 'customer-analysis' ? `<section class="report-section"><h3>Customer Analysis</h3>
        ${renderTable(['Customer','Contracts started','Cash received'], report.customers.map(item => [
          item.customer, item.contracts, formatMoney(item.payments)
        ]))}</section>` : ''}
      ${report.framework ? `<section class="report-section"><h3>${escapeHtml(report.framework.name || 'Strategic Framework')}</h3>${report.reportType === 'bcg-matrix' ? renderBcgMatrix(report.framework) : renderBullets(flattenFramework(report.framework), 'No framework details are available.')}</section>` : ''}
      <section class="report-section"><h3>Detailed Analysis</h3>${renderParagraphs(narrative.analysis, (report.findings || []).join(' ') || 'There is insufficient recorded evidence for further analysis.')}</section>
      ${report.forecast && (report.category === 'Forecasting and Predictive Reports' || ['scenario-planning', 'scenario-analysis', 'three-case-projection'].includes(report.reportType)) ? `<section class="report-section"><h3>Forecast / Projection</h3><p>${escapeHtml(report.forecast.available
        ? `${report.forecast.method} Base monthly estimate: ${formatMoney(report.forecast.monthlyBase)}; range: ${formatMoney(report.forecast.monthlyLow)} to ${formatMoney(report.forecast.monthlyHigh)}.`
        : report.forecast.note)}</p></section>` : ''}
      <section class="report-section"><h3>Opportunities to Explore</h3>${renderBullets(narrative.opportunities, 'No specific opportunity is supported by the available records.')}</section>
      <section class="report-section"><h3>Risk Assessment</h3>${renderBullets(narrative.riskAssessment, 'No specific risk signal was identified in the available records.')}</section>
      <section class="report-section"><h3>Management Recommendations</h3>${renderBullets(report.recommendations, 'No specific action is supported by the available records.')}</section>
      ${report.suggestedReports?.length ? `<section class="report-section"><h3>Related Reports to Consider</h3><div class="framework-grid">${report.suggestedReports.map(item => `
        <button class="report-choice" type="button" data-suggest-report="${escapeHtml(item.id)}">
          <strong>${escapeHtml(item.title)}</strong><br><span class="hint">${escapeHtml(item.reason)}</span>
        </button>`).join('')}</div></section>` : ''}
      ${report.warnings?.length ? `<section class="report-section"><h3>Limitations, Assumptions and Missing Data</h3>${report.warnings.map(item => `<div class="assumption">${escapeHtml(item)}</div>`).join('')}</section>` : ''}
      <section class="report-section"><h3>Conclusion</h3>${renderParagraphs(narrative.conclusion, `This report summarizes recorded results for ${parameters.startDate} to ${parameters.endDate}. Validate the figures and operational context before taking action.`)}</section>
      <section class="report-section"><h3>Data Scope</h3>${renderDataScope(report)}</section>
    `;
    preview.style.display = 'block';
    preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    renderChart(report);
    $('printReport').onclick = printReport;
    $('downloadDocx').onclick = () => downloadReport(id, 'docx');
    $('downloadXlsx').onclick = () => downloadReport(id, 'xlsx');
    $('regenerate').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    $('closeReport').onclick = closeReportOutput;
    preview.querySelectorAll('[data-suggest-report]').forEach(button => {
      button.addEventListener('click', () => {
        selectedReport = button.dataset.suggestReport;
        selectedCategory = reports.find(item => item.id === selectedReport)?.category || 'all';
        renderCategoryTabs();
        renderReportChoices();
        document.querySelector('.config-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  function printReport() {
    const preview = $('reportPreview');
    if (!preview?.textContent.trim()) {
      showNotice('Generate or open a report before printing.');
      return;
    }
    printCurrentPage('print-report');
  }

  function printCurrentPage(mode) {
    const cleanup = () => document.body.classList.remove(mode);
    document.body.classList.add(mode);
    window.addEventListener('afterprint', cleanup, { once: true });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
  }

  function renderChart(report) {
    const series = report.series || [];
    const note = $('trendNote');
    const canvas = $('trendChart');
    if (!series.length || !canvas || typeof Chart === 'undefined') {
      note.textContent = series.length ? 'Chart library unavailable; trend data remains available in downloads.' : 'No period series is available at this source granularity.';
      if (chart) chart.destroy();
      chart = null;
      return;
    }
    note.textContent = 'Recorded monthly revenue / receipts and costs. Values are grouped by the source record period.';
    if (chart) chart.destroy();
    chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: series.map(item => item.period),
        datasets: [
          { label: 'Revenue / receipts', data: series.map(item => item.revenue), backgroundColor: 'rgba(11,139,136,.76)', borderColor: '#087f83', borderWidth: 1 },
          { label: 'Expenses', data: series.map(item => item.expenses), backgroundColor: 'rgba(217,148,24,.72)', borderColor: '#c9820c', borderWidth: 1 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { labels: { color: '#40596c' } } },
        scales: {
          x: { ticks: { color: '#526779' }, grid: { color: 'rgba(82,103,121,.12)' } },
          y: { beginAtZero: true, ticks: { color: '#526779' }, grid: { color: 'rgba(82,103,121,.16)' } }
        }
      }
    });
  }

  async function generateReport(fromPrompt = false) {
    clearNotice();
    const button = fromPrompt ? $('interpretButton') : $('generateButton');
    const status = fromPrompt ? $('assistantStatus') : $('generationStatus');
    const startDate = $('startDate').value;
    const endDate = $('endDate').value;
    if (!startDate || !endDate || endDate < startDate) {
      showNotice('Choose a valid reporting date range.');
      return;
    }
    const body = {
      reportType: fromPrompt ? undefined : selectedReport,
      prompt: fromPrompt ? $('prompt').value.trim() : $('prompt').value.trim(),
      period: $('period').value,
      startDate,
      endDate,
      businessUnit: $('businessUnit').value,
      product: $('product').value,
      detail: $('detail').value
    };
    if (fromPrompt && !body.prompt) {
      showNotice('Describe the report you want the assistant to generate.');
      return;
    }
    if ($('compareEnabled').checked) {
      body.comparisonStartDate = $('comparisonStart').value;
      body.comparisonEndDate = $('comparisonEnd').value;
      if (!body.comparisonStartDate || !body.comparisonEndDate || body.comparisonEndDate < body.comparisonStartDate) {
        showNotice('Choose a valid comparison period or turn comparison off.');
        return;
      }
    }
    button.disabled = true;
    status.textContent = 'Analysing stored records…';
    try {
      const result = await API.post(`${BASE}/generate`, body);
      if (fromPrompt) {
        selectedReport = result.report.reportType;
        const definition = reports.find(item => item.id === selectedReport);
        if (definition) selectedCategory = definition.category;
        renderCategoryTabs();
        renderReportChoices();
      }
      renderReport(result.report, result.id);
      status.textContent = 'Report generated and added to history.';
      await loadHistory();
    } catch (error) {
      status.textContent = '';
      showNotice(explainFailure(error, 'generate the report'));
    } finally {
      button.disabled = false;
    }
  }

  async function interpretRequest() {
    clearNotice();
    const prompt = $('prompt').value.trim();
    if (!prompt) {
      showNotice('Describe the report you want the assistant to generate.');
      return;
    }
    $('interpretButton').disabled = true;
    $('assistantStatus').textContent = 'Interpreting your request…';
    try {
      const suggestion = await API.post(`${BASE}/interpret`, { prompt });
      selectedReport = suggestion.reportType;
      selectedCategory = reports.find(item => item.id === selectedReport)?.category || 'all';
      $('period').value = suggestion.period;
      const custom = suggestion.period === 'custom';
      $('startDate').readOnly = !custom;
      $('endDate').readOnly = !custom;
      $('startDate').value = suggestion.startDate;
      $('endDate').value = suggestion.endDate;
      if (suggestion.businessUnit !== 'all') {
        $('businessUnit').value = suggestion.businessUnit;
      }
      updateProductOptions();
      $('compareEnabled').checked = suggestion.compare;
      $('comparisonFields').classList.toggle('open', suggestion.compare);
      $('comparisonFields').querySelectorAll('input').forEach(input => { input.disabled = !suggestion.compare; });
      $('comparisonStart').value = suggestion.comparisonStartDate;
      $('comparisonEnd').value = suggestion.comparisonEndDate;
      renderCategoryTabs();
      renderReportChoices();
      $('assistantStatus').textContent = `Matched “${suggestion.reportTitle}” for ${suggestion.startDate} to ${suggestion.endDate}. Review the options, then generate the report.`;
      $('generateButton').focus();
    } catch (error) {
      $('assistantStatus').textContent = '';
      showNotice(explainFailure(error, 'understand your report request'));
    } finally {
      $('interpretButton').disabled = false;
    }
  }

  async function askDataQuestion(savedConversation = null) {
    clearNotice();
    const question = savedConversation?.question || $('prompt').value.trim();
    if (!question) {
      showNotice('Ask about any GR-Transport page, dashboard measure, spreadsheet, or recorded business data.');
      return;
    }
    const button = $('askButton');
    const panel = $('answerPanel');
    const status = $('assistantStatus');
    panel.hidden = true;
    panel.setAttribute('aria-busy', 'true');
    button.disabled = true;
    status.classList.add('working');
    status.setAttribute('aria-busy', 'true');
    status.textContent = isImageGenerationQuestion(question)
      ? 'The AI is creating your image locally. This may take a little while…'
      : 'The AI assistant is responding to your question…';
    try {
      let result = savedConversation?.result || null;
      let loadedFromHistory = Boolean(result);
      let historyError = null;
      if (!result) {
        try {
          const previous = await API.get(`${BASE}/assistant-history/lookup?question=${encodeURIComponent(question)}`);
          if (previous.item) {
            result = previous.item.result;
            loadedFromHistory = true;
          }
        } catch (error) {
          historyError = error;
        }
      }
      if (!result) {
        result = await API.post(`${BASE}/ask`, { question });
        try {
          await API.post(`${BASE}/assistant-history`, { question, result });
          historyError = null;
          await loadAssistantHistory();
        } catch (error) {
          historyError = error;
        }
      }
      const completionMessage = loadedFromHistory
        ? 'Loaded this saved answer from chat history.'
        : historyError
          ? 'Answer ready, but this question could not be saved to chat history.'
          : result.topic === 'generated-image'
            ? 'Image generation complete. The image was created on the local server.'
            : result.topic === 'system-assistant'
            ? 'AI has finished responding using the system guide and authorized records.'
            : result.topic === 'truck-spreadsheet'
              ? 'Spreadsheet lookup complete. The saved year data is ready to view.'
              : result.topic === 'system-navigation'
                ? 'Navigation help is ready.'
                : 'Data lookup complete. Results are based on recorded information.';
      const rows = result.topic === 'generated-image'
        ? `<figure class="generated-image-preview"><img src="${BASE}/images/${encodeURIComponent(result.imageId)}" alt="${escapeHtml(result.answer)}"></figure>`
        : result.topic === 'system-navigation'
        ? `<div class="navigation-links">${result.links.map(item => `
            <a class="navigation-link" href="${escapeHtml(item.href)}"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.description)}</span></a>
          `).join('')}</div>`
        : result.topic === 'system-assistant'
          ? `${result.details?.length ? renderTable(['Detail','Information'], result.details.map(item => [item.label, item.value])) : ''}
             ${result.links?.length ? `<div class="navigation-links">${result.links.map(item => `
               <a class="navigation-link" href="${escapeHtml(item.href)}"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.description)}</span></a>
             `).join('')}</div>` : ''}`
        : result.topic === 'truck-spreadsheet'
          ? `<div class="spreadsheet-answer"><h4>Annual spreadsheet row</h4>${renderTable(
              ['Truck','Driver','Year','Gross','Expenditure','Net','Weeks worked','Insurance'],
              result.annualEntry ? [[
                result.annualEntry.truckId, result.annualEntry.driver || 'Not recorded', result.annualEntry.year,
                formatMoney(result.annualEntry.gross), formatMoney(result.annualEntry.exp),
                formatMoney(result.annualEntry.net), result.annualEntry.weeks ?? 'Not recorded',
                formatMoney(result.annualEntry.insurance)
              ]] : []
            )}
            <h4>Weekly source entries (${result.weeklyEntries.length})</h4>${renderTable(
              ['Week','Days worked','Gross','Maintenance','Other expenses','Total expenses','Notes','Remarks'],
              result.weeklyEntries.map(item => [
                item.week, item.daysWorked ?? 'Not recorded', formatMoney(item.gross),
                formatMoney(item.maint), formatMoney(item.other),
                formatMoney((Number(item.maint) || 0) + (Number(item.other) || 0)),
                item.notes || '—', item.remarks || '—'
              ])
            )}
            <h4>Monthly spreadsheet records (${result.monthlyRecords.length})</h4>${renderTable(
              ['Truck / scope','Month','Gross','Expenditure','Net'],
              result.monthlyRecords.map(item => [
                item.truckId === '_fleet' ? 'Fleet' : item.truckId, item.month,
                formatMoney(item.gross), formatMoney(item.exp),
                formatMoney((Number(item.gross) || 0) - (Number(item.exp) || 0))
              ])
            )}
            <h4>Annual expense breakdown</h4>${renderTable(
              ['Category','Amount'],
              result.expenseBreakdown ? [
                ['Maintenance', formatMoney(result.expenseBreakdown.maint)],
                ['Other expenses', formatMoney(result.expenseBreakdown.other)],
                ['Supervisor salary (dated payments or annual fallback)', formatMoney(result.expenseBreakdown.supervisorSalary)]
              ] : []
            )}
            <h4>Dated salary payments (${result.salaryPayments.length})</h4>${renderTable(
              ['Truck / scope','Date paid','Amount','Note'],
              result.salaryPayments.map(item => [
                item.truckId === '_fleet' ? 'Fleet' : item.truckId, item.datePaid,
                formatMoney(item.amount), item.note || '—'
              ])
            )}
            <h4>Quarterly tax records (${result.quarterlyTaxes.length})</h4>${renderTable(
              ['Year','Quarter','Amount'],
              result.quarterlyTaxes.map(item => [item.year, `Q${item.quarter}`, formatMoney(item.amount)])
            )}</div>`
        : result.topic === 'truck-drivers'
          ? renderTable(['Truck','Current driver'], result.records.map(item => [item.truckId, item.driver || 'Not recorded']))
          : result.topic === 'salary-payments'
            ? renderTable(['Date paid','Year','Amount','Note'], result.records.map(item => [
          item.datePaid, item.year, formatMoney(item.amount), item.note || '—'
        ]))
            : result.topic === 'truck-acquisition'
          ? renderTable(['Truck','Current driver','Purchase year','First operational date','Recorded cost (pricePaid)','Initial value (reference)','Total recorded paid','Calculated balance','Acquisition location'], result.records.map(item => [
            item.truckId, item.driver || 'Not recorded', item.purchaseYear || 'Not recorded',
            item.firstRecordedStartDate || 'Not recorded', formatMoney(item.purchasePrice),
        formatMoney(item.initialValue), formatMoney(item.totalPaid), formatMoney(item.remainingBalance),
            item.acquisitionLocation || 'Not recorded'
          ]))
              : result.topic === 'truck-performance'
                ? renderTable(['Truck','Current driver','Reporting year','Gross','Expenses','Net','Weeks recorded','End-of-term record'], result.records.map(item => [
              item.truckId, item.driver || 'Not recorded', item.year || 'Not recorded',
              item.performanceAvailable ? formatMoney(item.gross) : 'No activity recorded',
              item.performanceAvailable ? formatMoney(item.expenses) : 'No activity recorded',
              item.performanceAvailable ? formatMoney(item.net) : 'No activity recorded',
              item.weeks ?? 'Not recorded', item.endOfTerm ? 'Yes' : 'No'
            ]))
                : renderTable(['Truck','Reporting week','Week start','Week end','Recorded note'], result.records.map(item => [
              item.truckId, item.week, item.weekStart, item.weekEnd, item.note
            ]));
      const titles = {
        'generated-image': 'Generated image',
        'system-assistant': 'GR-Transport AI assistant',
        'system-navigation': 'System navigation help',
        'truck-spreadsheet': 'Truck year spreadsheet lookup',
        'truck-drivers': 'Current truck driver lookup',
        'salary-payments': 'Salary payment lookup',
        'truck-acquisition': 'Truck purchase and payment details',
        'truck-performance': 'Truck operating performance',
        'truck-maintenance': 'Truck maintenance note lookup'
      };
      panel.innerHTML = `<div class="answer-completion" role="status">${escapeHtml(completionMessage)}</div>
        <div class="answer-heading"><h3>${titles[result.topic] || 'Recorded data lookup'}</h3>
          <button class="icon-button" id="closeAnswer" type="button" title="Close answer" aria-label="Close AI answer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </div>
        <div class="answer-actions">
          ${result.topic === 'generated-image' ? `<a class="button" href="${BASE}/images/${encodeURIComponent(result.imageId)}?download=1"><i class="fa-solid fa-download" aria-hidden="true"></i>Download Image</a>` : ''}
          ${result.topic === 'truck-spreadsheet' ? '<button class="button primary" id="viewSpreadsheet" type="button"><i class="fa-solid fa-up-right-and-down-left-from-center" aria-hidden="true"></i>View Spreadsheet</button>' : ''}
          <button class="button" id="printAnswer" type="button"><i class="fa-solid fa-print" aria-hidden="true"></i>Print Answer</button>
        </div>
        <p>${escapeHtml(result.answer)}</p>${rows}
        ${(result.limitations || []).map(item => `<div class="answer-limit">${escapeHtml(item)}</div>`).join('')}`;
      panel.hidden = false;
      panel.removeAttribute('aria-busy');
      $('closeAnswer').onclick = closeAnswerOutput;
      $('printAnswer').onclick = () => printCurrentPage('print-answer');
      const viewSpreadsheetButton = $('viewSpreadsheet');
      if (viewSpreadsheetButton) {
        viewSpreadsheetButton.onclick = () => {
          const spreadsheetContent = panel.querySelector('.spreadsheet-answer');
          const viewerContent = $('spreadsheetViewerContent');
          if (!spreadsheetContent) return;
          viewerContent.replaceChildren(spreadsheetContent.cloneNode(true));
          $('spreadsheetViewerTitle').textContent = `${result.truckId} — ${result.year} Year Spreadsheet`;
          $('spreadsheetViewer').showModal();
        };
      }
      $('closeSpreadsheetViewer').onclick = () => $('spreadsheetViewer').close();
      status.classList.remove('working');
      status.removeAttribute('aria-busy');
      status.textContent = '';
      panel.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start'
      });
      if (historyError) showNotice(explainFailure(historyError, 'save chat history'));
    } catch (error) {
      status.classList.remove('working');
      status.removeAttribute('aria-busy');
      status.textContent = '';
      panel.removeAttribute('aria-busy');
      showNotice(explainFailure(error, 'get an answer'));
    } finally {
      button.disabled = false;
    }
  }

  async function openHistoryReport(id) {
    try {
      const saved = await API.get(`${BASE}/history/${encodeURIComponent(id)}`);
      renderReport(saved.report, saved.id);
    } catch (error) {
      showNotice(explainFailure(error, 'open this saved report'));
    }
  }

  async function downloadReport(id, format) {
    if (!id) {
      showNotice('Generate or open a saved report before downloading.');
      return;
    }
    try {
      const response = await fetch(`${BASE}/history/${encodeURIComponent(id)}/download?format=${encodeURIComponent(format)}`, { credentials: 'include' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `Download failed (${response.status})`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const savedTitle = historyRows.find(item => item.id === id)?.title;
      const reportTitle = currentReportId === id ? currentReport?.title : savedTitle;
      anchor.download = `${(reportTitle || 'business-report').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showNotice(explainFailure(error, `download the ${format === 'docx' ? 'Word' : 'Excel'} file`));
    }
  }

  async function deleteHistoryReport(id) {
      if (!window.confirm('Move this report to Recovery? It can be restored for 30 days before it expires automatically.')) return;
    try {
      await API.del(`${BASE}/history/${encodeURIComponent(id)}`);
      selectedHistory.delete(id);
      await loadHistory();
        showToast('Report moved to Recovery for 30 days.');
    } catch (error) {
      showNotice(explainFailure(error, 'move the report to Recovery'));
    }
  }

  async function compareHistory() {
    const [first, second] = [...selectedHistory];
    if (!first || !second) return;
    try {
      const comparison = await API.get(`${BASE}/history/${encodeURIComponent(first)}/compare?with=${encodeURIComponent(second)}`);
      const preview = $('reportPreview');
      preview.innerHTML = `
        <div class="preview-header"><div><div class="hint print-brand">GR-Transport | Business Intelligence</div><h2 class="report-title">Saved Report Comparison</h2>
          <div class="report-meta">${escapeHtml(comparison.first.title)} vs ${escapeHtml(comparison.second.title)}</div></div>
          <div class="preview-actions"><button class="button" id="closeReport" type="button"><i class="fa-solid fa-xmark"></i>Close Report</button></div></div>
        <section class="report-section"><h3>Comparable Metrics</h3>${renderTable(['Metric', 'First report', 'Second report', 'Change'], comparison.metrics.map(item => [
          item.label, formatMetric(item.firstValue, item.format), formatMetric(item.secondValue, item.format), formatMetric(item.change, item.format)
        ]))}</section>
        <section class="report-section"><h3>Interpretation</h3><p>Reports may use different reporting periods, business units, or products. Compare the parameters above before interpreting metric changes.</p></section>`;
      preview.style.display = 'block';
      preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('closeReport').onclick = closeReportOutput;
      currentReport = null;
      currentReportId = null;
      if (chart) chart.destroy();
      chart = null;
    } catch (error) {
      showNotice(explainFailure(error, 'compare the selected reports'));
    }
  }

  function bindEvents() {
    $('prompt').addEventListener('input', () => { $('answerPanel').hidden = true; });
    $('categoryTabs').addEventListener('click', event => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      selectedCategory = button.dataset.category;
      renderCategoryTabs();
      renderReportChoices();
    });
    $('reportList').addEventListener('click', event => {
      const button = event.target.closest('[data-report]');
      if (!button) return;
      selectedReport = button.dataset.report;
      renderReportChoices();
    });
    $('reportSearch').addEventListener('input', () => {
      selectedCategory = $('reportSearch').value.trim() ? 'all' : selectedCategory;
      renderCategoryTabs();
      renderReportChoices();
    });
    $('period').addEventListener('change', () => {
      const custom = $('period').value === 'custom';
      $('startDate').readOnly = !custom;
      $('endDate').readOnly = !custom;
      if (!custom) setDefaultDates();
    });
    $('startDate').addEventListener('change', setComparisonDates);
    $('endDate').addEventListener('change', setComparisonDates);
    $('businessUnit').addEventListener('change', updateProductOptions);
    $('compareEnabled').addEventListener('change', () => {
      const enabled = $('compareEnabled').checked;
      $('comparisonFields').classList.toggle('open', enabled);
      $('comparisonFields').querySelectorAll('input').forEach(input => { input.disabled = !enabled; });
    });
    $('generateButton').addEventListener('click', () => generateReport(false));
    $('interpretButton').addEventListener('click', interpretRequest);
    $('askButton').addEventListener('click', askDataQuestion);
    $('newAssistantChat').addEventListener('click', startNewAssistantChat);
    $('clearAssistantHistory').addEventListener('click', clearAssistantHistory);
    $('loadMoreAssistantHistory').addEventListener('click', () => loadAssistantHistory(true));
    $('assistantHistorySearch').addEventListener('input', () => {
      window.clearTimeout(assistantHistoryTimer);
      assistantHistoryTimer = window.setTimeout(() => loadAssistantHistory(), 250);
    });
    $('assistantHistoryList').addEventListener('click', event => {
      const openButton = event.target.closest('[data-assistant-history-open]');
      if (openButton) {
        openAssistantHistory(openButton.dataset.assistantHistoryOpen);
        return;
      }
      const deleteButton = event.target.closest('[data-assistant-history-delete]');
      if (deleteButton) deleteAssistantHistoryItem(deleteButton.dataset.assistantHistoryDelete);
    });
    $('prompt').addEventListener('input', schedulePromptProofread);
    $('applyProofread').addEventListener('click', applyProofread);
    $('historyJump').addEventListener('click', () => {
      const heading = $('historyTitle');
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      heading.focus({ preventScroll: true });
    });
    $('historySearch').addEventListener('input', () => {
      window.clearTimeout(historyTimer);
      historyTimer = window.setTimeout(loadHistory, 250);
    });
    $('historyCategory').addEventListener('change', loadHistory);
    $('historyStart').addEventListener('change', loadHistory);
    $('historyEnd').addEventListener('change', loadHistory);
    $('historyList').addEventListener('change', event => {
      const checkbox = event.target.closest('[data-select-history]');
      if (!checkbox) return;
      const id = checkbox.dataset.selectHistory;
      if (checkbox.checked) {
        if (selectedHistory.size >= 2) {
          checkbox.checked = false;
          showToast('Select no more than two reports.');
          return;
        }
        selectedHistory.add(id);
      } else selectedHistory.delete(id);
      $('compareHistory').disabled = selectedHistory.size !== 2;
    });
    $('historyList').addEventListener('click', event => {
      if (event.target.closest('#loadMoreHistory')) loadHistory(true);
    });
    $('historyList').addEventListener('click', event => {
      const button = event.target.closest('[data-history-action]');
      if (!button) return;
      const { id, historyAction } = button.dataset;
      if (historyAction === 'open') openHistoryReport(id);
      else if (historyAction === 'docx' || historyAction === 'xlsx') downloadReport(id, historyAction);
      else if (historyAction === 'delete') deleteHistoryReport(id);
    });
    $('compareHistory').addEventListener('click', compareHistory);
  }

  async function init() {
    bindEvents();
    $('startDate').readOnly = true;
    $('endDate').readOnly = true;
    setDefaultDates();
    const isAdmin = await refreshAdminStatus();
    if (!isAdmin) {
      $('locked').style.display = 'block';
      return;
    }
    $('centre').style.display = 'block';
    try {
      const [catalog, reportOptions] = await Promise.all([
        API.get(`${BASE}/catalog`),
        API.get(`${BASE}/options`)
      ]);
      groups = catalog.groups;
      reports = groups.flatMap(group => group.reports);
      options = reportOptions;
      selectedReport = 'overall-performance';
      renderCategoryTabs();
      renderReportChoices();
      renderHistoryCategories();
      updateProductOptions();
      await Promise.all([loadHistory(), loadAssistantHistory()]);
    } catch (error) {
      showNotice(explainFailure(error, 'load the Business Intelligence page'));
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
