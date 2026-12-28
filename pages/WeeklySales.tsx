import React, { useMemo, useState } from 'react';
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
  getWeekBounds,
  formatShortDateRange,
  exportSalesOrdersCsv
} from '../utils/salesHelpers';

interface WeeklySalesProps {
  orders: Order[];
  onBack: () => void;
  onNavigateView: (view: View) => void;
  onInspectDay: (dateKey: string) => void;
}

const WeeklySales: React.FC<WeeklySalesProps> = ({
  orders,
  onBack,
  onNavigateView,
  onInspectDay
}) => {
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => new Date());

  const { start: weekStart, end: weekEnd } = useMemo(
    () => getWeekBounds(weekAnchor),
    [weekAnchor]
  );

  const currentWeekBounds = useMemo(() => getWeekBounds(new Date()), []);
  const isCurrentWeek = toDateKey(weekStart) === toDateKey(currentWeekBounds.start);

  const shiftWeek = (deltaWeeks: number) => {
    const next = new Date(weekStart);
    next.setDate(next.getDate() + deltaWeeks * 7);
    setWeekAnchor(next);
  };

  const { weeklyOrders, dailyBreakdown, summary } = useMemo(() => {
    const weekStartMs = weekStart.getTime();
    const weekEndMs = weekEnd.getTime();
    const msPerDay = 24 * 60 * 60 * 1000;
    const prevStartMs = weekStartMs - 7 * msPerDay;
    const prevEndMs = weekEndMs - 7 * msPerDay;

    const todayKey = toDateKey(new Date());
    const days = Array.from({ length: 7 }, (_, idx) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + idx);
      const dateKey = toDateKey(date);
      return {
        dateKey,
        dayShort: date.toLocaleDateString('en-US', { weekday: 'short' }),
        dayFull: date.toLocaleDateString('en-US', { weekday: 'long' }),
        dateLabel: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        isToday: dateKey === todayKey,
        ordersCount: 0,
        itemsCount: 0,
        cashSales: 0,
        digitalSales: 0,
        totalSales: 0
      };
    });

    const mapByKey = new Map(days.map(d => [d.dateKey, d]));
    const itemStats = new Map<string, { name: string; qty: number; revenue: number }>();
    const currentWeekOrders: Order[] = [];
    let previousWeekTotal = 0;
    let totalSales = 0;
    let totalItems = 0;

    for (const order of orders) {
      if (!isRevenueOrder(order)) continue;
      const d = parseOrderDate(order.timestamp);
      const ms = d.getTime();
      if (isNaN(ms)) continue;

      if (ms >= prevStartMs && ms <= prevEndMs) {
        previousWeekTotal += order.total;
      }

      if (ms < weekStartMs || ms > weekEndMs) continue;

      currentWeekOrders.push(order);
      totalSales += order.total;

      let orderItemsCount = 0;
      for (const item of order.items) {
        orderItemsCount += item.quantity;
        const prev = itemStats.get(item.name) || { name: item.name, qty: 0, revenue: 0 };
        prev.qty += item.quantity;
        prev.revenue += item.price * item.quantity;
        itemStats.set(item.name, prev);
      }
      totalItems += orderItemsCount;

      const entry = mapByKey.get(toDateKey(d));
      if (entry) {
        entry.ordersCount += 1;
        entry.itemsCount += orderItemsCount;
        entry.totalSales += order.total;
        if (order.paymentMethod === 'cash') {
          entry.cashSales += order.total;
        } else {
          entry.digitalSales += order.total;
        }
      }
    }

    let bestDay = days[0];
    for (const day of days) {
      if (day.totalSales > bestDay.totalSales) {
        bestDay = day;
      }
    }

    const pctDiff =
      previousWeekTotal > 0 ? ((totalSales - previousWeekTotal) / previousWeekTotal) * 100 : null;

    const topItems = Array.from(itemStats.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      weeklyOrders: currentWeekOrders,
      dailyBreakdown: days,
      summary: {
        totalSales,
        totalOrders: currentWeekOrders.length,
        totalItems,
        dailyAverage: totalSales / 7,
        bestDay,
        pctDiff,
        topItems
      }
    };
  }, [orders, weekStart, weekEnd]);

  const rangeLabel = formatShortDateRange(weekStart, weekEnd);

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
            <span className="text-white font-semibold">Weekly Sales</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Weekly Sales Monitor</h1>
          <p className="text-sm text-lime-100/85 mt-0.5">
            Daily sales tracking for {rangeLabel}
          </p>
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
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-lime-300 text-[#1b2e07] shadow-sm whitespace-nowrap shrink-0"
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

          {/* Week Switcher */}
          <div className="flex items-center gap-1.5 bg-white border border-white/30 rounded-xl p-1 shadow-xs">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              aria-label="Previous week"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-xs font-semibold text-slate-800 whitespace-nowrap tabular-nums">
              {rangeLabel}
            </span>
            <button
              type="button"
              onClick={() => shiftWeek(1)}
              aria-label="Next week"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {!isCurrentWeek && (
              <button
                type="button"
                onClick={() => setWeekAnchor(new Date())}
                className="px-2.5 py-1 text-xs font-semibold text-primary hover:bg-lime-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                This Week
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              exportSalesOrdersCsv(
                weeklyOrders,
                `weekly_sales_${toDateKey(weekStart)}_to_${toDateKey(weekEnd)}.csv`
              )
            }
            disabled={weeklyOrders.length === 0}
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
          <p className="text-xs font-medium text-slate-500">Weekly Total Sales</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(summary.totalSales)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {summary.pctDiff === null
              ? 'No completed sales last week'
              : `${summary.pctDiff >= 0 ? '+' : ''}${summary.pctDiff.toFixed(1)}% vs previous week`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Daily Average</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatCurrency(summary.dailyAverage)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Across 7 days in week</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Weekly Orders</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.totalOrders}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {summary.totalItems} items sold this week
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Top Day</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.bestDay && summary.bestDay.totalSales > 0
              ? formatCurrency(summary.bestDay.totalSales)
              : formatCurrency(0)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {summary.bestDay && summary.bestDay.totalSales > 0
              ? `${summary.bestDay.dayFull} · ${summary.bestDay.ordersCount} orders`
              : 'No recorded sales yet'}
          </p>
        </div>
      </div>

      {/* Daily Chart & Top Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="mb-6">
            <h2 className="text-base font-bold text-slate-900">Daily Revenue Comparison</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Day-by-day sales performance for {rangeLabel}
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="dayShort"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={val => `₱${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}`}
                />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    fontSize: '12px'
                  }}
                  formatter={(value: number) => [formatCurrency(value), 'Daily Sales']}
                />
                <Bar dataKey="totalSales" fill="#16a34a" radius={[8, 8, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <h2 className="text-base font-bold text-slate-900">Top Items This Week</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Highest revenue menu items</p>

          {summary.topItems.length > 0 ? (
            <div className="space-y-3 flex-1">
              {summary.topItems.map(item => (
                <div
                  key={item.name}
                  className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-b-0"
                >
                  <div className="min-w-0 pr-3">
                    <p className="text-sm font-semibold text-slate-800 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">{item.qty} sold</p>
                  </div>
                  <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatCurrency(item.revenue)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <TrendingUp className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-xs text-slate-500">No items sold in this week yet.</p>
            </div>
          )}
        </div>
      </div>

      {/* Day-by-Day Monitoring Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Daily Sales Breakdown</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monitor each day&apos;s orders, payment split, and total sales — click View Day for hourly details
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-5">Day</th>
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-5 text-center">Orders</th>
                <th className="py-3 px-5 text-center">Items Sold</th>
                <th className="py-3 px-5 text-right">Cash</th>
                <th className="py-3 px-5 text-right">Digital</th>
                <th className="py-3 px-5 text-right">Daily Total</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {dailyBreakdown.map(day => (
                <tr
                  key={day.dateKey}
                  className={`transition-colors ${day.isToday ? 'bg-emerald-50/40' : 'hover:bg-slate-50/80'}`}
                >
                  <td className="py-3.5 px-5 font-semibold text-slate-900">
                    <span>{day.dayFull}</span>
                    {day.isToday && (
                      <span className="text-xs font-medium text-emerald-700"> · Today</span>
                    )}
                  </td>
                  <td className="py-3.5 px-5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {day.dateLabel}
                  </td>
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
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default WeeklySales;
