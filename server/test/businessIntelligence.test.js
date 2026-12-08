const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const XLSX = require('xlsx');
const { unzipSync } = require('fflate');
const { Packer } = require('docx');
const jwt = require('jsonwebtoken');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { buildExcelWorkbook, buildWordDocument } = require('../routes/business-intelligence');
const {
  createLocalImageGenerator,
  localImageGenerator,
  resolvePaths
} = require('../services/localImageGeneration');
const AssistantConversation = require('../models/AssistantConversation');
const Trash = require('../models/Trash');
const Truck = require('../models/Truck');
const DriverRecord = require('../models/DriverRecord');
const DriverDocument = require('../models/DriverDocument');
const YearEntry = require('../models/YearEntry');
const MonthlyEntry = require('../models/MonthlyEntry');
const WeeklyEntry = require('../models/WeeklyEntry');
const ExpenseBreakdown = require('../models/ExpenseBreakdown');
const SalaryPayment = require('../models/SalaryPayment');
const QuarterlyTax = require('../models/QuarterlyTax');
const Equipment = require('../models/Equipment');
const Contract = require('../models/Contract');
const GeneratedReport = require('../models/GeneratedReport');
const ReferenceFile = require('../models/ReferenceFile');
const {
  REPORT_GROUPS,
  REPORTS,
  buildReport,
  classifyDataQuestion,
  forecastFromSeries,
  findNavigationHelp,
  findTruckAcquisitions,
  findTruckPerformance,
  findTruckDrivers,
  findMaintenanceNotes,
  getISOWeekRange,
  inferReportType,
  parsePeriodFromPrompt,
  selectFleetRecords
} = require('../utils/businessIntelligence');

test('report catalogue includes all requested categories and types', () => {
  assert.deepEqual(REPORT_GROUPS.map(group => group.id), [
    'financial', 'performance', 'strategic', 'management', 'forecasting'
  ]);
  assert.equal(REPORTS.length, 63);
  assert.equal(new Set(REPORTS.map(report => report.id)).size, REPORTS.length);
});

test('ISO week ranges cross calendar-year boundaries correctly', () => {
  assert.deepEqual(getISOWeekRange(2026, 1), { start: '2025-12-29', end: '2026-01-04' });
  assert.deepEqual(getISOWeekRange(2020, 53), { start: '2020-12-28', end: '2021-01-03' });
});

test('weekly entries take precedence over overlapping monthly totals without double counting', () => {
  const sources = {
    weekly: [
      { truckId: 'TR-1', year: 2026, week: 2, gross: 100, maint: 20, other: 10 },
      { truckId: 'TR-1', year: 2026, week: 3, gross: 200, maint: 30, other: 20 }
    ],
    monthly: [{ truckId: '_fleet', year: 2026, month: 'Jan', gross: 9999, exp: 999 }],
    yearly: []
  };
  const selection = selectFleetRecords(sources, '2026-01-05', '2026-01-18', 'all');
  assert.equal(selection.source, 'weekly');
  assert.equal(selection.rows.length, 2);
  assert.equal(selection.note, '');
});

test('partial weekly entries are excluded and explicitly reported', () => {
  const sources = { weekly: [{ truckId: 'TR-1', year: 2026, week: 2, gross: 100 }], monthly: [], yearly: [] };
  const selection = selectFleetRecords(sources, '2026-01-06', '2026-01-11', 'all');
  assert.equal(selection.rows.length, 0);
  assert.match(selection.note, /cross the selected date boundaries are excluded/);
});

test('monthly fallback uses fleet totals rather than summing truck and fleet rollups', () => {
  const sources = {
    weekly: [],
    monthly: [
      { truckId: '_fleet', year: 2026, month: 'Jan', gross: 500, exp: 120 },
      { truckId: 'TR-1', year: 2026, month: 'Jan', gross: 300, exp: 70 },
      { truckId: 'TR-2', year: 2026, month: 'Jan', gross: 200, exp: 50 }
    ],
    yearly: []
  };
  const selection = selectFleetRecords(sources, '2026-01-01', '2026-01-31', 'all');
  assert.equal(selection.source, 'monthly');
  assert.equal(selection.rows.length, 1);
  assert.equal(selection.rows[0].gross, 500);
});

test('report calculations and comparison values use selected period records', () => {
  const sources = {
    weekly: [
      { truckId: 'TR-1', year: 2026, week: 2, gross: 100, maint: 20, other: 10 },
      { truckId: 'TR-1', year: 2026, week: 3, gross: 200, maint: 30, other: 20 },
      { truckId: 'TR-1', year: 2025, week: 51, gross: 100, maint: 10, other: 0 },
      { truckId: 'TR-1', year: 2025, week: 52, gross: 100, maint: 10, other: 0 }
    ],
    monthly: [],
    yearly: [],
    expenses: [],
    salaries: [
      { truckId: '_fleet', year: 2026, datePaid: '2026-01-14', amount: 40, note: 'January payment' },
      { truckId: '_fleet', year: 2025, datePaid: '2025-12-19', amount: 10, note: 'December payment' }
    ],
    taxes: [],
    trucks: [{ truckId: 'TR-1', driver: 'Legacy Driver' }],
    driverRecords: [{ truckId: 'TR-1', name: 'Current Driver', isCurrent: true }],
    equipment: [],
    contracts: []
  };
  const report = buildReport({
    reportId: 'overall-performance',
    parameters: {
      startDate: '2026-01-05', endDate: '2026-01-18',
      comparisonStartDate: '2025-12-15', comparisonEndDate: '2025-12-28',
      businessUnit: 'fleet', product: 'all', detail: 'detailed'
    },
    sources,
    comparisonSources: sources
  });
  assert.equal(report.summary.revenue, 300);
  assert.equal(report.summary.expenses, 120);
  assert.equal(report.summary.profit, 180);
  assert.equal(report.comparison.revenue, 200);
  assert.equal(report.comparison.metrics[0].delta, 100);
  assert.deepEqual(report.salaryPayments.map(item => item.datePaid), ['2026-01-14']);
  assert.deepEqual(report.series.map(item => item.period), ['2025-12', '2026-01']);
  assert.equal(report.records[0].driver, 'Current Driver');
  assert.ok(report.narrative.executiveSummary.length);
  assert.ok(report.narrative.conclusion.length);
});

