/** Standalone test client, NOT the DALICheck application. Only mutates its labeled demo SKU. */
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';
import { DaliStockClient } from '../integrations/dalistock-client.mjs';
try {
  const file = process.env.STOCK_CLIENT_ENV || '.local-integrations/dalicheck.env';
  const config = parseEnv(fs.readFileSync(file, 'utf8'));
  const client = new DaliStockClient({
    baseUrl: config.STOCK_API_BASE_URL,
    token: config.STOCK_API_TOKEN,
  });
  console.log('Standalone DALICheck API test client — not a real quality finding.');
  console.log('Health:', JSON.stringify(await client.health()));
  console.log('Branches:', JSON.stringify(await client.branches()));
  const query = { branchCode: config.STOCK_BRANCH_CODE, sku: 'DEMO-QUALITY-001' };
  const before = (await client.inventory(query)).data[0];
  if (!before)
    throw new Error('Run npm run integration:setup to create the labeled demo inventory.');
  console.log('Current demo stock:', before.stock);
  if (!process.argv.includes('--apply'))
    console.log(
      'Read-only check passed. Add -- --apply to remove five demo units and retry the same event.',
    );
  else {
    const eventFile = path.join(path.dirname(file), 'demo-quality-removal.json');
    let event;
    if (fs.existsSync(eventFile)) event = JSON.parse(fs.readFileSync(eventFile, 'utf8'));
    else {
      event = {
        schemaVersion: 1,
        eventId: `defense-${randomUUID()}`,
        branchCode: config.STOCK_BRANCH_CODE,
        sku: 'DEMO-QUALITY-001',
        quantityDelta: -5,
        reasonCode: 'EXPIRED_REMOVAL',
        sourceReference: 'DEMO-QC-001',
        occurredAt: new Date().toISOString(),
      };
      fs.writeFileSync(eventFile, JSON.stringify(event, null, 2) + '\n', { flag: 'wx' });
    }
    if (event.sku !== 'DEMO-QUALITY-001')
      throw new Error('Demo client refuses to modify a real SKU.');
    const first = await client.removeStock(event);
    console.log('Saved result:', JSON.stringify(first));
    const afterFirst = (await client.inventory(query)).data[0];
    const second = await client.removeStock(event);
    console.log('Retry result:', JSON.stringify(second));
    const after = (await client.inventory(query)).data[0];
    if (
      !second.duplicate ||
      second.movementRef !== first.movementRef ||
      after.stock !== afterFirst.stock
    )
      throw new Error('Retry/balance verification failed.');
    console.log('Final demo stock:', after.stock, '— retry produced no second deduction.');
    console.log(
      'Show the administrator Connections and Activity log pages in Stock, then click Refresh data.',
    );
  }
} catch (error) {
  console.error('Demo failed:', error.message);
  process.exitCode = 1;
}
