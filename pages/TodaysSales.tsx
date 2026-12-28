import React, { useMemo, useState, useEffect } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Receipt,
  Search,
  Eye
} from 'lucide-react';
import { Order, View } from '../types';
import { formatCurrency, formatTime } from '../utils/formatters';
import {
  parseOrderDate,
  isRevenueOrder,
  toDateKey,
  exportSalesOrdersCsv
} from '../utils/salesHelpers';
import InvoiceModal from '../components/InvoiceModal';

interface TodaysSalesProps {
  orders: Order[];
  initialDate?: string | null;
  onBack: () => void;
  onNavigateView: (view: View) => void;
}

const TodaysSales: React.FC<TodaysSalesProps> = ({
  orders,
  initialDate,
  onBack,
  onNavigateView
}) => {
  const todayKey = toDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(initialDate || todayKey);
  const [searchQuery, setSearchQuery] = useState('');
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (initialDate) {
      setSelectedDate(initialDate);
    }
  }, [initialDate]);

  const selectedDateObj = useMemo(() => {
    const parsed = new Date(`${selectedDate}T00:00:00`);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [selectedDate]);

  const isViewingToday = selectedDate === todayKey;

  const shiftDate = (deltaDays: number) => {
    const next = new Date(selectedDateObj);
    next.setDate(next.getDate() + deltaDays);
    setSelectedDate(toDateKey(next));
  };

  const { dayOrders, metrics, hourlyData } = useMemo(() => {
    const prevDate = new Date(selectedDateObj);
    prevDate.setDate(prevDate.getDate() - 1);
    const prevKey = toDateKey(prevDate);

    const matched: Array<{ order: Order; tsMs: number; hour: number }> = [];
    let previousDayTotal = 0;

    for (const order of orders) {
      if (!isRevenueOrder(order)) continue;
      const d = parseOrderDate(order.timestamp);
      const tsMs = d.getTime();
      if (isNaN(tsMs)) continue;
      const key = toDateKey(d);
      if (key === selectedDate) {
        matched.push({ order, tsMs, hour: d.getHours() });
      } else if (key === prevKey) {
        previousDayTotal += order.total;
      }
    }

    matched.sort((a, b) => b.tsMs - a.tsMs);

    const buckets = Array.from({ length: 24 }, (_, hour) => {
      const label =
        hour === 0
          ? '12 AM'
          : hour < 12
            ? `${hour} AM`
            : hour === 12
              ? '12 PM'
              : `${hour - 12} PM`;
      return { hour, label, sales: 0, orders: 0 };
    });

    const methodMap: Record<Order['paymentMethod'], { key: string; label: string; total: number; count: number }> = {
      cash: { key: 'cash', label: 'Cash', total: 0, count: 0 },
      gcash: { key: 'gcash', label: 'GCash', total: 0, count: 0 },
      debit_credit: { key: 'debit_credit', label: 'Debit / Credit', total: 0, count: 0 },
      bank_transfer: { key: 'bank_transfer', label: 'Bank Transfer', total: 0, count: 0 }
    };

    let grossSales = 0;
    let totalItems = 0;
    let cashTotal = 0;
    let minActiveHour = 24;
    let maxActiveHour = -1;

    const sortedOrders: Order[] = new Array(matched.length);
    for (let i = 0; i < matched.length; i++) {
      const { order, hour } = matched[i];
      sortedOrders[i] = order;
      grossSales += order.total;

      for (const item of order.items) {
        totalItems += item.quantity;
      }

      if (order.paymentMethod === 'cash') {
        cashTotal += order.total;
      }

      const methodEntry = methodMap[order.paymentMethod];
      if (methodEntry) {
        methodEntry.total += order.total;
        methodEntry.count += 1;
      }

      if (buckets[hour]) {
        buckets[hour].sales += order.total;
        buckets[hour].orders += 1;
        if (hour < minActiveHour) minActiveHour = hour;
        if (hour > maxActiveHour) maxActiveHour = hour;
      }
    }

    const totalOrders = sortedOrders.length;
    const avgOrder = totalOrders > 0 ? grossSales / totalOrders : 0;
    const pctDiff =
      previousDayTotal > 0 ? ((grossSales - previousDayTotal) / previousDayTotal) * 100 : null;

    const slicedHourly =
      maxActiveHour < 0
        ? buckets.slice(8, 22)
        : buckets.slice(Math.max(0, Math.min(8, minActiveHour)), Math.min(23, Math.max(21, maxActiveHour)) + 1);

    return {
      dayOrders: sortedOrders,
      metrics: {
        grossSales,
        totalOrders,
        totalItems,
        avgOrder,
        cashTotal,
        digitalTotal: grossSales - cashTotal,
        methodBreakdown: [
          methodMap.cash,
          methodMap.gcash,
          methodMap.debit_credit,
          methodMap.bank_transfer
        ],
        pctDiff
      },
      hourlyData: slicedHourly
    };
  }, [orders, selectedDate, selectedDateObj]);

  const filteredDayOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dayOrders;
    return dayOrders.filter(
      o =>
        o.id.toLowerCase().includes(q) ||
        (o.customerName && o.customerName.toLowerCase().includes(q)) ||
        (o.tableNumber !== undefined && `table ${o.tableNumber}`.includes(q))
    );
  }, [dayOrders, searchQuery]);

  const formattedHeaderDate = selectedDateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  return (
    <div className="p-6 lg:p-8 h-full overflow-y-auto custom-scrollbar bg-slate-50/40 animate-fade-in">
      {/* Top Breadcrumb & Navigation */}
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
            <span className="text-white font-semibold">Today&apos;s Sales</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {isViewingToday ? "Today's Sales Monitor" : 'Daily Sales Monitor'}
          </h1>
          <p className="text-sm text-lime-100/85 mt-0.5">{formattedHeaderDate}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Quick Period Switcher */}
          <div className="flex items-center gap-1 p-1 bg-white/10 rounded-xl border border-white/20 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => onNavigateView(View.TOTAL_REVENUE)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-lime-100 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              Total Revenue
            </button>
            <button
              type="button"
              onClick={() => onNavigateView(View.DAILY_SALES)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-lime-300 text-[#1b2e07] shadow-sm whitespace-nowrap shrink-0"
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

          {/* Day Navigator */}
          <div className="flex items-center gap-1.5 bg-white border border-white/30 rounded-xl p-1 shadow-xs">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              aria-label="Previous day"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 ml-2 pointer-events-none" />
              <input
                type="date"
                value={selectedDate}
                onChange={e => e.target.value && setSelectedDate(e.target.value)}
                aria-label="Select date"
                className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => shiftDate(1)}
              aria-label="Next day"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {!isViewingToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2.5 py-1 text-xs font-semibold text-primary hover:bg-lime-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Today
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => exportSalesOrdersCsv(dayOrders, `daily_sales_${selectedDate}.csv`)}
            disabled={dayOrders.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-lime-300 hover:bg-lime-200 text-[#1b2e07] rounded-xl text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 shadow-xs"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Gross Daily Sales</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(metrics.grossSales)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {metrics.pctDiff === null
              ? 'No completed sales yesterday'
              : `${metrics.pctDiff >= 0 ? '+' : ''}${metrics.pctDiff.toFixed(1)}% vs previous day`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Orders & Items Sold</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {metrics.totalOrders}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {metrics.totalItems} items sold across completed orders
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Order Value</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(metrics.avgOrder)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Per completed transaction</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Cash vs Digital</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(metrics.cashTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            Cash · {formatCurrency(metrics.digitalTotal)} digital
          </p>
        </div>
      </div>

      {/* Hourly Sales Chart & Payment Method Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-bold text-slate-900">Hourly Sales Breakdown</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Revenue progression by hour for {selectedDate}
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dailyHourlyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16a34a" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={val => `₱${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}`}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    fontSize: '12px'
                  }}
                  formatter={(value: number) => [formatCurrency(value), 'Sales']}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#16a34a"
                  strokeWidth={2.5}
                  fill="url(#dailyHourlyFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <h2 className="text-base font-bold text-slate-900">Payment Channels</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">Settlement breakdown for this day</p>

          <div className="space-y-4 flex-1">
            {metrics.methodBreakdown.map(channel => {
              const share =
                metrics.grossSales > 0 ? (channel.total / metrics.grossSales) * 100 : 0;
              return (
                <div key={channel.key} className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between text-sm mb-1.5">
                    <span className="font-semibold text-slate-800">{channel.label}</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatCurrency(channel.total)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-1">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, share)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-slate-500 tabular-nums">
                    <span>{channel.count} orders</span>
                    <span>{share.toFixed(0)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Daily Orders Ledger */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Completed Transactions</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {filteredDayOrders.length} completed order{filteredDayOrders.length === 1 ? '' : 's'} on {selectedDate}
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search ID, customer, table..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Time</th>
                <th className="py-3 px-5">Order ID</th>
                <th className="py-3 px-5">Customer / Table</th>
                <th className="py-3 px-5 text-center">Items</th>
                <th className="py-3 px-5">Method</th>
                <th className="py-3 px-5 text-right">Total</th>
                <th className="py-3 px-5 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredDayOrders.map(order => {
                const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
                return (
                  <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTime(order.timestamp)}
                    </td>
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      #{order.id.toUpperCase()}
                    </td>
                    <td className="py-3 px-5 text-slate-800 font-medium">
                      <span>{order.customerName || 'Walk-in Guest'}</span>
                      {order.tableNumber !== undefined && (
                        <span className="text-xs text-slate-500"> · Table {order.tableNumber}</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-center tabular-nums text-slate-700">{itemCount}</td>
                    <td className="py-3 px-5 text-xs font-medium text-slate-700 capitalize whitespace-nowrap">
                      {order.paymentMethod.replace('_', ' ')}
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

              {filteredDayOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-14 text-center">
                    <Receipt className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-600">
                      No completed sales recorded for {selectedDate}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Completed transactions for this date will appear here automatically.
                    </p>
                    {!isViewingToday && (
                      <button
                        type="button"
                        onClick={() => setSelectedDate(todayKey)}
                        className="mt-4 px-4 py-2 bg-primary text-white text-xs font-semibold rounded-xl hover:bg-primary-hover transition-colors"
                      >
                        Return to Today
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InvoiceModal
        isOpen={!!receiptOrder}
        onClose={() => setReceiptOrder(null)}
        order={receiptOrder}
      />
    </div>
  );
};

export default TodaysSales;
