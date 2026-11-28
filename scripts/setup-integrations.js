import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { sequelize, User, Branch, IntegrationClient } from '../models/inventoryModels.js';
import { createIntegrationClient, tokenHash } from '../services/integrationService.js';
import { addInventory } from '../services/inventoryService.js';

const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
}
const addresses = [
  ...new Set(
    Object.values(os.networkInterfaces())
      .flat()
      .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
      .map((i) => i.address),
  ),
];
const baseUrl = option(
  '--base-url',
  `http://${addresses.length === 1 ? addresses[0] : '127.0.0.1'}:${process.env.PORT || 3000}`,
);
const branchName = option('--branch', 'Calapan');
const selectedModule = option('--module', 'all');
try {
  if (!['all', 'DALICheck', 'DALIResolve'].includes(selectedModule))
    throw new Error('Use --module DALICheck or --module DALIResolve.');
  const origin = new URL(baseUrl);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error('Use a server origin such as http://192.168.1.20:3000');
  const admin = await User.findOne({ where: { role: 'admin' }, order: [['id', 'ASC']] });
  const branch = await Branch.findOne({ where: { name: branchName } });
  if (!admin || !branch?.code)
    throw new Error('Run migrations and create an administrator and branch first.');
  if (selectedModule !== 'DALIResolve' && process.env.DALICHECK_API_KEY) {
    const existingSharedKey = await IntegrationClient.findOne({
      where: { tokenHash: tokenHash(process.env.DALICHECK_API_KEY) },
    });
    if (existingSharedKey) {
      if (
        existingSharedKey.source !== 'DALICheck' ||
        !existingSharedKey.active ||
        !existingSharedKey.branchIds.includes(branch.id)
      )
        throw new Error(
          'The configured DALICheck key has a conflicting or revoked registration. Review it in Connections.',
        );
      console.log('DALICheck shared API key registration preserved.');
    } else {
      await createIntegrationClient(
        admin,
        { name: 'DALICheck shared local key', source: 'DALICheck', branchIds: [branch.id] },
        process.env.DALICHECK_API_KEY,
      );
      console.log('DALICheck .env API key registered for this branch (key not printed).');
    }
  }
  const directory = path.resolve('.local-integrations');
  fs.mkdirSync(directory, { recursive: true });
  for (const source of selectedModule === 'all' ? ['DALICheck', 'DALIResolve'] : [selectedModule]) {
    const file = path.join(directory, source.toLowerCase() + '.env');
    if (fs.existsSync(file)) {
      const existing = parseEnv(fs.readFileSync(file, 'utf8'));
      const id = existing.STOCK_API_TOKEN?.match(/^dstock_([a-f0-9-]{36})\./)?.[1];
      const client = id ? await IntegrationClient.findByPk(id) : null;
      if (!client?.active)
        throw new Error(
          `${source} credential is inactive. Create a new credential in Connections and update its private .env file.`,
        );
      if (client.source !== source || tokenHash(existing.STOCK_API_TOKEN) !== client.tokenHash)
        throw new Error(`${source} credential file does not match its saved client.`);
      if (!client.branchIds.includes(branch.id))
        throw new Error(
          `${source} credential is scoped to another branch; create the correct scope in Connections.`,
        );
      const updated = fs
        .readFileSync(file, 'utf8')
        .replace(/^STOCK_API_BASE_URL=.*$/m, `STOCK_API_BASE_URL=${origin.origin}`);
      fs.writeFileSync(file, updated);
      console.log(`${source}: existing credential preserved; base URL updated.`);
    } else {
      const { token } = await createIntegrationClient(admin, {
        name: `${source} local defense`,
        source,
        branchIds: [branch.id],
      });
      fs.writeFileSync(
        file,
        `# Private server-only credential. Never commit or put in browser JavaScript.\nSTOCK_API_BASE_URL=${origin.origin}\nSTOCK_API_TOKEN=${token}\nSTOCK_BRANCH_CODE=${branch.code}\nSTOCK_DEMO_SKU=DEMO-QUALITY-001\n`,
        { mode: 0o600, flag: 'wx' },
      );
      console.log(
        `${source}: credential saved to ${path.relative(process.cwd(), file)} (not printed).`,
      );
    }
  }
  try {
    await addInventory(admin, {
      name: 'Integration Demo Rice (sample only)',
      sku: 'DEMO-QUALITY-001',
      branch: branch.name,
      stock: 20,
      reorder: 10,
      price: 1,
    });
  } catch (error) {
    if (error.status !== 409 || !error.message.includes('already exists in that branch'))
      throw error;
  }
  console.log(
    `Demo SKU: DEMO-QUALITY-001, branch ${branch.code} (${branch.name}). Existing stock was not reset.`,
  );
  console.log(`API base URL: ${origin.origin}`);
  console.log(`Available LAN IPv4 addresses: ${addresses.join(', ') || 'none found'}`);
  console.log(
    'Copy only the matching private .env to each teammate through a private channel. Never copy the Stock database/admin .env.',
  );
  if (origin.hostname === '127.0.0.1' || origin.hostname === 'localhost')
    console.log('For other laptops, rerun with --base-url http://<this-laptop-LAN-IP>:3000.');
} catch (error) {
  console.error('Integration setup failed:', error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
