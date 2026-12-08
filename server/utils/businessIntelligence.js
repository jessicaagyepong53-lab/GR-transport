const REPORT_GROUPS = [
  {
    id: 'financial',
    label: 'Financial Reports',
    reports: [
      ['income-statement', 'Income Statement'], ['profit-loss', 'Profit and Loss Report'],
      ['balance-sheet', 'Balance Sheet'], ['cash-flow', 'Cash Flow Statement'],
      ['revenue-analysis', 'Revenue Analysis'], ['expenditure-analysis', 'Expenditure Analysis'],
      ['profitability-analysis', 'Profitability Analysis'], ['financial-ratios', 'Financial Ratio Analysis'],
      ['working-capital', 'Working Capital Analysis'], ['break-even', 'Break-Even Analysis'],
      ['budget-vs-actual', 'Budget vs Actual Performance'], ['cost-analysis', 'Cost Analysis'],
      ['variance-analysis', 'Variance Analysis'], ['roi-analysis', 'Return on Investment Analysis']
    ]
  },
  {
    id: 'performance',
    label: 'Business Performance Reports',
    reports: [
      ['overall-performance', 'Overall Business Performance'], ['weekly-performance', 'Weekly Performance Report'],
      ['monthly-performance', 'Monthly Performance Report'], ['quarterly-performance', 'Quarterly Performance Report'],
      ['half-year-performance', 'Half-Yearly Performance Report'], ['annual-performance', 'Annual Business Performance Report'],
      ['revenue-growth', 'Revenue Growth Report'], ['profit-growth', 'Profit Growth Report'],
      ['operational-efficiency', 'Operational Efficiency Report'], ['unit-performance', 'Business Unit Performance'],
      ['service-performance', 'Product/Service Performance'], ['kpi-performance', 'KPI Performance Report']
    ]
  },
  {
    id: 'strategic',
    label: 'Strategic Management Reports',
    reports: [
      ['bcg-matrix', 'BCG Growth-Share Matrix'], ['swot-analysis', 'SWOT Analysis'],
      ['pestel-analysis', 'PESTEL Analysis'], ['porters-five-forces', "Porter's Five Forces"],
      ['ansoff-matrix', 'Ansoff Matrix'], ['generic-strategies', "Porter's Generic Competitive Strategies"],
      ['balanced-scorecard', 'Balanced Scorecard'], ['vrio-framework', 'VRIO Framework'],
      ['value-chain', 'Value Chain Analysis'], ['mckinsey-7s', 'McKinsey 7S Framework'],
      ['ge-mckinsey', 'GE-McKinsey Matrix'], ['business-model-canvas', 'Business Model Canvas'],
      ['competitive-advantage', 'Competitive Advantage Analysis'], ['strategic-gap', 'Strategic Gap Analysis'],
      ['benchmarking', 'Benchmarking Report'], ['risk-assessment', 'Risk Assessment Matrix'],
      ['scenario-planning', 'Scenario Planning'], ['stakeholder-analysis', 'Stakeholder Analysis']
    ]
  },
  {
    id: 'management',
    label: 'Management and Operational Reports',
    reports: [
      ['management-accounts', 'Management Accounts'], ['management-review', 'Management Performance Review'],
      ['sales-performance', 'Sales Performance'], ['customer-analysis', 'Customer Analysis'],
      ['supplier-performance', 'Supplier Performance'], ['inventory-performance', 'Inventory Performance'],
      ['asset-utilisation', 'Asset Utilisation'], ['employee-productivity', 'Employee Productivity'],
      ['operational-costs', 'Operational Cost Analysis'], ['business-risk', 'Business Risk Assessment'],
      ['internal-controls', 'Internal Control Assessment']
    ]
  },
  {
    id: 'forecasting',
    label: 'Forecasting and Predictive Reports',
    reports: [
      ['revenue-forecast', 'Revenue Forecast'], ['expenditure-forecast', 'Expenditure Forecast'],
      ['profit-forecast', 'Profit Forecast'], ['cash-flow-forecast', 'Cash Flow Forecast'],
      ['sales-forecast', 'Sales Forecast'], ['growth-projection', 'Growth Projection'],
      ['scenario-analysis', 'Scenario Analysis'], ['three-case-projection', 'Best, Base and Worst-Case Projections']
    ]
  }
].map(group => ({
  ...group,
  reports: group.reports.map(([id, title]) => ({ id, title, category: group.id, categoryLabel: group.label }))
}));