test('reports default to detailed records and include complete scope counts', () => {
  const report = buildReport({
    reportId: 'overall-performance',
    parameters: { startDate: '2026-01-05', endDate: '2026-01-11', businessUnit: 'fleet', product: 'all' },
    sources: {
      weekly: Array.from({ length: 21 }, (_, index) => ({
        truckId: `TR-${index + 1}`, year: 2026, week: 2, gross: 100, maint: 10, other: 0
      })),
      monthly: [],
      yearly: [],
      expenses: [],
      salaries: [],
      taxes: [],
      trucks: [],
      driverRecords: [],
      equipment: [],
      contracts: []
    }
  });
  assert.equal(report.parameters.detail, 'detailed');
  assert.equal(report.records.length, 21);
  assert.equal(report.dataOverview.fleetSource, 'weekly');
  assert.equal(report.dataOverview.fleetRows, 21);
  assert.equal(report.dataOverview.trucks, 21);
  assert.equal(report.dataOverview.equipmentContracts, 0);
  assert.equal(report.dataOverview.salaryPayments, 0);
});

test('fleet and equipment reports keep metrics and detail rows within the selected business unit', () => {
  const sources = {
    weekly: [{ truckId: 'TR-1', year: 2026, week: 2, gross: 900, maint: 90, other: 10 }],
    monthly: [],
    yearly: [],
    expenses: [],
    salaries: [],
    taxes: [],
    trucks: [],
    driverRecords: [],
    equipment: [{ equipmentId: 'EQ-1', category: 'scaffold', maintenanceLog: [] }],
    contracts: [{
      startDate: '2026-01-05',
      endDate: '2026-01-11',
      clientName: 'Hire Client',
      totalValue: 500,
      payments: [{ date: '2026-01-07', amount: 200 }],
      items: [{ equipmentId: 'EQ-1', category: 'scaffold', quantity: 1 }]
    }]
  };
  const parameters = { startDate: '2026-01-05', endDate: '2026-01-11', product: 'all', detail: 'detailed' };
  const fleetReport = buildReport({
    reportId: 'overall-performance',
    parameters: { ...parameters, businessUnit: 'fleet' },
    sources
  });
  const equipmentReport = buildReport({
    reportId: 'overall-performance',
    parameters: { ...parameters, businessUnit: 'equipment' },
    sources
  });
  const defaultReport = buildReport({
    reportId: 'overall-performance',
    parameters,
    sources
  });

  assert.equal(fleetReport.summary.revenue, 900);
  assert.deepEqual(fleetReport.metrics.map(item => item.key), [
    'revenue', 'expenses', 'profit', 'margin', 'fleetGross', 'fleetRecords',
    'truckCount', 'daysWorked', 'salary', 'tax'
  ]);
  assert.ok(fleetReport.records.every(item => item.unit === 'TR-1'));
  assert.deepEqual(fleetReport.customers, []);
  assert.equal(fleetReport.dataOverview.equipmentContracts, 0);
  assert.equal(defaultReport.parameters.businessUnit, 'fleet');
  assert.equal(defaultReport.summary.revenue, 900);

  assert.equal(equipmentReport.summary.revenue, 200);
  assert.deepEqual(equipmentReport.metrics.map(item => item.key), [
    'revenue', 'expenses', 'profit', 'margin', 'equipmentCash', 'bookedValue',
    'contracts', 'customers', 'customerConcentration', 'assetUtilization', 'assetsOnHire'
  ]);
  assert.ok(equipmentReport.records.every(item => item.unit === 'scaffold'));
  assert.deepEqual(equipmentReport.salaryPayments, []);
  assert.equal(equipmentReport.dataOverview.fleetRows, 0);
  assert.ok(equipmentReport.narrative.methodology.every(item =>
    !/Fleet source:|The report uses \d+ dated supervisor salary/i.test(item)));
  assert.ok(equipmentReport.narrative.analysis.every(item => !/TR-1|supervisor salary/i.test(item)));
});

test('BCG output does not invent market share or quadrant classification', () => {
  const report = buildReport({
    reportId: 'bcg-matrix',
    parameters: { startDate: '2026-01-05', endDate: '2026-01-11', businessUnit: 'fleet', product: 'all' },
    sources: {
      weekly: [{ truckId: 'TR-1', year: 2026, week: 2, gross: 100, maint: 20, other: 0 }],
      monthly: [], yearly: [], expenses: [], salaries: [], taxes: [], equipment: [], contracts: []
    }
  });
  assert.equal(report.framework.quadrants.stars.length, 0);
  assert.equal(report.framework.quadrants.unclassified[0].unit, 'TR-1');
  assert.match(report.framework.explanation, /not a substitute for market share/);
});

