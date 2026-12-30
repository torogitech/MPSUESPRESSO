import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Coins,
  Download,
  Filter,
  Plus,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Expense, IngredientUnit, Product } from '../types';
import { formatCurrency, formatTime } from '../utils/formatters';
import {
  EXPENSE_CATEGORIES,
  PageSizeOption,
  exportExpensesCsv,
  paginateRows,
  toDateKey,
} from '../utils/salesHelpers';
import {
  AUTO_LOW_REASON_PREFIX,
  collectKnownIngredientNames,
  formatGrams,
  getAllIngredientPoolAlerts,
  getIngredientExpenseSummary,
  getIngredientPreferredUnit,
  getProductIngredientStatus,
} from '../utils/ingredientHelpers';
import TablePagination from '../components/TablePagination';

export interface ExpensesProps {
  products: Product[];
  expenses: Expense[];
  onAddExpense: (expense: Omit<Expense, 'id' | 'createdAt' | 'recordedBy'>) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onUpdateProducts: (products: Product[]) => void | Promise<void>;
  onBackToInventory: () => void;
  prefillIngredientName?: string | null;
  onConsumePrefill?: () => void;
}

const toLocalTimeHHMM = (timestampMs?: number): string => {
  if (!timestampMs) return '';
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

const getOffsetDateKey = (daysDelta: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  return toDateKey(d);
};

const getMonthStartDateKey = (): string => {
  const d = new Date();
  d.setDate(1);
  return toDateKey(d);
};

const Expenses: React.FC<ExpensesProps> = ({
  products,
  expenses,
  onAddExpense,
  onDeleteExpense,
  onUpdateProducts,
  onBackToInventory,
  prefillIngredientName,
  onConsumePrefill,
}) => {
  const todayKey = toDateKey(new Date());
  const topContainerRef = useRef<HTMLDivElement>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);

  // Add Expense form states
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<Expense['category']>('Ingredients');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseIngredientName, setExpenseIngredientName] = useState('');
  const [expenseGrams, setExpenseGrams] = useState('');
  const [expenseUnit, setExpenseUnit] = useState<IngredientUnit>('g');
  const [expenseDate, setExpenseDate] = useState(todayKey);
  const [expenseNotes, setExpenseNotes] = useState('');
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [expenseSavedMsg, setExpenseSavedMsg] = useState(false);
  const [isMarkingUnavailable, setIsMarkingUnavailable] = useState(false);

  // Filter & table states
  const [showDateTimeFilters, setShowDateTimeFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | Expense['category']>('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<PageSizeOption>(10);

  useEffect(() => {
    if (!prefillIngredientName?.trim()) return;
    const name = prefillIngredientName.trim();
    setExpenseTitle(`${name} Restock`);
    setExpenseCategory('Ingredients');
    setExpenseIngredientName(name);
    setExpenseUnit(getIngredientPreferredUnit(name, expenses, products));
    setExpenseDate(todayKey);
    onConsumePrefill?.();
    window.setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, [prefillIngredientName, expenses, products, todayKey, onConsumePrefill]);

  const knownIngredientNames = useMemo(
    () => collectKnownIngredientNames(products, expenses),
    [products, expenses]
  );

  const ingredientPoolAlerts = useMemo(
    () => getAllIngredientPoolAlerts(expenses, products),
    [expenses, products]
  );

  const lowOrOutIngredientAlerts = useMemo(
    () => ingredientPoolAlerts.filter((a) => a.status === 'out' || a.status === 'low'),
    [ingredientPoolAlerts]
  );

  const productIngredientStatusMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getProductIngredientStatus>>();
    for (const p of products) {
      map.set(p.id, getProductIngredientStatus(p, expenses));
    }
    return map;
  }, [products, expenses]);

  const activeDateTimeFilterCount = useMemo(() => {
    let count = 0;
    if (startDate) count += 1;
    if (endDate) count += 1;
    if (startTime) count += 1;
    if (endTime) count += 1;
    return count;
  }, [startDate, endDate, startTime, endTime]);

  const hasAnyActiveFilter =
    Boolean(searchQuery.trim()) || categoryFilter !== 'All' || activeDateTimeFilterCount > 0;

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...expenses].sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

    return sorted.filter((exp) => {
      if (categoryFilter !== 'All' && exp.category !== categoryFilter) {
        return false;
      }

      if (startDate && exp.date < startDate) {
        return false;
      }
      if (endDate && exp.date > endDate) {
        return false;
      }

      if (startTime || endTime) {
        const hhmm = toLocalTimeHHMM(exp.createdAt);
        if (!hhmm) return false;
        if (startTime && endTime && startTime > endTime) {
          // Overnight window (e.g., 22:00 - 06:00)
          if (!(hhmm >= startTime || hhmm <= endTime)) {
            return false;
          }
        } else {
          if (startTime && hhmm < startTime) return false;
          if (endTime && hhmm > endTime) return false;
        }
      }

      if (q) {
        const haystack = [
          exp.title,
          exp.category,
          exp.ingredientName || '',
          exp.notes || '',
          exp.recordedBy || '',
          exp.date,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [expenses, searchQuery, categoryFilter, startDate, endDate, startTime, endTime]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, startDate, endDate, startTime, endTime]);

  const paginatedExpenses = useMemo(
    () => paginateRows(filteredExpenses, currentPage, itemsPerPage),
    [filteredExpenses, currentPage, itemsPerPage]
  );

  const summaryStats = useMemo(() => {
    const allTimeTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
    const filteredTotal = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
    const remainingPoolValue = ingredientPoolAlerts.reduce(
      (sum, alert) => sum + alert.pool.remainingValue,
      0
    );
    return {
      allTimeTotal,
      filteredTotal,
      remainingPoolValue,
    };
  }, [expenses, filteredExpenses, ingredientPoolAlerts]);

  const handleApplyDatePreset = (preset: 'all' | 'today' | 'yesterday' | 'last7' | 'month') => {
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'today') {
      setStartDate(todayKey);
      setEndDate(todayKey);
    } else if (preset === 'yesterday') {
      const y = getOffsetDateKey(-1);
      setStartDate(y);
      setEndDate(y);
    } else if (preset === 'last7') {
      setStartDate(getOffsetDateKey(-6));
      setEndDate(todayKey);
    } else if (preset === 'month') {
      setStartDate(getMonthStartDateKey());
      setEndDate(todayKey);
    }
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setStartDate('');
    setEndDate('');
    setStartTime('');
    setEndTime('');
  };

  const handleExportCsv = () => {
    if (filteredExpenses.length === 0) return;
    const rangeTag =
      startDate || endDate
        ? `${startDate || 'start'}_to_${endDate || 'end'}`
        : todayKey;
    exportExpensesCsv(filteredExpenses, `expenses_${rangeTag}.csv`);
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingExpense) return;
    const parsedAmount = parseFloat(expenseAmount);
    if (!expenseTitle.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) return;

    const parsedGrams =
      expenseCategory === 'Ingredients'
        ? Math.round((parseFloat(expenseGrams) || 0) * 100) / 100
        : 0;
    const resolvedIngName =
      expenseCategory === 'Ingredients'
        ? (expenseIngredientName.trim() || expenseTitle.trim()).slice(0, 80)
        : '';

    setIsSavingExpense(true);
    try {
      await onAddExpense({
        title: expenseTitle.trim().slice(0, 120),
        category: expenseCategory,
        amount: Math.round(parsedAmount * 100) / 100,
        date: expenseDate || todayKey,
        ...(expenseNotes.trim() ? { notes: expenseNotes.trim().slice(0, 300) } : {}),
        ...(parsedGrams > 0
          ? {
              ingredientName: resolvedIngName,
              ...(expenseUnit === 'ml' ? { unit: 'ml' as const } : {}),
              grams: parsedGrams,
              remainingGrams: parsedGrams,
            }
          : {}),
      });
      setExpenseTitle('');
      setExpenseAmount('');
      setExpenseIngredientName('');
      setExpenseGrams('');
      setExpenseUnit('g');
      setExpenseNotes('');
      setExpenseSavedMsg(true);
      window.setTimeout(() => setExpenseSavedMsg(false), 3000);
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handlePrefillIngredientRestock = (ingredientName: string) => {
    setExpenseTitle(`${ingredientName} Restock`);
    setExpenseCategory('Ingredients');
    setExpenseIngredientName(ingredientName);
    setExpenseUnit(getIngredientPreferredUnit(ingredientName, expenses, products));
    setExpenseDate(todayKey);
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleMarkLowIngredientItemsUnavailable = async (productIds?: string[]) => {
    if (isMarkingUnavailable) return;
    const targetIds = new Set(productIds);
    const nextProducts = products.map((p) => {
      const ingStatus = productIngredientStatusMap.get(p.id);
      if (!ingStatus) return p;
      const shouldTarget =
        targetIds.size > 0
          ? targetIds.has(p.id)
          : ingStatus.isOutOfIngredients || ingStatus.isLowIngredients;
      if (!shouldTarget || p.isAvailable === false) return p;
      return {
        ...p,
        isAvailable: false,
        unavailableReason:
          ingStatus.reason || `${AUTO_LOW_REASON_PREFIX} Low or depleted ingredients`,
      };
    });

    setIsMarkingUnavailable(true);
    try {
      await onUpdateProducts(nextProducts);
    } finally {
      setIsMarkingUnavailable(false);
    }
  };

  return (
    <div
      ref={topContainerRef}
      className="p-6 lg:p-8 h-full overflow-y-auto custom-scrollbar bg-slate-50/40 animate-fade-in space-y-6"
    >
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-lime-200/85 mb-2">
            <button
              type="button"
              onClick={onBackToInventory}
              className="inline-flex items-center gap-1.5 text-lime-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-lime-300" />
              <span>Stock Management</span>
            </button>
            <span aria-hidden="true" className="text-white/40">/</span>
            <span className="text-white font-semibold">Record &amp; Track Expenses</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Record &amp; Track Expenses</h1>
          <p className="text-sm text-lime-100/85 mt-0.5">
            Log operating expenses, restock ingredient pools (g / ml), filter by date &amp; time, and export CSV reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowDateTimeFilters((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 border ${
              showDateTimeFilters || activeDateTimeFilterCount > 0
                ? 'bg-white text-[#1b2e07] border-white shadow-sm'
                : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span>Filter Date &amp; Time</span>
            {activeDateTimeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-black leading-none">
                {activeDateTimeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredExpenses.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-lime-300 hover:bg-lime-200 text-[#1b2e07] rounded-xl text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 shadow-xs"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{hasAnyActiveFilter ? 'Filtered Expenses' : 'Total Recorded Expenses'}</span>
            <Receipt className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(summaryStats.filteredTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {filteredExpenses.length} {filteredExpenses.length === 1 ? 'entry' : 'entries'}
            {hasAnyActiveFilter ? ` of ${expenses.length} total` : ''}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>All-Time Expenses</span>
            <Coins className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {formatCurrency(summaryStats.allTimeTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            Synced with Sales Analytics &amp; Revenue
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tracked Ingredient Pools</span>
            <Scale className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {ingredientPoolAlerts.length}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {lowOrOutIngredientAlerts.length > 0
              ? `${lowOrOutIngredientAlerts.length} need restock`
              : 'All pools healthy'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Remaining Stock Value</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {formatCurrency(summaryStats.remainingPoolValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">Estimated unused ingredient value</p>
        </div>
      </div>

      {/* Low / Empty Ingredient Restock Alerts */}
      {lowOrOutIngredientAlerts.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/75 p-5 space-y-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-rose-950">
                Bought Items Low / Empty on Stock — Restock Required ({lowOrOutIngredientAlerts.length})
              </h2>
              <p className="text-xs text-rose-900/90 mt-0.5">
                These ingredients need to be restocked again. Menu items without enough remaining stock are marked{' '}
                <strong>Not Available</strong> since no ingredients can be used.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {lowOrOutIngredientAlerts.map((alert) => {
              const isOut = alert.status === 'out';
              const unblockedLowItems = alert.affectedProducts.filter(
                (ap) => !ap.isMarkedUnavailable
              );
              return (
                <div
                  key={alert.pool.ingredientName}
                  className={`rounded-xl border p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isOut ? 'border-rose-200' : 'border-amber-200'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {alert.pool.ingredientName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          isOut ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isOut ? 'Empty / Needs Restock' : `Low Stock (${alert.remainingPct}%)`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Remaining:{' '}
                      <strong>
                        {formatGrams(alert.pool.totalRemainingGrams, alert.pool.unit)}
                      </strong>{' '}
                      of {formatGrams(alert.pool.totalPurchasedGrams, alert.pool.unit)}
                      {alert.servingsLeft !== null && (
                        <span>
                          {' '}
                          · ~{alert.servingsLeft} serving{alert.servingsLeft === 1 ? '' : 's'} left
                        </span>
                      )}
                    </p>
                    {alert.affectedProducts.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        Affected menu items:{' '}
                        {alert.affectedProducts
                          .map(
                            (ap) =>
                              `${ap.name}${ap.isMarkedUnavailable ? ' (Not Available)' : ''}`
                          )
                          .join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {unblockedLowItems.length > 0 && (
                      <button
                        type="button"
                        disabled={isMarkingUnavailable}
                        onClick={() =>
                          void handleMarkLowIngredientItemsUnavailable(
                            unblockedLowItems.map((u) => u.id)
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        Mark Items Not Available
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePrefillIngredientRestock(alert.pool.ingredientName)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Restock</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content Grid: Add Expense Form + Ingredient Stock Balances */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Record Expense Form */}
        <div
          ref={formSectionRef}
          className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Record New Expense</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Log store bills, supplies, or ingredient restocks in grams (g) or milliliters (ml)
              </p>
            </div>
          </div>

          {expenseSavedMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Expense saved and synced to Sales Analytics &amp; Revenue Summary.</span>
            </div>
          )}

          <form onSubmit={handleSubmitExpense} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Expense Description *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={expenseTitle}
                  onChange={(e) => setExpenseTitle(e.target.value)}
                  placeholder="e.g. Espresso Beans 1kg, Fresh Milk 2L"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Category *
                </label>
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value as Expense['category'])}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Amount (₱) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Date *
                </label>
                <input
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={expenseNotes}
                  onChange={(e) => setExpenseNotes(e.target.value)}
                  placeholder="Supplier or receipt no."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            {expenseCategory === 'Ingredients' && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                      Ingredient Name (for Stock Deduction)
                    </label>
                    <input
                      type="text"
                      list="expenses-page-ingredient-suggestions"
                      maxLength={80}
                      value={expenseIngredientName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setExpenseIngredientName(val);
                        if (val.trim()) {
                          const matchedPool = getIngredientExpenseSummary(expenses, val);
                          if (matchedPool) {
                            setExpenseUnit(matchedPool.unit);
                          }
                        }
                      }}
                      placeholder={expenseTitle.trim() || 'e.g. Espresso Beans, Fresh Milk'}
                      className="w-full bg-white border border-emerald-200 rounded-xl py-2 px-3 text-sm text-slate-900 focus:outline-none focus:border-primary"
                    />
                    <datalist id="expenses-page-ingredient-suggestions">
                      {knownIngredientNames.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[10px] font-bold text-emerald-900 uppercase tracking-wider">
                        Quantity in {expenseUnit === 'ml' ? 'Milliliters (ml)' : 'Grams (g)'}
                      </label>
                      <div className="inline-flex rounded-lg bg-white border border-emerald-200 p-0.5">
                        <button
                          type="button"
                          onClick={() => setExpenseUnit('g')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                            expenseUnit === 'g'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Grams (g)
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
                          Milliliters (ml)
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={expenseGrams}
                        onChange={(e) => setExpenseGrams(e.target.value)}
                        placeholder="e.g. 1000"
                        className="w-full bg-white border border-emerald-200 rounded-xl py-2 pl-3 pr-10 text-sm font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        {expenseUnit}
                      </span>
                    </div>
                    {(parseFloat(expenseAmount) || 0) > 0 && (parseFloat(expenseGrams) || 0) > 0 && (
                      <p className="text-[11px] font-semibold text-emerald-700 mt-1 tabular-nums">
                        Unit cost:{' '}
                        {formatCurrency(
                          (parseFloat(expenseAmount) || 0) / (parseFloat(expenseGrams) || 1)
                        )}{' '}
                        / {expenseUnit}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={
                  isSavingExpense || !expenseTitle.trim() || (parseFloat(expenseAmount) || 0) <= 0
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{isSavingExpense ? 'Saving...' : 'Add Expense'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Ingredient Stock Balances Card */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Ingredient Stock Balances (g / ml)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically deducted when menu recipes are sold
              </p>
            </div>
          </div>

          {ingredientPoolAlerts.length > 0 ? (
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto custom-scrollbar pr-1">
              {ingredientPoolAlerts.map((alert) => {
                const { pool, status } = alert;
                const cardStyle =
                  status === 'out'
                    ? 'border-rose-300 bg-rose-50/60'
                    : status === 'low'
                      ? 'border-amber-300 bg-amber-50/60'
                      : 'border-emerald-200/80 bg-emerald-50/40';
                const remTextStyle =
                  status === 'out'
                    ? 'text-rose-700'
                    : status === 'low'
                      ? 'text-amber-700'
                      : 'text-emerald-700';

                return (
                  <div
                    key={pool.ingredientName}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${cardStyle}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {pool.ingredientName}
                        </p>
                        {status !== 'healthy' && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                              status === 'out'
                                ? 'bg-rose-600 text-white'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            {status === 'out' ? 'Needs Restock' : 'Low Stock'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 tabular-nums mt-0.5">
                        {formatGrams(pool.totalPurchasedGrams, pool.unit)} bought · -
                        {formatGrams(pool.totalDeductedGrams, pool.unit)} used
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-sm font-black tabular-nums ${remTextStyle}`}>
                        {formatGrams(pool.totalRemainingGrams, pool.unit)} left
                      </p>
                      {status !== 'healthy' ? (
                        <button
                          type="button"
                          onClick={() => handlePrefillIngredientRestock(pool.ingredientName)}
                          className="text-[11px] font-bold text-slate-800 hover:text-primary underline mt-0.5"
                        >
                          Restock now
                        </button>
                      ) : (
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatCurrency(pool.remainingValue)} value
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
              Record an Ingredients expense with grams (g) or milliliters (ml) to track stock balances.
            </div>
          )}
        </div>
      </div>

      {/* Expenses Ledger with Date & Time Filters and Export CSV */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Expenses Ledger ({filteredExpenses.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Showing total {formatCurrency(summaryStats.filteredTotal)} across {filteredExpenses.length}{' '}
                {filteredExpenses.length === 1 ? 'record' : 'records'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:w-64 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search description, ingredient..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-xs text-slate-900 focus:outline-none focus:border-primary"
                />
              </div>

              <select
                aria-label="Filter by expense category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'All' | Expense['category'])}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:border-primary"
              >
                <option value="All">All Categories</option>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowDateTimeFilters((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  showDateTimeFilters || activeDateTimeFilterCount > 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filter by Date &amp; Time</span>
                {activeDateTimeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black leading-none">
                    {activeDateTimeFilterCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredExpenses.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {showDateTimeFilters && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mr-1">
                    Quick Date:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApplyDatePreset('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      !startDate && !endDate
                        ? 'bg-primary text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    All Time
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyDatePreset('today')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      startDate === todayKey && endDate === todayKey
                        ? 'bg-primary text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyDatePreset('yesterday')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      startDate === getOffsetDateKey(-1) && endDate === getOffsetDateKey(-1)
                        ? 'bg-primary text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Yesterday
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyDatePreset('last7')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      startDate === getOffsetDateKey(-6) && endDate === todayKey
                        ? 'bg-primary text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyDatePreset('month')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      startDate === getMonthStartDateKey() && endDate === todayKey
                        ? 'bg-primary text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    This Month
                  </button>
                </div>

                {hasAnyActiveFilter && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Filters</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    From Time
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    To Time
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Date &amp; Time</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Recorded By</th>
                <th className="py-3 px-5 text-right">Amount</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedExpenses.map((exp) => {
                const hasGrams = exp.grams !== undefined && exp.grams > 0;
                const expUnit = exp.unit || 'g';
                const remGrams =
                  exp.remainingGrams !== undefined
                    ? exp.remainingGrams
                    : hasGrams
                      ? Math.max(0, (exp.grams || 0) - (exp.deductedGrams || 0))
                      : 0;
                const timeStr = exp.createdAt ? formatTime(exp.createdAt) : '';
                return (
                  <tr key={exp.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-5 text-xs whitespace-nowrap tabular-nums">
                      <span className="font-mono font-semibold text-slate-800 block">
                        {exp.date}
                      </span>
                      {timeStr && <span className="text-[11px] text-slate-400">{timeStr}</span>}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{exp.title}</p>
                      {hasGrams && (
                        <p className="text-[11px] font-medium text-emerald-700 tabular-nums mt-0.5">
                          {exp.sourceOrderId
                            ? `Deducted ${formatGrams(exp.deductedGrams || exp.grams || 0, expUnit)}`
                            : `${formatGrams(exp.grams || 0, expUnit)} · -${formatGrams(exp.deductedGrams || 0, expUnit)} used · ${formatGrams(remGrams, expUnit)} left`}
                        </p>
                      )}
                      {exp.notes && (
                        <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">
                          {exp.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                        {exp.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {exp.recordedBy || 'Admin'}
                    </td>
                    <td className="py-3 px-5 text-right font-mono font-bold text-amber-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(exp.amount)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteExpense(exp.id)}
                        aria-label={`Delete expense ${exp.title}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredExpenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                    {expenses.length === 0
                      ? 'No expenses recorded yet. Enter your first purchase or operating expense above.'
                      : 'No expenses match your selected date, time, or search filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filteredExpenses.length}
          currentPage={currentPage}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
        />
      </div>
    </div>
  );
};

export default Expenses;
