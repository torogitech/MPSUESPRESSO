import React, { useMemo, useState, useEffect } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import {
  ArrowLeft,
  Download,
  Plus,
  Trash2,
  Save,
  Search,
  Eye,
  AlertTriangle,
  Receipt,
  Package,
  TrendingUp
} from 'lucide-react';
import {
  Order,
  Product,
  User,
  View,
  Expense,
  IngredientUnit,
  InventoryBeginningBalance,
  SalesLoss
} from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import {
  parseOrderTimestampMs,
  isRevenueOrder,
  toDateKey,
  exportSalesOrdersCsv,
  EXPENSE_CATEGORIES,
  LOSS_REASONS,
  PageSizeOption,
  paginateRows
} from '../utils/salesHelpers';
import InvoiceModal from '../components/InvoiceModal';
import TablePagination from '../components/TablePagination';
import {
  collectKnownIngredientNames,
  formatGrams,
  getIngredientExpenseSummary,
} from '../utils/ingredientHelpers';

interface TotalRevenueSummaryProps {
  orders: Order[];
  products: Product[];
  expenses: Expense[];
  inventoryBalances: InventoryBeginningBalance[];
  salesLosses: SalesLoss[];
  user: User | null;
  onBack: () => void;
  onNavigateView: (view: View) => void;
  onAddExpense: (expense: Omit<Expense, 'id' | 'createdAt' | 'recordedBy'>) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onSaveInventoryBalances: (
    balances: Array<{
      productId: string;
      productName: string;
      category: string;
      unitCost: number;
      sellingPrice: number;
      beginningQty: number;
    }>
  ) => Promise<void>;
  onAddSalesLoss: (loss: Omit<SalesLoss, 'id' | 'createdAt' | 'recordedBy'>) => Promise<void>;
  onDeleteSalesLoss: (lossId: string) => Promise<void>;
}