test('natural-language matching selects report types and reporting dates', () => {
  assert.equal(inferReportType("Use the BCG Matrix to analyse our product portfolio"), 'bcg-matrix');
  assert.equal(inferReportType("Compare this quarter's revenue and expenditure"), 'overall-performance');
  assert.equal(inferReportType('Prepare a cash flow forecast'), 'cash-flow-forecast');
  assert.deepEqual(parsePeriodFromPrompt('November 2025', new Date('2026-12-07T12:00:00Z')), {
    period: 'monthly', startDate: '2025-11-01', endDate: '2025-11-30'
  });
  assert.deepEqual(parsePeriodFromPrompt('last week', new Date('2026-12-07T12:00:00Z')), {
    period: 'weekly', startDate: '2026-11-30', endDate: '2026-12-06'
  });
  assert.deepEqual(parsePeriodFromPrompt('Generate a report for the first quarter of this year', new Date('2026-12-07T12:00:00Z')), {
    period: 'quarterly', startDate: '2026-01-01', endDate: '2026-03-31'
  });
  assert.equal(classifyDataQuestion('When was salary last paid?'), 'salary-payments');
  assert.equal(classifyDataQuestion('Who is driving truck TR-12?'), 'truck-drivers');
  assert.equal(classifyDataQuestion('When was the last oil change for truck TR-12?'), 'truck-maintenance');
  assert.equal(classifyDataQuestion('When did we get the new trucks and how much were they got for?'), 'truck-acquisition');
  assert.equal(classifyDataQuestion('How are all the trucks doing?'), 'truck-performance');
  assert.equal(classifyDataQuestion('How they are doing?'), 'truck-performance');
  assert.equal(classifyDataQuestion('How do I find equipment hire?'), 'system-navigation');
  assert.equal(findNavigationHelp('How do I find equipment hire?').links[0].href, 'mixers.html?dash=1');
  const dataManagementHelp = findNavigationHelp('Where can I find Data Management?');
  assert.deepEqual(dataManagementHelp.links.map(item => item.label), [
    'Dashboard Data Management',
    'Reports Data Management'
  ]);
  assert.match(dataManagementHelp.links[0].description, /select a year/i);
  assert.match(dataManagementHelp.links[1].description, /15 rows per page/i);
  assert.equal(classifyDataQuestion('How did revenue change?'), null);
});

test('driver lookup prefers current driver records and can return every registered truck', () => {
  const trucks = [
    { truckId: 'TR-1', driver: 'Legacy Name' },
    { truckId: 'TR-2', driver: '' }
  ];
  const records = [{ truckId: 'TR-1', name: 'Current Name', isCurrent: true }];
  const result = findTruckDrivers('Show all truck drivers', trucks, records);
  assert.deepEqual(result.records, [
    { truckId: 'TR-1', driver: 'Current Name' },
    { truckId: 'TR-2', driver: '' }
  ]);
  const oneTruck = findTruckDrivers('Who is the truck driver for TR-2?', trucks, records);
  assert.deepEqual(oneTruck.records, [{ truckId: 'TR-2', driver: '' }]);
});

test('truck acquisition lookup calculates only from recorded costs and payment entries', () => {
  const trucks = [
    {
      truckId: 'TR-12',
      purchaseYear: 2024,
      startDates: { 2024: '2024-06-02' },
      cost: { pricePaid: 100000, initialValue: 120000, initialPayment: 20000 },
      paymentEntries: [{ amount: 15000 }],
      driver: 'Legacy Driver'
    },
    { truckId: 'TR-13', cost: {}, paymentEntries: [] },
    { truckId: 'TR-14', purchaseYear: 2026, cost: { pricePaid: 80000 }, paymentEntries: [] }
  ];
  const drivers = [{ truckId: 'TR-12', name: 'Current Driver', isCurrent: true }];
  const result = findTruckAcquisitions('How much did we pay for truck TR-12?', trucks, drivers);
  assert.equal(result.records.length, 1);
  assert.deepEqual(result.records[0], {
    truckId: 'TR-12',
    driver: 'Current Driver',
    purchaseYear: 2024,
    firstRecordedStartDate: '2024-06-02',
    acquisitionLocation: null,
    purchasePrice: 100000,
    initialValue: 120000,
    totalPaid: 35000,
    remainingBalance: 65000
  });

  const currentNewTrucks = findTruckAcquisitions('List all new trucks', trucks, [], 2026);
  assert.equal(currentNewTrucks.purchaseYearFilter, 2026);
  assert.deepEqual(currentNewTrucks.records.map(item => item.truckId), ['TR-14']);

  const previousYearTrucks = findTruckAcquisitions('List trucks bought in 2024', trucks, [], 2026);
  assert.deepEqual(previousYearTrucks.records.map(item => item.truckId), ['TR-12']);

  const allTrucks = findTruckAcquisitions('Show all truck purchase details', trucks, [], 2026);
  assert.equal(allTrucks.purchaseYearFilter, null);
  assert.equal(allTrucks.records.length, 3);
  const missing = allTrucks.records.find(item => item.truckId === 'TR-13');
  assert.equal(missing.purchaseYear, null);
  assert.equal(missing.purchasePrice, null);
  assert.equal(missing.remainingBalance, null);
});

test('truck performance lookup chooses each truck’s latest active annual rollup', () => {
  const trucks = [{ truckId: 'TR-1' }, { truckId: 'TR-2' }];
  const years = [
    { truckId: 'TR-1', year: 2025, gross: 90000, exp: 30000, net: 60000, weeks: 48 },
    { truckId: 'TR-1', year: 2026, gross: 0, exp: 0, net: 0, weeks: 0 },
    { truckId: 'TR-2', year: 2026, gross: 120000, exp: 40000, net: 80000, weeks: 50 }
  ];
  const result = findTruckPerformance('How are all the trucks doing?', trucks, [], years, 2026);
  assert.deepEqual(result.records.map(item => [item.truckId, item.year, item.gross, item.net, item.weeks]), [
    ['TR-1', 2025, 90000, 60000, 48],
    ['TR-2', 2026, 120000, 80000, 50]
  ]);
  assert.ok(result.records.every(item => item.performanceAvailable));

  const missingYear = findTruckPerformance('How did TR-1 perform in 2024?', trucks, [], years, 2026);
  assert.equal(missingYear.records[0].year, 2024);
  assert.equal(missingYear.records[0].performanceAvailable, false);
  assert.equal(missingYear.records[0].net, null);
});

