import * as XLSX from 'xlsx';
import type {
  AuditLog,
  Expense,
  InventoryBeginningBalance,
  Order,
  Product,
  ProductIngredient,
  SalesLoss,
  Table,
} from '../types';

export interface DatabaseBackupPayload {
  version: number;
  exportedAt: string;
  products: Product[];
  tables: Table[];
  orders: Order[];
  expenses: Expense[];
  inventoryBalances: InventoryBeginningBalance[];
  salesLosses: SalesLoss[];
  auditLogs: AuditLog[];
}

export interface ParsedDatabaseImport {
  payload: DatabaseBackupPayload;
  counts: {
    products: number;
    tables: number;
    orders: number;
    expenses: number;
    inventoryBalances: number;
    salesLosses: number;
    auditLogs: number;
  };
  totalRecords: number;
  warnings: string[];
}

const SHEET_NAMES = {
  GUIDE: 'Instructions',
  BACKUP_INFO: 'Backup Info',
  PRODUCTS: 'Menu Items',
  TABLES: 'Tables',
  ORDERS: 'Orders',
  EXPENSES: 'Expenses',
  INVENTORY_BALANCES: 'Inventory Balances',
  SALES_LOSSES: 'Sales Losses',
  AUDIT_LOGS: 'Audit Logs',
} as const;

const VALID_TABLE_STATUSES = new Set<Table['status']>(['Empty', 'Reserved', 'Occupied']);
const VALID_PAYMENT_METHODS = new Set<Order['paymentMethod']>([
  'cash',
  'gcash',
  'bank_transfer',
  'debit_credit',
]);
const VALID_PAYMENT_STATUSES = new Set<NonNullable<Order['paymentStatus']>>([
  'pending',
  'awaiting_cash',
  'paid',
]);
const VALID_ORDER_TYPES = new Set<NonNullable<Order['type']>>(['dine_in', 'takeout', 'reservation']);
const VALID_CUSTOMER_ORDER_STATUSES = new Set<NonNullable<Order['customerOrderStatus']>>([
  'cancellable',
  'pending',
  'confirmed',
  'ready',
  'delivered',
  'paid',
]);
const VALID_EXPENSE_CATEGORIES = new Set<Expense['category']>([
  'Ingredients',
  'Utilities',
  'Supplies',
  'Payroll',
  'Maintenance',
  'Other',
]);
const VALID_LOSS_REASONS = new Set<SalesLoss['reason']>([
  'Spoilage / Expired',
  'Kitchen Waste / Spillage',
  'Stock Shortage',
  'Damaged / Unfulfilled',
  'Other',
]);
const VALID_AUDIT_CATEGORIES = new Set<AuditLog['category']>([
  'transaction',
  'inventory',
  'table',
  'system',
  'profile',
]);

const getDateStamp = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const safeJsonStringify = (value: unknown): string => {
  if (value === undefined || value === null) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
};

const safeJsonParse = <T,>(raw: unknown, fallback: T): T => {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const normalizeKey = (key: string): string => key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const normalizeRowKeys = (row: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[normalizeKey(k)] = v;
  }
  return out;
};

