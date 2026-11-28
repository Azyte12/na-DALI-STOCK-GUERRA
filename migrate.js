import mysql from 'mysql2/promise';
import { DataTypes } from 'sequelize';
import { databaseConfig as db } from './config/env.js';
import { sequelize, Branch } from './models/inventoryModels.js';
let connection;
try {
  if (!/^[a-zA-Z0-9_]+$/.test(db.database))
    throw new Error('DB_NAME must contain only letters, numbers and underscores.');
  connection = await mysql.createConnection({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    connectTimeout: 5000,
  });
  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await sequelize.authenticate();
  const qi = sequelize.getQueryInterface(),
    tables = await qi.showAllTables();
  if (tables.some((table) => String(table).toLowerCase() === 'users')) {
    const columns = await qi.describeTable('Users');
    if (!columns.branchId)
      await qi.addColumn('Users', 'branchId', { type: DataTypes.INTEGER, allowNull: true });
  }
  await sequelize.sync();
  const branchColumns = await qi.describeTable('Branches');
  if (!branchColumns.code)
    await qi.addColumn('Branches', 'code', { type: DataTypes.STRING(32), allowNull: true });
  for (const branch of await Branch.findAll({ order: [['id', 'ASC']] })) {
    if (!branch.code) await branch.update({ code: `BR-${String(branch.id).padStart(3, '0')}` });
  }
  const branchIndexes = await qi.showIndex('Branches');
  if (
    !branchIndexes.some(
      (index) => index.unique && index.fields.length === 1 && index.fields[0].attribute === 'code',
    )
  ) {
    await qi.addIndex('Branches', ['code'], { unique: true, name: 'branches_code_unique' });
  }
  for (const table of ['StockMovements', 'AuditLogs']) {
    const columns = await qi.describeTable(table);
    if (!columns.integrationClientId)
      await qi.addColumn(table, 'integrationClientId', {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'IntegrationClients', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      });
    if (!columns.userId.allowNull)
      await qi.changeColumn(table, 'userId', { type: DataTypes.INTEGER, allowNull: true });
  }
  const movementColumns = await qi.describeTable('StockMovements');
  if (
    !movementColumns.type.type.includes('Integration') ||
    !movementColumns.type.type.includes('Return')
  ) {
    await qi.changeColumn('StockMovements', 'type', {
      type: DataTypes.ENUM('Opening', 'Delivery', 'Adjustment', 'Return', 'Integration'),
      allowNull: false,
    });
  }
  const requestColumns = await qi.describeTable('ReplenishmentRequests');
  if (!requestColumns.status.type.includes('Returned')) {
    await qi.changeColumn('ReplenishmentRequests', 'status', {
      type: DataTypes.ENUM(
        'Pending approval',
        'Approved',
        'Rejected',
        'Ordered',
        'Partially received',
        'Completed',
        'Returned',
      ),
      allowNull: false,
      defaultValue: 'Pending approval',
    });
  }
  const requestItemColumns = await qi.describeTable('RequestItems');
  if (!requestItemColumns.returned) {
    await qi.addColumn('RequestItems', 'returned', {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      defaultValue: 0,
    });
  }
  for (const [name, definition] of Object.entries({
    reason: { type: DataTypes.STRING(200), allowNull: true },
    beforeStock: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    afterStock: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    adjustmentKey: { type: DataTypes.UUID, allowNull: true },
  })) {
    if (!movementColumns[name]) await qi.addColumn('StockMovements', name, definition);
  }
  const movementIndexes = await qi.showIndex('StockMovements');
  if (
    !movementIndexes.some(
      (index) =>
        index.unique && index.fields.length === 1 && index.fields[0].attribute === 'adjustmentKey',
    )
  ) {
    await qi.addIndex('StockMovements', ['adjustmentKey'], {
      unique: true,
      name: 'stock_movements_adjustment_key_unique',
    });
  }
  const indexes = await qi.showIndex('Users');
  if (
    !indexes.some(
      (index) => index.unique && index.fields.length === 1 && index.fields[0].attribute === 'email',
    )
  ) {
    await qi.addIndex('Users', ['email'], { unique: true, name: 'users_email_unique' });
  }
  console.log(`Database ${db.database} is ready. Existing records were preserved.`);
} catch (error) {
  console.error('Database setup failed:', error.original?.code || error.code || error.message);
  process.exitCode = 1;
} finally {
  if (connection) await connection.end();
  await sequelize.close();
}