test('generated reports can use the Recovery Bin 30-day expiry policy', () => {
  const retention = 30 * 24 * 60 * 60 * 1000;
  const item = new Trash({ type: 'generatedReport', label: 'Quarterly report' });
  assert.equal(item.type, 'generatedReport');
  assert.ok(Math.abs((item.expiresAt.getTime() - item.deletedAt.getTime()) - retention) < 1000);
  assert.ok(Trash.schema.indexes().some(([index, options]) =>
    index.expiresAt === 1 && options.expireAfterSeconds === 0
  ));
});

test('maintenance lookup reports the latest noted week per truck without inventing exact dates', () => {
  const trucks = [{ truckId: 'TR-1' }, { truckId: 'TR-12' }];
  const entries = [
    { truckId: 'TR-1', year: 2026, week: 2, notes: 'Oil changed', remarks: '' },
    { truckId: 'TR-12', year: 2026, week: 4, notes: 'Oil filter replaced', remarks: '' },
    { truckId: 'TR-12', year: 2026, week: 8, notes: 'Checked oil level', remarks: '' }
  ];
  const oneTruck = findMaintenanceNotes('When was the last oil change for truck TR-12?', entries, trucks);
  assert.equal(oneTruck.entries.length, 1);
  assert.equal(oneTruck.entries[0].week, 4);
  assert.equal(oneTruck.entries[0].weekStart, '2026-01-19');

  const allTrucks = findMaintenanceNotes('Show the last oil or service notes for all trucks', entries, trucks);
  assert.equal(allTrucks.entries.length, 2);
  assert.equal(allTrucks.selection.isSpecific, false);
});

test('Business Intelligence API rejects requests without an administrator session', async () => {
  const app = express();
  app.use((req, res, next) => { req.cookies = {}; next(); });
  app.use('/api/business-intelligence', require('../routes/business-intelligence'));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message }));
  const server = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/business-intelligence/catalog`);
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /authentication required/i);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('assistant history saves, reuses, lists, and deletes question-answer pairs', async () => {
  const app = express();
  const token = jwt.sign(
    { isAdmin: true },
    process.env.JWT_SECRET || 'fallback-jwt-secret',
    { expiresIn: '30m' }
  );
  app.use(express.json());
  app.use((req, res, next) => { req.cookies = { gr_auth: token }; next(); });
  app.use('/api/business-intelligence', require('../routes/business-intelligence'));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message }));
  const server = app.listen(0);
  const originals = {
    find: AssistantConversation.find,
    findOne: AssistantConversation.findOne,
    findOneAndUpdate: AssistantConversation.findOneAndUpdate,
    findById: AssistantConversation.findById,
    findByIdAndDelete: AssistantConversation.findByIdAndDelete,
    deleteMany: AssistantConversation.deleteMany,
    countDocuments: AssistantConversation.countDocuments
  };
  const conversationId = '507f1f77bcf86cd799439011';
  const conversations = [];
  const makeQuery = value => {
    const query = {
      select() { return query; },
      sort() { return query; },
      skip() { return query; },
      limit() { return query; },
      lean() { return Promise.resolve(value); }
    };
    return query;
  };
  const matching = filter => conversations.find(item =>
    item.normalizedQuestion === filter.normalizedQuestion
  );
  AssistantConversation.find = () => makeQuery(conversations);
  AssistantConversation.findOne = filter => makeQuery(matching(filter) || null);
  AssistantConversation.findOneAndUpdate = (filter, update) => {
    let item = matching(filter);
    if (!item) {
      item = {
        _id: conversationId,
        ...update.$setOnInsert,
        createdAt: new Date('2026-12-08T00:00:00Z')
      };
      conversations.push(item);
    }
    return makeQuery(item);
  };
  AssistantConversation.findById = id => makeQuery(
    conversations.find(item => String(item._id) === String(id)) || null
  );
  AssistantConversation.findByIdAndDelete = async id => {
    const index = conversations.findIndex(item => String(item._id) === String(id));
    if (index < 0) return null;
    return conversations.splice(index, 1)[0];
  };
  AssistantConversation.deleteMany = async () => {
    const deletedCount = conversations.length;
    conversations.length = 0;
    return { deletedCount };
  };
  AssistantConversation.countDocuments = async () => conversations.length;
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/business-intelligence/assistant-history`;
    const result = { topic: 'system-assistant', answer: 'The saved answer.' };
    const saveResponse = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'How did revenue change?', result })
    });
    assert.equal(saveResponse.status, 201);

    const lookupResponse = await fetch(`${baseUrl}/lookup?question=${encodeURIComponent('HOW DID REVENUE CHANGE?!')}`);
    assert.equal(lookupResponse.status, 200);
    assert.equal((await lookupResponse.json()).item.result.answer, 'The saved answer.');

    const listResponse = await fetch(baseUrl);
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json();
    assert.equal(list.total, 1);
    assert.equal(list.items[0].question, 'How did revenue change?');
    assert.equal(list.hasMore, false);

    const duplicateResponse = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'HOW DID REVENUE CHANGE?!', result })
    });
    assert.equal(duplicateResponse.status, 201);
    assert.equal(conversations.length, 1);

    const deleteResponse = await fetch(`${baseUrl}/${conversationId}`, { method: 'DELETE' });
    assert.equal(deleteResponse.status, 200);
    assert.equal((await deleteResponse.json()).success, true);
    assert.equal(conversations.length, 0);
  } finally {
    AssistantConversation.find = originals.find;
    AssistantConversation.findOne = originals.findOne;
    AssistantConversation.findOneAndUpdate = originals.findOneAndUpdate;
    AssistantConversation.findById = originals.findById;
    AssistantConversation.findByIdAndDelete = originals.findByIdAndDelete;
    AssistantConversation.deleteMany = originals.deleteMany;
    AssistantConversation.countDocuments = originals.countDocuments;
    await new Promise(resolve => server.close(resolve));
  }
});