const getField = (row: Record<string, unknown>, ...aliases: string[]): unknown => {
  for (const alias of aliases) {
    const val = row[normalizeKey(alias)];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
};

const getString = (row: Record<string, unknown>, ...aliases: string[]): string => {
  const val = getField(row, ...aliases);
  return val !== undefined ? String(val).trim() : '';
};

const getNumber = (row: Record<string, unknown>, fallback: number, ...aliases: string[]): number => {
  const val = getField(row, ...aliases);
  if (val === undefined) return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val).replace(/[₱,\s]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getBoolean = (row: Record<string, unknown>, fallback: boolean, ...aliases: string[]): boolean => {
  const val = getField(row, ...aliases);
  if (val === undefined) return fallback;
  if (typeof val === 'boolean') return val;
  const lower = String(val).trim().toLowerCase();
  if (['true', 'yes', '1'].includes(lower)) return true;
  if (['false', 'no', '0'].includes(lower)) return false;
  return fallback;
};

const parseEpochMs = (val: unknown, fallback: number): number => {
  if (val === undefined || val === null || String(val).trim() === '') return fallback;
  if (typeof val === 'number' && Number.isFinite(val)) {
    // Handle Excel date serial numbers if between 20000 and 100000
    if (val > 20000 && val < 100000) {
      const excelEpoch = Date.UTC(1899, 11, 30);
      return Math.round(excelEpoch + val * 86400 * 1000);
    }
    return val;
  }
  const str = String(val).trim();
  const asNum = Number(str);
  if (Number.isFinite(asNum) && asNum > 0) return asNum;
  const parsedDate = Date.parse(str);
  return Number.isFinite(parsedDate) ? parsedDate : fallback;
};

const parseDateString = (val: unknown): string => {
  if (val === undefined || val === null || String(val).trim() === '') return getDateStamp();
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 100000) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const dt = new Date(excelEpoch + val * 86400 * 1000);
    return dt.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return getDateStamp();
};

const setColumnWidths = (ws: XLSX.WorkSheet, widths: number[]) => {
  ws['!cols'] = widths.map((wch) => ({ wch }));
};

const appendAoaSheet = (
  wb: XLSX.WorkBook,
  name: string,
  headers: string[],
  rows: Array<Array<string | number | boolean>>,
  widths: number[]
) => {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  setColumnWidths(ws, widths);
  XLSX.utils.book_append_sheet(wb, ws, name);
};

export const exportDatabaseBackupExcel = (payload: DatabaseBackupPayload): void => {
  const wb = XLSX.utils.book_new();

  appendAoaSheet(
    wb,
    SHEET_NAMES.BACKUP_INFO,
    ['Field', 'Value'],
    [
      ['Application', 'MPSU Espresso'],
      ['Backup Version', payload.version],
      ['Exported At', payload.exportedAt],
      ['Menu Items', payload.products.length],
      ['Tables', payload.tables.length],
      ['Orders', payload.orders.length],
      ['Expenses', payload.expenses.length],
      ['Inventory Balances', payload.inventoryBalances.length],
      ['Sales Losses', payload.salesLosses.length],
      ['Audit Logs', payload.auditLogs.length],
      ['Note', 'User accounts are preserved separately and are not overwritten during restore.'],
    ],
    [24, 64]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.PRODUCTS,
    ['id', 'name', 'price', 'category', 'stock', 'description', 'image', 'ingredients'],
    payload.products.map((p) => [
      p.id,
      p.name,
      p.price,
      p.category,
      p.stock,
      p.description || '',
      p.image || '',
      p.ingredients && p.ingredients.length > 0 ? safeJsonStringify(p.ingredients) : '[]',
    ]),
    [18, 32, 12, 20, 10, 40, 42, 42]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.TABLES,
    ['id', 'number', 'name', 'seats', 'occupiedSeats', 'status', 'activeOrder'],
    payload.tables.map((t) => [
      t.id,
      t.number,
      t.name || '',
      t.seats,
      t.occupiedSeats,
      t.status,
      t.activeOrder && t.activeOrder.length > 0 ? safeJsonStringify(t.activeOrder) : '[]',
    ]),
    [14, 10, 22, 10, 14, 14, 48]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.ORDERS,
    [
      'id',
      'timestamp',
      'customerName',
      'type',
      'tableNumber',
      'status',
      'customerOrderStatus',
      'paymentMethod',
      'paymentStatus',
      'total',
      'discountAmount',
      'discountDetails',
      'additionalAmount',
      'amountTendered',
      'changeAmount',
      'notes',
      'uid',
      'processedBy',
      'cancelDeadline',
      'stockDeducted',
      'stockDeductedItems',
      'items',
      'paymentDetails',
    ],
    payload.orders.map((o) => [
      o.id,
      Number(o.timestamp) || Date.now(),
      o.customerName || '',
      o.type || '',
      o.tableNumber ?? '',
      o.status,
      o.customerOrderStatus || '',
      o.paymentMethod,
      o.paymentStatus || '',
      o.total,
      o.discountAmount ?? '',
      o.discountDetails || '',
      o.additionalAmount ?? '',
      o.amountTendered ?? '',
      o.changeAmount ?? '',
      o.notes || '',
      o.uid || '',
      o.processedBy || '',
      o.cancelDeadline ?? '',
      Boolean(o.stockDeducted),
      o.stockDeductedItems ? safeJsonStringify(o.stockDeductedItems) : '{}',
      safeJsonStringify(o.items || []),
      o.paymentDetails ? safeJsonStringify(o.paymentDetails) : '',
    ]),
    [22, 16, 22, 14, 12, 12, 18, 16, 15, 12, 14, 22, 14, 14, 14, 30, 24, 18, 16, 13, 30, 50, 32]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.EXPENSES,
    [
      'id',
      'title',
      'category',
      'amount',
      'date',
      'notes',
      'recordedBy',
      'createdAt',
      'ingredientName',
      'unit',
      'grams',
      'remainingGrams',
      'deductedGrams',
      'sourceOrderId',
    ],
    payload.expenses.map((e) => [
      e.id,
      e.title,
      e.category,
      e.amount,
      e.date,
      e.notes || '',
      e.recordedBy || '',
      e.createdAt,
      e.ingredientName || '',
      e.unit || (e.grams !== undefined && e.grams > 0 ? 'g' : ''),
      e.grams ?? '',
      e.remainingGrams ?? '',
      e.deductedGrams ?? '',
      e.sourceOrderId || '',
    ]),
    [24, 30, 16, 12, 14, 36, 18, 16, 20, 10, 12, 14, 14, 22]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.INVENTORY_BALANCES,
    [
      'id',
      'productId',
      'productName',
      'category',
      'unitCost',
      'sellingPrice',
      'beginningQty',
      'beginningValue',
      'updatedAt',
    ],
    payload.inventoryBalances.map((b) => [
      b.id,
      b.productId,
      b.productName,
      b.category,
      b.unitCost,
      b.sellingPrice,
      b.beginningQty,
      b.beginningValue,
      b.updatedAt,
    ]),
    [20, 20, 30, 18, 12, 14, 14, 16, 16]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.SALES_LOSSES,
    [
      'id',
      'title',
      'reason',
      'productId',
      'productName',
      'quantity',
      'lossAmount',
      'date',
      'notes',
      'recordedBy',
      'createdAt',
    ],
    payload.salesLosses.map((l) => [
      l.id,
      l.title,
      l.reason,
      l.productId || '',
      l.productName || '',
      l.quantity,
      l.lossAmount,
      l.date,
      l.notes || '',
      l.recordedBy || '',
      l.createdAt,
    ]),
    [24, 28, 24, 18, 28, 12, 14, 14, 34, 18, 16]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.AUDIT_LOGS,
    ['id', 'timestamp', 'action', 'details', 'category', 'userUid', 'userUsername', 'userRole'],
    payload.auditLogs.map((a) => [
      a.id,
      Number(a.timestamp) || Date.now(),
      a.action,
      a.details,
      a.category,
      a.user?.uid || '',
      a.user?.username || 'System',
      a.user?.role || 'staff',
    ]),
    [24, 16, 24, 48, 14, 24, 18, 12]
  );

  XLSX.writeFile(wb, `mpsu-espresso-backup-${getDateStamp()}.xlsx`);
};

export const downloadDatabaseExcelTemplate = (): void => {
  const wb = XLSX.utils.book_new();

  appendAoaSheet(
    wb,
    SHEET_NAMES.GUIDE,
    ['Sheet Name', 'Purpose', 'Required Columns', 'Optional / Valid Values & Example'],
    [
      [
        SHEET_NAMES.PRODUCTS,
        'Populate or update menu items & stock',
        'name, price, category',
        'id (auto-generated if blank), stock (default 0), description, image URL. Categories: Appetizers, Soups, Salads, Seafood, Poultry, Pork, Beef & Specialty, Rice & Noodles, Desserts, Beverages. Example: app-1 | Pinuneg Skewers | 150 | Appetizers | 50 | Grilled sausage | https://...',
      ],
      [
        SHEET_NAMES.TABLES,
        'Populate or update floor plan tables',
        'number, seats',
        'id (auto-generated if blank), name, occupiedSeats (default 0), status (Empty | Reserved | Occupied), activeOrder (JSON array, default []). Example: t1 | 1 | Window 1 | 4 | 0 | Empty | []',
      ],
      [
        SHEET_NAMES.ORDERS,
        'Import historical or restored orders',
        'total, paymentMethod, status',
        'id, timestamp (epoch ms or YYYY-MM-DD HH:mm), customerName, type (dine_in | takeout | reservation), tableNumber, paymentStatus (pending | awaiting_cash | paid), items (JSON array).',
      ],
      [
        SHEET_NAMES.EXPENSES,
        'Populate operating expenses',
        'title, amount, date (YYYY-MM-DD)',
        'id, category (Ingredients | Utilities | Supplies | Payroll | Maintenance | Other), notes, recordedBy, createdAt.',
      ],
      [
        SHEET_NAMES.INVENTORY_BALANCES,
        'Populate inventory beginning balances',
        'productId, productName',
        'id, category, unitCost, sellingPrice, beginningQty, beginningValue, updatedAt.',
      ],
      [
        SHEET_NAMES.SALES_LOSSES,
        'Populate spoilage / wastage / loss records',
        'title, lossAmount, date (YYYY-MM-DD)',
        'id, reason (Spoilage / Expired | Kitchen Waste / Spillage | Stock Shortage | Damaged / Unfulfilled | Other), productId, productName, quantity, notes, recordedBy.',
      ],
      [
        SHEET_NAMES.AUDIT_LOGS,
        'Restore system audit trail entries',
        'action, details',
        'id, timestamp, category (transaction | inventory | table | system | profile), userUid, userUsername, userRole.',
      ],
      [
        'Upload Tip',
        'How to use this template',
        'Fill any sheet(s) you need and leave unused sheets blank',
        'When uploading in Settings -> Database Management, choose "Merge / Populate" to add items without removing existing records, or "Replace Backup" to overwrite with the uploaded data.',
      ],
    ],
    [22, 34, 34, 88]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.PRODUCTS,
    ['id', 'name', 'price', 'category', 'stock', 'description', 'image', 'ingredients'],
    [],
    [18, 32, 12, 22, 10, 40, 42, 42]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.TABLES,
    ['id', 'number', 'name', 'seats', 'occupiedSeats', 'status', 'activeOrder'],
    [],
    [14, 10, 22, 10, 14, 14, 42]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.ORDERS,
    [
      'id',
      'timestamp',
      'customerName',
      'type',
      'tableNumber',
      'status',
      'customerOrderStatus',
      'paymentMethod',
      'paymentStatus',
      'total',
      'discountAmount',
      'discountDetails',
      'additionalAmount',
      'amountTendered',
      'changeAmount',
      'notes',
      'uid',
      'processedBy',
      'cancelDeadline',
      'stockDeducted',
      'stockDeductedItems',
      'items',
      'paymentDetails',
    ],
    [],
    [22, 16, 22, 14, 12, 12, 18, 16, 15, 12, 14, 22, 14, 14, 14, 30, 24, 18, 16, 13, 30, 48, 32]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.EXPENSES,
    [
      'id',
      'title',
      'category',
      'amount',
      'date',
      'notes',
      'recordedBy',
      'createdAt',
      'ingredientName',
      'unit',
      'grams',
      'remainingGrams',
      'deductedGrams',
      'sourceOrderId',
    ],
    [],
    [24, 30, 16, 12, 14, 36, 18, 16, 20, 10, 12, 14, 14, 22]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.INVENTORY_BALANCES,
    [
      'id',
      'productId',
      'productName',
      'category',
      'unitCost',
      'sellingPrice',
      'beginningQty',
      'beginningValue',
      'updatedAt',
    ],
    [],
    [20, 20, 30, 18, 12, 14, 14, 16, 16]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.SALES_LOSSES,
    [
      'id',
      'title',
      'reason',
      'productId',
      'productName',
      'quantity',
      'lossAmount',
      'date',
      'notes',
      'recordedBy',
      'createdAt',
    ],
    [],
    [24, 28, 24, 18, 28, 12, 14, 14, 34, 18, 16]
  );

  appendAoaSheet(
    wb,
    SHEET_NAMES.AUDIT_LOGS,
    ['id', 'timestamp', 'action', 'details', 'category', 'userUid', 'userUsername', 'userRole'],
    [],
    [24, 16, 24, 48, 14, 24, 18, 12]
  );

  XLSX.writeFile(wb, 'mpsu-espresso-data-template.xlsx');
};

const resolveSheetByAliases = (
  wb: XLSX.WorkBook,
  aliases: string[]
): Record<string, unknown>[] => {
  const aliasSet = new Set(aliases.map(normalizeKey));
  const matchedName = wb.SheetNames.find((s) => aliasSet.has(normalizeKey(s)));
  if (!matchedName) return [];
  const sheet = wb.Sheets[matchedName];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rows.map(normalizeRowKeys);
};

const isRowEmpty = (row: Record<string, unknown>): boolean =>
  Object.values(row).every((v) => v === undefined || v === null || String(v).trim() === '');

export const parseUploadedDatabaseFile = async (file: File): Promise<ParsedDatabaseImport> => {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const warnings: string[] = [];

  if (ext === 'json') {
    const text = await file.text();
    const raw = JSON.parse(text) as Partial<DatabaseBackupPayload>;
    const payload: DatabaseBackupPayload = {
      version: Number(raw.version) || 1,
      exportedAt: String(raw.exportedAt || new Date().toISOString()),
      products: Array.isArray(raw.products) ? raw.products : [],
      tables: Array.isArray(raw.tables) ? raw.tables : [],
      orders: Array.isArray(raw.orders) ? raw.orders : [],
      expenses: Array.isArray(raw.expenses) ? raw.expenses : [],
      inventoryBalances: Array.isArray(raw.inventoryBalances) ? raw.inventoryBalances : [],
      salesLosses: Array.isArray(raw.salesLosses) ? raw.salesLosses : [],
      auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    };
    const counts = {
      products: payload.products.length,
      tables: payload.tables.length,
      orders: payload.orders.length,
      expenses: payload.expenses.length,
      inventoryBalances: payload.inventoryBalances.length,
      salesLosses: payload.salesLosses.length,
      auditLogs: payload.auditLogs.length,
    };
    const totalRecords = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return { payload, counts, totalRecords, warnings };
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  // Support single-sheet CSV / Excel uploaded solely for Menu Items
  const hasKnownSheet = wb.SheetNames.some((s) =>
    [
      SHEET_NAMES.PRODUCTS,
      'products',
      'menu',
      SHEET_NAMES.TABLES,
      'tables',
      SHEET_NAMES.ORDERS,
      'orders',
      SHEET_NAMES.EXPENSES,
      'expenses',
      SHEET_NAMES.INVENTORY_BALANCES,
      'inventory_balances',
      SHEET_NAMES.SALES_LOSSES,
      'sales_losses',
      SHEET_NAMES.AUDIT_LOGS,
      'audit_logs',
    ]
      .map(normalizeKey)
      .includes(normalizeKey(s))
  );

  let productRows = resolveSheetByAliases(wb, [SHEET_NAMES.PRODUCTS, 'products', 'menu', 'menu_items']);
  if (!hasKnownSheet && wb.SheetNames.length === 1) {
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
    productRows = rawRows.map(normalizeRowKeys);
    if (productRows.length > 0) {
      warnings.push(`Imported single sheet "${wb.SheetNames[0]}" as Menu Items.`);
    }
  }

  const tableRows = resolveSheetByAliases(wb, [SHEET_NAMES.TABLES, 'tables']);
  const orderRows = resolveSheetByAliases(wb, [SHEET_NAMES.ORDERS, 'orders']);
  const expenseRows = resolveSheetByAliases(wb, [SHEET_NAMES.EXPENSES, 'expenses']);
  const balanceRows = resolveSheetByAliases(wb, [
    SHEET_NAMES.INVENTORY_BALANCES,
    'inventory_balances',
    'inventory balances',
  ]);
  const lossRows = resolveSheetByAliases(wb, [SHEET_NAMES.SALES_LOSSES, 'sales_losses', 'sales losses']);
  const auditRows = resolveSheetByAliases(wb, [SHEET_NAMES.AUDIT_LOGS, 'audit_logs', 'audit logs']);

  const now = Date.now();

  const products: Product[] = [];
  productRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const name = getString(row, 'name', 'productname', 'itemname', 'title');
    if (!name) {
      warnings.push(`Menu Items row ${idx + 2} skipped (missing name).`);
      return;
    }
    const id = getString(row, 'id', 'productid') || `prod-${now}-${idx + 1}`;
    const price = Math.max(0, getNumber(row, 0, 'price', 'sellingprice'));
    const category = getString(row, 'category') || 'General';
    const stock = Math.max(0, Math.round(getNumber(row, 0, 'stock', 'qty', 'quantity')));
    const description = getString(row, 'description', 'desc');
    const image =
      getString(row, 'image', 'imageurl') ||
      `https://picsum.photos/seed/${encodeURIComponent(id)}/200/200`;

    const rawIngredients = safeJsonParse<ProductIngredient[]>(getField(row, 'ingredients'), []);
    const ingredients = Array.isArray(rawIngredients)
      ? rawIngredients
          .filter(
            (ing): ing is ProductIngredient =>
              Boolean(ing) &&
              typeof ing.name === 'string' &&
              ing.name.trim().length > 0 &&
              typeof ing.grams === 'number' &&
              Number.isFinite(ing.grams) &&
              ing.grams > 0
          )
          .map((ing) => ({
            name: ing.name.trim().slice(0, 80),
            grams: Math.round(ing.grams * 100) / 100,
            ...(ing.unit === 'ml' ? { unit: 'ml' as const } : {}),
            ...(typeof ing.costPerGram === 'number' &&
            Number.isFinite(ing.costPerGram) &&
            ing.costPerGram >= 0
              ? { costPerGram: Math.round(ing.costPerGram * 10000) / 10000 }
              : {}),
          }))
      : [];

    products.push({
      id,
      name,
      price,
      category,
      stock,
      image,
      ...(description ? { description } : {}),
      ...(ingredients.length > 0 ? { ingredients } : {}),
    });
  });

  const tables: Table[] = [];
  const seenTableNums = new Set<number>();
  tableRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const number = Math.round(getNumber(row, 0, 'number', 'tablenumber'));
    if (number <= 0) {
      warnings.push(`Tables row ${idx + 2} skipped (invalid table number).`);
      return;
    }
    if (seenTableNums.has(number)) {
      warnings.push(`Tables row ${idx + 2} skipped (duplicate table number ${number}).`);
      return;
    }
    seenTableNums.add(number);
    const id = getString(row, 'id') || `t${number}`;
    const name = getString(row, 'name', 'tablename');
    const seats = Math.max(1, Math.round(getNumber(row, 4, 'seats')));
    const occupiedSeats = Math.max(0, Math.min(seats, Math.round(getNumber(row, 0, 'occupiedseats'))));
    const rawStatus = getString(row, 'status') as Table['status'];
    const status: Table['status'] = VALID_TABLE_STATUSES.has(rawStatus) ? rawStatus : 'Empty';
    const activeOrder = safeJsonParse<Table['activeOrder']>(
      getField(row, 'activeorder'),
      []
    );
    tables.push({
      id,
      number,
      ...(name ? { name } : {}),
      seats,
      occupiedSeats,
      status,
      activeOrder: Array.isArray(activeOrder) ? activeOrder : [],
    });
  });

  const orders: Order[] = [];
  orderRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const id = getString(row, 'id', 'orderid') || `ORD-${now}-${idx + 1}`;
    const rawMethod = getString(row, 'paymentmethod') as Order['paymentMethod'];
    const paymentMethod: Order['paymentMethod'] = VALID_PAYMENT_METHODS.has(rawMethod)
      ? rawMethod
      : 'cash';
    const rawPayStatus = getString(row, 'paymentstatus') as NonNullable<Order['paymentStatus']>;
    const paymentStatus = VALID_PAYMENT_STATUSES.has(rawPayStatus) ? rawPayStatus : undefined;
    const rawStatus = getString(row, 'status');
    const status: Order['status'] = rawStatus === 'cancelled' ? 'cancelled' : 'completed';
    const rawCustStatus = getString(row, 'customerorderstatus') as NonNullable<Order['customerOrderStatus']>;
    const customerOrderStatus = VALID_CUSTOMER_ORDER_STATUSES.has(rawCustStatus)
      ? rawCustStatus
      : undefined;
    const rawType = getString(row, 'type') as NonNullable<Order['type']>;
    const type = VALID_ORDER_TYPES.has(rawType) ? rawType : undefined;
    const items = safeJsonParse<Order['items']>(getField(row, 'items'), []);
    const tableNumRaw = getField(row, 'tablenumber');
    const tableNumber =
      tableNumRaw !== undefined && String(tableNumRaw).trim() !== ''
        ? Math.round(getNumber(row, 0, 'tablenumber'))
        : undefined;
    const discountAmountVal = getField(row, 'discountamount');
    const additionalAmountVal = getField(row, 'additionalamount');
    const amountTenderedVal = getField(row, 'amounttendered');
    const changeAmountVal = getField(row, 'changeamount');
    const cancelDeadlineVal = getField(row, 'canceldeadline');
    const stockDeductedItems = safeJsonParse<Record<string, number>>(
      getField(row, 'stockdeducteditems'),
      {}
    );
    const paymentDetails = safeJsonParse<Order['paymentDetails'] | undefined>(
      getField(row, 'paymentdetails'),
      undefined
    );

    const customerName = getString(row, 'customername');
    const notes = getString(row, 'notes');
    const discountDetails = getString(row, 'discountdetails');
    const uid = getString(row, 'uid');
    const processedBy = getString(row, 'processedby');

    orders.push({
      id,
      items: Array.isArray(items) ? items : [],
      total: Math.max(0, getNumber(row, 0, 'total')),
      timestamp: parseEpochMs(getField(row, 'timestamp'), now),
      paymentMethod,
      ...(paymentStatus ? { paymentStatus } : {}),
      status,
      ...(customerName ? { customerName } : {}),
      ...(notes ? { notes } : {}),
      ...(paymentDetails ? { paymentDetails } : {}),
      ...(discountAmountVal !== undefined ? { discountAmount: Math.max(0, Number(discountAmountVal) || 0) } : {}),
      ...(discountDetails ? { discountDetails } : {}),
      ...(additionalAmountVal !== undefined ? { additionalAmount: Math.max(0, Number(additionalAmountVal) || 0) } : {}),
      ...(amountTenderedVal !== undefined ? { amountTendered: Math.max(0, Number(amountTenderedVal) || 0) } : {}),
      ...(changeAmountVal !== undefined ? { changeAmount: Math.max(0, Number(changeAmountVal) || 0) } : {}),
      ...(uid ? { uid } : {}),
      ...(processedBy ? { processedBy } : {}),
      ...(tableNumber !== undefined && tableNumber > 0 ? { tableNumber } : {}),
      ...(customerOrderStatus ? { customerOrderStatus } : {}),
      ...(cancelDeadlineVal !== undefined ? { cancelDeadline: parseEpochMs(cancelDeadlineVal, now) } : {}),
      ...(type ? { type } : {}),
      stockDeducted: getBoolean(row, false, 'stockdeducted'),
      stockDeductedItems: stockDeductedItems || {},
    });
  });

  const expenses: Expense[] = [];
  expenseRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const title = getString(row, 'title', 'name');
    const amount = getNumber(row, 0, 'amount');
    if (!title || amount <= 0) {
      warnings.push(`Expenses row ${idx + 2} skipped (requires title and amount > 0).`);
      return;
    }
    const rawCat = getString(row, 'category') as Expense['category'];
    const category: Expense['category'] = VALID_EXPENSE_CATEGORIES.has(rawCat) ? rawCat : 'Other';
    const notes = getString(row, 'notes');
    const recordedBy = getString(row, 'recordedby');

    const ingredientName = getString(row, 'ingredientname');
    const rawUnit = getString(row, 'unit').toLowerCase();
    const unit = rawUnit === 'ml' ? ('ml' as const) : undefined;
    const gramsRaw = getField(row, 'grams', 'quantity');
    const remainingGramsRaw = getField(row, 'remaininggrams');
    const deductedGramsRaw = getField(row, 'deductedgrams');
    const sourceOrderId = getString(row, 'sourceorderid');

    const grams =
      gramsRaw !== undefined && String(gramsRaw).trim() !== ''
        ? Math.max(0, getNumber(row, 0, 'grams', 'quantity'))
        : undefined;
    const remainingGrams =
      remainingGramsRaw !== undefined && String(remainingGramsRaw).trim() !== ''
        ? Math.max(0, getNumber(row, 0, 'remaininggrams'))
        : undefined;
    const deductedGrams =
      deductedGramsRaw !== undefined && String(deductedGramsRaw).trim() !== ''
        ? Math.max(0, getNumber(row, 0, 'deductedgrams'))
        : undefined;

    expenses.push({
      id: getString(row, 'id') || `EXP-${now}-${idx + 1}`,
      title,
      category,
      amount,
      date: parseDateString(getField(row, 'date')),
      ...(notes ? { notes } : {}),
      ...(recordedBy ? { recordedBy } : {}),
      ...(ingredientName ? { ingredientName } : {}),
      ...(unit ? { unit } : {}),
      ...(grams !== undefined ? { grams } : {}),
      ...(remainingGrams !== undefined ? { remainingGrams } : {}),
      ...(deductedGrams !== undefined ? { deductedGrams } : {}),
      ...(sourceOrderId ? { sourceOrderId } : {}),
      createdAt: parseEpochMs(getField(row, 'createdat'), now),
    });
  });

  const inventoryBalances: InventoryBeginningBalance[] = [];
  balanceRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const productId = getString(row, 'productid', 'id');
    const productName = getString(row, 'productname', 'name');
    if (!productId || !productName) {
      warnings.push(`Inventory Balances row ${idx + 2} skipped (requires productId and productName).`);
      return;
    }
    const unitCost = Math.max(0, getNumber(row, 0, 'unitcost'));
    const sellingPrice = Math.max(0, getNumber(row, 0, 'sellingprice'));
    const beginningQty = Math.max(0, getNumber(row, 0, 'beginningqty'));
    const rawBegValue = getField(row, 'beginningvalue');
    const beginningValue =
      rawBegValue !== undefined
        ? Math.max(0, getNumber(row, 0, 'beginningvalue'))
        : Math.round(unitCost * beginningQty * 100) / 100;

    inventoryBalances.push({
      id: getString(row, 'id') || productId,
      productId,
      productName,
      category: getString(row, 'category') || 'General',
      unitCost,
      sellingPrice,
      beginningQty,
      beginningValue,
      updatedAt: parseEpochMs(getField(row, 'updatedat'), now),
    });
  });

  const salesLosses: SalesLoss[] = [];
  lossRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const title = getString(row, 'title', 'name');
    if (!title) {
      warnings.push(`Sales Losses row ${idx + 2} skipped (missing title).`);
      return;
    }
    const rawReason = getString(row, 'reason') as SalesLoss['reason'];
    const reason: SalesLoss['reason'] = VALID_LOSS_REASONS.has(rawReason) ? rawReason : 'Other';
    const productId = getString(row, 'productid');
    const productName = getString(row, 'productname');
    const notes = getString(row, 'notes');
    const recordedBy = getString(row, 'recordedby');

    salesLosses.push({
      id: getString(row, 'id') || `LOSS-${now}-${idx + 1}`,
      title,
      reason,
      ...(productId ? { productId } : {}),
      ...(productName ? { productName } : {}),
      quantity: Math.max(0, getNumber(row, 0, 'quantity', 'qty')),
      lossAmount: Math.max(0, getNumber(row, 0, 'lossamount', 'amount')),
      date: parseDateString(getField(row, 'date')),
      ...(notes ? { notes } : {}),
      ...(recordedBy ? { recordedBy } : {}),
      createdAt: parseEpochMs(getField(row, 'createdat'), now),
    });
  });

  const auditLogs: AuditLog[] = [];
  auditRows.forEach((row, idx) => {
    if (isRowEmpty(row)) return;
    const action = getString(row, 'action');
    const details = getString(row, 'details');
    if (!action || !details) {
      warnings.push(`Audit Logs row ${idx + 2} skipped (requires action and details).`);
      return;
    }
    const rawCategory = getString(row, 'category') as AuditLog['category'];
    const category: AuditLog['category'] = VALID_AUDIT_CATEGORIES.has(rawCategory)
      ? rawCategory
      : 'system';
    const userObj = safeJsonParse<AuditLog['user'] | null>(getField(row, 'user', 'userinfo'), null);

    auditLogs.push({
      id: getString(row, 'id') || `LOG-${now}-${idx + 1}`,
      timestamp: parseEpochMs(getField(row, 'timestamp'), now),
      action,
      details,
      category,
      user: userObj || {
        uid: getString(row, 'useruid', 'uid'),
        username: getString(row, 'userusername', 'username') || 'System',
        role: getString(row, 'userrole', 'role') || 'admin',
      },
    });
  });

  const payload: DatabaseBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    products,
    tables,
    orders,
    expenses,
    inventoryBalances,
    salesLosses,
    auditLogs,
  };

  const counts = {
    products: products.length,
    tables: tables.length,
    orders: orders.length,
    expenses: expenses.length,
    inventoryBalances: inventoryBalances.length,
    salesLosses: salesLosses.length,
    auditLogs: auditLogs.length,
  };
  const totalRecords = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return { payload, counts, totalRecords, warnings };
};
