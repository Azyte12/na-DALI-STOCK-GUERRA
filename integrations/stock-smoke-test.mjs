/** Run on a teammate's laptop: node --env-file=.env integrations/stock-smoke-test.mjs */
import { DaliStockClient } from './dalistock-client.mjs';
try {
  const client = new DaliStockClient();
  const health = await client.health();
  console.log('DALIStock reachable. Credential source:', health.source);
  console.log('Allowed branches:', JSON.stringify((await client.branches()).data));
  const products = await client.products({ limit: 5 });
  console.log('Catalog lookup succeeded:', products.pagination.total, 'accessible products.');
  if (health.source === 'DALICheck') {
    const inventory = await client.inventory({
      ...(process.env.STOCK_BRANCH_CODE ? { branchCode: process.env.STOCK_BRANCH_CODE } : {}),
      limit: 5,
    });
    console.log('Branch inventory lookup succeeded:', JSON.stringify(inventory.data));
  }
  console.log('Read-only connectivity check passed. No stock was changed.');
} catch (error) {
  console.error(
    'DALIStock connectivity failed:',
    error.code || error.cause?.code || error.name,
    error.message,
  );
  process.exitCode = 1;
}