test('explicit image requests use the local image generator without calling Ollama', async () => {
  const app = express();
  const token = jwt.sign(
    { isAdmin: true },
    process.env.JWT_SECRET || 'fallback-jwt-secret',
    { expiresIn: '30m' }
  );
  app.use(express.json());
  app.use((req, res, next) => { req.cookies = { gr_auth: token }; next(); });
  app.use('/api/business-intelligence', require('../routes/business-intelligence'));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message }));
  const server = app.listen(0);
  const originalFetch = global.fetch;
  const originalGenerateImage = localImageGenerator.generateImage;
  const originalReadImage = localImageGenerator.readImage;
  const question = 'Create images of a blue truck at sunrise.';
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  localImageGenerator.generateImage = async prompt => {
    assert.equal(prompt, question);
    return { imageId: '4a0f4ba3-3959-4c73-9540-887746bc0192', width: 512, height: 512 };
  };
  localImageGenerator.readImage = async imageId => {
    assert.equal(imageId, '4a0f4ba3-3959-4c73-9540-887746bc0192');
    return png;
  };
  try {
    global.fetch = () => { throw new Error('Image requests must not call Ollama or another external AI service'); };
    const response = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question })
      }
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.topic, 'generated-image');
    assert.equal(result.imageId, '4a0f4ba3-3959-4c73-9540-887746bc0192');
    assert.equal(result.width, 512);
    assert.match(result.answer, /generated locally/i);

    const imageResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/images/${result.imageId}`
    );
    assert.equal(imageResponse.status, 200);
    assert.match(imageResponse.headers.get('content-type'), /image\/png/);
    assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png);
  } finally {
    global.fetch = originalFetch;
    localImageGenerator.generateImage = originalGenerateImage;
    localImageGenerator.readImage = originalReadImage;
    await new Promise(resolve => server.close(resolve));
  }
});

test('local image generation saves validated PNG output and serves it from a loopback-only server', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gr-bi-image-'));
  const paths = {
    serverPath: path.join(directory, 'sd-server.exe'),
    modelPath: path.join(directory, 'model.gguf'),
    outputDir: path.join(directory, 'generated'),
    backend: 'cpu'
  };
  await fs.writeFile(paths.serverPath, '');
  await fs.writeFile(paths.modelPath, '');
  const child = new EventEmitter();
  child.exitCode = null;
  child.stderr = new PassThrough();
  child.kill = () => {
    child.exitCode = 0;
    child.emit('exit', 0);
    return true;
  };
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
  const requests = [];
  const generator = createLocalImageGenerator({
    paths,
    spawn: (executable, args, settings) => {
      assert.equal(executable, paths.serverPath);
      assert.deepEqual(args.slice(0, 2), ['--listen-ip', '127.0.0.1']);
      assert.ok(args.includes(paths.modelPath));
      assert.equal(args[args.indexOf('--backend') + 1], 'cpu');
      assert.equal(settings.windowsHide, true);
      return child;
    },
    fetch: async (url, options = {}) => {
      requests.push({ url: String(url), options });
      if (String(url).endsWith('/sdcpp/v1/capabilities')) {
        return { ok: true, status: 200 };
      }
      return new Response(JSON.stringify({ images: [png.toString('base64')] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  });
  try {
    const image = await generator.generateImage('a blue truck at sunrise');
    assert.equal(image.width, 512);
    assert.equal(image.height, 512);
    assert.match(image.imageId, /^[0-9a-f-]{36}$/i);
    assert.ok(requests.every(request => request.url.startsWith('http://127.0.0.1:')));
    const generation = requests.find(request => request.url.endsWith('/sdapi/v1/txt2img'));
    const requestBody = JSON.parse(generation.options.body);
    assert.equal(requestBody.prompt, 'a blue truck at sunrise');
    assert.equal(requestBody.steps, 1);
    assert.equal(requestBody.cfg_scale, 1);
    assert.deepEqual(await generator.readImage(image.imageId), png);
    await generator.deleteImage(image.imageId);
    await assert.rejects(generator.readImage(image.imageId), /Generated image not found/);
  } finally {
    generator.stop();
    await fs.rm(directory, { recursive: true, force: true });
  }
  const defaults = resolvePaths({ LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' }, 'win32');
  assert.equal(defaults.backend, 'cpu');
  assert.equal(defaults.modelPath, path.join(
    'C:\\Users\\test\\AppData\\Local', 'GR-Transport', 'image-gen', 'models', 'sdxs-512-q8_0.gguf'
  ));
});

test('system assistant answers dashboard pulse and spreadsheet questions with local grounded context', async () => {
  const app = express();
  const token = jwt.sign(
    { isAdmin: true },
    process.env.JWT_SECRET || 'fallback-jwt-secret',
    { expiresIn: '30m' }
  );
  app.use(express.json());
  app.use((req, res, next) => { req.cookies = { gr_auth: token }; next(); });
  app.use('/api/business-intelligence', require('../routes/business-intelligence'));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message }));
  const server = app.listen(0);
  const originalFetch = global.fetch;
  const models = [
    Truck, DriverRecord, DriverDocument, YearEntry, MonthlyEntry, WeeklyEntry, ExpenseBreakdown,
    SalaryPayment, QuarterlyTax, Equipment, Contract, GeneratedReport, ReferenceFile, Trash
  ];
  const originals = models.map(model => ({ model, find: model.find, aggregate: model.aggregate }));
  const makeQuery = rows => {
    const query = {
      select() { return query; },
      sort() { return query; },
      limit() { return query; },
      lean() { return Promise.resolve(rows); }
    };
    return query;
  };
  models.forEach(model => {
    model.find = () => makeQuery([]);
    model.aggregate = async pipeline => {
      const group = pipeline.find(stage => stage.$group)?.$group;
      if (model === YearEntry && group?._id === '$year') {
        return [
          { _id: 2025, gross: 1000, expenses: 300, net: 700, weeks: 40 },
          { _id: 2026, gross: 1200, expenses: 350, net: 850, weeks: 45 }
        ];
      }
      if (model === YearEntry && group?._id?.truckId) {
        assert.equal(pipeline.some(stage => stage.$limit), false);
        return Array.from({ length: 70 }, (_, index) => ({
          _id: { year: 2026, truckId: `TR-${index + 1}` },
          gross: 1200, expenses: 350, net: 850, weeks: 45
        }));
      }
      if (model === MonthlyEntry) {
        return [
          { _id: { year: 2025, month: 'Jan' }, gross: 400, expenses: 100 },
          { _id: { year: 2026, month: 'Jan' }, gross: 500, expenses: 120 },
          { _id: { year: 2026, month: 'Feb' }, gross: 700, expenses: 230 }
        ];
      }
      if (model === WeeklyEntry && group?._id === '$week') {
        return [{ _id: 22, gross: 100, expenses: 30 }, { _id: 23, gross: 150, expenses: 40 }];
      }
      if (model === WeeklyEntry && group?._id?.truckId) {
        return [{ _id: { year: 2026, truckId: 'TR-1' }, weeksRecorded: 2, gross: 250, expenses: 70, daysWorked: 5 }];
      }
      if (model === SalaryPayment) return [{ _id: 2026, amount: 80, payments: 1 }];
      return [];
    };
  });
  let ollamaRequest;
  global.fetch = async (url, options) => {
    if (String(url).endsWith('/api/chat')) {
      ollamaRequest = JSON.parse(options.body);
      return new Response(JSON.stringify({
        message: {
          content: JSON.stringify({
            answer: 'Weekly Pulse compares the latest two weeks with recorded activity and shows gross income, expenses, and net separately.',
            details: [{ label: 'Weekly Pulse', value: 'Week 22 vs Week 23; net is gross less expenses.' }],
            limitations: []
          })
        }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return originalFetch(url, options);
  };
  try {
    const response = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Explain Dashboard Pulse and what the Weekly Entry sheet records for performance.' })
      }
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.topic, 'system-assistant');
    assert.match(result.answer, /latest two weeks/);
    assert.ok(result.details.length);
    assert.ok(result.links.some(item => item.label === 'Dashboard'));
    assert.ok(result.links.some(item => item.label === 'Weekly Entry'));
    assert.match(ollamaRequest.messages[0].content, /Year Spreadsheet/);
    assert.match(ollamaRequest.messages[0].content, /Reports Data Management/);
    assert.match(ollamaRequest.messages[0].content, /browse 15 rows per page/);
    assert.match(ollamaRequest.messages[0].content, /"truckId":"TR-70"/);
    assert.match(ollamaRequest.messages[0].content, /Weekly Pulse compares the latest two non-empty ISO weeks/);
    assert.match(ollamaRequest.messages[0].content, /"dashboardExpenses":430/);
    assert.match(ollamaRequest.messages[0].content, /"reportCatalogue"/);
    assert.match(ollamaRequest.messages[0].content, /Private security settings and credentials are never included/);
    assert.equal(ollamaRequest.messages[1].content, 'Explain Dashboard Pulse and what the Weekly Entry sheet records for performance.');

    const dataManagementResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Where can I find Data Management?' })
      }
    );
    assert.equal(dataManagementResponse.status, 200);
    const dataManagementResult = await dataManagementResponse.json();
    assert.equal(dataManagementResult.topic, 'system-assistant');
    assert.ok(dataManagementResult.links.some(item => item.label === 'Dashboard Data Management'));
    assert.ok(dataManagementResult.links.some(item => item.label === 'Reports Data Management'));
    assert.match(ollamaRequest.messages[0].content, /select a year to show its weekly records for all trucks/i);

    const dataManagementDescriptionResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'What does Data Management do?' })
      }
    );
    assert.equal(dataManagementDescriptionResponse.status, 200);
    const dataManagementDescription = await dataManagementDescriptionResponse.json();
    assert.equal(dataManagementDescription.topic, 'system-assistant');
    assert.ok(dataManagementDescription.links.some(item => item.label === 'Dashboard Data Management'));
    assert.ok(dataManagementDescription.links.some(item => item.label === 'Reports Data Management'));
    assert.equal(ollamaRequest.messages[1].content, 'What does Data Management do?');

    const maintenanceResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Explain what the maintenance log on the Equipment page means.' })
      }
    );
    assert.equal(maintenanceResponse.status, 200);
    assert.equal((await maintenanceResponse.json()).topic, 'system-assistant');
    assert.equal(ollamaRequest.messages[1].content, 'Explain what the maintenance log on the Equipment page means.');

    global.fetch = async () => new Response('', { status: 404 });
    const unavailableResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'How do I use the Equipment Hire contracts page?' })
      }
    );
    assert.equal(unavailableResponse.status, 503);
    assert.match((await unavailableResponse.json()).error, /not installed.*ollama pull/i);
  } finally {
    global.fetch = originalFetch;
    originals.forEach(({ model, find, aggregate }) => {
      model.find = find;
      model.aggregate = aggregate;
    });
    await new Promise(resolve => server.close(resolve));
  }
});

test('truck spreadsheet questions return the complete saved year row and weekly source entries', async () => {
  const app = express();
  const token = jwt.sign(
    { isAdmin: true },
    process.env.JWT_SECRET || 'fallback-jwt-secret',
    { expiresIn: '30m' }
  );
  app.use(express.json());
  app.use((req, res, next) => { req.cookies = { gr_auth: token }; next(); });
  app.use('/api/business-intelligence', require('../routes/business-intelligence'));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message }));
  const server = app.listen(0);
  const originalFetch = global.fetch;
  const originals = {
    truckFind: Truck.find,
    yearFindOne: YearEntry.findOne,
    weeklyFind: WeeklyEntry.find,
    monthlyFind: MonthlyEntry.find,
    expenseFindOne: ExpenseBreakdown.findOne,
    salaryFind: SalaryPayment.find,
    taxFind: QuarterlyTax.find
  };
  const makeQuery = rows => {
    const query = {
      select() { return query; },
      sort() { return query; },
      lean() { return Promise.resolve(rows); }
    };
    return query;
  };
  const weeklyRows = Array.from({ length: 45 }, (_, index) => ({
    week: index + 1,
    daysWorked: 5,
    gross: 100 + index,
    maint: 10,
    other: 5,
    notes: `Week ${index + 1} note`,
    remarks: ''
  }));
  Truck.find = () => makeQuery([
    { truckId: 'TR-1', driver: 'Short match' },
    { truckId: 'TR-12', driver: 'Recorded driver', cost: { insurance: 250 } },
    { truckId: 'GW 1568-22 OLD', driver: 'Oliver/Samuel', cost: { insurance: 300 } },
    { truckId: 'GX 4502-22 NEW', driver: 'Emmanuel Agoe', cost: { insurance: 350 } },
    { truckId: 'GM 5312-26 BLUE (MR. TANG)', driver: 'Mr. Tetteh Jehoshaphat Kweite', cost: { insurance: 34000 } }
  ]);
  YearEntry.findOne = filter => {
    assert.ok(['TR-12', 'GW 1568-22 OLD', 'GM 5312-26 BLUE (MR. TANG)'].includes(filter.truckId));
    assert.ok([2024, 2025, 2026].includes(filter.year));
    return makeQuery({
      truckId: filter.truckId, year: filter.year, gross: 5000, exp: 1200, net: 3800, weeks: 45
    });
  };
  WeeklyEntry.find = filter => {
    assert.ok(['TR-12', 'GW 1568-22 OLD', 'GM 5312-26 BLUE (MR. TANG)'].includes(filter.truckId));
    assert.ok([2024, 2025, 2026].includes(filter.year));
    return makeQuery(weeklyRows);
  };
  MonthlyEntry.find = filter => {
    assert.ok([2024, 2025, 2026].includes(filter.year));
    return makeQuery([
      { truckId: '_fleet', year: filter.year, month: 'Jan', gross: 300, exp: 50 },
      { truckId: '_fleet', year: filter.year, month: 'Feb', gross: 400, exp: 70 }
    ]);
  };
  ExpenseBreakdown.findOne = filter => {
    assert.ok([2024, 2025, 2026].includes(filter.year));
    return makeQuery({ year: filter.year, maint: 500, other: 300, supervisorSalary: 900 });
  };
  SalaryPayment.find = filter => {
    assert.ok([2024, 2025, 2026].includes(filter.year));
    return makeQuery([{ truckId: '_fleet', year: filter.year, datePaid: `${filter.year}-06-01`, amount: 450, note: 'Salary' }]);
  };
  QuarterlyTax.find = filter => {
    assert.ok(['_fleet'].includes(filter.truckId));
    assert.ok([2024, 2025, 2026].includes(filter.year));
    return makeQuery([{ year: filter.year, quarter: 2, amount: 200 }]);
  };
  try {
    global.fetch = () => { throw new Error('A direct spreadsheet lookup must not call the AI service'); };
    const response = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Show the Year Spreadsheet for truck TR-12 in 2024.' })
      }
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.topic, 'truck-spreadsheet');
    assert.equal(result.annualEntry.truckId, 'TR-12');
    assert.equal(result.annualEntry.driver, 'Recorded driver');
    assert.equal(result.annualEntry.insurance, 250);
    assert.equal(result.weeklyEntries.length, 45);
    assert.equal(result.weeklyEntries[0].week, 1);
    assert.equal(result.weeklyEntries[44].week, 45);
    assert.equal(result.monthlyRecords.length, 2);
    assert.equal(result.expenseBreakdown.supervisorSalary, 450);
    assert.equal(result.salaryPayments.length, 1);
    assert.equal(result.quarterlyTaxes.length, 1);
    assert.deepEqual(result.limitations, []);

    const oldTruckResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Show the year data for the 22 old truck for 2025.' })
      }
    );
    assert.equal(oldTruckResponse.status, 200);
    const oldTruckResult = await oldTruckResponse.json();
    assert.equal(oldTruckResult.topic, 'truck-spreadsheet');
    assert.equal(oldTruckResult.annualEntry.truckId, 'GW 1568-22 OLD');
    assert.equal(oldTruckResult.annualEntry.year, 2025);
    assert.equal(oldTruckResult.weeklyEntries.length, 45);

    const mrTangResponse = await originalFetch(
      `http://127.0.0.1:${server.address().port}/api/business-intelligence/ask`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Show the 26 (Mr. Tang) spreadsheet for 2026.' })
      }
    );
    assert.equal(mrTangResponse.status, 200);
    const mrTangResult = await mrTangResponse.json();
    assert.equal(mrTangResult.topic, 'truck-spreadsheet');
    assert.equal(mrTangResult.annualEntry.truckId, 'GM 5312-26 BLUE (MR. TANG)');
    assert.equal(mrTangResult.annualEntry.year, 2026);
  } finally {
    global.fetch = originalFetch;
    Truck.find = originals.truckFind;
    YearEntry.findOne = originals.yearFindOne;
    WeeklyEntry.find = originals.weeklyFind;
    MonthlyEntry.find = originals.monthlyFind;
    ExpenseBreakdown.findOne = originals.expenseFindOne;
    SalaryPayment.find = originals.salaryFind;
    QuarterlyTax.find = originals.taxFind;
    await new Promise(resolve => server.close(resolve));
  }
});