const REPORTS = REPORT_GROUPS.flatMap(group => group.reports);
const REPORT_BY_ID = new Map(REPORTS.map(report => [report.id, report]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function getISOWeekRange(year, week) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { start: isoDate(monday), end: isoDate(sunday) };
}

function overlaps(startA, endA, startB, endB) {
  return startA <= endB && endA >= startB;
}

function inRange(date, start, end) {
  return Boolean(date) && date >= start && date <= end;
}

function monthRange(year, month) {
  const index = MONTHS.findIndex(item => item.toLowerCase() === String(month).slice(0, 3).toLowerCase());
  if (index < 0) return null;
  return {
    start: `${year}-${String(index + 1).padStart(2, '0')}-01`,
    end: isoDate(new Date(Date.UTC(year, index + 1, 0)))
  };
}

function addMonthsClamped(date, months) {
  const source = new Date(`${date}T00:00:00Z`);
  const monthStart = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
  monthStart.setUTCDate(Math.min(source.getUTCDate(), lastDay));
  return isoDate(monthStart);
}

function getPreviousPeriodRange(period, startDate, endDate) {
  if (period === 'weekly') {
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 7);
    end.setUTCDate(end.getUTCDate() - 7);
    return { startDate: isoDate(start), endDate: isoDate(end) };
  }
  const monthShift = { monthly: -1, quarterly: -3, 'half-yearly': -6, annually: -12 }[period];
  if (monthShift !== undefined) {
    return {
      startDate: addMonthsClamped(startDate, monthShift),
      endDate: addMonthsClamped(endDate, monthShift)
    };
  }
  if (period === 'daily') {
    const previous = new Date(`${startDate}T00:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    const date = isoDate(previous);
    return { startDate: date, endDate: date };
  }
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  const length = Math.max(1, Math.floor((end - start) / 86400000) + 1);
  start.setUTCDate(start.getUTCDate() - length);
  end.setUTCDate(end.getUTCDate() - length);
  return { startDate: isoDate(start), endDate: isoDate(end) };
}

function selectFleetRecords(sources, startDate, endDate, product) {
  const weekly = sources.weekly || [];
  const weeklyRows = weekly.map(row => ({ row, range: getISOWeekRange(Number(row.year), Number(row.week)) }));
  const overlappingWeeks = weeklyRows.filter(item => overlaps(item.range.start, item.range.end, startDate, endDate));
  const completeWeeks = overlappingWeeks.filter(item => item.range.start >= startDate && item.range.end <= endDate);

  if (overlappingWeeks.length) {
    let rows = completeWeeks.map(item => item.row);
    if (product && product.startsWith('truck:')) rows = rows.filter(row => row.truckId === product.slice(6));
    if (completeWeeks.length !== overlappingWeeks.length) {
      return {
        rows,
        source: 'weekly',
        note: 'Weekly entries are indivisible. Weeks that cross the selected date boundaries are excluded, so edge-week activity may be understated.'
      };
    }
    return { rows, source: 'weekly', note: '' };
  }

  const monthly = sources.monthly || [];
  const matchingMonths = monthly.map(row => ({ row, range: monthRange(Number(row.year), row.month) }))
    .filter(item => item.range && overlaps(item.range.start, item.range.end, startDate, endDate));
  const completeMonths = matchingMonths.filter(item => item.range.start >= startDate && item.range.end <= endDate);
  if (matchingMonths.length) {
    let rows = completeMonths.map(item => item.row);
    if (product && product.startsWith('truck:')) {
      const truckRows = rows.filter(row => row.truckId === product.slice(6));
      const hasOnlyFleetRollups = !truckRows.length && rows.some(row => row.truckId === '_fleet');
      rows = truckRows;
      if (hasOnlyFleetRollups) {
        return {
          rows,
          source: 'monthly',
          note: 'Only fleet-level monthly totals are available; a selected truck cannot be separated from those totals.'
        };
      }
    } else if (rows.some(row => row.truckId === '_fleet')) {
      rows = rows.filter(row => row.truckId === '_fleet');
    }
    return {
      rows,
      source: 'monthly',
      note: completeMonths.length !== matchingMonths.length
        ? 'Monthly entries are indivisible. Months that cross the selected date boundaries are excluded, so edge-month activity may be understated.'
        : ''
    };
  }

  const yearly = sources.yearly || [];
  const completeYears = yearly.filter(row => {
    const start = `${row.year}-01-01`;
    const end = `${row.year}-12-31`;
    return start >= startDate && end <= endDate;
  });
  if (completeYears.length) {
    let rows = completeYears;
    if (product && product.startsWith('truck:')) rows = rows.filter(row => row.truckId === product.slice(6));
    return { rows, source: 'yearly', note: 'Only annual totals were available for the selected period.' };
  }
  return { rows: [], source: 'none', note: 'No fleet records are available at a matching time granularity for the selected period.' };
}

function fleetTotals(selection, trucks = []) {
  const byTruck = new Map();
  const drivers = new Map(trucks.map(item => [item.truckId, item.driver || '']));
  let gross = 0;
  let expenses = 0;
  for (const row of selection.rows) {
    const rowGross = Number(row.gross) || 0;
    const rowExpenses = row.exp !== undefined
      ? Number(row.exp) || 0
      : (Number(row.maint) || 0) + (Number(row.other) || 0);
    gross += rowGross;
    expenses += rowExpenses;
    const id = row.truckId || '_fleet';
    const item = byTruck.get(id) || {
      id, driver: drivers.get(id) || '', gross: 0, expenses: 0, net: 0, daysWorked: 0, daysReported: 0
    };
    item.gross += rowGross;
    item.expenses += rowExpenses;
    item.net += rowGross - rowExpenses;
    if (row.daysWorked !== undefined && row.daysWorked !== null && Number.isFinite(Number(row.daysWorked))) {
      item.daysWorked += Number(row.daysWorked);
      item.daysReported++;
    }
    byTruck.set(id, item);
  }
  const truckRows = [...byTruck.values()];
  return {
    gross,
    expenses,
    net: gross - expenses,
    recordCount: selection.rows.length,
    unitCount: [...byTruck.keys()].filter(id => id !== '_fleet').length,
    daysWorked: truckRows.reduce((sum, item) => sum + item.daysWorked, 0),
    byTruck: truckRows.sort((a, b) => b.net - a.net)
  };
}

function reportTrucks(sources) {
  const currentDrivers = new Map((sources.driverRecords || [])
    .filter(record => record.isCurrent !== false && record.truckId && record.name)
    .map(record => [record.truckId, record.name]));
  return (sources.trucks || []).map(truck => ({
    ...truck,
    driver: currentDrivers.get(truck.truckId) || truck.driver || ''
  }));
}

function filterContractByCategory(contract, product) {
  if (!product || product === 'all' || !product.startsWith('category:')) return true;
  return (contract.items || []).some(item => item.category === product.slice(9));
}

function categoryShare(contract, category) {
  const items = contract.items || [];
  const total = items.reduce((sum, item) => sum + (Number(item.quantity) > 0 ? Number(item.quantity) : 1), 0) || 1;
  const quantity = items.filter(item => item.category === category)
    .reduce((sum, item) => sum + (Number(item.quantity) > 0 ? Number(item.quantity) : 1), 0);
  return quantity / total;
}

function equipmentTotals(sources, startDate, endDate, product) {
  const contracts = sources.contracts || [];
  const matchingContracts = contracts.filter(contract =>
    filterContractByCategory(contract, product) &&
    ((contract.startDate && contract.startDate <= endDate && contract.endDate >= startDate) ||
      (contract.payments || []).some(payment => inRange(payment.date, startDate, endDate)))
  );
  const categories = product && product.startsWith('category:')
    ? [product.slice(9)]
    : [...new Set(matchingContracts.flatMap(contract => (contract.items || []).map(item => item.category)).filter(Boolean))];
  const cashReceived = matchingContracts.reduce((sum, contract) => sum + (contract.payments || []).reduce((paymentSum, payment) => {
    if (!inRange(payment.date, startDate, endDate)) return paymentSum;
    const allocation = categories.length
      ? categories.reduce((categorySum, category) => categorySum + categoryShare(contract, category), 0)
      : 1;
    return paymentSum + (Number(payment.amount) || 0) * allocation;
  }, 0), 0);
  const contractStarts = matchingContracts.filter(contract => inRange(contract.startDate, startDate, endDate));
  const bookedValue = contractStarts.reduce((sum, contract) => {
    const allocation = categories.length
      ? categories.reduce((categorySum, category) => categorySum + categoryShare(contract, category), 0)
      : 1;
    return sum + (Number(contract.totalValue) || 0) * allocation;
  }, 0);
  const customerNames = new Set(matchingContracts
    .filter(contract => inRange(contract.startDate, startDate, endDate) ||
      (contract.payments || []).some(payment => inRange(payment.date, startDate, endDate)))
    .map(contract => String(contract.clientName || '').trim().toLowerCase())
    .filter(Boolean));
  const paymentsCount = matchingContracts.reduce((sum, contract) =>
    sum + (contract.payments || []).filter(payment => inRange(payment.date, startDate, endDate)).length, 0);

  const equipment = (sources.equipment || []).filter(item =>
    !product || product === 'all' ||
    (product.startsWith('category:') && item.category === product.slice(9))
  );
  const maintenance = equipment.flatMap(item => (item.maintenanceLog || [])
    .filter(entry => inRange(entry.date, startDate, endDate))
    .map(entry => ({ ...entry, category: item.category })));
  const periodStart = Date.parse(`${startDate}T00:00:00Z`);
  const periodEnd = Date.parse(`${endDate}T00:00:00Z`);
  const trackedDays = Math.max(1, Math.floor((periodEnd - periodStart) / 86400000) + 1);
  const hireRanges = new Map();
  for (const contract of matchingContracts) {
    if (!contract.startDate || !contract.endDate || contract.endDate < startDate || contract.startDate > endDate) continue;
    for (const item of contract.items || []) {
      if (!item.equipmentId || !equipment.some(unit => unit.equipmentId === item.equipmentId)) continue;
      const start = contract.startDate < startDate ? startDate : contract.startDate;
      let end = contract.endDate > endDate ? endDate : contract.endDate;
      if (contract.returnedDate && contract.returnedDate < end) end = contract.returnedDate;
      if (end < start) continue;
      const ranges = hireRanges.get(item.equipmentId) || [];
      ranges.push([Date.parse(`${start}T00:00:00Z`), Date.parse(`${end}T00:00:00Z`)]);
      hireRanges.set(item.equipmentId, ranges);
    }
  }
  let onHireDays = 0;
  for (const ranges of hireRanges.values()) {
    ranges.sort((a, b) => a[0] - b[0]);
    let [start, end] = ranges[0];
    let days = 0;
    for (const range of ranges.slice(1)) {
      if (range[0] <= end + 86400000) end = Math.max(end, range[1]);
      else {
        days += Math.floor((end - start) / 86400000) + 1;
        [start, end] = range;
      }
    }
    days += Math.floor((end - start) / 86400000) + 1;
    onHireDays += Math.min(days, trackedDays);
  }
  const customerTotals = new Map();
  for (const contract of matchingContracts) {
    const customer = String(contract.clientName || '').trim();
    if (!customer) continue;
    const row = customerTotals.get(customer) || { customer, payments: 0, contracts: 0 };
    if (inRange(contract.startDate, startDate, endDate)) row.contracts++;
    const allocation = product.startsWith('category:') ? categoryShare(contract, product.slice(9)) : 1;
    row.payments += (contract.payments || []).filter(payment => inRange(payment.date, startDate, endDate))
      .reduce((sum, payment) => sum + (Number(payment.amount) || 0) * allocation, 0);
    customerTotals.set(customer, row);
  }
  const customerRows = [...customerTotals.values()].sort((a, b) => b.payments - a.payments);
  const customerReceipts = customerRows.reduce((sum, item) => sum + item.payments, 0);

  return {
    cashReceived,
    bookedValue,
    contracts: contractStarts.length,
    activeContracts: matchingContracts.filter(contract => !contract.returned).length,
    customerCount: customerNames.size,
    topCustomerSharePercent: customerReceipts ? customerRows[0].payments / customerReceipts * 100 : null,
    paymentsCount,
    maintenanceCost: maintenance.reduce((sum, item) => sum + (Number(item.cost) || 0), 0),
    equipmentCount: equipment.length,
    onHireDays,
    trackedDays,
    utilizationPercent: equipment.length ? onHireDays / (equipment.length * trackedDays) * 100 : null,
    idleEquipment: Math.max(0, equipment.length - hireRanges.size),
    customerRows,
    maintenance,
    equipment,
    matchingContracts
  };
}

function paymentsAndTaxes(sources, startDate, endDate) {
  const salaryPayments = (sources.salaries || []).filter(payment => inRange(payment.datePaid, startDate, endDate));
  const salaryByYear = new Set((sources.salaries || []).map(payment => Number(payment.year)));
  let salary = salaryPayments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const warnings = [];
  const firstYear = Number(startDate.slice(0, 4));
  const lastYear = Number(endDate.slice(0, 4));
  for (let year = firstYear; year <= lastYear; year++) {
    if (startDate <= `${year}-01-01` && endDate >= `${year}-12-31` && !salaryByYear.has(year)) {
      const fallback = (sources.expenses || []).find(item => Number(item.year) === year);
      if (fallback) {
        salary += Number(fallback.supervisorSalary) || 0;
        warnings.push(`Only an annual supervisor salary total is available for ${year}; individual payment dates are not recorded in this source.`);
      }
    } else if (startDate.slice(0, 4) === String(year) && endDate.slice(0, 4) === String(year) &&
      !(startDate <= `${year}-01-01` && endDate >= `${year}-12-31`) && salaryByYear.has(year)) {
      warnings.push(`Supervisor salary records are date-based; payments not dated within ${startDate} to ${endDate} are excluded.`);
    }
  }
  const taxes = (sources.taxes || []).filter(tax => {
    const quarterEndMonth = Number(tax.quarter) * 3;
    const quarterEnd = isoDate(new Date(Date.UTC(Number(tax.year), quarterEndMonth, 0)));
    return inRange(quarterEnd, startDate, endDate);
  });
  return {
    salary,
    taxes: taxes.reduce((sum, tax) => sum + (Number(tax.amount) || 0), 0),
    salaryPayments,
    taxCount: taxes.length,
    warnings
  };
}

function toMonthKey(date) {
  return date.slice(0, 7);
}

function buildMonthlySeries(selection, range, equipment, businessUnit, product = 'all') {
  const values = new Map();
  if (businessUnit !== 'equipment') {
    for (const row of selection.rows) {
      let key;
      if (selection.source === 'weekly') key = toMonthKey(getISOWeekRange(Number(row.year), Number(row.week)).start);
      else if (selection.source === 'monthly') key = `${row.year}-${String(MONTHS.indexOf(row.month) + 1).padStart(2, '0')}`;
      else if (selection.source === 'yearly') key = `${row.year}`;
      else continue;
      const item = values.get(key) || { period: key, revenue: 0, expenses: 0 };
      item.revenue += Number(row.gross) || 0;
      item.expenses += row.exp !== undefined ? Number(row.exp) || 0 : (Number(row.maint) || 0) + (Number(row.other) || 0);
      values.set(key, item);
    }
  }
  if (businessUnit !== 'fleet') {
    for (const contract of equipment.matchingContracts) {
      for (const payment of contract.payments || []) {
        if (!inRange(payment.date, range.startDate, range.endDate)) continue;
        const key = toMonthKey(payment.date);
        const item = values.get(key) || { period: key, revenue: 0, expenses: 0 };
        const allocation = product.startsWith('category:')
          ? categoryShare(contract, product.slice(9))
          : 1;
        item.revenue += (Number(payment.amount) || 0) * allocation;
        values.set(key, item);
      }
    }
    for (const item of equipment.maintenance) {
      const key = toMonthKey(item.date);
      const month = values.get(key) || { period: key, revenue: 0, expenses: 0 };
      month.expenses += Number(item.cost) || 0;
      values.set(key, month);
    }
  }
  return [...values.values()].sort((a, b) => a.period.localeCompare(b.period))
    .map(item => ({ ...item, profit: item.revenue - item.expenses }));
}

function metric(key, label, value, format = 'currency', note = '') {
  return { key, label, value, format, note };
}

function ratio(numerator, denominator) {
  return denominator ? numerator / denominator * 100 : null;
}

function getComparisonNarrative(current, comparison) {
  if (!comparison) return null;
  const delta = current.revenue - comparison.revenue;
  const pct = comparison.revenue ? delta / comparison.revenue * 100 : null;
  return {
    current: current.revenue,
    previous: comparison.revenue,
    delta,
    percent: pct,
    text: pct === null
      ? 'A percentage comparison is unavailable because the comparison-period revenue is zero.'
      : `Recorded revenue ${delta >= 0 ? 'increased' : 'decreased'} by ${Math.abs(pct).toFixed(1)}% from the comparison period.`
  };
}

function forecastFromSeries(series) {
  const values = series.filter(item => /^\d{4}-\d{2}$/.test(item.period)).slice(-12).map(item => item.revenue);
  if (values.length < 3) return { available: false, note: 'At least three monthly observations are needed for a trend projection.' };
  const xMean = (values.length - 1) / 2;
  const yMean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const numerator = values.reduce((sum, value, index) => sum + (index - xMean) * (value - yMean), 0);
  const denominator = values.reduce((sum, _, index) => sum + (index - xMean) ** 2, 0);
  const slope = denominator ? numerator / denominator : 0;
  const fitted = values.map((_, index) => yMean + slope * (index - xMean));
  const residualStd = Math.sqrt(values.reduce((sum, value, index) => sum + (value - fitted[index]) ** 2, 0) / values.length);
  const next = yMean + slope * (values.length - xMean);
  return {
    available: true,
    method: 'Linear trend of up to 12 observed monthly revenue totals; low/high range is one residual standard deviation.',
    monthsObserved: values.length,
    monthlyBase: Math.max(0, next),
    monthlyLow: Math.max(0, next - residualStd),
    monthlyHigh: Math.max(0, next + residualStd),
    monthlyTrend: slope
  };
}

function makeFramework(reportId, totals, equipment, comparison, series, businessUnit = 'all') {
  if (businessUnit === 'equipment') {
    totals = { gross: 0, expenses: 0, net: 0, recordCount: 0, unitCount: 0, byTruck: [] };
  }
  if (businessUnit === 'fleet') {
    equipment = {
      activeContracts: 0,
      matchingContracts: [],
      customerCount: 0,
      cashReceived: 0,
      equipmentCount: 0
    };
  }
  const positiveUnits = totals.byTruck.filter(item => item.net > 0).map(item => item.id);
  const lossUnits = totals.byTruck.filter(item => item.net < 0).map(item => item.id);
  const highCost = totals.gross > 0 && totals.expenses >= totals.gross;
  const unavailable = 'Not assessable from current records: this framework requires external market, competitor, supplier, workforce, or customer data not stored in the system.';

  if (reportId === 'bcg-matrix') {
    return {
      name: 'Boston Consulting Group Growth-Share Matrix',
      explanation: 'The BCG matrix requires relative market share and market growth rate. Internal revenue share is shown as context but is not a substitute for market share.',
      quadrants: {
        stars: [], cashCows: [], questionMarks: [], dogs: [],
        unclassified: totals.byTruck.map(item => ({
          unit: item.id,
          internalRevenueShare: totals.gross ? item.gross / totals.gross * 100 : null,
          operatingNet: item.net
        }))
      },
      note: unavailable,
      recommendations: ['Capture competitor market shares and market growth by service line before assigning any BCG quadrant.']
    };
  }
  if (reportId === 'swot-analysis') {
    return {
      name: 'SWOT Analysis',
      strengths: positiveUnits.length ? [`Positive operating net recorded for: ${positiveUnits.join(', ')}.`] : ['No positive-net fleet unit is demonstrated in the selected records.'],
      weaknesses: lossUnits.length ? [`Negative operating net recorded for: ${lossUnits.join(', ')}.`] : [],
      opportunities: highCost ? ['Prioritise a truck-level review of operating costs because recorded expenses meet or exceed fleet gross income.'] : [],
      threats: ['External competition, regulation, and market conditions are not recorded; no external threat is inferred.'],
      note: comparison?.text || '',
      recommendations: ['Validate this internal SWOT with management, customer, supplier, and market evidence before committing to a strategy.']
    };
  }
  if (reportId === 'balanced-scorecard') {
    return {
      name: 'Balanced Scorecard',
      financial: [`Recorded revenue: ${totals.gross.toFixed(2)}; operating net before separate salary: ${totals.net.toFixed(2)}.`],
      internalProcess: [`Fleet data contains ${totals.recordCount} period records across ${totals.unitCount} truck(s).`, `Equipment data contains ${equipment.activeContracts} active/unfinished contract(s) overlapping the period.`],
      customer: [unavailable],
      learningAndGrowth: [unavailable],
      recommendations: ['Add customer satisfaction, service quality, safety, and staff development measures to complete the non-financial scorecard perspectives.']
    };
  }
  if (reportId === 'risk-assessment' || reportId === 'business-risk') {
    const risks = [];
    if (lossUnits.length) risks.push({ risk: 'Loss-making fleet units', evidence: lossUnits.join(', '), likelihood: 'Observed', impact: 'High', response: 'Review unit-level income and operating costs before reallocating or investing.' });
    if (totals.gross > 0 && totals.expenses / totals.gross >= 0.75) risks.push({ risk: 'High operating cost share', evidence: `${(totals.expenses / totals.gross * 100).toFixed(1)}% of recorded fleet gross`, likelihood: 'Observed', impact: 'High', response: 'Inspect the largest expense contributors using the weekly entries.' });
    risks.push({ risk: 'External market / supplier exposure', evidence: 'No supplier or market risk records available.', likelihood: 'Unknown', impact: 'Unrated', response: 'Collect supplier and market indicators before assigning a rating.' });
    return {
      name: 'Risk Assessment Matrix',
      risks,
      recommendations: ['Assign accountable owners and review dates to the observed unit-cost risks; do not score unobserved external risks without evidence.']
    };
  }
  if (reportId === 'scenario-planning' || reportId === 'scenario-analysis' || reportId === 'three-case-projection') {
    const forecast = forecastFromSeries(series);
    return {
      name: 'Scenario Planning',
      scenarios: forecast.available ? [
        { name: 'Worst-case proxy', value: forecast.monthlyLow, basis: 'Trend estimate minus one residual standard deviation.' },
        { name: 'Base-case proxy', value: forecast.monthlyBase, basis: 'Linear trend estimate.' },
        { name: 'Best-case proxy', value: forecast.monthlyHigh, basis: 'Trend estimate plus one residual standard deviation.' }
      ] : [],
      assumptions: [forecast.note || forecast.method, 'These are statistical estimates, not guaranteed outcomes.'],
      recommendations: ['Validate the trend with management plans, capacity constraints, and market information before using it as a budget or commitment.']
    };
  }
  const unavailableFor = item => `${item}: required data is not recorded; no external facts are inferred.`;
  const strategicFrameworks = {
    'pestel-analysis': {
      name: 'PESTEL Analysis',
      dimensions: ['Political', 'Economic', 'Social', 'Technological', 'Environmental', 'Legal'].map(item => ({ factor: item, finding: unavailableFor(`${item} conditions`) })),
      recommendations: ['Gather location-specific policy, market, customer, technology, environmental, and legal evidence before using a PESTEL assessment.']
    },
    'porters-five-forces': {
      name: "Porter's Five Forces",
      forces: [
        ['Competitive rivalry', 'Competitor count, prices, and market shares are not stored.'],
        ['Threat of new entrants', 'Entry barriers and new competitor activity are not stored.'],
        ['Threat of substitutes', 'Customer alternatives and switching behaviour are not stored.'],
        ['Buyer power', equipment.customerCount ? `${equipment.customerCount} contract customers are present in this period, but customer concentration alone does not establish bargaining power.` : 'Customer and contract evidence is unavailable for this period.'],
        ['Supplier power', 'Supplier identities, pricing, and purchase concentration are not stored.']
      ].map(([force, finding]) => ({ force, finding })),
      recommendations: ['Collect competitor, customer, and supplier evidence before rating any force or choosing a response.']
    },
    'ansoff-matrix': {
      name: 'Ansoff Matrix',
      options: [
        ['Market penetration', 'Current revenue and cash-receipt trends can inform internal performance; market size and customer acquisition data are unavailable.'],
        ['Market development', unavailableFor('new geographic market and branch data')],
        ['Product development', unavailableFor('new service demand, product pipeline, and customer research')],
        ['Diversification', unavailableFor('external market size, capability, and investment case')]
      ].map(([strategy, finding]) => ({ strategy, finding })),
      recommendations: ['Test demand and operating capacity before approving a market or service expansion.']
    },
    'generic-strategies': {
      name: "Porter's Generic Competitive Strategies",
      strategies: [
        { strategy: 'Cost leadership', finding: totals.gross ? `Recorded fleet operating cost share is ${ratio(totals.expenses, totals.gross).toFixed(1)}%; competitor prices and service quality are unavailable.` : 'Insufficient fleet revenue data to assess internal cost position.' },
        { strategy: 'Differentiation', finding: unavailableFor('customer preferences, service quality, and competitor offers') },
        { strategy: 'Focus', finding: 'The system can segment internal results by truck or recorded equipment category, but target-segment attractiveness is not recorded.' }
      ],
      recommendations: ['Use internal cost and unit-performance data to frame questions, then validate any competitive position with customer and market evidence.']
    },
    'vrio-framework': {
      name: 'VRIO Framework',
      resources: [
        { resource: 'Fleet and hire equipment', value: 'Purchase costs, status, and operating records are partially stored.', rarity: unavailableFor('competitor resource comparison'), imitability: unavailableFor('competitor capability evidence'), organisation: unavailableFor('people, processes, and governance evidence') }
      ],
      recommendations: ['Complete resource, capability, and competitor assessments before claiming a sustained competitive advantage.']
    },
    'value-chain': {
      name: 'Value Chain Analysis',
      activities: [
        { activity: 'Inbound sourcing', evidence: unavailableFor('supplier and procurement records') },
        { activity: 'Operations', evidence: `${totals.recordCount} fleet period records and ${equipment.matchingContracts.length} Equipment Hire contracts were available.` },
        { activity: 'Outbound delivery / service', evidence: unavailableFor('delivery timing, service quality, and route records') },
        { activity: 'Marketing and sales', evidence: `${equipment.customerCount} Equipment Hire customers and dated payment records are available where recorded.` },
        { activity: 'Service and support', evidence: unavailableFor('customer service and satisfaction records') }
      ],
      recommendations: ['Capture service-level and procurement costs by activity to identify where value is created or lost.']
    },
    'mckinsey-7s': {
      name: 'McKinsey 7S Framework',
      dimensions: ['Strategy', 'Structure', 'Systems', 'Shared values', 'Skills', 'Style', 'Staff'].map(item => ({
        element: item,
        finding: item === 'Systems'
          ? 'The system records weekly fleet operations, costs, equipment, and hire contracts.'
          : unavailableFor(`${item} organisational evidence`)
      })),
      recommendations: ['Review the seven elements with management and staff; transaction data alone cannot determine organisational alignment.']
    },
    'ge-mckinsey': {
      name: 'GE-McKinsey Matrix',
      businessStrength: totals.byTruck.map(item => ({ unit: item.id, internalOperatingNet: item.net })),
      industryAttractiveness: unavailableFor('market growth, competitor intensity, and industry profitability'),
      matrixPosition: 'Not assigned: industry attractiveness and weighted strategic criteria are unavailable.',
      recommendations: ['Define weighted attractiveness and competitive-strength criteria, then gather comparable evidence for each business unit.']
    },
    'business-model-canvas': {
      name: 'Business Model Canvas',
      blocks: [
        ['Customer segments', equipment.customerCount ? `${equipment.customerCount} recorded Equipment Hire customers.` : 'No customers are recorded for this period.'],
        ['Value propositions', 'Transport and equipment-hire activities are visible; customer value research is not recorded.'],
        ['Channels', unavailableFor('sales and service channels')],
        ['Customer relationships', unavailableFor('customer engagement and retention evidence')],
        ['Revenue streams', `${totals.gross.toFixed(2)} fleet gross plus ${equipment.cashReceived.toFixed(2)} Equipment Hire cash receipts for the selected scope.`],
        ['Key resources', `${totals.unitCount} trucks and ${equipment.equipmentCount} equipment units are represented in current asset records.`],
        ['Key activities', 'Weekly fleet income/expense records and hire contract activity are available.'],
        ['Key partnerships', unavailableFor('partner and supplier records')],
        ['Cost structure', `${totals.expenses.toFixed(2)} recorded fleet expenses; Equipment Hire maintenance and full service costs may be incomplete.`]
      ].map(([block, evidence]) => ({ block, evidence })),
      recommendations: ['Validate customer value, channels, relationships, and partner assumptions with business owners before treating this as a complete canvas.']
    },
    'competitive-advantage': {
      name: 'Competitive Advantage Analysis',
      internalEvidence: totals.byTruck.slice(0, 5).map(item => ({ unit: item.id, operatingNet: item.net, revenue: item.gross })),
      externalComparison: unavailableFor('competitor performance, prices, and customer preference'),
      recommendations: ['Treat internal unit performance as an operational strength signal only; it is not proof of market advantage.']
    },
    'strategic-gap': {
      name: 'Strategic Gap Analysis',
      recordedBaseline: { revenue: totals.gross, expenses: totals.expenses, operatingNet: totals.net },
      comparison: comparison ? comparison.metrics : 'No comparison period was selected.',
      targetGap: unavailableFor('approved strategic goals, budgets, and target KPIs'),
      recommendations: ['Set approved targets and milestones so the measured baseline can be compared with the intended strategic position.']
    },
    benchmarking: {
      name: 'Benchmarking Report',
      internalComparisons: totals.byTruck.map(item => ({ unit: item.id, operatingNet: item.net, revenue: item.gross })),
      externalBenchmark: unavailableFor('industry or competitor benchmark data'),
      recommendations: ['Use internal comparisons to select review candidates; collect like-for-like external benchmarks before drawing market conclusions.']
    },
    'stakeholder-analysis': {
      name: 'Stakeholder Analysis',
      recordedStakeholders: [
        { group: 'Equipment Hire customers', evidence: `${equipment.customerCount} customer(s) recorded in the period; interests and influence are not stored.` },
        { group: 'Drivers', evidence: 'Driver names may be assigned to trucks, but individual stakeholder needs and influence are not recorded.' },
        { group: 'Suppliers, employees, regulators, lenders, owners', evidence: unavailableFor('stakeholder register, interests, and influence ratings') }
      ],
      recommendations: ['Create a stakeholder register with evidence-based interests, influence, and engagement owners.']
    }
  };
  if (strategicFrameworks[reportId]) return strategicFrameworks[reportId];
  return { name: REPORT_BY_ID.get(reportId)?.title || 'Strategic Analysis', findings: [], note: unavailable };
}

function buildReport({ reportId, parameters, sources, comparisonSources }) {
  const definition = REPORT_BY_ID.get(reportId);
  if (!definition) throw new Error('Unsupported report type');
  const startDate = parameters.startDate;
  const endDate = parameters.endDate;
  const comparisonRange = parameters.comparisonStartDate && parameters.comparisonEndDate
    ? { startDate: parameters.comparisonStartDate, endDate: parameters.comparisonEndDate }
    : null;
  const selectedProduct = parameters.product || 'all';
  const requestedUnit = parameters.businessUnit || 'fleet';
  const businessUnit = requestedUnit === 'all' && selectedProduct.startsWith('truck:')
    ? 'fleet'
    : requestedUnit === 'all' && selectedProduct.startsWith('category:')
      ? 'equipment'
      : requestedUnit;

  const fleetSelection = selectFleetRecords(sources, startDate, endDate, selectedProduct);
  const fleet = fleetTotals(fleetSelection, reportTrucks(sources));
  const equipment = equipmentTotals(sources, startDate, endDate, selectedProduct);
  const costs = paymentsAndTaxes(sources, startDate, endDate);
  const truckScoped = selectedProduct.startsWith('truck:');
  const allocatedSalary = truckScoped ? 0 : costs.salary;
  const currentRevenue = (businessUnit !== 'equipment' ? fleet.gross : 0) +
    (businessUnit !== 'fleet' ? equipment.cashReceived : 0);
  const operatingExpenses = (businessUnit !== 'equipment' ? fleet.expenses + allocatedSalary : 0) +
    (businessUnit !== 'fleet' ? equipment.maintenanceCost : 0);
  const operatingProfit = currentRevenue - operatingExpenses;
  const current = {
    revenue: currentRevenue,
    expenses: operatingExpenses,
    profit: operatingProfit,
    grossMargin: ratio(operatingProfit, currentRevenue)
  };
  let comparison = null;
  if (comparisonRange && comparisonSources) {
    const cmpFleet = fleetTotals(
      selectFleetRecords(comparisonSources, comparisonRange.startDate, comparisonRange.endDate, selectedProduct),
      reportTrucks(comparisonSources)
    );
    const cmpEquipment = equipmentTotals(comparisonSources, comparisonRange.startDate, comparisonRange.endDate, selectedProduct);
    const cmpCosts = paymentsAndTaxes(comparisonSources, comparisonRange.startDate, comparisonRange.endDate);
    const revenue = (businessUnit !== 'equipment' ? cmpFleet.gross : 0) +
      (businessUnit !== 'fleet' ? cmpEquipment.cashReceived : 0);
    const expenses = (businessUnit !== 'equipment' ? cmpFleet.expenses + (truckScoped ? 0 : cmpCosts.salary) : 0) +
      (businessUnit !== 'fleet' ? cmpEquipment.maintenanceCost : 0);
    comparison = {
      revenue, expenses, profit: revenue - expenses,
      text: getComparisonNarrative(current, { revenue }).text,
      metrics: [
        { key: 'revenue', label: 'Revenue / receipts', current: currentRevenue, previous: revenue, delta: currentRevenue - revenue, format: 'currency' },
        { key: 'expenses', label: 'Operating costs', current: operatingExpenses, previous: expenses, delta: operatingExpenses - expenses, format: 'currency' },
        { key: 'profit', label: 'Operating contribution', current: operatingProfit, previous: revenue - expenses, delta: operatingProfit - (revenue - expenses), format: 'currency' }
      ],
      series: buildMonthlySeries(
        selectFleetRecords(comparisonSources, comparisonRange.startDate, comparisonRange.endDate, selectedProduct),
        comparisonRange,
        cmpEquipment,
        businessUnit,
        selectedProduct
      )
    };
  }

  const historyStart = new Date(`${startDate}T00:00:00Z`);
  historyStart.setUTCDate(1);
  historyStart.setUTCMonth(historyStart.getUTCMonth() - 11);
  const historyStartDate = isoDate(historyStart);
  const historySelection = selectFleetRecords(sources, historyStartDate, endDate, selectedProduct);
  const historyEquipment = equipmentTotals(sources, historyStartDate, endDate, selectedProduct);
  const trendSeries = buildMonthlySeries(
    historySelection,
    { startDate: historyStartDate, endDate },
    historyEquipment,
    businessUnit,
    selectedProduct
  );
  const records = [];
  if (businessUnit !== 'equipment') {
    fleet.byTruck.forEach(item => records.push({
      unit: item.id, revenue: item.gross, expenses: item.expenses, operatingNet: item.net,
      marginPercent: item.gross ? item.net / item.gross * 100 : null,
      driver: item.driver,
      daysWorked: item.daysWorked,
      revenuePerDay: item.daysWorked ? item.gross / item.daysWorked : null
    }));
  }
  if (businessUnit !== 'fleet') {
    const byCategory = new Map();
    for (const contract of equipment.matchingContracts) {
      const categories = selectedProduct.startsWith('category:')
        ? [selectedProduct.slice(9)]
        : [...new Set((contract.items || []).map(item => item.category).filter(Boolean))];
      categories.forEach(category => {
        const row = byCategory.get(category) || { unit: category, revenue: 0, expenses: 0, operatingNet: 0 };
        for (const payment of contract.payments || []) {
          if (inRange(payment.date, startDate, endDate)) row.revenue += (Number(payment.amount) || 0) * categoryShare(contract, category);
        }
        byCategory.set(category, row);
      });
    }
    records.push(...byCategory.values());
  }
  records.sort((a, b) => b.revenue - a.revenue || String(a.unit).localeCompare(String(b.unit)));

  const metrics = [
    metric('revenue',
      businessUnit === 'fleet' ? 'Recorded fleet gross income' : businessUnit === 'equipment' ? 'Recorded Equipment Hire cash receipts' : 'Recorded revenue / cash receipts',
      currentRevenue,
      'currency',
      businessUnit === 'fleet'
        ? 'Recorded gross income across the selected truck scope.'
        : businessUnit === 'equipment'
          ? 'Dated Equipment Hire payments received; contract bookings are not treated as cash.'
          : 'Fleet gross plus Equipment Hire payments received; contract bookings are not treated as cash.'),
    metric('expenses',
      businessUnit === 'fleet' ? 'Recorded fleet operating costs' : businessUnit === 'equipment' ? 'Recorded equipment maintenance costs' : 'Recorded operating costs',
      operatingExpenses,
      'currency',
      businessUnit === 'fleet'
        ? 'Fleet operating expenses and dated supervisor salary payments.'
        : businessUnit === 'equipment'
          ? 'Dated Equipment Hire maintenance costs; full cost of service is not recorded.'
          : 'Fleet operating expenses, dated supervisor salary payments, and dated equipment maintenance.'),
    metric('profit', 'Operating contribution', operatingProfit, 'currency', 'Revenue less the recorded operating costs above; not a statutory net-profit figure.'),
    metric('margin', 'Operating contribution margin', current.grossMargin, 'percent'),
    metric('fleetGross', 'Fleet gross income', businessUnit === 'equipment' ? 0 : fleet.gross, 'currency'),
    metric('equipmentCash', 'Equipment-hire cash received', businessUnit === 'fleet' ? 0 : equipment.cashReceived, 'currency'),
    metric('bookedValue', 'New contract value', businessUnit === 'fleet' ? 0 : equipment.bookedValue, 'currency', 'Value of contracts starting in the period; not recognized income.'),
    metric('fleetRecords', 'Fleet records used', businessUnit === 'equipment' ? 0 : fleet.recordCount, 'count'),
    metric('truckCount', 'Truck units represented', businessUnit === 'equipment' ? 0 : fleet.unitCount, 'count'),
    metric('contracts', 'Contracts started', businessUnit === 'fleet' ? 0 : equipment.contracts, 'count'),
    metric('customers', 'Distinct contract customers', businessUnit === 'fleet' ? 0 : equipment.customerCount, 'count'),
    metric('customerConcentration', 'Top customer share of receipts', businessUnit === 'fleet' ? 0 : equipment.topCustomerSharePercent, 'percent', 'Calculated from dated Equipment Hire payments in the selected scope.'),
    metric('assetUtilization', 'Equipment hire utilization', businessUnit === 'fleet' ? 0 : equipment.utilizationPercent, 'percent', 'Planned contract days for identified equipment units divided by current equipment count and period days; availability history is not stored.'),
    metric('assetsOnHire', 'Equipment days on hire', businessUnit === 'fleet' ? 0 : equipment.onHireDays, 'count'),
    metric('daysWorked', 'Fleet driver-days recorded', businessUnit === 'equipment' ? 0 : fleet.daysWorked, 'count', 'Only weekly entries with a recorded days-worked value are counted.'),
    metric('salary', truckScoped ? 'Fleet-wide supervisor salary (not allocated)' : 'Supervisor salary paid', businessUnit === 'equipment' ? 0 : costs.salary, 'currency',
      truckScoped ? 'Shown as fleet-level context and excluded from this truck’s operating contribution because the records are not allocated by truck.' : 'Included as a recorded fleet operating cost when the report covers the fleet.'),
    metric('tax', 'Quarterly income tax recorded', businessUnit === 'equipment' ? 0 : costs.taxes, 'currency', 'Reported separately; not added again to fleet operating costs.')
  ];

  const findings = [];
  if (currentRevenue === 0) findings.push(businessUnit === 'fleet'
    ? 'No fleet gross income was recorded for the selected truck scope and period.'
    : businessUnit === 'equipment'
      ? 'No dated Equipment Hire cash receipts were recorded for the selected scope and period.'
      : 'No revenue or dated equipment-hire cash receipts were recorded for the selected scope and period.');
  else findings.push(businessUnit === 'fleet'
    ? `Recorded fleet gross income totals ${currentRevenue.toFixed(2)} for the selected truck scope.`
    : businessUnit === 'equipment'
      ? `Recorded Equipment Hire cash receipts total ${currentRevenue.toFixed(2)} for the selected scope.`
      : `Recorded revenue / cash receipts total ${currentRevenue.toFixed(2)} for the combined scope.`);
  if (businessUnit !== 'equipment' && fleet.gross > 0 && fleet.expenses >= fleet.gross) {
    findings.push('Fleet operating expenses meet or exceed fleet gross income in the selected period.');
  }
  if (businessUnit !== 'equipment' && fleet.byTruck.length) {
    findings.push(`Highest recorded fleet operating net: ${fleet.byTruck[0].id} (${fleet.byTruck[0].net.toFixed(2)}).`);
    const lowest = fleet.byTruck[fleet.byTruck.length - 1];
    if (lowest.net < 0) findings.push(`Lowest recorded fleet operating net: ${lowest.id} (${lowest.net.toFixed(2)}).`);
  }
  if (comparison) {
    findings.push(comparison.text);
    const profitChange = comparison.metrics.find(item => item.key === 'profit');
    if (profitChange?.previous !== 0 && profitChange?.delta < 0) {
      findings.push(`Operating contribution decreased by ${Math.abs(profitChange.delta).toFixed(2)} versus the comparison period.`);
    }
  }
  if (trendSeries.length >= 4) {
    const recent = trendSeries[trendSeries.length - 1].revenue;
    const baseline = trendSeries.slice(-4, -1).reduce((sum, item) => sum + item.revenue, 0) / 3;
    if (baseline > 0 && Math.abs(recent - baseline) / baseline >= 0.5) {
      findings.push(`The latest monthly revenue / receipts (${recent.toFixed(2)}) differs from the preceding three-month average (${baseline.toFixed(2)}) by at least 50%; this is a review flag, not a statistical fraud or causation finding.`);
    }
  }

  const recommendations = [];
  if (businessUnit !== 'equipment' && fleet.byTruck.some(item => item.net < 0)) {
    recommendations.push('Review weekly revenue and maintenance/other costs for the negative-net trucks before making fleet investment or allocation decisions.');
  }
  if (businessUnit !== 'equipment' && fleet.gross > 0 && fleet.expenses >= fleet.gross) {
    recommendations.push('Prioritise a cost and revenue review because fleet operating costs equal or exceed recorded gross income.');
  }
  if (businessUnit !== 'fleet' && equipment.activeContracts && equipment.customerCount) {
    recommendations.push(`Review the ${equipment.activeContracts} overlapping equipment-hire contracts and payment history for collection follow-up; this report counts only dated payments as cash receipts.`);
  }
  if (!recommendations.length) recommendations.push('Continue monitoring period-to-period results; the available records do not indicate a specific adverse variance requiring escalation.');
  if (comparison?.metrics.some(item => item.key === 'revenue' && item.delta < 0)) {
    recommendations.push('Review the period and unit-level revenue detail to identify where the recorded decline occurred before changing capacity or pricing.');
  }

  const warnings = [
    ...(businessUnit === 'equipment' ? [] : [fleetSelection.note]),
    ...(businessUnit === 'equipment' ? [] : costs.warnings)
  ].filter(Boolean);
  if (businessUnit !== 'fleet' && !equipment.matchingContracts.length && !(sources.equipment || []).length) {
    warnings.push('Equipment-hire contract and asset records are unavailable for this period.');
  }
  if (businessUnit !== 'fleet') warnings.push('Equipment-hire payment records show cash receipts; they do not establish accounting revenue recognition or complete cost of service.');
  if (truckScoped) warnings.push('Supervisor salary payments are recorded at fleet level and are not allocated to an individual truck; they are excluded from truck-specific operating contribution.');
  if (businessUnit !== 'fleet' && equipment.equipmentCount) {
    warnings.push('Equipment utilisation uses planned contract dates for identified units and the current asset list; historical availability, unassigned units, and actual hire days are not recorded.');
  }
  warnings.push('No branch, supplier, stock/material inventory, payroll headcount, competitor, or external market data is stored in this system. Reports requiring those inputs identify them as unavailable rather than infer them.');
  warnings.push('These management analyses do not replace audited accounts, tax advice, or management-supplied budgets.');

  const forecast = forecastFromSeries(trendSeries);
  const framework = definition.category === 'strategic'
    ? makeFramework(reportId, fleet, equipment, comparison, trendSeries, businessUnit)
    : null;
  if (framework?.recommendations) recommendations.push(...framework.recommendations);
  const reportLimitations = {
    'balance-sheet': 'A formal balance sheet cannot be produced: current asset values, depreciation, liabilities, and owner equity are not maintained as dated balances.',
    'cash-flow': 'Fleet income and expenses are weekly operating records rather than dated cash movements. Cash-flow timing can only be confirmed for Equipment Hire payments with recorded payment dates.',
    'cash-flow-forecast': 'The forecast is a revenue trend proxy, not a full cash-flow forecast; dated obligations, receivables, payables, and financing movements are unavailable.',
    'budget-vs-actual': 'No approved budget or target records are stored, so a budget variance cannot be calculated.',
    'working-capital': 'A complete working-capital position is unavailable because dated receivables, payables, inventory, and short-term liabilities are not recorded.',
    'break-even': 'A break-even point is not estimated because fixed and variable costs are not separated consistently in the existing records.',
    'roi-analysis': 'A return-on-investment ratio is not estimated because dated investment cash flows and asset life/depreciation are not recorded.',
    'supplier-performance': 'Supplier records, purchase orders, payment terms, and delivery performance are not stored.',
    'inventory-performance': 'The system tracks hire equipment assets, not consumable stock movements or stock valuation.',
    'employee-productivity': 'Productivity uses only recorded truck days-worked values; payroll hours, attendance, and employee-level costs are unavailable.',
    'internal-controls': 'Transaction approval logs, reconciliations, and control evidence are not stored, so this is not an audit or control-effectiveness opinion.',
    'customer-analysis': 'Customer analysis is limited to Equipment Hire contracts and dated payment records; Fleet customer identities are not recorded.'
  };
  if (reportLimitations[reportId]) warnings.push(reportLimitations[reportId]);
  const suggestedReports = [];
  const addSuggestion = (id, reason) => {
    const suggestion = REPORT_BY_ID.get(id);
    if (suggestion && !suggestedReports.some(item => item.id === id)) {
      suggestedReports.push({ id, title: suggestion.title, reason });
    }
  };
  if (businessUnit !== 'equipment' && (fleet.byTruck.some(item => item.net < 0) || (fleet.gross > 0 && fleet.expenses >= fleet.gross))) {
    addSuggestion('operational-costs', 'Investigate the truck-level income and operating cost signals in this report.');
  }
  if (comparison?.metrics.some(item => item.key === 'revenue' && item.delta < 0)) {
    addSuggestion('revenue-growth', 'Explore the period-to-period revenue decline.');
  }
  if (businessUnit !== 'fleet' && equipment.topCustomerSharePercent >= 70) {
    addSuggestion('customer-analysis', 'Review the concentration of recorded Equipment Hire cash receipts.');
  }
  if (businessUnit !== 'fleet' && equipment.equipmentCount && equipment.utilizationPercent !== null && equipment.utilizationPercent < 30) {
    addSuggestion('asset-utilisation', 'Examine planned hire days against the current equipment register.');
  }
  const methodology = [
    businessUnit === 'equipment'
      ? 'Fleet Transport operating records were excluded because the selected business unit is Equipment Hire.'
      : `Fleet source: ${fleetSelection.source}; ${fleet.recordCount} fleet record(s) across ${fleet.unitCount} truck unit(s) were included${fleetSelection.note ? `; ${fleetSelection.note}` : ''}.`,
    businessUnit === 'fleet'
      ? 'Equipment Hire contracts, payments, assets, and maintenance were excluded because the selected business unit is Fleet Transport.'
      : `Equipment Hire scope: ${equipment.matchingContracts.length} matching contract(s), ${equipment.paymentsCount} dated payment(s), ${equipment.equipmentCount} registered equipment unit(s), and ${equipment.maintenance.length} maintenance entry/entries.`,
    businessUnit === 'equipment'
      ? 'Fleet supervisor salary and tax records are excluded because this report covers Equipment Hire only.'
      : `The report uses ${costs.salaryPayments.length} dated supervisor salary payment(s) and ${costs.taxCount} tax record(s) in scope; tax is reported separately from operating costs.`,
    'Revenue, operating costs, contribution, ratios, and period changes are calculated from stored records. Forecast values, when shown, are estimates and are identified separately.',
    ...[fleetSelection.note, ...costs.warnings].filter(Boolean)
  ];
  const outline = [
    { heading: 'Executive Summary', paragraphs: [findings.join(' ')] },
    { heading: 'Data Overview', paragraphs: [
      ...methodology.slice(0, 4),
      fleetSelection.note || 'Source rows matched the selected period and available data granularity.'
    ] },
    { heading: 'Key Findings', paragraphs: findings },
    ...(comparison ? [{ heading: 'Period Comparison', paragraphs: [comparison.text] }] : []),
    ...(framework ? [{ heading: framework.name, paragraphs: [framework.note || 'Framework findings are limited to recorded evidence.'] }] : []),
    { heading: 'Management Recommendations', paragraphs: recommendations },
    { heading: 'Limitations and Assumptions', paragraphs: warnings }
  ];

  const amount = value => `GHS ${Number(value).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const analysis = [
    `For ${startDate} to ${endDate}, recorded revenue / receipts were ${amount(currentRevenue)} and recorded operating costs were ${amount(operatingExpenses)}, leaving an operating contribution of ${amount(operatingProfit)}. This management measure is not statutory net profit.`,
    current.grossMargin === null
      ? 'A contribution margin cannot be calculated because no revenue was recorded for the selected scope.'
      : `Operating contribution margin was ${current.grossMargin.toFixed(1)}% of recorded revenue / receipts.`
  ];
  if (comparison) {
    analysis.push(`Against ${comparisonRange.startDate} to ${comparisonRange.endDate}, revenue / receipts changed by ${amount(comparison.metrics[0].delta)}, operating costs changed by ${amount(comparison.metrics[1].delta)}, and operating contribution changed by ${amount(comparison.metrics[2].delta)}.`);
  }
  if (trendSeries.length > 1) {
    const first = trendSeries[0];
    const last = trendSeries[trendSeries.length - 1];
    const change = last.revenue - first.revenue;
    const changePercent = first.revenue ? change / first.revenue * 100 : null;
    analysis.push(changePercent === null
      ? `Across the ${trendSeries.length} recorded trend periods, revenue / receipts moved from ${amount(first.revenue)} to ${amount(last.revenue)}; a percentage change is unavailable because the first period was zero.`
      : `Across the ${trendSeries.length} recorded trend periods, revenue / receipts moved from ${amount(first.revenue)} to ${amount(last.revenue)} (${changePercent >= 0 ? 'up' : 'down'} ${Math.abs(changePercent).toFixed(1)}%). This describes the observed endpoints and does not establish a cause.`);
  } else {
    analysis.push('There are not enough distinct recorded monthly periods to assess a trend.');
  }
  if (businessUnit !== 'equipment' && fleet.byTruck.length) {
    const top = fleet.byTruck[0];
    analysis.push(`By recorded operating net, ${top.id} ranked highest at ${amount(top.net)}${top.driver ? ` (assigned driver: ${top.driver})` : ''}. These are internal comparisons, not a market benchmark.`);
  }
  if (costs.salaryPayments.length) {
    analysis.push(`${costs.salaryPayments.length} dated supervisor salary payment(s), totalling ${amount(costs.salaryPayments.reduce((sum, item) => sum + (Number(item.amount) || 0), 0))}, are listed in the supporting schedule${truckScoped ? ' as fleet-wide context and are not allocated to the selected truck' : ' and included in fleet operating costs'}.`);
  }
  if (businessUnit !== 'equipment' && costs.warnings.length) analysis.push(costs.warnings.join(' '));

  const riskAssessment = [];
  if (businessUnit !== 'equipment' && fleet.byTruck.some(item => item.net < 0)) {
    riskAssessment.push('At least one fleet unit recorded a negative operating net in the selected period; review the associated weekly revenue and cost records before making allocation decisions.');
  }
  if (currentRevenue > 0 && operatingExpenses / currentRevenue >= 0.8) {
    riskAssessment.push(`Recorded operating costs consumed ${(operatingExpenses / currentRevenue * 100).toFixed(1)}% of revenue / receipts, leaving limited contribution before unrecorded or non-operating costs.`);
  }
  if (!riskAssessment.length) {
    riskAssessment.push('No adverse operating signal was identified in the available figures; this is not assurance that all business risks have been assessed.');
  }
  const opportunities = [];
  if (businessUnit !== 'equipment' && fleet.byTruck.length > 1 && fleet.byTruck[0].net > 0) {
    opportunities.push(`Review the operating practices behind ${fleet.byTruck[0].id}'s leading recorded net to identify whether any effective practices can be replicated; validate differences in workload and costs first.`);
  }
  if (businessUnit !== 'fleet' && equipment.equipmentCount && equipment.utilizationPercent !== null && equipment.utilizationPercent < 30) {
    opportunities.push(`Planned hire dates imply ${equipment.utilizationPercent.toFixed(1)}% utilization against the current equipment register. Check availability and contract records before considering redeployment.`);
  }
  if (comparison?.metrics.some(item => item.key === 'revenue' && item.delta < 0)) {
    opportunities.push('Use the unit-level and period trend schedules to identify where revenue declined before selecting a corrective action.');
  }
  if (!opportunities.length) opportunities.push('The available records do not establish a specific growth opportunity; obtain customer, capacity, and market evidence before committing resources.');

  const narrative = {
    executiveSummary: [
      `${definition.title} assesses ${businessUnit === 'all' ? 'Fleet Transport and Equipment Hire' : businessUnit === 'fleet' ? 'Fleet Transport' : 'Equipment Hire'} for ${startDate} to ${endDate}.`,
      ...findings,
      `The analysis uses recorded business data and calculated measures; it does not infer missing market or accounting information.`
    ],
    introduction: [
      `Purpose: provide management with an evidence-based review of ${definition.title.toLowerCase()} for the selected reporting scope.`,
      `Scope: ${businessUnit}; ${selectedProduct === 'all' ? 'all available units' : selectedProduct}; reporting dates ${startDate} to ${endDate}${comparisonRange ? `; comparison dates ${comparisonRange.startDate} to ${comparisonRange.endDate}` : ''}.`
    ],
    methodology,
    analysis,
    opportunities,
    riskAssessment,
    conclusion: [
      `For the selected scope, recorded revenue / receipts were ${amount(currentRevenue)}, recorded operating costs were ${amount(operatingExpenses)}, and operating contribution was ${amount(operatingProfit)}.`,
      recommendations.length
        ? `Management should first address: ${recommendations[0]}`
        : 'No priority action is supported by the available records.',
      'Confirm source records and operational context before using this analysis for investment, staffing, pricing, or statutory reporting decisions.'
    ]
  };

  const detail = parameters.detail || 'detailed';
  const fleetMetricKeys = new Set([
    'revenue', 'expenses', 'profit', 'margin', 'fleetGross', 'fleetRecords',
    'truckCount', 'daysWorked', 'salary', 'tax'
  ]);
  const equipmentMetricKeys = new Set([
    'revenue', 'expenses', 'profit', 'margin', 'equipmentCash', 'bookedValue',
    'contracts', 'customers', 'customerConcentration', 'assetUtilization', 'assetsOnHire'
  ]);
  const scopedMetrics = metrics.filter(item =>
    businessUnit === 'fleet' ? fleetMetricKeys.has(item.key) :
      businessUnit === 'equipment' ? equipmentMetricKeys.has(item.key) : true
  );
  const visibleMetrics = detail === 'brief' ? scopedMetrics.slice(0, 7) : scopedMetrics;
  const visibleRecords = detail === 'brief' ? records.slice(0, 5) : detail === 'standard' ? records.slice(0, 20) : records;
  const visibleSeries = detail === 'brief' ? trendSeries.slice(-6) : trendSeries;
  const visibleFindings = detail === 'brief' ? findings.slice(0, 3) : findings;
  const visibleRecommendations = detail === 'brief' ? recommendations.slice(0, 2) : recommendations;
  const visibleWarnings = detail === 'brief' ? warnings.slice(0, 5) : warnings;
  const visibleCustomers = detail === 'brief' ? equipment.customerRows.slice(0, 5)
    : detail === 'standard' ? equipment.customerRows.slice(0, 20)
      : equipment.customerRows;

  return {
    title: definition.title,
    category: definition.categoryLabel,
    reportType: definition.id,
    generatedAt: new Date().toISOString(),
    parameters: { ...parameters, businessUnit, product: selectedProduct, detail },
    summary: current,
    metrics: visibleMetrics,
    series: visibleSeries,
    comparison,
    records: visibleRecords,
    salaryPayments: businessUnit === 'equipment' ? [] : costs.salaryPayments,
    customers: businessUnit === 'fleet' ? [] : visibleCustomers,
    findings: visibleFindings,
    narrative,
    recommendations: visibleRecommendations,
    suggestedReports,
    framework,
    forecast: definition.category === 'forecasting' || ['scenario-planning', 'scenario-analysis', 'three-case-projection'].includes(reportId)
      ? forecast
      : null,
    warnings: visibleWarnings,
    outline,
    dataOverview: {
      fleetSource: fleetSelection.source,
      fleetSourceNote: fleetSelection.note,
      fleetRows: businessUnit === 'equipment' ? 0 : fleet.recordCount,
      trucks: businessUnit === 'equipment' ? 0 : fleet.unitCount,
      equipmentContracts: businessUnit === 'fleet' ? 0 : equipment.matchingContracts.length,
      equipmentPayments: businessUnit === 'fleet' ? 0 : equipment.paymentsCount,
      equipmentUnits: businessUnit === 'fleet' ? 0 : equipment.equipmentCount,
      maintenanceEntries: businessUnit === 'fleet' ? 0 : equipment.maintenance.length,
      salaryPayments: businessUnit === 'equipment' ? 0 : costs.salaryPayments.length,
      taxRecords: businessUnit === 'equipment' ? 0 : costs.taxCount
    }
  };
}

function inferReportType(prompt) {
  const text = String(prompt || '').toLowerCase();
  const exactTitle = REPORTS.slice().sort((a, b) => b.title.length - a.title.length)
    .find(report => text.includes(report.title.toLowerCase()));
  if (exactTitle) return exactTitle.id;
  if (/compar|versus|\bvs\b/.test(text) && /revenue/.test(text) && /expenditure|expense|cost/.test(text)) {
    return 'overall-performance';
  }
  const matches = [
    [/income statement/, 'income-statement'],
    [/profit and loss|p&l/, 'profit-loss'],
    [/balance sheet/, 'balance-sheet'],
    [/bcg|growth.share matrix/, 'bcg-matrix'],
    [/swot/, 'swot-analysis'],
    [/pestel/, 'pestel-analysis'],
    [/five forces|porter.?s forces/, 'porters-five-forces'],
    [/financial ratio/, 'financial-ratios'],
    [/annual.*performance|annual financial/, 'annual-performance'],
    [/financial performance/, 'overall-performance'],
    [/revenue analysis/, 'revenue-analysis'],
    [/expenditure analysis/, 'expenditure-analysis'],
    [/profitability analysis/, 'profitability-analysis'],
    [/break.even/, 'break-even'],
    [/working capital/, 'working-capital'],
    [/budget.*actual/, 'budget-vs-actual'],
    [/return on investment|roi/, 'roi-analysis'],
    [/cost analysis/, 'cost-analysis'],
    [/variance analysis/, 'variance-analysis'],
    [/weekly.*performance/, 'weekly-performance'],
    [/monthly.*performance/, 'monthly-performance'],
    [/quarterly.*performance/, 'quarterly-performance'],
    [/half.year.*performance/, 'half-year-performance'],
    [/revenue growth/, 'revenue-growth'],
    [/profit growth/, 'profit-growth'],
    [/operational efficiency/, 'operational-efficiency'],
    [/business unit performance/, 'unit-performance'],
    [/product performance|service performance/, 'service-performance'],
    [/kpi/, 'kpi-performance'],
    [/ansoff/, 'ansoff-matrix'],
    [/generic competitive|porter.?s? generic/, 'generic-strategies'],
    [/vrio/, 'vrio-framework'],
    [/value chain/, 'value-chain'],
    [/7s|mckinsey/, 'mckinsey-7s'],
    [/ge.mckinsey/, 'ge-mckinsey'],
    [/business model canvas/, 'business-model-canvas'],
    [/competitive advantage/, 'competitive-advantage'],
    [/strategic gap/, 'strategic-gap'],
    [/stakeholder/, 'stakeholder-analysis'],
    [/management accounts/, 'management-accounts'],
    [/management performance review/, 'management-review'],
    [/sales performance/, 'sales-performance'],
    [/supplier/, 'supplier-performance'],
    [/inventory|stock/, 'inventory-performance'],
    [/employee productivity|driver productivity/, 'employee-productivity'],
    [/internal control/, 'internal-controls'],
    [/cash flow forecast/, 'cash-flow-forecast'],
    [/profit forecast/, 'profit-forecast'],
    [/expenditure forecast|expense forecast/, 'expenditure-forecast'],
    [/sales forecast/, 'sales-forecast'],
    [/growth projection/, 'growth-projection'],
    [/best.case|worst.case|three case/, 'three-case-projection'],
    [/forecast|projection|predict/, 'revenue-forecast'],
    [/cash flow/, 'cash-flow'],
    [/customer|client/, 'customer-analysis'],
    [/asset|utili[sz]ation/, 'asset-utilisation'],
    [/operational cost/, 'operational-costs'],
    [/expenditure|expense|cost/, 'expenditure-analysis'],
    [/profit|profitable|profitability/, 'profitability-analysis'],
    [/benchmark/, 'benchmarking'],
    [/balanced scorecard/, 'balanced-scorecard'],
    [/scenario/, 'scenario-planning'],
    [/risk/, 'risk-assessment'],
    [/revenue|income|sales|performance/, 'overall-performance'],
  ];
  return matches.find(([pattern]) => pattern.test(text))?.[1] || 'overall-performance';
}

function classifyDataQuestion(question) {
  const text = String(question || '').toLowerCase();
  if (/\bsalar(?:y|ies)\b|\bpayroll\b|\bpaid when\b/.test(text)) return 'salary-payments';
  if (/\bdriver(?:'s|s)?\b|\bwho drives\b|\bwho is driving\b|\bwho'?s driving\b/.test(text)) return 'truck-drivers';
  if (/\boil\b|\bservice(?:d|ing)?\b|\bmaintenance\b|\brepair(?:ed)?\b|\blubricat(?:e|ed|ion)\b|\bfilter\b/.test(text)) {
    return 'truck-maintenance';
  }
  const mentionsTruck = /\btruck\w*|\bvehicle\w*/.test(text);
  if ((mentionsTruck && /\b(new|purchas\w*|bought|buy|acquir\w*|get|got|getting|cost|price|paid)\b/.test(text)) ||
      /\bhow much\b.{0,60}\b(?:got|paid|cost|bought|purchas\w*|acquir\w*)\b/.test(text)) {
    return 'truck-acquisition';
  }
  if ((mentionsTruck && /\b(perform\w*|doing|revenue|income|gross|expense|earn\w*|profit\w*|running)\b/.test(text)) ||
      /\bhow (?:are|is|were|was)?\s*(?:they|it) doing\b|\bhow (?:they|the trucks?|the vehicles?) (?:are|is|were|was) doing\b/.test(text)) {
    return 'truck-performance';
  }
  if (/\bwhere\b|\bhow do i\b|\bhow can i\b|\bnavigate\b|\bfind\b|\bopen\b|\bwhich page\b|\bwhich section\b|\bhelp\b|\bgo to\b|\btake me to\b/.test(text)) {
    return 'system-navigation';
  }
  return null;
}

function findNavigationHelp(question) {
  const text = String(question || '').toLowerCase();
  const destinations = [
    { pattern: /\b(dashboard|home|overview)\b/, label: 'Dashboard', href: 'index.html', description: 'View fleet KPIs, Pulse comparisons, charts, truck rankings, and performance summaries.' },
    { pattern: /\b(?:dashboard )?data management\b|\bmanage (?:year data|drivers)\b|\bedit (?:monthly|weekly|expenses)\b/, label: 'Dashboard Data Management', href: 'index.html#mgmtPanel', description: 'Sign in as an administrator and select a year; the dashboard panel manages trucks, drivers, year data, monthly/weekly entries, expenses, and the spreadsheet.' },
    { pattern: /\b(?:reports? )?data management\b|\bweekly records?\b/, label: 'Reports Data Management', href: 'reports.html#dataMgmtSection', description: 'On Reports, select a year to search its weekly truck records, browse 15 rows per page, and add, edit, or delete entries as an administrator.' },
    { pattern: /\b(year spreadsheet|year sheet|annual spreadsheet)\b/, label: 'Year Spreadsheet', href: 'year.html', description: 'Review a year’s annual truck rows, monthly fleet sheet, and expense breakdown.' },
    { pattern: /\b(weekly|trip|route|record.*income|enter.*data)\b/, label: 'Weekly Entry', href: 'weekly.html', description: 'Select a truck, year, and week to view or enter weekly operations, income, expenses, and notes.' },
    { pattern: /\b(reports?|salary|tax|financial record)\b/, label: 'Reports and Export', href: 'reports.html', description: 'Review rankings, annual truck summaries, quarterly tax, salary payments, and export CSV/JSON or print.' },
    { pattern: /\b(business intelligence|analysis|forecast|strategy)\b/, label: 'Business Intelligence', href: 'business-intelligence.html', description: 'Generate reports, compare periods, and ask about recorded business data.' },
    { pattern: /\b(equipment|hire|mixer|scaffold|compactor)\b/, label: 'Equipment Hire', href: 'mixers.html?dash=1', description: 'Review equipment and hire-contract activity.' },
    { pattern: /\b(recover|recovery|deleted|restore|trash)\b/, label: 'Recovery', href: 'recovery.html', description: 'Restore eligible recently deleted records.' },
    { pattern: /\b(settings|configuration|pin|password)\b/, label: 'Settings', href: 'settings.html', description: 'Manage application settings.' }
  ];
  const matches = destinations.filter(destination => destination.pattern.test(text));
  if (!matches.length && !/\b(navigate|where|how do i|how can i|which page|which section|help)\b/.test(text)) return null;
  const links = matches.length ? matches : destinations;
  return {
    answer: matches.length
      ? 'Open the relevant section below. The main navigation menu is also available from the menu button.'
      : 'Here is a quick guide to the main sections. Choose the closest match below; the main navigation menu is available from the menu button.',
    links: links.map(({ label, href, description }) => ({ label, href, description }))
  };
}

function selectTrucksForQuestion(question, trucks) {
  const text = String(question || '').toLowerCase();
  const mentioned = trucks.filter(truck => {
    const id = String(truck.truckId || '');
    if (id.length < 3) return false;
    return new RegExp(`(^|[^a-z0-9])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text);
  });
  const truckMatch = text.match(/\btruck(?:\s+(?:id|number|no\.?))?(?:\s*#\s*|\s+)([a-z0-9][a-z0-9-]*)/i);
  if (truckMatch) {
    const requested = truckMatch[1].replace(/[^a-z0-9]/gi, '').toLowerCase();
    const genericTerms = [
      'all', 'each', 'every', 'for', 'the', 'when', 'where', 'driver', 'drivers',
      'name', 'names', 'who', 'new', 'old', 'purchase', 'purchases', 'bought',
      'buy', 'got', 'get', 'getting', 'acquisition', 'cost', 'price', 'prices',
      'paid', 'payment', 'payments', 'performance', 'doing', 'are', 'is', 'was',
      'were', 'year', 'history', 'record', 'records', 'show', 'tell', 'give',
      'list', 'what', 'how', 'vehicle', 'vehicles'
    ];
    if (genericTerms.includes(requested)) {
      if (mentioned.length) return { selected: mentioned, requested: '', isSpecific: true };
      return { selected: trucks, requested: '', isSpecific: false };
    }
    const selected = trucks.filter(truck => {
      const id = String(truck.truckId).replace(/[^a-z0-9]/gi, '').toLowerCase();
      return id === requested || id.endsWith(requested);
    });
    if (!selected.length && mentioned.length) return { selected: mentioned, requested: '', isSpecific: true };
    return { selected, requested, isSpecific: true };
  }
  return mentioned.length
    ? { selected: mentioned, requested: '', isSpecific: true }
    : { selected: trucks, requested: '', isSpecific: false };
}

function findTruckAcquisitions(question, trucks, driverRecords = [], asOfYear = new Date().getFullYear()) {
  const selection = selectTrucksForQuestion(question, trucks);
  const text = String(question || '').toLowerCase();
  const yearMatch = text.match(/\b(20\d{2})\b/);
  const purchaseYearFilter = yearMatch
    ? Number(yearMatch[1])
    : (/\bnew\s+truck\w*\b/.test(text) || /\bthis year\b/.test(text)) ? asOfYear : null;
  const currentDrivers = new Map(driverRecords
    .filter(record => record.isCurrent !== false && record.truckId && record.name)
    .map(record => [record.truckId, record.name]));
  const trucksForYear = purchaseYearFilter === null
    ? selection.selected
    : selection.selected.filter(truck => Number(truck.purchaseYear) === purchaseYearFilter);
  const records = trucksForYear.map(truck => {
    const cost = truck.cost || {};
    const paymentEntries = Array.isArray(truck.paymentEntries) ? truck.paymentEntries : [];
    const amount = value => Number.isFinite(Number(value)) ? Number(value) : 0;
    const totalPaid = amount(cost.initialPayment) +
      paymentEntries.reduce((sum, entry) => sum + amount(entry.amount), 0);
    const purchasePrice = amount(cost.pricePaid);
    const startDates = Object.values(truck.startDates || {})
      .filter(value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')))
      .sort();
    return {
      truckId: truck.truckId,
      driver: currentDrivers.get(truck.truckId) || truck.driver || '',
      purchaseYear: Number.isInteger(Number(truck.purchaseYear)) && Number(truck.purchaseYear) > 0
        ? Number(truck.purchaseYear)
        : null,
      firstRecordedStartDate: startDates[0] || '',
      acquisitionLocation: null,
      purchasePrice: purchasePrice > 0 ? purchasePrice : null,
      initialValue: amount(cost.initialValue) > 0 ? amount(cost.initialValue) : null,
      totalPaid,
      remainingBalance: purchasePrice > 0 ? purchasePrice - totalPaid : null
    };
  }).sort((a, b) => (b.purchaseYear || 0) - (a.purchaseYear || 0) || a.truckId.localeCompare(b.truckId));
  return { selection, purchaseYearFilter, records };
}

function findTruckPerformance(question, trucks, driverRecords = [], yearEntries = [], asOfYear = new Date().getFullYear()) {
  const selection = selectTrucksForQuestion(question, trucks);
  const yearMatch = String(question || '').match(/\b(20\d{2})\b/);
  const requestedYear = yearMatch ? Number(yearMatch[1]) : null;
  const currentDrivers = new Map(driverRecords
    .filter(record => record.isCurrent !== false && record.truckId && record.name)
    .map(record => [record.truckId, record.name]));
  const amount = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const hasPerformance = entry =>
    amount(entry.weeks) > 0 || amount(entry.gross) !== 0 || amount(entry.exp) !== 0;
  const records = selection.selected.map(truck => {
    const entries = yearEntries
      .filter(entry => entry.truckId === truck.truckId)
      .sort((a, b) => Number(b.year) - Number(a.year));
    const yearEntry = requestedYear
      ? entries.find(entry => Number(entry.year) === requestedYear)
      : entries.find(entry => Number(entry.year) <= asOfYear && hasPerformance(entry)) ||
        entries.find(entry => Number(entry.year) === asOfYear) ||
        entries.find(entry => Number(entry.year) <= asOfYear);
    const available = Boolean(yearEntry && hasPerformance(yearEntry));
    const gross = available ? amount(yearEntry.gross) : null;
    const expenses = available ? amount(yearEntry.exp) : null;
    const recordedNet = yearEntry && Number.isFinite(Number(yearEntry.net))
      ? Number(yearEntry.net)
      : gross !== null && expenses !== null ? gross - expenses : null;
    return {
      truckId: truck.truckId,
      driver: currentDrivers.get(truck.truckId) || truck.driver || '',
      year: yearEntry ? Number(yearEntry.year) : requestedYear,
      gross,
      expenses,
      net: available ? recordedNet : null,
      weeks: available ? amount(yearEntry.weeks) : null,
      performanceAvailable: available,
      endOfTerm: Boolean(truck.endOfTerm && truck.endOfTerm.active)
    };
  });
  return { selection, requestedYear, records };
}

function findTruckDrivers(question, trucks, driverRecords = []) {
  const selection = selectTrucksForQuestion(question, trucks);
  const currentDrivers = new Map(driverRecords
    .filter(record => record.isCurrent !== false && record.truckId && record.name)
    .map(record => [record.truckId, record.name]));
  const records = selection.selected.map(truck => ({
    truckId: truck.truckId,
    driver: currentDrivers.get(truck.truckId) || truck.driver || ''
  }));
  return { selection, records };
}

function findMaintenanceNotes(question, entries, trucks) {
  const selection = selectTrucksForQuestion(question, trucks);
  const asksForOilChange = /\boil.{0,24}\b(?:chang|replac|filter)|\b(?:chang|replac).{0,24}\boil\b/i.test(question);
  const relevant = entries.filter(entry => {
    if (selection.isSpecific && !selection.selected.some(truck => truck.truckId === entry.truckId)) return false;
    const text = `${entry.notes || ''} ${entry.remarks || ''}`;
    if (!text.trim()) return false;
    if (asksForOilChange) return /\boil.{0,24}\b(?:chang|replac|filter)|\b(?:chang|replac).{0,24}\boil\b/i.test(text);
    return /\boil\b|\bservice(?:d|ing)?\b|\bmaintenance\b|\brepair(?:ed)?\b|\blubricat(?:e|ed|ion)\b|\bfilter\b/i.test(text);
  }).map(entry => {
    const range = getISOWeekRange(Number(entry.year), Number(entry.week));
    return {
      truckId: entry.truckId,
      year: Number(entry.year),
      week: Number(entry.week),
      weekStart: range.start,
      weekEnd: range.end,
      note: [entry.notes, entry.remarks].filter(Boolean).join(' — ').trim()
    };
  }).sort((a, b) => b.weekStart.localeCompare(a.weekStart));

  const latestByTruck = new Map();
  for (const entry of relevant) {
    if (!latestByTruck.has(entry.truckId)) latestByTruck.set(entry.truckId, entry);
  }
  return {
    selection,
    entries: [...latestByTruck.values()].sort((a, b) => a.truckId.localeCompare(b.truckId))
  };
}

function parsePeriodFromPrompt(prompt, now = new Date()) {
  const text = String(prompt || '').toLowerCase();
  const explicitRange = text.match(/\b(20\d{2}-\d{2}-\d{2})\s+(?:to|through)\s+(20\d{2}-\d{2}-\d{2})\b/);
  if (explicitRange) return { period: 'custom', startDate: explicitRange[1], endDate: explicitRange[2] };
  const monthIndex = MONTHS.findIndex((month, index) =>
    new RegExp(`\\b(?:${month.toLowerCase()}|${MONTH_NAMES[index]})\\b`).test(text)
  );
  const yearMatch = text.match(/\b(20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : now.getUTCFullYear();
  if (monthIndex >= 0) {
    const range = monthRange(year, MONTHS[monthIndex]);
    return { period: 'monthly', startDate: range.start, endDate: range.end };
  }
  const quarterNames = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4 };
  const explicitQuarter = text.match(/\bq([1-4])\b|\b(first|1st|second|2nd|third|3rd|fourth|4th)\s+quarter\b/);
  if (/quarter|q[1-4]/.test(text)) {
    let quarter = explicitQuarter
      ? Number(explicitQuarter[1] || quarterNames[explicitQuarter[2]]) - 1
      : Math.floor(now.getUTCMonth() / 3);
    let quarterYear = year;
    if (!explicitQuarter && /last quarter|previous quarter/.test(text)) {
      quarter -= 1;
      if (quarter < 0) { quarter = 3; quarterYear -= 1; }
    }
    const quarterStartMonth = quarter * 3;
    const start = new Date(Date.UTC(quarterYear, quarterStartMonth, 1));
    let end = new Date(Date.UTC(quarterYear, quarterStartMonth + 3, 0));
    if (!yearMatch && quarterYear === now.getUTCFullYear() && end > now) end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return { period: 'quarterly', startDate: isoDate(start), endDate: isoDate(end) };
  }
  if (/half.year|half yearly|\bh[12]\b/.test(text)) {
    const half = /\bh2\b|second half|last half/.test(text) ? 1 : 0;
    const start = new Date(Date.UTC(year, half * 6, 1));
    let end = new Date(Date.UTC(year, half * 6 + 6, 0));
    if (!yearMatch && year === now.getUTCFullYear() && end > now) end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return { period: 'half-yearly', startDate: isoDate(start), endDate: isoDate(end) };
  }
  if (/annual|yearly|annually|full year/.test(text)) return { period: 'annually', startDate: `${year}-01-01`, endDate: `${year}-12-31` };
  if (/last 12 months|past 12 months/.test(text)) {
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11, 1));
    return { period: 'custom', startDate: isoDate(start), endDate: isoDate(end) };
  }
  if (/this week|last week|previous week|weekly/.test(text)) {
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const monday = new Date(today);
    monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() || 7) - 1));
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    if (/last week|previous week/.test(text)) {
      monday.setUTCDate(monday.getUTCDate() - 7);
      sunday.setUTCDate(sunday.getUTCDate() - 7);
    }
    return { period: 'weekly', startDate: isoDate(monday), endDate: isoDate(sunday) };
  }
  if (/yesterday|daily|today/.test(text)) {
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (/yesterday/.test(text)) today.setUTCDate(today.getUTCDate() - 1);
    const date = isoDate(today);
    return { period: 'daily', startDate: date, endDate: date };
  }
  const start = new Date(Date.UTC(year, now.getUTCMonth(), 1));
  const end = year === now.getUTCFullYear()
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    : new Date(Date.UTC(year, now.getUTCMonth() + 1, 0));
  return { period: 'monthly', startDate: isoDate(start), endDate: isoDate(end) };
}

module.exports = {
  REPORT_GROUPS,
  REPORTS,
  REPORT_BY_ID,
  buildReport,
  getISOWeekRange,
  getPreviousPeriodRange,
  inferReportType,
  classifyDataQuestion,
  findNavigationHelp,
  findTruckAcquisitions,
  findTruckPerformance,
  findTruckDrivers,
  findMaintenanceNotes,
  selectTrucksForQuestion,
  parsePeriodFromPrompt,
  selectFleetRecords,
  forecastFromSeries
};
