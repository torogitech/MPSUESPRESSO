import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Receipt, 
  Coins, 
  Calendar, 
  TrendingUp, 
  Search, 
  Download, 
  ChevronUp,
  ChevronDown,
  X,
  Eye,
  CalendarDays
} from 'lucide-react';
import { Order, User, View } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import {
  parseOrderTimestampMs,
  isRevenueOrder,
  getWeekBounds,
  formatShortDateRange,
  exportSalesOrdersCsv,
  PageSizeOption,
  paginateRows,
  getTotalPages
} from '../utils/salesHelpers';
import TablePagination from '../components/TablePagination';

interface TransactionsProps {
  orders: Order[];
  user: User | null;
  onViewSalesPage?: (view: View) => void;
}

type SortKey = 'total' | 'timestamp';
type SortOrder = 'asc' | 'desc';

const Transactions: React.FC<TransactionsProps> = ({ orders, onViewSalesPage }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPaymentMethod, setFilterPaymentMethod] = useState<'all' | Order['paymentMethod']>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'completed' | 'cancelled'>('all');
  const [filterDateStart, setFilterDateStart] = useState('');
  const [filterDateEnd, setFilterDateEnd] = useState('');

  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<PageSizeOption>(10);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const currentWeekBounds = useMemo(() => getWeekBounds(new Date()), []);

  // Single-pass revenue & KPI aggregation
  const { completedCount, totalRevenue, todaysSales, weeklySales, monthlySales } = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayStartMs = todayStart.getTime();
    const todayEndMs = todayStartMs + 24 * 60 * 60 * 1000 - 1;
    const weekStartMs = currentWeekBounds.start.getTime();
    const weekEndMs = currentWeekBounds.end.getTime();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    let count = 0;
    let totalRev = 0;
    let todayTotal = 0;
    let weekTotal = 0;
    let monthTotal = 0;

    for (const order of orders) {
      if (!isRevenueOrder(order)) continue;
      count += 1;
      totalRev += order.total;

      const tsMs = parseOrderTimestampMs(order.timestamp);
      if (!tsMs) continue;

      if (tsMs >= todayStartMs && tsMs <= todayEndMs) {
        todayTotal += order.total;
      }
      if (tsMs >= weekStartMs && tsMs <= weekEndMs) {
        weekTotal += order.total;
      }
      const orderDate = new Date(tsMs);
      if (orderDate.getMonth() === currentMonth && orderDate.getFullYear() === currentYear) {
        monthTotal += order.total;
      }
    }

    return {
      completedCount: count,
      totalRevenue: totalRev,
      todaysSales: todayTotal,
      weeklySales: weekTotal,
      monthlySales: monthTotal
    };
  }, [orders, currentWeekBounds]);

  // Filtered and sorted orders with precomputed numeric bounds & timestamps
  const filteredOrders = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const startBoundMs = filterDateStart ? new Date(`${filterDateStart}T00:00:00`).getTime() : null;
    const endBoundMs = filterDateEnd ? new Date(`${filterDateEnd}T23:59:59.999`).getTime() : null;

    const matched: Array<{ order: Order; tsMs: number }> = [];

    for (const order of orders) {
      if (order.customerOrderStatus === 'cancellable') continue;
      if (filterPaymentMethod !== 'all' && order.paymentMethod !== filterPaymentMethod) continue;
      if (filterStatus !== 'all' && order.status !== filterStatus) continue;

      if (queryLower) {
        const matchesId = order.id.toLowerCase().includes(queryLower);
        const matchesCustomer = Boolean(order.customerName?.toLowerCase().includes(queryLower));
        if (!matchesId && !matchesCustomer) continue;
      }

      const tsMs = parseOrderTimestampMs(order.timestamp);
      if (startBoundMs !== null && tsMs < startBoundMs) continue;
      if (endBoundMs !== null && tsMs > endBoundMs) continue;

      matched.push({ order, tsMs });
    }

    const dir = sortOrder === 'asc' ? 1 : -1;
    matched.sort((a, b) => {
      const aVal = sortKey === 'timestamp' ? a.tsMs : a.order.total;
      const bVal = sortKey === 'timestamp' ? b.tsMs : b.order.total;
      return (aVal - bVal) * dir;
    });

    return matched.map(m => m.order);
  }, [orders, searchQuery, filterPaymentMethod, filterStatus, filterDateStart, filterDateEnd, sortKey, sortOrder]);

  const totalPages = getTotalPages(filteredOrders.length, itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterPaymentMethod, filterStatus, filterDateStart, filterDateEnd]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedOrders = useMemo(
    () => paginateRows(filteredOrders, currentPage, itemsPerPage),
    [filteredOrders, currentPage, itemsPerPage]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortOrder('desc');
    }
  };

  const handleExportCSV = () => {
    const dateSuffix =
      filterDateStart && filterDateEnd
        ? `${filterDateStart}_to_${filterDateEnd}`
        : filterDateStart
          ? `from_${filterDateStart}`
          : filterDateEnd
            ? `until_${filterDateEnd}`
            : `all_${new Date().toISOString().slice(0, 10)}`;
    exportSalesOrdersCsv(filteredOrders, `transactions_${dateSuffix}.csv`);
  };

  return (
    <div className="p-8 h-full overflow-y-auto custom-scrollbar bg-white animate-fade-in">
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Transactions Management</h1>
          <p className="text-lime-100/85 text-sm mt-0.5">Monitor revenue, sales performance, and detailed transaction logs</p>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mb-8">
        <div className="bg-gradient-to-br from-lime-700 via-emerald-600 to-teal-600 border border-emerald-500/30 shadow-md shadow-emerald-600/15 p-6 rounded-3xl text-white flex flex-col justify-between hover:-translate-y-0.5 transition-all duration-200">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <Coins className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-emerald-50/90">All-Time</span>
            </div>
            <p className="text-emerald-50 text-sm font-medium mb-1">Total Revenue</p>
            <p className="text-3xl font-bold text-white tabular-nums">{formatCurrency(totalRevenue)}</p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between gap-2">
            <span className="text-xs text-emerald-50/85 tabular-nums">
              {completedCount} completed orders
            </span>
            <button
              type="button"
              onClick={() => onViewSalesPage?.(View.TOTAL_REVENUE)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
          </div>
        </div>

        <div className="bg-gradient-to-br from-teal-700 via-cyan-700 to-sky-700 border border-teal-500/30 shadow-md shadow-teal-600/15 p-6 rounded-3xl text-white flex flex-col justify-between hover:-translate-y-0.5 transition-all duration-200">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <TrendingUp className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-cyan-50/90">Today</span>
            </div>
            <p className="text-cyan-50 text-sm font-medium mb-1">Today&apos;s Sales</p>
            <p className="text-3xl font-bold text-white tabular-nums">{formatCurrency(todaysSales)}</p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between gap-2">
            <span className="text-xs text-cyan-50/85">Daily summary</span>
            <button
              type="button"
              onClick={() => onViewSalesPage?.(View.DAILY_SALES)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-600 via-orange-600 to-rose-600 border border-orange-500/30 shadow-md shadow-orange-600/15 p-6 rounded-3xl text-white flex flex-col justify-between hover:-translate-y-0.5 transition-all duration-200">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <CalendarDays className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-amber-50/90">This Week</span>
            </div>
            <p className="text-amber-50 text-sm font-medium mb-1">Weekly Sales</p>
            <p className="text-3xl font-bold text-white tabular-nums">{formatCurrency(weeklySales)}</p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between gap-2">
            <span className="text-xs text-amber-50/85 truncate">
              {formatShortDateRange(currentWeekBounds.start, currentWeekBounds.end)}
            </span>
            <button
              type="button"
              onClick={() => onViewSalesPage?.(View.WEEKLY_SALES)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
          </div>
        </div>

        <div className="bg-gradient-to-br from-indigo-700 via-blue-700 to-sky-600 border border-blue-500/30 shadow-md shadow-blue-600/15 p-6 rounded-3xl text-white flex flex-col justify-between hover:-translate-y-0.5 transition-all duration-200">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <Calendar className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-blue-50/90">This Month</span>
            </div>
            <p className="text-blue-50 text-sm font-medium mb-1">Monthly Sales</p>
            <p className="text-3xl font-bold text-white tabular-nums">{formatCurrency(monthlySales)}</p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between gap-2">
            <span className="text-xs text-blue-50/85">
              {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </span>
            <button
              type="button"
              onClick={() => onViewSalesPage?.(View.MONTHLY_SALES)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
          </div>
        </div>
      </div>

      {/* Transaction History Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="p-6 border-b border-slate-100 flex flex-col gap-4 bg-slate-50">
          <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center">
                <Receipt className="w-5 h-5 mr-2 text-primary" />
                Transaction History
              </h2>
              <p className="text-xs text-slate-500">Comprehensive searchable and sortable transaction records</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={filterDateStart}
                onChange={(e) => setFilterDateStart(e.target.value)}
                aria-label="Start date"
                className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary shadow-sm"
              />
              <span className="text-slate-400 text-xs">to</span>
              <input
                type="date"
                value={filterDateEnd}
                onChange={(e) => setFilterDateEnd(e.target.value)}
                aria-label="End date"
                className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary shadow-sm"
              />
              {(filterDateStart || filterDateEnd || filterPaymentMethod !== 'all' || filterStatus !== 'all' || searchQuery) && (
                <button
                  onClick={() => {
                    setFilterDateStart('');
                    setFilterDateEnd('');
                    setFilterPaymentMethod('all');
                    setFilterStatus('all');
                    setSearchQuery('');
                  }}
                  className="text-xs text-primary font-bold hover:underline px-2"
                >
                  Reset
                </button>
              )}
              <button
                onClick={handleExportCSV}
                disabled={filteredOrders.length === 0}
                className="flex items-center space-x-2 bg-primary hover:bg-primary-hover text-white px-4 py-2 rounded-xl font-bold text-xs transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px] md:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search ID or Customer..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 pl-10 pr-4 text-xs focus:outline-none focus:border-primary shadow-sm"
              />
            </div>

            <select
              value={filterPaymentMethod}
              onChange={(e) => setFilterPaymentMethod(e.target.value as any)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none shadow-sm"
            >
              <option value="all">All Methods</option>
              <option value="cash">Cash</option>
              <option value="gcash">GCash</option>
              <option value="debit_credit">Debit/Credit</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none shadow-sm"
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50/50 text-slate-500 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">
              <tr>
                <th className="py-4 px-6">Order ID</th>
                <th className="py-4 px-6" onClick={() => handleSort('timestamp')} style={{ cursor: 'pointer' }}>
                  <div className="flex items-center">
                    <span>Date & Time</span>
                    {sortKey === 'timestamp' && (sortOrder === 'asc' ? <ChevronUp className="w-3 h-3 ml-1 text-primary" /> : <ChevronDown className="w-3 h-3 ml-1 text-primary" />)}
                  </div>
                </th>
                <th className="py-4 px-6">Customer</th>
                <th className="py-4 px-6 text-center">Items</th>
                <th className="py-4 px-6">Payment Method</th>
                <th className="py-4 px-6 text-center">Status</th>
                <th className="py-4 px-6 text-right" onClick={() => handleSort('total')} style={{ cursor: 'pointer' }}>
                  <div className="flex items-center justify-end">
                    <span>Total Amount</span>
                    {sortKey === 'total' && (sortOrder === 'asc' ? <ChevronUp className="w-3 h-3 ml-1 text-primary" /> : <ChevronDown className="w-3 h-3 ml-1 text-primary" />)}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="text-sm divide-y divide-slate-100">
              {paginatedOrders.map(order => (
                <tr 
                  key={order.id} 
                  onClick={() => setSelectedOrder(order)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer group"
                >
                  <td className="py-4 px-6 font-mono font-bold text-slate-800">#{order.id.toUpperCase()}</td>
                  <td className="py-4 px-6 text-slate-500 text-xs">{formatDateTime(order.timestamp)}</td>
                  <td className="py-4 px-6 font-medium text-slate-700">{order.customerName || 'Walk-in'}</td>
                  <td className="py-4 px-6 text-center">
                    <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md text-xs font-bold">
                      {order.items.reduce((s, i) => s + i.quantity, 0)}
                    </span>
                  </td>
                  <td className="py-4 px-6">
                    <span className="px-3 py-1 bg-accent/20 text-primary rounded-full text-[10px] uppercase font-bold border border-accent/30">
                      {order.paymentMethod.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest ${
                      order.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                    }`}>
                      {order.status}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-right font-black text-primary font-mono tabular-nums">
                    <div>{formatCurrency(order.total)}</div>
                    {(order.discountAmount || 0) > 0 && (
                      <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                        -{formatCurrency(order.discountAmount || 0)} discount
                        {order.discountDetails ? ` (${order.discountDetails})` : ''}
                      </div>
                    )}
                    {order.amountTendered !== undefined && (
                      <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                        Paid {formatCurrency(order.amountTendered)} · Change {formatCurrency(order.changeAmount ?? Math.max(0, order.amountTendered - order.total))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-slate-300 italic">
                    <Receipt className="w-12 h-12 mx-auto mb-3 opacity-10" />
                    <p>No transactions found matching your filter criteria.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filteredOrders.length}
          currentPage={currentPage}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
        />
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && createPortal(
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-scale-up">
            <div className="p-6 border-b border-emerald-900/20 flex justify-between items-center bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white shrink-0">
              <div className="flex items-center gap-3">
                <Receipt className="w-5 h-5 text-lime-300 shrink-0" />
                <div>
                  <h3 className="text-lg font-black text-white">Transaction #{selectedOrder.id.toUpperCase()}</h3>
                  <p className="text-xs text-lime-100/85">{formatDateTime(selectedOrder.timestamp)}</p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedOrder(null)}
                aria-label="Close transaction record"
                className="p-2 hover:bg-white/10 rounded-xl transition-colors text-lime-100/80 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div>
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Customer</span>
                  <span className="font-bold text-slate-800 text-sm">{selectedOrder.customerName || 'Walk-in Guest'}</span>
                </div>
                {selectedOrder.tableNumber !== undefined && (
                  <div className="text-right">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Table</span>
                    <span className="font-bold text-primary text-sm">Table {selectedOrder.tableNumber}</span>
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Ordered Items</h4>
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-[9px] font-black text-slate-400 uppercase border-b border-slate-200 pb-2">
                      <th className="text-left py-2">Item</th>
                      <th className="text-center py-2">Qty</th>
                      <th className="text-right py-2">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedOrder.items.map((item, idx) => (
                      <tr key={idx} className="text-sm">
                        <td className="py-3 font-medium text-slate-700">{item.name}</td>
                        <td className="py-3 text-center text-slate-500">{item.quantity}</td>
                        <td className="py-3 text-right font-bold text-slate-900 tabular-nums">{formatCurrency(item.price * item.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex justify-between text-slate-500 text-sm">
                  <span>Payment Method</span>
                  <span className="uppercase font-bold">{selectedOrder.paymentMethod.replace('_', ' ')}</span>
                </div>
                {(selectedOrder.additionalAmount || 0) > 0 && (
                  <div className="flex justify-between text-amber-700 font-semibold text-sm">
                    <span>Additional Amount</span>
                    <span className="tabular-nums">+{formatCurrency(selectedOrder.additionalAmount || 0)}</span>
                  </div>
                )}
                {(selectedOrder.discountAmount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold text-sm">
                    <span>Discount{selectedOrder.discountDetails ? ` (${selectedOrder.discountDetails})` : ''}</span>
                    <span className="tabular-nums">-{formatCurrency(selectedOrder.discountAmount || 0)}</span>
                  </div>
                )}
                <div className="flex justify-between text-2xl font-black text-slate-900 pt-2">
                  <span>Total Amount</span>
                  <span className="text-primary tabular-nums">{formatCurrency(selectedOrder.total)}</span>
                </div>
                {selectedOrder.amountTendered !== undefined && (
                  <div className="mt-3 pt-3 border-t border-dashed border-slate-200 space-y-1.5">
                    <div className="flex justify-between text-sm text-slate-600">
                      <span>Money Received</span>
                      <span className="font-bold text-slate-900 tabular-nums">{formatCurrency(selectedOrder.amountTendered)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-emerald-700">
                      <span>Change Given</span>
                      <span className="tabular-nums">
                        {formatCurrency(selectedOrder.changeAmount ?? Math.max(0, selectedOrder.amountTendered - selectedOrder.total))}
                      </span>
                    </div>
                  </div>
                )}
                <p className="text-[10px] text-center text-slate-400 italic pt-4">
                  Processed by {selectedOrder.processedBy || 'System'}
                </p>
              </div>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-4 shrink-0">
              <button 
                onClick={() => setSelectedOrder(null)}
                className="flex-1 py-4 bg-gradient-to-r from-[#2e520d] to-[#0f5132] hover:from-[#24420a] hover:to-[#0b3f27] text-white font-bold rounded-2xl transition-all shadow-md shadow-emerald-950/15"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default Transactions;