test('AI proofreading uses the local model and returns spelling and grammar suggestions', async () => {
  const app = express();
  const token = jwt.sign(
    { isAdmin: true },
    process.env.JWT_SECRET || 'fallback-jwt-secret',
    { expiresIn: '30m' }
  );
  app.use(express.json());
  app.use((req, res, next) => {
    req.cookies = { gr_auth: token };
    next();
  });
  app.use('/api/business-intelligence', require('../routes/business-intelligence'));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message }));
  const server = app.listen(0);
  const originalFetch = global.fetch;
  const proofread = {
    correctedText: 'The truck has good performance.',
    issues: [
      { type: 'grammar', original: 'truck have', suggestion: 'truck has', explanation: 'Subject and verb agree.' },
      { type: 'spelling', original: 'performace', suggestion: 'performance', explanation: 'Correct spelling.' }
    ]
  };
  try {
    global.fetch = async (url, options) => {
      assert.equal(String(url), new URL('/api/chat', process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').toString());
      const request = JSON.parse(options.body);
      assert.equal(request.model, process.env.OLLAMA_MODEL || 'qwen2.5:3b');
      assert.equal(request.messages[1].content, 'The truck have good performace.');
      return new Response(JSON.stringify({ message: { content: JSON.stringify(proofread) } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };
    const request = (text) => originalFetch(`http://127.0.0.1:${server.address().port}/api/business-intelligence/proofread`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const response = await request('The truck have good performace.');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), proofread);
    assert.equal((await request('')).status, 400);
    assert.equal((await request('x'.repeat(1001))).status, 400);
    global.fetch = async () => { throw new TypeError('fetch failed'); };
    const unavailable = await request('Please check this sentence.');
    assert.equal(unavailable.status, 503);
    assert.match((await unavailable.json()).error, /local AI service could not be reached/i);
  } finally {
    global.fetch = originalFetch;
    await new Promise(resolve => server.close(resolve));
  }
});

test('linear forecast predicts the next period and requires at least three observations', () => {
  const short = forecastFromSeries([{ period: '2026-01', revenue: 10 }, { period: '2026-02', revenue: 20 }]);
  assert.equal(short.available, false);
  const result = forecastFromSeries([
    { period: '2026-01', revenue: 100 },
    { period: '2026-02', revenue: 120 },
    { period: '2026-03', revenue: 140 }
  ]);
  assert.equal(result.available, true);
  assert.equal(result.monthlyBase, 160);
  assert.equal(result.monthlyLow, 160);
});

test('Excel and Word exports contain complete report sections and data', async () => {
  const report = {
    title: 'Unit Test Report',
    category: 'Business Performance Reports',
    generatedAt: '2026-12-07T12:00:00.000Z',
    parameters: { startDate: '2026-11-01', endDate: '2026-11-30', businessUnit: 'fleet', product: 'all', detail: 'detailed' },
    findings: ['Revenue increased.'],
    metrics: [{ key: 'revenue', label: 'Revenue', value: 500, format: 'currency', note: 'Actual records' }],
    records: [{ unit: 'TR-1', revenue: 500, expenses: 200, operatingNet: 300, marginPercent: 60 }],
    customers: [{ customer: 'Test Client', contracts: 1, payments: 500 }],
    series: [{ period: '2026-11', revenue: 500, expenses: 200, profit: 300 }],
    salaryPayments: [{ datePaid: '2026-11-15', year: 2026, amount: 125, note: 'Supervisor payment' }],
    narrative: {
      executiveSummary: ['Revenue increased.'],
      introduction: ['Scope: November 2026.'],
      methodology: ['Weekly fleet records were used.'],
      analysis: ['Revenue increased by 10%.'],
      opportunities: ['Review the driver utilization trend.'],
      riskAssessment: ['Costs rose during the period.'],
      conclusion: ['Operating results require follow-up.']
    },
    recommendations: ['Review the recorded cost trend.'],
    warnings: ['No competitor information is available.'],
    framework: null,
    comparison: null,
    outline: []
  };
  const excelBuffer = buildExcelWorkbook(report);
  const workbook = XLSX.read(excelBuffer, { type: 'buffer', cellStyles: true });
  const excelFiles = unzipSync(excelBuffer);
  assert.ok(workbook.SheetNames.includes('Metrics'));
  assert.ok(workbook.SheetNames.includes('Customers'));
  assert.ok(workbook.SheetNames.includes('Salary Payments'));
  const metricRows = XLSX.utils.sheet_to_json(workbook.Sheets.Metrics);
  assert.equal(metricRows[0].Value, 500);
  const metricSheetXml = new TextDecoder().decode(excelFiles['xl/worksheets/sheet2.xml']);
  const reportSheetXml = new TextDecoder().decode(excelFiles['xl/worksheets/sheet1.xml']);
  assert.ok(excelFiles['xl/styles.xml']);
  assert.match(metricSheetXml, /<pane ySplit="1" topLeftCell="A2"/);
  assert.match(metricSheetXml, /<autoFilter ref="A1:D2"\/>/);
  assert.match(metricSheetXml, /<c r="A1" s="1"/);
  assert.match(metricSheetXml, /<col min="1" max="1" width="\d+"/);
  assert.match(reportSheetXml, /<col min="2" max="2" width="80"/);
  assert.match(reportSheetXml, /<c r="B1" s="5"/);
  assert.ok(excelFiles['xl/drawings/drawing1.xml']);
  assert.ok(excelFiles['xl/media/trend-chart.png']);

  const wordBuffer = await Packer.toBuffer(buildWordDocument(report));
  const wordFiles = unzipSync(wordBuffer);
  const documentXml = new TextDecoder().decode(wordFiles['word/document.xml']);
  assert.match(documentXml, /Unit Test Report/);
  assert.match(documentXml, /Management Recommendations/);
  assert.match(documentXml, /Conclusion/);
  assert.match(documentXml, /Supervisor Salary Payment Schedule/);
  assert.match(documentXml, /2026-11-15/);
  assert.match(documentXml, /No competitor information is available/);
  assert.match(documentXml, /w:drawing/);
  assert.ok(Object.keys(wordFiles).some(name => /^word\/media\/image\d+\.png$/.test(name)));
  assert.equal(Object.keys(wordFiles).some(name => /^word\/media\/image\d+\.svg$/.test(name)), false);
  assert.match(new TextDecoder().decode(wordFiles['word/_rels/document.xml.rels']), /media\/image\d+\.png/);
});
