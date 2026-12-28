import React, { useMemo, useState } from 'react';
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
  Eye,
  TrendingUp
} from 'lucide-react';
import { Order, View } from '../types';
import { formatCurrency } from '../utils/formatters';
import {
  parseOrderDate,
  isRevenueOrder,
  toDateKey,
  toMonthKey,
  exportSalesOrdersCsv
} from '../utils/salesHelpers';

interface MonthlySalesProps {
  orders: Order[];
  onBack: () => void;
  onNavigateView: (view: View) => void;
  onInspectDay: (dateKey: string) => void;
}

const MonthlySales: React.FC<MonthlySalesProps> = ({
  orders,
  onBack,
  onNavigateView,
  onInspectDay
}) => {
  const currentMonthKey = toMonthKey(new Date());
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);

  const [yearNum, monthNum] = useMemo(() => {
    const parts = selectedMonth.split('-').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return [parts[0], parts[1]];
    }
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1];
  }, [selectedMonth]);

  const monthDateObj = useMemo(() => new Date(yearNum, monthNum - 1, 1), [yearNum, monthNum]);
  const isCurrentMonth = selectedMonth === currentMonthKey;

  const shiftMonth = (deltaMonths: number) => {
    const next = new Date(yearNum, monthNum - 1 + deltaMonths, 1);
    setSelectedMonth(toMonthKey(next));
  };

  const daysInMonth = useMemo(() => new Date(yearNum, monthNum, 0).getDate(), [yearNum, monthNum]);

  const { monthOrders, dailyTrend, weeklyBuckets, summary, activeDailyLedger } = useMemo(() => {
    const prevDate = new Date(yearNum, monthNum - 2, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonth = prevDate.getMonth();
    const targetMonthIdx = monthNum - 1;

    const list = Array.from({ length: daysInMonth }, (_, idx) => {
      const dayNum = idx + 1;
      const d = new Date(yearNum, targetMonthIdx, dayNum);
      return {
        dayNum,
        label: String(dayNum),
        dateKey: toDateKey(d),
        dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        dayName: d.toLocaleDateString('en-US', { weekday: 'short' }),
        ordersCount: 0,
        itemsCount: 0,
        cashSales: 0,
        digitalSales: 0,
        totalSales: 0
      };
    });

    const currentMonthOrders: Order[] = [];
    const categoryMap = new Map<string, number>();
    let previousMonthTotal = 0;
    let totalSales = 0;
    let totalItems = 0;

    for (const order of orders) {
      if (!isRevenueOrder(order)) continue;
      const d = parseOrderDate(order.timestamp);
      if (isNaN(d.getTime())) continue;

      const y = d.getFullYear();
      const m = d.getMonth();

      if (y === prevYear && m === prevMonth) {
        previousMonthTotal += order.total;
        continue;
      }

      if (y !== yearNum || m !== targetMonthIdx) continue;

      currentMonthOrders.push(order);
      totalSales += order.total;

      let orderItemsCount = 0;
      for (const item of order.items) {
        orderItemsCount += item.quantity;
        categoryMap.set(
          item.category,
          (categoryMap.get(item.category) || 0) + item.price * item.quantity
        );
      }
      totalItems += orderItemsCount;

      const bucket = list[d.getDate() - 1];
      if (bucket) {
        bucket.ordersCount += 1;
        bucket.itemsCount += orderItemsCount;
        bucket.totalSales += order.total;
        if (order.paymentMethod === 'cash') bucket.cashSales += order.total;
        else bucket.digitalSales += order.total;
      }
    }

    const shortMonth = monthDateObj.toLocaleDateString('en-US', { month: 'short' });
    const buckets: {
      weekLabel: string;
      rangeLabel: string;
      ordersCount: number;
      totalSales: number;
    }[] = [];

    for (let startDay = 1; startDay <= daysInMonth; startDay += 7) {
      const endDay = Math.min(daysInMonth, startDay + 6);
      let weekOrdersCount = 0;
      let weekSales = 0;
      for (let i = startDay - 1; i < endDay; i++) {
        weekOrdersCount += list[i].ordersCount;
        weekSales += list[i].totalSales;
      }
      buckets.push({
        weekLabel: `Week ${buckets.length + 1}`,
        rangeLabel: `${shortMonth} ${startDay}–${endDay}`,
        ordersCount: weekOrdersCount,
        totalSales: weekSales
      });
    }

    let activeDays = 0;
    let peakDay = list[0];
    const ledger: typeof list = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const day = list[i];
      if (day.ordersCount > 0) {
        activeDays += 1;
        ledger.push(day);
      }
      if (day.totalSales > peakDay.totalSales) {
        peakDay = day;
      }
    }

    const pctDiff =
      previousMonthTotal > 0 ? ((totalSales - previousMonthTotal) / previousMonthTotal) * 100 : null;

    const categories = Array.from(categoryMap.entries())
      .map(([name, revenue]) => ({ name, revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      monthOrders: currentMonthOrders,
      dailyTrend: list,
      weeklyBuckets: buckets,
      activeDailyLedger: ledger,
      summary: {
        totalSales,
        totalOrders: currentMonthOrders.length,
        totalItems,
        activeDays,
        dailyAvg: activeDays > 0 ? totalSales / activeDays : 0,
        peakDay,
        pctDiff,
        categories
      }
    };
  }, [orders, daysInMonth, yearNum, monthNum, monthDateObj]);

  const monthTitle = monthDateObj.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });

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
            <span className="text-white font-semibold">Monthly Sales</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Monthly Sales Monitor</h1>
          <p className="text-sm text-lime-100/85 mt-0.5">{monthTitle}</p>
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
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-lime-300 text-[#1b2e07] shadow-sm whitespace-nowrap shrink-0"
            >
              Monthly Sales
            </button>
          </div>

          {/* Month Selector */}
          <div className="flex items-center gap-1.5 bg-white border border-white/30 rounded-xl p-1 shadow-xs">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 ml-2 pointer-events-none" />
              <input
                type="month"
                value={selectedMonth}
                onChange={e => e.target.value && setSelectedMonth(e.target.value)}
                aria-label="Select month"
                className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {!isCurrentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                className="px-2.5 py-1 text-xs font-semibold text-primary hover:bg-lime-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                This Month
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              exportSalesOrdersCsv(monthOrders, `monthly_sales_${selectedMonth}.csv`)
            }
            disabled={monthOrders.length === 0}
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
          <p className="text-xs font-medium text-slate-500">Monthly Gross Sales</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(summary.totalSales)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {summary.pctDiff === null
              ? 'No completed sales last month'
              : `${summary.pctDiff >= 0 ? '+' : ''}${summary.pctDiff.toFixed(1)}% vs previous month`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Monthly Orders</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.totalOrders}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {summary.totalItems} items sold across {summary.activeDays} active day{summary.activeDays === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Avg. Active Day Revenue</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(summary.dailyAvg)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Based on days with completed orders</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Peak Sales Day</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.peakDay && summary.peakDay.totalSales > 0
              ? formatCurrency(summary.peakDay.totalSales)
              : formatCurrency(0)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {summary.peakDay && summary.peakDay.totalSales > 0
              ? `${summary.peakDay.dateLabel} · ${summary.peakDay.ordersCount} orders`
              : 'No recorded sales yet'}
          </p>
        </div>
      </div>

      {/* Month Trend Chart & Weekly Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="mb-6">
            <h2 className="text-base font-bold text-slate-900">Daily Revenue Trend</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Day-by-day revenue progression across {monthTitle}
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="monthlyDailyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  interval={2}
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
                  labelFormatter={day => `${monthDateObj.toLocaleDateString('en-US', { month: 'short' })} ${day}`}
                  formatter={(value: number) => [formatCurrency(value), 'Daily Sales']}
                />
                <Area
                  type="monotone"
                  dataKey="totalSales"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#monthlyDailyFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <h2 className="text-base font-bold text-slate-900">Weekly Breakdown</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Grouped by 7-day intervals</p>

          <div className="space-y-3 flex-1">
            {weeklyBuckets.map(bucket => (
              <div
                key={bucket.weekLabel}
                className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-b-0"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-800">{bucket.weekLabel}</p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {bucket.rangeLabel} · {bucket.ordersCount} orders
                  </p>
                </div>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {formatCurrency(bucket.totalSales)}
                </span>
              </div>
            ))}
          </div>

          {summary.categories.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-600 mb-3">Top Categories</h3>
              <div className="space-y-2">
                {summary.categories.slice(0, 3).map(cat => (
                  <div key={cat.name} className="flex justify-between text-xs">
                    <span className="text-slate-700 font-medium">{cat.name}</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatCurrency(cat.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Days Ledger */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Monthly Daily Ledger</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Days with completed sales in {monthTitle}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-5">Day</th>
                <th className="py-3 px-5 text-center">Orders</th>
                <th className="py-3 px-5 text-center">Items</th>
                <th className="py-3 px-5 text-right">Cash</th>
                <th className="py-3 px-5 text-right">Digital</th>
                <th className="py-3 px-5 text-right">Total</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {activeDailyLedger.map(day => (
                <tr key={day.dateKey} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-5 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {day.dateLabel}
                  </td>
                  <td className="py-3.5 px-5 text-slate-600">{day.dayName}</td>
                  <td className="py-3.5 px-5 text-center font-medium text-slate-800 tabular-nums">
                    {day.ordersCount}
                  </td>
                  <td className="py-3.5 px-5 text-center text-slate-600 tabular-nums">
                    {day.itemsCount}
                  </td>
                  <td className="py-3.5 px-5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {formatCurrency(day.cashSales)}
                  </td>
                  <td className="py-3.5 px-5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {formatCurrency(day.digitalSales)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatCurrency(day.totalSales)}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectDay(day.dateKey)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-primary hover:text-primary transition-colors whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Day</span>
                    </button>
                  </td>
                </tr>
              ))}

              {activeDailyLedger.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-14 text-center">
                    <TrendingUp className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-600">
                      No completed sales recorded for {monthTitle}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Completed transactions from this month will populate automatically.
                    </p>
                    {!isCurrentMonth && (
                      <button
                        type="button"
                        onClick={() => setSelectedMonth(currentMonthKey)}
                        className="mt-4 px-4 py-2 bg-primary text-white text-xs font-semibold rounded-xl hover:bg-primary-hover transition-colors"
                      >
                        Return to This Month
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default MonthlySales;
