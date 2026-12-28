import React, { useMemo, useState, useEffect } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import {
  Info,
  Lock,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Scale,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react';
import {
  Order,
  Product,
  User,
  Expense,
  InventoryBeginningBalance,
  SalesLoss
} from '../types';
import { formatCurrency } from '../utils/formatters';
import { parseOrderDate, isRevenueOrder, toDateKey, LOSS_REASONS } from '../utils/salesHelpers';
import AccountingStockChart, { AccountingCandlePoint } from '../components/AccountingStockChart';

interface SalesAnalyticsProps {
  orders: Order[];
  products?: Product[];
  expenses?: Expense[];
  inventoryBalances?: InventoryBeginningBalance[];
  salesLosses?: SalesLoss[];
  user: User | null;
  onAddSalesLoss?: (loss: Omit<SalesLoss, 'id' | 'createdAt' | 'recordedBy'>) => Promise<void>;
  onDeleteSalesLoss?: (lossId: string) => Promise<void>;
}

type TimeRange = '7d' | '14d' | '30d' | 'all';
type LossFilter = 'all' | SalesLoss['reason'];

const BALANCE_STATUS_META: Record<
  'balanced' | 'watch' | 'deficit',
  { label: string; textClass: string; bannerClass: string }
> = {
  balanced: {
    label: 'Balanced',
    textClass: 'text-emerald-700',
    bannerClass: 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
  },
  watch: {
    label: 'Watch',
    textClass: 'text-amber-700',
    bannerClass: 'bg-amber-50/70 border-amber-200 text-amber-950'
  },
  deficit: {
    label: 'Imbalanced',
    textClass: 'text-red-600',
    bannerClass: 'bg-red-50/70 border-red-200 text-red-950'
  }
};

const CATEGORY_COLORS = ['#4d7c0f', '#15803d', '#0f766e', '#0369a1', '#65a30d', '#365314'];

const parseDateKeyToLocalDate = (key: string): Date | null => {
  const parts = key.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setHours(0, 0, 0, 0);
  return d;
};

const formatShortDateLabel = (dateKey: string): string => {
  const d = parseDateKeyToLocalDate(dateKey);
  if (!d) return dateKey;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const SalesAnalytics: React.FC<SalesAnalyticsProps> = ({
  orders,
  products = [],
  expenses = [],
  inventoryBalances = [],
  salesLosses = [],
  user,
  onAddSalesLoss,
  onDeleteSalesLoss
}) => {
  const todayKey = toDateKey(new Date());

  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [chartMode, setChartMode] = useState<'cumulative' | 'daily'>('cumulative');
  const [chartStyle, setChartStyle] = useState<'candlestick' | 'area'>('candlestick');

  // Loss tracker filter & pagination
  const [lossFilter, setLossFilter] = useState<LossFilter>('all');
  const [lossPage, setLossPage] = useState(1);
  const lossPageSize = 8;

  // Quick Log Loss Modal state
  const [isLossModalOpen, setIsLossModalOpen] = useState(false);
  const [lossTitle, setLossTitle] = useState('');
  const [lossReason, setLossReason] = useState<SalesLoss['reason']>('Spoilage / Expired');
  const [lossProductId, setLossProductId] = useState('');
  const [lossQuantity, setLossQuantity] = useState('1');
  const [lossAmount, setLossAmount] = useState('');
  const [lossDate, setLossDate] = useState(todayKey);
  const [lossNotes, setLossNotes] = useState('');
  const [isSavingLoss, setIsSavingLoss] = useState(false);

  // Cutoff date key for timeframe filtering
  const rangeStartKey = useMemo(() => {
    if (timeRange === 'all') return null;
    const days = timeRange === '7d' ? 7 : timeRange === '14d' ? 14 : 30;
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (days - 1));
    return toDateKey(d);
  }, [timeRange]);

  const productsById = useMemo(
    () => new Map(products.map(p => [p.id, p])),
    [products]
  );

  const balancesByProductId = useMemo(
    () => new Map(inventoryBalances.map(b => [b.productId, b])),
    [inventoryBalances]
  );

  // Single-pass order, expense, and sales loss partitioning with precomputed date keys
  const {
    completedOrders,
    cancelledOrders,
    openOrders,
    orderDateKeys,
    allTimeSoldByProduct,
    filteredExpenses,
    filteredLosses
  } = useMemo(() => {
    const completed: Order[] = [];
    const cancelled: Order[] = [];
    const open: Order[] = [];
    const dateKeys = new Map<string, string>();
    const soldMap = new Map<string, number>();

    for (const order of orders) {
      const revenue = isRevenueOrder(order);
      if (revenue) {
        for (const item of order.items) {
          soldMap.set(item.id, (soldMap.get(item.id) || 0) + item.quantity);
        }
      }

      const dt = parseOrderDate(order.timestamp);
      const isValidDate = !isNaN(dt.getTime());
      const key = isValidDate ? toDateKey(dt) : '';
      if (rangeStartKey && (!isValidDate || key < rangeStartKey)) {
        continue;
      }

      if (key) {
        dateKeys.set(order.id, key);
      }

      if (revenue) {
        completed.push(order);
      } else if (order.status === 'cancelled') {
        cancelled.push(order);
      } else if (
        order.customerOrderStatus &&
        order.customerOrderStatus !== 'cancellable' &&
        order.customerOrderStatus !== 'paid' &&
        order.paymentStatus !== 'paid'
      ) {
        open.push(order);
      }
    }

    const exp = rangeStartKey ? expenses.filter(e => e.date >= rangeStartKey) : expenses;
    const losses = rangeStartKey ? salesLosses.filter(l => l.date >= rangeStartKey) : salesLosses;

    return {
      completedOrders: completed,
      cancelledOrders: cancelled,
      openOrders: open,
      orderDateKeys: dateKeys,
      allTimeSoldByProduct: soldMap,
      filteredExpenses: exp,
      filteredLosses: losses
    };
  }, [orders, expenses, salesLosses, rangeStartKey]);

  // Inventory beginning balance vs current stock reconciliation
  const inventoryReconciliation = useMemo(() => {
    let trackedCount = 0;
    let totalBeginningValue = 0;
    let missingUnits = 0;
    let varianceLossValue = 0;
    let totalCurrentStockUnits = 0;
    let totalCurrentRetailValue = 0;

    for (const p of products) {
      totalCurrentStockUnits += p.stock;
      totalCurrentRetailValue += p.stock * p.price;

      const saved = balancesByProductId.get(p.id);
      if (saved && saved.beginningQty > 0) {
        trackedCount += 1;
        totalBeginningValue += saved.beginningValue;
        const sold = allTimeSoldByProduct.get(p.id) || 0;
        const missing = Math.max(0, saved.beginningQty - sold - p.stock);
        missingUnits += missing;
        varianceLossValue += missing * saved.unitCost;
      }
    }

    return {
      trackedCount,
      totalProducts: products.length,
      totalBeginningValue,
      missingUnits,
      varianceLossValue,
      totalCurrentStockUnits,
      totalCurrentRetailValue
    };
  }, [products, balancesByProductId, allTimeSoldByProduct]);

  // Core Accounting Calculations & Sales Balance Analysis
  const accounting = useMemo(() => {
    let grossItemSales = 0;
    let discountsGranted = 0;
    let additionalCharges = 0;
    let netCollectedSales = 0;

    const paymentMethodTotals: Record<Order['paymentMethod'], number> = {
      cash: 0,
      gcash: 0,
      bank_transfer: 0,
      debit_credit: 0
    };

    let tenderExpectedTotal = 0;
    let tenderNetReceivedTotal = 0;
    let tenderedCount = 0;

    const categoryMap = new Map<string, { name: string; value: number; units: number }>();

    completedOrders.forEach(order => {
      const orderItemsGross = order.items.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      );
      grossItemSales += orderItemsGross;
      discountsGranted += order.discountAmount || 0;
      additionalCharges += order.additionalAmount || 0;
      netCollectedSales += order.total;

      paymentMethodTotals[order.paymentMethod] =
        (paymentMethodTotals[order.paymentMethod] || 0) + order.total;

      if (order.amountTendered !== undefined) {
        const change =
          order.changeAmount !== undefined
            ? order.changeAmount
            : Math.max(0, order.amountTendered - order.total);
        tenderExpectedTotal += order.total;
        tenderNetReceivedTotal += order.amountTendered - change;
        tenderedCount += 1;
      }

      order.items.forEach(item => {
        const current = categoryMap.get(item.category) || {
          name: item.category,
          value: 0,
          units: 0
        };
        current.value += item.price * item.quantity;
        current.units += item.quantity;
        categoryMap.set(item.category, current);
      });
    });

    const taxAndAdjustments =
      netCollectedSales - (grossItemSales - discountsGranted + additionalCharges);
    const avgOrderValue =
      completedOrders.length > 0 ? netCollectedSales / completedOrders.length : 0;

    const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
    const loggedLossesTotal = filteredLosses.reduce((sum, l) => sum + l.lossAmount, 0);
    const cancelledOrdersValue = cancelledOrders.reduce((sum, o) => sum + o.total, 0);
    const inventoryVarianceLoss = inventoryReconciliation.varianceLossValue;

    const totalRealizedLosses = loggedLossesTotal + inventoryVarianceLoss;
    const totalOutflowsAndLosses = totalExpenses + totalRealizedLosses;
    const netProfit = netCollectedSales - totalOutflowsAndLosses;
    const netMarginPct = netCollectedSales > 0 ? (netProfit / netCollectedSales) * 100 : 0;
    const outflowRatioPct =
      netCollectedSales > 0 ? (totalOutflowsAndLosses / netCollectedSales) * 100 : 0;

    const openReceivables = openOrders.reduce((sum, o) => sum + o.total, 0);
    const tenderDiscrepancy =
      Math.round((tenderNetReceivedTotal - tenderExpectedTotal) * 100) / 100;

    // Loss breakdown by reason
    const lossByReasonMap = new Map<SalesLoss['reason'], { reason: string; amount: number; count: number }>();
    LOSS_REASONS.forEach(r => lossByReasonMap.set(r, { reason: r, amount: 0, count: 0 }));
    filteredLosses.forEach(l => {
      const entry = lossByReasonMap.get(l.reason) || { reason: l.reason, amount: 0, count: 0 };
      entry.amount += l.lossAmount;
      entry.count += 1;
      lossByReasonMap.set(l.reason, entry);
    });
    const lossBreakdown = Array.from(lossByReasonMap.values()).filter(r => r.amount > 0);

    const categoryData = Array.from(categoryMap.values()).sort((a, b) => b.value - a.value);

    // Overall Balance Verdict
    const hasDeficit = netProfit < 0;
    const hasTenderMismatch = Math.abs(tenderDiscrepancy) > 0.01;
    const hasInventoryShrinkage = inventoryReconciliation.missingUnits > 0;
    const hasPendingReceivables = openReceivables > 0;

    let balanceStatus: 'balanced' | 'watch' | 'deficit' = 'balanced';
    let balanceHeadline = 'Sales & Accounting Balanced';
    let balanceDescription =
      'Revenue covers all recorded expenses and losses, tender payments reconcile cleanly, and no stock shrinkage variance is detected.';

    if (hasDeficit || hasTenderMismatch) {
      balanceStatus = 'deficit';
      balanceHeadline = hasDeficit
        ? 'Imbalanced · Net Deficit Detected'
        : 'Imbalanced · Tender Discrepancy';
      balanceDescription = hasDeficit
        ? `Expenses and losses exceed collected sales by ${formatCurrency(Math.abs(netProfit))}. Review operating costs and tracked losses below.`
        : `Cash/POS tendered net receipts differ from billed sales by ${formatCurrency(tenderDiscrepancy)}.`;
    } else if (hasInventoryShrinkage || hasPendingReceivables || (netCollectedSales === 0 && totalOutflowsAndLosses === 0)) {
      balanceStatus = 'watch';
      if (netCollectedSales === 0 && totalOutflowsAndLosses === 0) {
        balanceHeadline = 'No Transactions in Period';
        balanceDescription = 'Complete POS orders or log expenses and losses to analyze your accounting balance.';
      } else {
        balanceHeadline = 'Surplus · Reconciliation Watch';
        const reasons: string[] = [];
        if (hasInventoryShrinkage) {
          reasons.push(
            `${inventoryReconciliation.missingUnits} unaccounted stock units (${formatCurrency(inventoryVarianceLoss)})`
          );
        }
        if (hasPendingReceivables) {
          reasons.push(`${openOrders.length} active orders awaiting payment (${formatCurrency(openReceivables)})`);
        }
        balanceDescription = `Net sales are profitable, but attention is needed on: ${reasons.join('; ')}.`;
      }
    }

    return {
      grossItemSales,
      discountsGranted,
      additionalCharges,
      taxAndAdjustments,
      netCollectedSales,
      avgOrderValue,
      totalExpenses,
      loggedLossesTotal,
      cancelledOrdersValue,
      inventoryVarianceLoss,
      totalRealizedLosses,
      totalOutflowsAndLosses,
      netProfit,
      netMarginPct,
      outflowRatioPct,
      paymentMethodTotals,
      tenderedCount,
      tenderExpectedTotal,
      tenderNetReceivedTotal,
      tenderDiscrepancy,
      openReceivables,
      lossBreakdown,
      categoryData,
      balanceStatus,
      balanceHeadline,
      balanceDescription
    };
  }, [
    completedOrders,
    cancelledOrders,
    openOrders,
    filteredExpenses,
    filteredLosses,
    inventoryReconciliation
  ]);

  // Build daily candlestick series for the Stock Chart
  const stockChartData = useMemo<AccountingCandlePoint[]>(() => {
    const bucketMap = new Map<
      string,
      {
        grossSales: number;
        expenses: number;
        loggedLosses: number;
        cancelledValue: number;
        orderCount: number;
      }
    >();

    const ensureBucket = (key: string) => {
      let b = bucketMap.get(key);
      if (!b) {
        b = { grossSales: 0, expenses: 0, loggedLosses: 0, cancelledValue: 0, orderCount: 0 };
        bucketMap.set(key, b);
      }
      return b;
    };

    for (const o of completedOrders) {
      const key = orderDateKeys.get(o.id);
      if (!key) continue;
      const b = ensureBucket(key);
      b.grossSales += o.total;
      b.orderCount += 1;
    }

    for (const o of cancelledOrders) {
      const key = orderDateKeys.get(o.id);
      if (!key) continue;
      ensureBucket(key).cancelledValue += o.total;
    }

    filteredExpenses.forEach(e => {
      const b = ensureBucket(e.date);
      b.expenses += e.amount;
    });

    filteredLosses.forEach(l => {
      const b = ensureBucket(l.date);
      b.loggedLosses += l.lossAmount;
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let startDate: Date;
    if (rangeStartKey) {
      startDate = parseDateKeyToLocalDate(rangeStartKey) || new Date(today);
    } else {
      const keys = Array.from(bucketMap.keys()).sort();
      const earliestKey = keys[0];
      const earliestDate = earliestKey ? parseDateKeyToLocalDate(earliestKey) : null;
      const minWindowStart = new Date(today);
      minWindowStart.setDate(today.getDate() - 13);

      if (earliestDate && earliestDate < minWindowStart) {
        // Keep daily candles readable up to 45 days max
        const maxSpanStart = new Date(today);
        maxSpanStart.setDate(today.getDate() - 44);
        startDate = earliestDate > maxSpanStart ? earliestDate : maxSpanStart;
      } else {
        startDate = minWindowStart;
      }
    }

    const points: AccountingCandlePoint[] = [];
    const cursor = new Date(startDate);
    while (cursor <= today) {
      const key = toDateKey(cursor);
      const b = bucketMap.get(key) || {
        grossSales: 0,
        expenses: 0,
        loggedLosses: 0,
        cancelledValue: 0,
        orderCount: 0
      };
      const netDay = b.grossSales - b.expenses - b.loggedLosses;
      points.push({
        dateKey: key,
        label: formatShortDateLabel(key),
        grossSales: b.grossSales,
        expenses: b.expenses,
        loggedLosses: b.loggedLosses,
        cancelledValue: b.cancelledValue,
        netDay,
        open: 0,
        high: b.grossSales,
        low: -(b.expenses + b.loggedLosses),
        close: netDay,
        orderCount: b.orderCount
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    return points;
  }, [completedOrders, cancelledOrders, filteredExpenses, filteredLosses, orderDateKeys, rangeStartKey]);

  // Filtered Loss Ledger + Pagination
  const displayedLosses = useMemo(() => {
    const base =
      lossFilter === 'all'
        ? filteredLosses
        : filteredLosses.filter(l => l.reason === lossFilter);
    return [...base].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [filteredLosses, lossFilter]);

  const totalLossPages = Math.max(1, Math.ceil(displayedLosses.length / lossPageSize));

  useEffect(() => {
    setLossPage(1);
  }, [lossFilter, timeRange]);

  useEffect(() => {
    if (lossPage > totalLossPages) setLossPage(totalLossPages);
  }, [lossPage, totalLossPages]);

  const paginatedLosses = useMemo(() => {
    const start = (lossPage - 1) * lossPageSize;
    return displayedLosses.slice(start, start + lossPageSize);
  }, [displayedLosses, lossPage]);

  const computeLossAmount = (productId: string, qtyValue: string, fallbackMinZero = false) => {
    const prod = productsById.get(productId);
    if (!prod) return null;
    const parsedQty = parseFloat(qtyValue);
    const qty = fallbackMinZero ? Math.max(0, parsedQty || 0) : Math.max(1, parsedQty || 1);
    const savedBal = balancesByProductId.get(prod.id);
    const unitValue = savedBal ? savedBal.unitCost : prod.price;
    return { prod, amount: String(Math.round(qty * unitValue * 100) / 100) };
  };

  // Loss modal product selector autofill
  const handleLossProductSelect = (productId: string) => {
    setLossProductId(productId);
    const calc = computeLossAmount(productId, lossQuantity, false);
    if (!calc) return;
    setLossAmount(calc.amount);
    if (!lossTitle.trim()) {
      setLossTitle(`${calc.prod.name} (${lossReason})`);
    }
  };

  const handleLossQtyChange = (val: string) => {
    setLossQuantity(val);
    if (!lossProductId) return;
    const calc = computeLossAmount(lossProductId, val, true);
    if (calc) {
      setLossAmount(calc.amount);
    }
  };

  const handleSubmitLoss = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddSalesLoss || isSavingLoss) return;
    const parsedQty = Math.max(0, parseFloat(lossQuantity) || 0);
    const parsedAmount = Math.max(0, parseFloat(lossAmount) || 0);
    if (!lossTitle.trim() || parsedAmount <= 0) return;
    const selectedProd = productsById.get(lossProductId);

    setIsSavingLoss(true);
    try {
      await onAddSalesLoss({
        title: lossTitle.trim().slice(0, 120),
        reason: lossReason,
        ...(selectedProd
          ? { productId: selectedProd.id, productName: selectedProd.name.slice(0, 120) }
          : {}),
        quantity: parsedQty,
        lossAmount: Math.round(parsedAmount * 100) / 100,
        date: lossDate || todayKey,
        ...(lossNotes.trim() ? { notes: lossNotes.trim().slice(0, 300) } : {})
      });
      setLossTitle('');
      setLossProductId('');
      setLossQuantity('1');
      setLossAmount('');
      setLossNotes('');
      setIsLossModalOpen(false);
    } finally {
      setIsSavingLoss(false);
    }
  };

  const statusMeta = BALANCE_STATUS_META[accounting.balanceStatus];

  return (
    <div className="p-6 lg:p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in bg-slate-50/40">
      {/* Top Bar */}
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Sales Analytics &amp; Accounting</h1>
          <p className="text-sm text-lime-100/85 mt-0.5">
            Track revenue, operating expenses, sales losses, and verify whether sales are balanced
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {user?.role === 'staff' && (
            <div className="bg-white/15 border border-white/25 px-3 py-1.5 rounded-xl text-lime-100 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <Info className="w-3.5 h-3.5 text-lime-300" />
              <span>Limited Staff View</span>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-white/10 rounded-xl border border-white/20 backdrop-blur-sm">
            {(
              [
                { id: '7d', label: '7D' },
                { id: '14d', label: '14D' },
                { id: '30d', label: '30D' },
                { id: 'all', label: 'All Time' }
              ] as const
            ).map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTimeRange(item.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  timeRange === item.id
                    ? 'bg-lime-300 text-[#1b2e07] shadow-sm'
                    : 'text-lime-100 hover:text-white hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {onAddSalesLoss && user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setIsLossModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-lime-300 hover:bg-lime-200 text-[#1b2e07] rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Log Loss</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 1: 4 Clean Accounting KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Collected Gross Sales</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(accounting.netCollectedSales)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {completedOrders.length} completed · Avg {formatCurrency(accounting.avgOrderValue)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Operating Expenses</p>
          <p className="text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {formatCurrency(accounting.totalExpenses)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {filteredExpenses.length} expense {filteredExpenses.length === 1 ? 'record' : 'records'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Tracked Sales Losses</p>
          <p className="text-2xl font-bold text-red-600 mt-1.5 tabular-nums">
            {formatCurrency(accounting.totalRealizedLosses)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {filteredLosses.length} logged ({formatCurrency(accounting.loggedLossesTotal)}) ·{' '}
            {formatCurrency(accounting.inventoryVarianceLoss)} variance
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Net Accounting Balance</p>
            <span className={`text-xs font-bold ${statusMeta.textClass}`}>
              {statusMeta.label}
            </span>
          </div>
          <p
            className={`text-2xl font-bold mt-1.5 tabular-nums ${
              accounting.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {accounting.netProfit >= 0 ? '' : '-'}
            {formatCurrency(Math.abs(accounting.netProfit))}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {accounting.netMarginPct.toFixed(1)}% net margin · {accounting.outflowRatioPct.toFixed(1)}% cost ratio
          </p>
        </div>
      </div>

      {/* Row 2: Main Interactive Stock Chart */}
      <div className="mb-8">
        {user?.role === 'admin' ? (
          <AccountingStockChart
            data={stockChartData}
            mode={chartMode}
            onModeChange={setChartMode}
            chartStyle={chartStyle}
            onChartStyleChange={setChartStyle}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center justify-center text-center">
            <div className="w-14 h-14 bg-slate-50 rounded-full flex items-center justify-center mb-3 border border-slate-200">
              <Lock className="w-6 h-6 text-slate-400" />
            </div>
            <h3 className="text-base font-bold text-slate-700">Financial Stock Chart Restricted</h3>
            <p className="text-xs text-slate-500 max-w-sm mt-1">
              Detailed accounting balance and loss charts are available to administrators only.
            </p>
          </div>
        )}
      </div>

      {/* Row 3: Accounting Ledger Statement & Sales Balance Analyzer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        {/* Accounting P&L Statement */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Accounting Statement</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Reconciled revenue, deductions, and net profit computation
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {completedOrders.length} orders
            </span>
          </div>

          <div className="divide-y divide-slate-100 text-sm mt-2">
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Gross Item Sales (Menu Subtotal)</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatCurrency(accounting.grossItemSales)}
              </span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Less: Discounts Granted</span>
              <span className="font-mono font-medium text-amber-700 tabular-nums">
                -{formatCurrency(accounting.discountsGranted)}
              </span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Plus: Additional Order Charges</span>
              <span className="font-mono font-medium text-slate-700 tabular-nums">
                +{formatCurrency(accounting.additionalCharges)}
              </span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Plus: Tax / VAT &amp; Rounding Adjustments</span>
              <span className="font-mono font-medium text-slate-700 tabular-nums">
                {accounting.taxAndAdjustments >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(accounting.taxAndAdjustments))}
              </span>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4 bg-slate-50/80 px-3 -mx-3 rounded-xl font-bold">
              <span className="text-slate-900">Net Collected Sales Revenue</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {formatCurrency(accounting.netCollectedSales)}
              </span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Less: Operating Expenses</span>
              <span className="font-mono font-medium text-amber-700 tabular-nums">
                -{formatCurrency(accounting.totalExpenses)}
              </span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Less: Logged Sales Losses (Spoilage / Waste / Shortage)</span>
              <span className="font-mono font-medium text-red-600 tabular-nums">
                -{formatCurrency(accounting.loggedLossesTotal)}
              </span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">
                Less: Unaccounted Stock Variance ({inventoryReconciliation.missingUnits} units)
              </span>
              <span className="font-mono font-medium text-red-600 tabular-nums">
                -{formatCurrency(accounting.inventoryVarianceLoss)}
              </span>
            </div>

            <div className="pt-4 mt-1 flex items-center justify-between gap-4">
              <div>
                <span className="block text-base font-bold text-slate-900">
                  Net Accounting Profit / (Loss)
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {accounting.netMarginPct.toFixed(1)}% of collected sales
                </span>
              </div>
              <span
                className={`text-xl font-mono font-bold tabular-nums ${
                  accounting.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {accounting.netProfit >= 0 ? '' : '-'}
                {formatCurrency(Math.abs(accounting.netProfit))}
              </span>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">Cancelled Orders (Lost Potential)</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {formatCurrency(accounting.cancelledOrdersValue)} · {cancelledOrders.length} orders
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 block">Beginning Inventory Valuation</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {formatCurrency(inventoryReconciliation.totalBeginningValue)}
              </span>
            </div>
          </div>
        </div>

        {/* Sales Balance Analyzer */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Sales Balance Analyzer</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Multi-check verification across P&amp;L, payments, and stock counts
                </p>
              </div>
              <Scale className="w-5 h-5 text-slate-400 shrink-0" />
            </div>

            {/* Balance Verdict Banner */}
            <div className={`mt-4 rounded-xl border p-4 flex items-start gap-3 ${statusMeta.bannerClass}`}>
              {accounting.balanceStatus === 'balanced' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    accounting.balanceStatus === 'watch' ? 'text-amber-600' : 'text-red-600'
                  }`}
                />
              )}
              <div>
                <p className="text-sm font-bold">{accounting.balanceHeadline}</p>
                <p className="text-xs mt-1 leading-relaxed opacity-90">
                  {accounting.balanceDescription}
                </p>
              </div>
            </div>

            {/* 3 Verification Pillars */}
            <div className="mt-5 divide-y divide-slate-100 text-sm">
              {/* Check 1: P&L Coverage */}
              <div className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900">1. Revenue vs. Cost &amp; Loss Coverage</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Outflows &amp; losses absorb {accounting.outflowRatioPct.toFixed(1)}% of collected sales
                  </p>
                </div>
                <span
                  className={`text-xs font-bold shrink-0 ${
                    accounting.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {accounting.netProfit >= 0 ? 'Balanced (Surplus)' : 'Deficit'}
                </span>
              </div>

              {/* Check 2: Payment & Cash Tender Reconciliation */}
              <div className="py-3.5 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900">2. Payment &amp; Tender Reconciliation</p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {accounting.tenderedCount} tendered checks · Discrepancy{' '}
                      {formatCurrency(accounting.tenderDiscrepancy)} · Open unpaid{' '}
                      {formatCurrency(accounting.openReceivables)}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      Math.abs(accounting.tenderDiscrepancy) <= 0.01 &&
                      accounting.openReceivables === 0
                        ? 'text-emerald-700'
                        : Math.abs(accounting.tenderDiscrepancy) > 0.01
                          ? 'text-red-600'
                          : 'text-amber-700'
                    }`}
                  >
                    {Math.abs(accounting.tenderDiscrepancy) > 0.01
                      ? 'Mismatch'
                      : accounting.openReceivables > 0
                        ? 'Unsettled Orders'
                        : 'Reconciled'}
                  </span>
                </div>

                {/* Method Breakdown Table-lite */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs tabular-nums">
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100">
                    <span className="text-slate-500 block">Cash</span>
                    <span className="font-mono font-bold text-slate-800">
                      {formatCurrency(accounting.paymentMethodTotals.cash)}
                    </span>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100">
                    <span className="text-slate-500 block">GCash</span>
                    <span className="font-mono font-bold text-slate-800">
                      {formatCurrency(accounting.paymentMethodTotals.gcash)}
                    </span>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100">
                    <span className="text-slate-500 block">Bank</span>
                    <span className="font-mono font-bold text-slate-800">
                      {formatCurrency(accounting.paymentMethodTotals.bank_transfer)}
                    </span>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100">
                    <span className="text-slate-500 block">Card</span>
                    <span className="font-mono font-bold text-slate-800">
                      {formatCurrency(accounting.paymentMethodTotals.debit_credit)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Check 3: Inventory-to-Sales Stock Variance */}
              <div className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900">3. Stock-to-Sales Reconciliation</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {inventoryReconciliation.trackedCount} of {inventoryReconciliation.totalProducts} items tracked ·{' '}
                    {inventoryReconciliation.missingUnits} unaccounted units
                  </p>
                </div>
                <span
                  className={`text-xs font-bold shrink-0 ${
                    inventoryReconciliation.trackedCount === 0
                      ? 'text-slate-500'
                      : inventoryReconciliation.missingUnits === 0
                        ? 'text-emerald-700'
                        : 'text-red-600'
                  }`}
                >
                  {inventoryReconciliation.trackedCount === 0
                    ? 'Not Configured'
                    : inventoryReconciliation.missingUnits === 0
                      ? 'Stock Balanced'
                      : `-${formatCurrency(inventoryReconciliation.varianceLossValue)}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Loss Tracking Ledger & Category Revenue Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Loss Tracking Ledger (2/3 width) */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="p-6 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Loss Tracking Ledger</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monitor spoilage, kitchen waste, stock shortages, and unfulfilled losses
              </p>
            </div>
            {onAddSalesLoss && user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setIsLossModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Loss</span>
              </button>
            )}
          </div>

          {/* Reason Filter Tabs */}
          <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center gap-1.5">
            {(['all', ...LOSS_REASONS] as const).map(reason => (
              <button
                key={reason}
                type="button"
                onClick={() => setLossFilter(reason)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  lossFilter === reason
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {reason === 'all' ? 'All Reasons' : reason}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto flex-1">
            {paginatedLosses.length > 0 ? (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Category / Reason</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Loss Amount</th>
                    {onDeleteSalesLoss && user?.role === 'admin' && (
                      <th className="py-3 px-6 text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedLosses.map(loss => (
                    <tr key={loss.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 text-xs font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        {loss.date}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{loss.title}</p>
                        {(loss.productName || loss.notes) && (
                          <p className="text-xs text-slate-500 truncate max-w-xs">
                            {[loss.productName, loss.notes].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-600 whitespace-nowrap">
                        {loss.reason}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                        {loss.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-red-600 tabular-nums whitespace-nowrap">
                        -{formatCurrency(loss.lossAmount)}
                      </td>
                      {onDeleteSalesLoss && user?.role === 'admin' && (
                        <td className="py-3 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteSalesLoss(loss.id)}
                            aria-label={`Delete loss ${loss.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="py-14 px-6 text-center text-slate-400">
                <p className="text-sm font-medium text-slate-600">
                  No sales losses recorded for this filter.
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Log spoilage, spills, or inventory shrinkage to factor them into your accounting balance.
                </p>
              </div>
            )}
          </div>

          {displayedLosses.length > lossPageSize && (
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500 tabular-nums">
                Page {lossPage} of {totalLossPages} · {displayedLosses.length} entries
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={lossPage <= 1}
                  onClick={() => setLossPage(p => Math.max(1, p - 1))}
                  aria-label="Previous loss page"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-35"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={lossPage >= totalLossPages}
                  onClick={() => setLossPage(p => Math.min(totalLossPages, p + 1))}
                  aria-label="Next loss page"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-35"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Revenue by Category & Loss Breakdown (1/3 width) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <h2 className="text-base font-bold text-slate-900">Revenue by Category</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Contribution across completed menu sales
          </p>

          <div className="h-56 min-w-0">
            {accounting.categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={accounting.categoryData} layout="vertical" margin={{ left: 10, right: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#f1f5f9" />
                  <XAxis type="number" hide />
                  <YAxis
                    dataKey="name"
                    type="category"
                    stroke="#64748b"
                    fontSize={12}
                    width={90}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px'
                    }}
                    formatter={(value: number) => [formatCurrency(value), 'Sales']}
                  />
                  <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={22}>
                    {accounting.categoryData.map((entry, index) => (
                      <Cell
                        key={`cell-${entry.name}`}
                        fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No completed category sales in this period.
              </div>
            )}
          </div>

          {/* Loss by Reason Summary */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-700 mb-3">Tracked Loss Breakdown</h3>
            {accounting.lossBreakdown.length > 0 ? (
              <div className="space-y-2.5 text-xs">
                {accounting.lossBreakdown.map(item => (
                  <div key={item.reason} className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 truncate">
                      {item.reason} ({item.count})
                    </span>
                    <span className="font-mono font-bold text-red-600 tabular-nums shrink-0">
                      -{formatCurrency(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No logged loss categories in this period.</p>
            )}
          </div>
        </div>
      </div>

      {/* Record Sales Loss Modal */}
      {isLossModalOpen && (
        <div
          onClick={() => !isSavingLoss && setIsLossModalOpen(false)}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[9995] flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-scale-up"
          >
            <div className="p-5 px-6 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Record Sales Loss</h3>
                <p className="text-xs text-slate-500">
                  Deduct spoilage, waste, or shortages from net accounting balance
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingLoss}
                onClick={() => setIsLossModalOpen(false)}
                aria-label="Close loss modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitLoss} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Linked Menu Item (Optional)
                </label>
                <select
                  value={lossProductId}
                  onChange={e => handleLossProductSelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-primary"
                >
                  <option value="">Select item to auto-calculate value...</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.price)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Loss Description *
                </label>
                <input
                  type="text"
                  required
                  value={lossTitle}
                  onChange={e => setLossTitle(e.target.value)}
                  placeholder="e.g. Expired milk batch or dropped plate"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Reason *
                  </label>
                  <select
                    value={lossReason}
                    onChange={e => setLossReason(e.target.value as SalesLoss['reason'])}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-primary"
                  >
                    {LOSS_REASONS.map(r => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={lossDate}
                    onChange={e => setLossDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Quantity *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={lossQuantity}
                    onChange={e => handleLossQtyChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-primary tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Loss Amount (₱) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={lossAmount}
                    onChange={e => setLossAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-primary tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={lossNotes}
                  onChange={e => setLossNotes(e.target.value)}
                  placeholder="Optional details for audit trail"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-primary"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  disabled={isSavingLoss}
                  onClick={() => setIsLossModalOpen(false)}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingLoss || !lossTitle.trim() || (parseFloat(lossAmount) || 0) <= 0}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  {isSavingLoss ? 'Saving...' : 'Save Loss Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesAnalytics;
