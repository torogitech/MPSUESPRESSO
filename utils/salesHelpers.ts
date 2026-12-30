import { CartItem, Expense, Order, SalesLoss } from '../types';
import { formatDateTime, formatTime } from './formatters';

export const EXPENSE_CATEGORIES: Expense['category'][] = [
  'Ingredients',
  'Utilities',
  'Supplies',
  'Payroll',
  'Maintenance',
  'Other',
];

export const LOSS_REASONS: SalesLoss['reason'][] = [
  'Spoilage / Expired',
  'Kitchen Waste / Spillage',
  'Stock Shortage',
  'Damaged / Unfulfilled',
  'Other',
];

export const parseOrderDate = (timestamp: any): Date => {
  if (!timestamp) return new Date(NaN);
  if (typeof timestamp.toDate === 'function') {
    return timestamp.toDate();
  }
  if (typeof timestamp.seconds === 'number') {
    return new Date(timestamp.seconds * 1000);
  }
  if (timestamp instanceof Date) {
    return new Date(timestamp.getTime());
  }
  return new Date(timestamp);
};

export const parseOrderTimestampMs = (timestamp: any): number => {
  if (!timestamp) return 0;
  if (typeof timestamp === 'number') return Number.isFinite(timestamp) ? timestamp : 0;
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis();
  if (typeof timestamp.seconds === 'number') return timestamp.seconds * 1000;
  if (typeof timestamp.toDate === 'function') {
    const t = timestamp.toDate().getTime();
    return Number.isFinite(t) ? t : 0;
  }
  const t = new Date(timestamp).getTime();
  return Number.isFinite(t) ? t : 0;
};

export const isRevenueOrder = (order: Order): boolean =>
  order.status === 'completed' && order.customerOrderStatus !== 'cancellable';

export const isActiveTableOrder = (order: Order): boolean =>
  order.status !== 'cancelled' &&
  Boolean(order.customerOrderStatus) &&
  order.customerOrderStatus !== 'cancellable' &&
  order.customerOrderStatus !== 'paid';

export const buildOrderItemQtyMap = (items: CartItem[] = []): Record<string, number> => {
  const map: Record<string, number> = {};
  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    if (item.id && qty > 0) {
      map[item.id] = (map[item.id] || 0) + qty;
    }
  }
  return map;
};

export type PageSizeOption = number | 'all';

export const getTotalPages = (totalItems: number, itemsPerPage: PageSizeOption): number =>
  itemsPerPage === 'all' ? 1 : Math.max(1, Math.ceil(totalItems / itemsPerPage));

export const paginateRows = <T,>(
  rows: T[],
  currentPage: number,
  itemsPerPage: PageSizeOption
): T[] => {
  if (itemsPerPage === 'all') return rows;
  const totalPages = getTotalPages(rows.length, itemsPerPage);
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * itemsPerPage;
  return rows.slice(start, start + itemsPerPage);
};

export const toDateKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const toMonthKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

export const getWeekBounds = (anchorDate: Date): { start: Date; end: Date } => {
  const start = new Date(anchorDate);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay()); // Sunday 00:00:00

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);

  return { start, end };
};

export const formatShortDateRange = (start: Date, end: Date): string => {
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endStr = sameMonth
    ? String(end.getDate())
    : end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${startStr} – ${endStr}, ${end.getFullYear()}`;
};

export const exportSalesOrdersCsv = (orders: Order[], filename: string) => {
  if (orders.length === 0) return;

  const headers = [
    'Order ID',
    'Date',
    'Customer',
    'Table',
    'Type',
    'Items Count',
    'Payment Method',
    'Status',
    'Discount',
    'Discount Details',
    'Total',
    'Money Received',
    'Change Given',
  ];

  const rows = orders.map(order => {
    const date = formatDateTime(order.timestamp).replace(/,/g, '');
    const customer = (order.customerName || 'Walk-in').replace(/,/g, '');
    const table = order.tableNumber !== undefined ? `Table ${order.tableNumber}` : 'N/A';
    const type = (order.type || (order.tableNumber !== undefined ? 'dine_in' : 'walk_in')).replace('_', ' ');
    const itemsCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const method = order.paymentMethod.replace('_', ' ').toUpperCase();
    const status = order.status.toUpperCase();
    const discount = order.discountAmount && order.discountAmount > 0 ? order.discountAmount : 0;
    const discountDetails = (order.discountDetails || '').replace(/,/g, ' ');
    const received = order.amountTendered !== undefined ? order.amountTendered : '';
    const change =
      order.changeAmount !== undefined
        ? order.changeAmount
        : order.amountTendered !== undefined
          ? Math.max(0, Math.round((order.amountTendered - order.total) * 100) / 100)
          : '';
    return `${order.id},${date},${customer},${table},${type},${itemsCount},${method},${status},${discount},${discountDetails},${order.total},${received},${change}`;
  });

  const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.URL.revokeObjectURL(url);
};

const escapeCsvField = (value: string | number | undefined | null): string => {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const exportExpensesCsv = (expenses: Expense[], filename: string) => {
  if (expenses.length === 0) return;

  const headers = [
    'Expense ID',
    'Date',
    'Time',
    'Description',
    'Category',
    'Ingredient',
    'Unit',
    'Purchased Qty',
    'Used Qty',
    'Remaining Qty',
    'Amount',
    'Recorded By',
    'Notes',
  ];

  const rows = expenses.map((exp) => {
    const hasQty = typeof exp.grams === 'number' && exp.grams > 0;
    const unit = hasQty || exp.deductedGrams ? exp.unit || 'g' : '';
    const purchased = hasQty ? exp.grams : '';
    const used =
      typeof exp.deductedGrams === 'number'
        ? exp.deductedGrams
        : hasQty
          ? 0
          : '';
    const remaining =
      typeof exp.remainingGrams === 'number'
        ? exp.remainingGrams
        : hasQty
          ? Math.max(0, (exp.grams || 0) - (exp.deductedGrams || 0))
          : '';
    const timeStr = exp.createdAt ? formatTime(exp.createdAt) : '';

    return [
      exp.id,
      exp.date,
      timeStr,
      exp.title,
      exp.category,
      exp.ingredientName || '',
      unit,
      purchased,
      used,
      remaining,
      exp.amount.toFixed(2),
      exp.recordedBy || '',
      exp.notes || '',
    ]
      .map(escapeCsvField)
      .join(',');
  });

  const blob = new Blob([[headers.map(escapeCsvField).join(','), ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.URL.revokeObjectURL(url);
};