const TotalRevenueSummary: React.FC<TotalRevenueSummaryProps> = ({
  orders,
  products,
  expenses,
  inventoryBalances,
  salesLosses,
  onBack,
  onNavigateView,
  onAddExpense,
  onDeleteExpense,
  onSaveInventoryBalances,
  onAddSalesLoss,
  onDeleteSalesLoss
}) => {
  const todayKey = toDateKey(new Date());

  // Receipt modal
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  // Expense form state
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<Expense['category']>('Ingredients');
  const [expenseIngredientName, setExpenseIngredientName] = useState('');
  const [expenseGrams, setExpenseGrams] = useState('');
  const [expenseUnit, setExpenseUnit] = useState<IngredientUnit>('g');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayKey);
  const [expenseNotes, setExpenseNotes] = useState('');
  const [isSavingExpense, setIsSavingExpense] = useState(false);

  const knownIngredientNames = useMemo(
    () => collectKnownIngredientNames(products, expenses),
    [products, expenses]
  );

  // Beginning balance state keyed by productId
  const [balanceSearch, setBalanceSearch] = useState('');
  const [balanceDrafts, setBalanceDrafts] = useState<
    Record<string, { beginningQty: string; unitCost: string }>
  >({});
  const [isSavingBalances, setIsSavingBalances] = useState(false);
  const [balanceSavedBanner, setBalanceSavedBanner] = useState(false);

  // Sales loss form state
  const [showLossForm, setShowLossForm] = useState(false);
  const [lossTitle, setLossTitle] = useState('');
  const [lossReason, setLossReason] = useState<SalesLoss['reason']>('Spoilage / Expired');
  const [lossProductId, setLossProductId] = useState('');
  const [lossQuantity, setLossQuantity] = useState('1');
  const [lossAmount, setLossAmount] = useState('');
  const [lossDate, setLossDate] = useState(todayKey);
  const [lossNotes, setLossNotes] = useState('');
  const [isSavingLoss, setIsSavingLoss] = useState(false);

  // Per-table pagination states
  const [topItemsPage, setTopItemsPage] = useState(1);
  const [topItemsPerPage, setTopItemsPerPage] = useState<PageSizeOption>(5);

  const [recentTxPage, setRecentTxPage] = useState(1);
  const [recentTxPerPage, setRecentTxPerPage] = useState<PageSizeOption>(10);

  const [expensesPage, setExpensesPage] = useState(1);
  const [expensesPerPage, setExpensesPerPage] = useState<PageSizeOption>(10);

  const [balancesPage, setBalancesPage] = useState(1);
  const [balancesPerPage, setBalancesPerPage] = useState<PageSizeOption>(10);

  const [lossesPage, setLossesPage] = useState(1);
  const [lossesPerPage, setLossesPerPage] = useState<PageSizeOption>(10);

  const productsById = useMemo(
    () => new Map(products.map(p => [p.id, p])),
    [products]
  );

  const balancesByProductId = useMemo(
    () => new Map(inventoryBalances.map(b => [b.productId, b])),
    [inventoryBalances]
  );

  // Sync saved beginning balances into editable drafts when products / saved balances load
  useEffect(() => {
    setBalanceDrafts(prev => {
      const next: Record<string, { beginningQty: string; unitCost: string }> = {};
      for (const p of products) {
        const existingDraft = prev[p.id];
        if (existingDraft) {
          next[p.id] = existingDraft;
        } else {
          const saved = balancesByProductId.get(p.id);
          next[p.id] = saved
            ? { beginningQty: String(saved.beginningQty), unitCost: String(saved.unitCost) }
            : { beginningQty: '0', unitCost: String(p.price) };
        }
      }
      return next;
    });
  }, [products, balancesByProductId]);

  // Single-pass order partitioning with precomputed numeric timestamps
  const { completedOrders, cancelledOrders, recentTransactions } = useMemo(() => {
    const timed = orders
      .map(order => ({ order, tsMs: parseOrderTimestampMs(order.timestamp) }))
      .sort((a, b) => b.tsMs - a.tsMs);

    const completed: Order[] = [];
    const cancelled: Order[] = [];
    const recent: Order[] = [];

    for (const { order } of timed) {
      if (isRevenueOrder(order)) {
        completed.push(order);
      } else if (order.status === 'cancelled') {
        cancelled.push(order);
      }
      if (order.customerOrderStatus !== 'cancellable') {
        recent.push(order);
      }
    }

    return {
      completedOrders: completed,
      cancelledOrders: cancelled,
      recentTransactions: recent
    };
  }, [orders]);

  // Sold quantities by product
  const soldQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    completedOrders.forEach(order => {
      order.items.forEach(item => {
        map.set(item.id, (map.get(item.id) || 0) + item.quantity);
      });
    });
    return map;
  }, [completedOrders]);

  // Sales by category & top selling items
  const { salesByCategory, topSellingItems } = useMemo(() => {
    const categoryMap = new Map<string, { category: string; revenue: number; units: number }>();
    const itemMap = new Map<
      string,
      { id: string; name: string; category: string; units: number; revenue: number }
    >();

    completedOrders.forEach(order => {
      order.items.forEach(item => {
        const lineRevenue = item.price * item.quantity;
        const cat = categoryMap.get(item.category) || {
          category: item.category,
          revenue: 0,
          units: 0
        };
        cat.revenue += lineRevenue;
        cat.units += item.quantity;
        categoryMap.set(item.category, cat);

        const existingItem = itemMap.get(item.id) || {
          id: item.id,
          name: item.name,
          category: item.category,
          units: 0,
          revenue: 0
        };
        existingItem.units += item.quantity;
        existingItem.revenue += lineRevenue;
        itemMap.set(item.id, existingItem);
      });
    });

    const categories = Array.from(categoryMap.values()).sort((a, b) => b.revenue - a.revenue);
    const items = Array.from(itemMap.values())
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    return { salesByCategory: categories, topSellingItems: items };
  }, [completedOrders]);

  // Inventory beginning balance rows & variance calculation
  const inventoryBalanceRows = useMemo(() => {
    return products
      .map(product => {
        const saved = balancesByProductId.get(product.id);
        const draft = balanceDrafts[product.id];
        const beginningQty = Math.max(
          0,
          parseFloat(draft?.beginningQty ?? (saved ? String(saved.beginningQty) : '0')) || 0
        );
        const unitCost = Math.max(
          0,
          parseFloat(
            draft?.unitCost ?? (saved ? String(saved.unitCost) : String(product.price))
          ) || 0
        );
        const unitsSold = soldQtyByProduct.get(product.id) || 0;
        const beginningValue = beginningQty * unitCost;
        const expectedStock = beginningQty > 0 ? Math.max(0, beginningQty - unitsSold) : null;
        const missingUnits =
          beginningQty > 0 ? Math.max(0, beginningQty - unitsSold - product.stock) : 0;
        const varianceLossValue = missingUnits * unitCost;
        const isDirty =
          saved === undefined
            ? beginningQty > 0
            : Math.abs(saved.beginningQty - beginningQty) > 0.001 ||
              Math.abs(saved.unitCost - unitCost) > 0.001;

        return {
          product,
          saved,
          beginningQty,
          unitCost,
          beginningValue,
          unitsSold,
          expectedStock,
          missingUnits,
          varianceLossValue,
          isDirty
        };
      })
      .sort((a, b) => a.product.category.localeCompare(b.product.category) || a.product.name.localeCompare(b.product.name));
  }, [products, balancesByProductId, balanceDrafts, soldQtyByProduct]);

  const filteredBalanceRows = useMemo(() => {
    const q = balanceSearch.trim().toLowerCase();
    if (!q) return inventoryBalanceRows;
    return inventoryBalanceRows.filter(
      row =>
        row.product.name.toLowerCase().includes(q) ||
        row.product.category.toLowerCase().includes(q)
    );
  }, [inventoryBalanceRows, balanceSearch]);

  // Reset balance search pagination when query changes
  useEffect(() => {
    setBalancesPage(1);
  }, [balanceSearch]);

  const paginatedTopItems = useMemo(
    () => paginateRows(topSellingItems, topItemsPage, topItemsPerPage),
    [topSellingItems, topItemsPage, topItemsPerPage]
  );

  const paginatedRecentTransactions = useMemo(
    () => paginateRows(recentTransactions, recentTxPage, recentTxPerPage),
    [recentTransactions, recentTxPage, recentTxPerPage]
  );

  const paginatedExpenses = useMemo(
    () => paginateRows(expenses, expensesPage, expensesPerPage),
    [expenses, expensesPage, expensesPerPage]
  );

  const paginatedBalanceRows = useMemo(
    () => paginateRows(filteredBalanceRows, balancesPage, balancesPerPage),
    [filteredBalanceRows, balancesPage, balancesPerPage]
  );

  const paginatedSalesLosses = useMemo(
    () => paginateRows(salesLosses, lossesPage, lossesPerPage),
    [salesLosses, lossesPage, lossesPerPage]
  );

  const balanceTotals = useMemo(() => {
    return inventoryBalanceRows.reduce(
      (acc, row) => {
        acc.totalBeginningQty += row.beginningQty;
        acc.totalBeginningValue += row.beginningValue;
        acc.totalUnitsSold += row.unitsSold;
        acc.totalCurrentStock += row.product.stock;
        acc.totalVarianceUnits += row.missingUnits;
        acc.totalVarianceLoss += row.varianceLossValue;
        if (row.isDirty) acc.dirtyCount += 1;
        return acc;
      },
      {
        totalBeginningQty: 0,
        totalBeginningValue: 0,
        totalUnitsSold: 0,
        totalCurrentStock: 0,
        totalVarianceUnits: 0,
        totalVarianceLoss: 0,
        dirtyCount: 0
      }
    );
  }, [inventoryBalanceRows]);

  // Financial Totals (Gross Revenue, Expenses, Losses, Net Profit, Avg Sales)
  const financialSummary = useMemo(() => {
    const grossRevenue = completedOrders.reduce((sum, o) => sum + o.total, 0);
    const completedCount = completedOrders.length;
    const cancelledCount = cancelledOrders.length;
    const totalTxCount = completedCount + cancelledCount;
    const averageSale = completedCount > 0 ? grossRevenue / completedCount : 0;

    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const loggedLossTotal = salesLosses.reduce((sum, l) => sum + l.lossAmount, 0);
    const cancelledRevenueLoss = cancelledOrders.reduce((sum, o) => sum + o.total, 0);
    const inventoryVarianceLoss = balanceTotals.totalVarianceLoss;
    const totalSalesLoss = loggedLossTotal + cancelledRevenueLoss + inventoryVarianceLoss;

    const netProfit = grossRevenue - totalExpenses - loggedLossTotal - inventoryVarianceLoss;
    const netMarginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;

    return {
      grossRevenue,
      completedCount,
      cancelledCount,
      totalTxCount,
      averageSale,
      totalExpenses,
      loggedLossTotal,
      cancelledRevenueLoss,
      inventoryVarianceLoss,
      totalSalesLoss,
      netProfit,
      netMarginPct
    };
  }, [completedOrders, cancelledOrders, expenses, salesLosses, balanceTotals.totalVarianceLoss]);

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(expenseAmount);
    if (!expenseTitle.trim() || isNaN(parsedAmount) || parsedAmount <= 0 || isSavingExpense) return;
    const parsedGrams = parseFloat(expenseGrams);
    const hasValidGrams =
      expenseCategory === 'Ingredients' && !isNaN(parsedGrams) && parsedGrams > 0;
    const normalizedGrams = hasValidGrams ? Math.round(parsedGrams * 100) / 100 : undefined;
    const resolvedIngredientName =
      expenseCategory === 'Ingredients' && (expenseIngredientName.trim() || normalizedGrams)
        ? (expenseIngredientName.trim() || expenseTitle.trim()).slice(0, 80)
        : undefined;

    setIsSavingExpense(true);
    try {
      await onAddExpense({
        title: expenseTitle.trim().slice(0, 120),
        category: expenseCategory,
        amount: Math.round(parsedAmount * 100) / 100,
        date: expenseDate || todayKey,
        ...(expenseNotes.trim() ? { notes: expenseNotes.trim().slice(0, 300) } : {}),
        ...(resolvedIngredientName ? { ingredientName: resolvedIngredientName } : {}),
        ...(normalizedGrams !== undefined
          ? {
              ...(expenseUnit === 'ml' ? { unit: 'ml' as const } : {}),
              grams: normalizedGrams,
              remainingGrams: normalizedGrams,
              deductedGrams: 0,
            }
          : {})
      });
      setExpenseTitle('');
      setExpenseIngredientName('');
      setExpenseGrams('');
      setExpenseUnit('g');
      setExpenseAmount('');
      setExpenseNotes('');
      setShowExpenseForm(false);
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handlePrefillBeginningBalances = () => {
    setBalanceDrafts(prev => {
      const next = { ...prev };
      products.forEach(p => {
        const sold = soldQtyByProduct.get(p.id) || 0;
        const existing = prev[p.id];
        next[p.id] = {
          beginningQty: String(p.stock + sold),
          unitCost: existing?.unitCost ?? String(p.price)
        };
      });
      return next;
    });
  };

  const handleSaveAllBalances = async () => {
    if (isSavingBalances) return;
    const toSave = inventoryBalanceRows
      .filter(r => r.isDirty || r.beginningQty > 0)
      .map(r => ({
        productId: r.product.id,
        productName: r.product.name.slice(0, 120),
        category: r.product.category.slice(0, 80),
        unitCost: Math.round(r.unitCost * 100) / 100,
        sellingPrice: Math.round(r.product.price * 100) / 100,
        beginningQty: Math.round(r.beginningQty * 100) / 100
      }));

    if (toSave.length === 0) return;
    setIsSavingBalances(true);
    try {
      await onSaveInventoryBalances(toSave);
      setBalanceSavedBanner(true);
      window.setTimeout(() => setBalanceSavedBanner(false), 3000);
    } finally {
      setIsSavingBalances(false);
    }
  };

  const computeLossAmount = (productId: string, qtyValue: string, fallbackMinZero = false) => {
    const prod = productsById.get(productId);
    if (!prod) return null;
    const parsedQty = parseFloat(qtyValue);
    const qty = fallbackMinZero ? Math.max(0, parsedQty || 0) : Math.max(1, parsedQty || 1);
    const savedBal = balancesByProductId.get(prod.id);
    const unitValue = savedBal ? savedBal.unitCost : prod.price;
    return { prod, amount: String(Math.round(qty * unitValue * 100) / 100) };
  };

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

  const handleSubmitSalesLoss = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedQty = Math.max(0, parseFloat(lossQuantity) || 0);
    const parsedAmount = Math.max(0, parseFloat(lossAmount) || 0);
    if (!lossTitle.trim() || parsedAmount <= 0 || isSavingLoss) return;
    const selectedProd = productsById.get(lossProductId);

    setIsSavingLoss(true);
    try {
      await onAddSalesLoss({
        title: lossTitle.trim().slice(0, 120),
        reason: lossReason,
        ...(selectedProd ? { productId: selectedProd.id, productName: selectedProd.name.slice(0, 120) } : {}),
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
      setShowLossForm(false);
    } finally {
      setIsSavingLoss(false);
    }
  };

  const totalCategoryRevenue = salesByCategory.reduce((s, c) => s + c.revenue, 0);

  return (
    <div className="p-6 lg:p-8 h-full overflow-y-auto custom-scrollbar bg-slate-50/40 animate-fade-in">
      {/* Header & Navigation */}
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-lime-200/80 mb-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-lime-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-lime-300" />
              <span>Transactions Management</span>
            </button>
            <span aria-hidden="true" className="text-white/40">/</span>
            <span className="text-white font-semibold">Total Revenue Summary</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Total Revenue &amp; Profit Summary</h1>
          <p className="text-sm text-lime-100/85 mt-0.5">
            All-time transaction summary, expenses, net profit, inventory beginning balances, and sales loss tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-white/10 rounded-xl border border-white/20 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => onNavigateView(View.TOTAL_REVENUE)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-lime-300 text-[#1b2e07] shadow-sm whitespace-nowrap shrink-0"
            >
              Total Revenue
            </button>
            <button
              type="button"
              onClick={() => onNavigateView(View.DAILY_SALES)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-lime-100 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              Today&apos;s Sales
            </button>
            <button
              type="button"
              onClick={() => onNavigateView(View.WEEKLY_SALES)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-lime-100 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              Weekly Sales
            </button>
            <button
              type="button"
              onClick={() => onNavigateView(View.MONTHLY_SALES)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-lime-100 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              Monthly Sales
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              exportSalesOrdersCsv(
                completedOrders,
                `total_revenue_transactions_${todayKey}.csv`
              )
            }
            disabled={completedOrders.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-lime-300 hover:bg-lime-200 text-[#1b2e07] rounded-xl text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 shadow-xs"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip (Gross Revenue, Expenses, Net Profit, Average Sales, Transactions Count, Sales Loss) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Gross Revenue</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(financialSummary.grossRevenue)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {financialSummary.completedCount} completed orders
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Expenses</p>
          <p className="text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {formatCurrency(financialSummary.totalExpenses)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {expenses.length} expense {expenses.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Net Profit</p>
          <p
            className={`text-2xl font-bold mt-1.5 tabular-nums ${
              financialSummary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatCurrency(financialSummary.netProfit)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {financialSummary.netMarginPct.toFixed(1)}% margin after expenses &amp; losses
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Sales</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(financialSummary.averageSale)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Per completed transaction</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Number of Transactions</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {financialSummary.totalTxCount}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {financialSummary.completedCount} completed · {financialSummary.cancelledCount} cancelled
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Sales Loss</p>
          <p className="text-2xl font-bold text-red-600 mt-1.5 tabular-nums">
            {formatCurrency(financialSummary.totalSalesLoss)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            Shrinkage, variance &amp; cancellations
          </p>
        </div>
      </div>

      {/* Sales by Category & Top Selling Items */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Sales by Category</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Revenue distribution across menu categories
              </p>
            </div>
          </div>

          {salesByCategory.length > 0 ? (
            <>
              <div className="h-56 w-full mb-5">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={salesByCategory} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis
                      dataKey="category"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      tickFormatter={v => `₱${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                    />
                    <Tooltip
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px'
                      }}
                      formatter={(val: number) => [formatCurrency(val), 'Revenue']}
                    />
                    <Bar dataKey="revenue" fill="#16a34a" radius={[8, 8, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-3 border-t border-slate-100 pt-4">
                {salesByCategory.map(cat => {
                  const pct =
                    totalCategoryRevenue > 0 ? (cat.revenue / totalCategoryRevenue) * 100 : 0;
                  return (
                    <div key={cat.category} className="flex items-center justify-between text-sm">
                      <div className="min-w-0 pr-3">
                        <span className="font-semibold text-slate-800">{cat.category}</span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {' '}· {cat.units} sold ({pct.toFixed(0)}%)
                        </span>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {formatCurrency(cat.revenue)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-slate-400">
              <TrendingUp className="w-9 h-9 mx-auto mb-2 opacity-30" />
              <p className="text-xs font-medium">No completed category sales recorded yet.</p>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="p-6 pb-4">
            <h2 className="text-base font-bold text-slate-900">Top Selling Items</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Highest-performing dishes and drinks by volume
            </p>
          </div>

          {topSellingItems.length > 0 ? (
            <>
              <div className="overflow-x-auto flex-1 px-6 pb-4">
                <table className="w-full text-left">
                  <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-3">Item</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3 text-center">Qty Sold</th>
                      <th className="py-2.5 pl-3 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedTopItems.map(item => (
                      <tr key={item.id}>
                        <td className="py-3 pr-3 font-semibold text-slate-800">
                          <span className="text-xs text-slate-400 font-mono mr-2 tabular-nums">
                            {item.rank}.
                          </span>
                          {item.name}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500">{item.category}</td>
                        <td className="py-3 px-3 text-center font-semibold text-slate-800 tabular-nums">
                          {item.units}
                        </td>
                        <td className="py-3 pl-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(item.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <TablePagination
                compact
                totalItems={topSellingItems.length}
                currentPage={topItemsPage}
                itemsPerPage={topItemsPerPage}
                onPageChange={setTopItemsPage}
                onItemsPerPageChange={setTopItemsPerPage}
                pageSizeOptions={['all', 5, 10, 20, 50]}
              />
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-slate-400">
              <Receipt className="w-9 h-9 mb-2 opacity-30" />
              <p className="text-xs font-medium">No item sales recorded yet.</p>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden mb-8">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Recent Transactions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Processed transactions across all channels
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
          >
            View full ledger in Transactions Management
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Order ID</th>
                <th className="py-3 px-5">Date &amp; Time</th>
                <th className="py-3 px-5">Customer</th>
                <th className="py-3 px-5 text-center">Items</th>
                <th className="py-3 px-5">Method</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5 text-right">Amount</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedRecentTransactions.map(order => {
                const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
                return (
                  <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      #{order.id.toUpperCase()}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(order.timestamp)}
                    </td>
                    <td className="py-3 px-5 font-medium text-slate-800">
                      <span>{order.customerName || 'Walk-in Guest'}</span>
                      {order.tableNumber !== undefined && (
                        <span className="text-xs text-slate-500"> · Table {order.tableNumber}</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-center tabular-nums text-slate-700">
                      {itemCount}
                    </td>
                    <td className="py-3 px-5 text-xs font-medium text-slate-700 capitalize whitespace-nowrap">
                      {order.paymentMethod.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-5 text-xs font-semibold">
                      <span
                        className={
                          order.status === 'completed' ? 'text-emerald-700' : 'text-red-600'
                        }
                      >
                        {order.status === 'completed' ? 'Completed' : 'Cancelled'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(order.total)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => setReceiptOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-primary hover:text-primary transition-colors whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {recentTransactions.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                    No transactions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={recentTransactions.length}
          currentPage={recentTxPage}
          itemsPerPage={recentTxPerPage}
          onPageChange={setRecentTxPage}
          onItemsPerPageChange={setRecentTxPerPage}
        />
      </div>

      {/* Operating Expenses */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden mb-8">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Operating Expenses</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Record ingredients, utilities, payroll, and supplies — total {formatCurrency(financialSummary.totalExpenses)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowExpenseForm(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showExpenseForm ? 'Close Form' : 'Add Expense'}</span>
          </button>
        </div>

        {showExpenseForm && (
          <form
            onSubmit={handleSubmitExpense}
            className="p-5 bg-slate-50 border-b border-slate-200 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={expenseTitle}
                  onChange={e => setExpenseTitle(e.target.value)}
                  placeholder="e.g. Espresso Beans 1kg"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <select
                  value={expenseCategory}
                  onChange={e => setExpenseCategory(e.target.value as Expense['category'])}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                >
                  {EXPENSE_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Amount (₱)</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={expenseAmount}
                  onChange={e => setExpenseAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={expenseDate}
                  onChange={e => setExpenseDate(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={300}
                  value={expenseNotes}
                  onChange={e => setExpenseNotes(e.target.value)}
                  placeholder="Notes (optional)"
                  className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={isSavingExpense}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSavingExpense ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>

            {expenseCategory === 'Ingredients' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200/70">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Ingredient Name (for Stock Deduction)
                  </label>
                  <input
                    type="text"
                    list="revenue-expense-ingredient-suggestions"
                    maxLength={80}
                    value={expenseIngredientName}
                    onChange={e => {
                      const val = e.target.value;
                      setExpenseIngredientName(val);
                      if (val.trim()) {
                        const matchedPool = getIngredientExpenseSummary(expenses, val);
                        if (matchedPool) {
                          setExpenseUnit(matchedPool.unit);
                        }
                      }
                    }}
                    placeholder="e.g. Espresso, Fresh Milk"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                  />
                  <datalist id="revenue-expense-ingredient-suggestions">
                    {knownIngredientNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-slate-600">
                      Quantity in {expenseUnit === 'ml' ? 'Milliliters (ml)' : 'Grams (g)'}
                    </label>
                    <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5">
                      <button
                        type="button"
                        onClick={() => setExpenseUnit('g')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                          expenseUnit === 'g'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        g
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpenseUnit('ml')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                          expenseUnit === 'ml'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ml
                      </button>
                    </div>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={expenseGrams}
                      onChange={e => setExpenseGrams(e.target.value)}
                      placeholder="e.g. 1000"
                      className="w-full bg-white border border-slate-200 rounded-xl pl-3 pr-9 py-2 text-xs tabular-nums focus:outline-none focus:border-primary"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                      {expenseUnit}
                    </span>
                  </div>
                </div>
                <div className="sm:col-span-2 flex items-end text-[11px] text-slate-500 pb-1.5">
                  {parseFloat(expenseGrams) > 0 && parseFloat(expenseAmount) > 0 ? (
                    <span>
                      Unit cost:{' '}
                      <strong className="text-slate-700 tabular-nums">
                        ₱{(parseFloat(expenseAmount) / parseFloat(expenseGrams)).toFixed(4)}/{expenseUnit}
                      </strong>{' '}
                      — menu items using this ingredient will deduct from this pool.
                    </span>
                  ) : (
                    <span>
                      Optional: enter grams (g) or milliliters (ml) to track ingredient deductions from menu items.
                    </span>
                  )}
                </div>
              </div>
            )}
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-5">Expense</th>
                <th className="py-3 px-5">Category</th>
                <th className="py-3 px-5">Notes</th>
                <th className="py-3 px-5 text-right">Amount</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedExpenses.map(exp => {
                const hasGramPool = typeof exp.grams === 'number' && exp.grams > 0;
                const expUnit = exp.unit || 'g';
                const deductedGrams = typeof exp.deductedGrams === 'number' ? exp.deductedGrams : 0;
                const remainingGrams =
                  typeof exp.remainingGrams === 'number'
                    ? exp.remainingGrams
                    : hasGramPool
                    ? Math.max(0, (exp.grams || 0) - deductedGrams)
                    : 0;

                return (
                  <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {exp.date}
                    </td>
                    <td className="py-3 px-5">
                      <div className="font-semibold text-slate-800">{exp.title}</div>
                      {(hasGramPool || deductedGrams > 0 || exp.ingredientName) && (
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {exp.ingredientName ? `${exp.ingredientName}: ` : ''}
                          {hasGramPool ? (
                            <>
                              {formatGrams(exp.grams || 0, expUnit)} total ·{' '}
                              <span className="text-amber-700 font-medium">
                                -{formatGrams(deductedGrams, expUnit)} used
                              </span>{' '}
                              ·{' '}
                              <span className="text-emerald-700 font-semibold">
                                {formatGrams(remainingGrams, expUnit)} left
                              </span>
                            </>
                          ) : (
                            <span className="text-amber-700 font-medium">
                              Deducted {formatGrams(deductedGrams, expUnit)}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600">{exp.category}</td>
                    <td className="py-3 px-5 text-xs text-slate-500 max-w-xs truncate">
                      {exp.notes || '—'}
                    </td>
                    <td className="py-3 px-5 text-right font-bold text-amber-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(exp.amount)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(exp.id)}
                        aria-label={`Delete expense ${exp.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {expenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    No expenses recorded yet. Click &quot;Add Expense&quot; to log business costs for accurate net profit calculation.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={expenses.length}
          currentPage={expensesPage}
          itemsPerPage={expensesPerPage}
          onPageChange={setExpensesPage}
          onItemsPerPageChange={setExpensesPerPage}
        />
      </div>

      {/* Beginning Balance Based on Inventory List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden mb-8">
        <div className="p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Beginning Balance Based on Inventory
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Enter beginning stock quantity and unit cost per inventory item to reconcile units sold and detect stock variance
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={balanceSearch}
                onChange={e => setBalanceSearch(e.target.value)}
                placeholder="Filter inventory item..."
                className="bg-slate-50 border border-slate-200 rounded-xl py-2 pl-8 pr-3 text-xs focus:outline-none focus:border-primary w-48"
              />
            </div>

            <button
              type="button"
              onClick={handlePrefillBeginningBalances}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Prefill (Current + Sold)
            </button>

            <button
              type="button"
              onClick={handleSaveAllBalances}
              disabled={isSavingBalances}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {isSavingBalances
                  ? 'Saving...'
                  : balanceTotals.dirtyCount > 0
                    ? `Save Balances (${balanceTotals.dirtyCount})`
                    : 'Save Balances'}
              </span>
            </button>
          </div>
        </div>

        {balanceSavedBanner && (
          <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-800">
            Inventory beginning balances saved to database.
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Inventory Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Menu Price</th>
                <th className="py-3 px-4 text-center">Current Stock</th>
                <th className="py-3 px-4 text-center">Units Sold</th>
                <th className="py-3 px-4">Beginning Qty</th>
                <th className="py-3 px-4">Unit Cost (₱)</th>
                <th className="py-3 px-4 text-right">Beginning Value</th>
                <th className="py-3 px-5 text-right">Variance / Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedBalanceRows.map(row => {
                const draft = balanceDrafts[row.product.id] || {
                  beginningQty: String(row.beginningQty),
                  unitCost: String(row.unitCost)
                };
                return (
                  <tr key={row.product.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-5 font-semibold text-slate-800">
                      {row.product.name}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">{row.product.category}</td>
                    <td className="py-3 px-4 text-right text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatCurrency(row.product.price)}
                    </td>
                    <td className="py-3 px-4 text-center font-medium text-slate-800 tabular-nums">
                      {row.product.stock}
                    </td>
                    <td className="py-3 px-4 text-center text-slate-600 tabular-nums">
                      {row.unitsSold}
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        aria-label={`Beginning quantity for ${row.product.name}`}
                        value={draft.beginningQty}
                        onChange={e =>
                          setBalanceDrafts(prev => ({
                            ...prev,
                            [row.product.id]: {
                              beginningQty: e.target.value,
                              unitCost: draft.unitCost
                            }
                          }))
                        }
                        className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-primary"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`Unit cost for ${row.product.name}`}
                        value={draft.unitCost}
                        onChange={e =>
                          setBalanceDrafts(prev => ({
                            ...prev,
                            [row.product.id]: {
                              beginningQty: draft.beginningQty,
                              unitCost: e.target.value
                            }
                          }))
                        }
                        className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-primary"
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(row.beginningValue)}
                    </td>
                    <td className="py-3 px-5 text-right tabular-nums whitespace-nowrap">
                      {row.missingUnits > 0 ? (
                        <span className="text-xs font-bold text-red-600">
                          -{row.missingUnits} ({formatCurrency(row.varianceLossValue)})
                        </span>
                      ) : row.beginningQty > 0 ? (
                        <span className="text-xs font-medium text-emerald-700">Balanced</span>
                      ) : (
                        <span className="text-xs text-slate-400">Not set</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredBalanceRows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-slate-400">
                    <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    No inventory items matched your search.
                  </td>
                </tr>
              )}
            </tbody>
            {inventoryBalanceRows.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                <tr>
                  <td colSpan={3} className="py-3.5 px-5">
                    Inventory Totals ({inventoryBalanceRows.length} items)
                  </td>
                  <td className="py-3.5 px-4 text-center tabular-nums">
                    {balanceTotals.totalCurrentStock}
                  </td>
                  <td className="py-3.5 px-4 text-center tabular-nums">
                    {balanceTotals.totalUnitsSold}
                  </td>
                  <td className="py-3.5 px-4 tabular-nums">
                    {balanceTotals.totalBeginningQty} units
                  </td>
                  <td className="py-3.5 px-4">—</td>
                  <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                    {formatCurrency(balanceTotals.totalBeginningValue)}
                  </td>
                  <td className="py-3.5 px-5 text-right text-red-600 tabular-nums whitespace-nowrap">
                    {formatCurrency(balanceTotals.totalVarianceLoss)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <TablePagination
          totalItems={filteredBalanceRows.length}
          currentPage={balancesPage}
          itemsPerPage={balancesPerPage}
          onPageChange={setBalancesPage}
          onItemsPerPageChange={setBalancesPerPage}
        />
      </div>

      {/* Track Sales Loss */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Sales Loss Tracker</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Spoilage, kitchen waste, shortages ({formatCurrency(financialSummary.loggedLossTotal)}) · Cancelled orders ({formatCurrency(financialSummary.cancelledRevenueLoss)}) · Inventory variance ({formatCurrency(financialSummary.inventoryVarianceLoss)})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLossForm(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{showLossForm ? 'Close Form' : 'Record Sales Loss'}</span>
          </button>
        </div>

        {showLossForm && (
          <form
            onSubmit={handleSubmitSalesLoss}
            className="p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
              <select
                value={lossReason}
                onChange={e => setLossReason(e.target.value as SalesLoss['reason'])}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
              >
                {LOSS_REASONS.map(reason => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Inventory Item (Optional)
              </label>
              <select
                value={lossProductId}
                onChange={e => handleLossProductSelect(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
              >
                <option value="">General / Non-item loss</option>
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
              <input
                type="text"
                required
                maxLength={120}
                value={lossTitle}
                onChange={e => setLossTitle(e.target.value)}
                placeholder="e.g. Expired milk batch"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Qty</label>
              <input
                type="number"
                min="0"
                step="1"
                value={lossQuantity}
                onChange={e => handleLossQtyChange(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Loss Amount (₱)</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={lossAmount}
                onChange={e => setLossAmount(e.target.value)}
                placeholder="0.00"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="date"
                required
                value={lossDate}
                onChange={e => setLossDate(e.target.value)}
                className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={isSavingLoss}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSavingLoss ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-5">Description</th>
                <th className="py-3 px-5">Reason</th>
                <th className="py-3 px-5">Item</th>
                <th className="py-3 px-5 text-center">Qty</th>
                <th className="py-3 px-5 text-right">Loss Amount</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedSalesLosses.map(loss => (
                <tr key={loss.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {loss.date}
                  </td>
                  <td className="py-3 px-5 font-semibold text-slate-800">{loss.title}</td>
                  <td className="py-3 px-5 text-xs text-slate-600">{loss.reason}</td>
                  <td className="py-3 px-5 text-xs text-slate-600">{loss.productName || '—'}</td>
                  <td className="py-3 px-5 text-center tabular-nums text-slate-700">
                    {loss.quantity}
                  </td>
                  <td className="py-3 px-5 text-right font-bold text-red-600 tabular-nums whitespace-nowrap">
                    {formatCurrency(loss.lossAmount)}
                  </td>
                  <td className="py-3 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteSalesLoss(loss.id)}
                      aria-label={`Delete loss ${loss.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {salesLosses.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                    No manual sales loss incidents logged. Cancelled orders ({cancelledOrders.length}) and inventory variances are tracked automatically above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={salesLosses.length}
          currentPage={lossesPage}
          itemsPerPage={lossesPerPage}
          onPageChange={setLossesPage}
          onItemsPerPageChange={setLossesPerPage}
        />
      </div>

      <InvoiceModal
        isOpen={!!receiptOrder}
        onClose={() => setReceiptOrder(null)}
        order={receiptOrder}
      />
    </div>
  );
};

export default TotalRevenueSummary;
