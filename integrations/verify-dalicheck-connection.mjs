/** Run on the DALICheck laptop with Node.js 20.12+ and its server .env. */
import fs from 'node:fs';
import path from 'node:path';

const report = {
  checkedAt: new Date().toISOString(),
  executedOn:
    process.env.CONNECTION_TEST_LAPTOP ||
    'Record which laptop ran this script when sharing the result.',
  checks: [],
  passed: false,
};

const argumentsList = process.argv.slice(2);
const reportIndex = argumentsList.indexOf('--report');
const reportPath = reportIndex >= 0 ? argumentsList[reportIndex + 1] : null;

try {
  if (reportIndex >= 0 && (!reportPath || reportPath.startsWith('--'))) {
    throw new Error('Supply a file path after --report.');
  }

  const baseUrl = process.env.DALISTOCK_BASE_URL || process.env.STOCK_API_BASE_URL;
  const key = process.env.INTEGRATION_API_KEY || process.env.DALICHECK_API_KEY;
  if (!baseUrl || !key) {
    throw new Error('Configure DALISTOCK_BASE_URL and INTEGRATION_API_KEY in the server .env.');
  }

  const origin = new URL(baseUrl);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  ) {
    throw new Error(
      'DALISTOCK_BASE_URL must be an HTTP(S) origin, for example http://10.183.59.144:3000.',
    );
  }
  report.stockBaseUrl = origin.origin;

  async function read(endpoint) {
    const response = await fetch(new URL('/api/integration/v1' + endpoint, origin), {
      headers: { 'X-API-Key': key, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(`Expected JSON from ${endpoint}, received HTTP ${response.status}.`);
    }
    const body = await response.json();
    if (!response.ok || body.ok === false) {
      const error = new Error(
        `HTTP ${response.status} from ${endpoint}. Check the endpoint, credential and branch permissions.`,
      );
      error.code = body.error?.code || 'API_ERROR';
      throw error;
    }
    return body;
  }

  const health = await read('/health');
  if (
    health.service !== 'DALIStock' ||
    health.schemaVersion !== 1 ||
    health.source !== 'DALICheck'
  ) {
    throw new Error('Health response must identify DALIStock v1 and a DALICheck credential.');
  }
  report.checks.push({ name: 'health and authentication', passed: true, source: health.source });

  const branchCode = process.env.STOCK_BRANCH_CODE || 'BR-001';
  const sku = process.env.STOCK_DEMO_SKU || 'DEMO-QUALITY-001';
  const branches = await read('/branches?' + new URLSearchParams({ code: branchCode }));
  if (!branches.data?.some((branch) => branch.branchCode === branchCode)) {
    throw new Error(
      'The requested branch was not returned. Confirm its mapping and credential scope.',
    );
  }
  report.checks.push({ name: 'branch lookup', passed: true, branchCode });

  const catalog = await read('/products?' + new URLSearchParams({ sku }));
  if (!catalog.data?.some((product) => product.sku === sku)) {
    throw new Error('The requested SKU was not returned. Confirm the catalog mapping.');
  }
  report.checks.push({ name: 'product lookup', passed: true, sku });

  const inventory = await read('/inventory?' + new URLSearchParams({ branchCode, sku }));
  const item = inventory.data?.find((item) => item.branchCode === branchCode && item.sku === sku);
  if (!item || !Number.isInteger(item.stock) || item.stock < 0) {
    throw new Error(
      'Inventory lookup must return the requested branch/SKU and a valid stock count.',
    );
  }
  report.checks.push({
    name: 'inventory lookup',
    passed: true,
    branchCode,
    sku,
    stock: item.stock,
  });
  report.passed = true;
  report.scope = 'Authenticated read-only access from the laptop executing this script.';
  report.nextStep =
    'Wire DALICheck’s explicit approved-removal action and persistent outgoing event to the Stock API, then demonstrate the resulting movement.';
} catch (error) {
  report.error = {
    code: error.cause?.code || error.code || error.name,
    message: error.message,
  };
  process.exitCode = 1;
}

console.log(JSON.stringify(report, null, 2));
if (reportPath && !reportPath.startsWith('--')) {
  fs.mkdirSync(path.dirname(path.resolve(reportPath)), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
}
