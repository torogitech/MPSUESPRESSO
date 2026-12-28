import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  X,
  Plus,
  Minus,
  FileText,
  Check,
  CreditCard,
  Smartphone,
  Landmark,
  Banknote,
  Utensils,
  User as UserIcon,
  Loader2,
  Trash2,
  AlertTriangle,
  QrCode,
  Copy,
  Printer,
  Download,
  Edit2,
} from 'lucide-react';
import { Table, CartItem, Order } from '../types';
import { INITIAL_PRODUCTS } from '../constants';
import { formatCurrency } from '../utils/formatters';
import { isActiveTableOrder } from '../utils/salesHelpers';
import InvoiceModal from '../components/InvoiceModal';

interface TablesProps {
  tables: Table[];
  orders?: Order[];
  onUpdateTables: (tables: Table[]) => void;
  onCompleteOrder: (order: Order) => void;
  onManageOrder: (table: Table) => void;
  onUpdateTableOrder?: (tableId: string, items: CartItem[], options?: any) => void | Promise<void>;
  onSyncTableQrOrders?: (
    tableNumber: number,
    action: 'paid' | 'cancelled',
    settlementOrder?: Partial<Order>
  ) => Promise<void>;
  cart: CartItem[];
  onUpdateCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
}

const getTableDisplayName = (table: Pick<Table, 'number' | 'name'>) =>
  table.name?.trim() || `Table ${table.number}`;

const getTableOrderingUrl = (tableNumber: number) =>
  `${window.location.origin}${window.location.pathname}?customer=true&table=${tableNumber}`;

const resolveEffectiveTableState = (table: Table, qrOrder?: Order) => {
  const isReserved = qrOrder?.type === 'reservation' || table.status === 'Reserved';
  const effectiveStatus: Table['status'] = isReserved
    ? 'Reserved'
    : table.status !== 'Empty'
      ? table.status
      : qrOrder
        ? 'Occupied'
        : 'Empty';

  const effectiveOccupiedSeats =
    table.occupiedSeats > 0
      ? table.occupiedSeats
      : qrOrder
        ? Math.min(table.seats, Math.max(1, Math.ceil(table.seats / 2)))
        : 0;

  return { effectiveStatus, effectiveOccupiedSeats };
};

const SETTLEMENT_METHODS: Array<{ id: Order['paymentMethod']; label: string; icon: React.ComponentType<any> }> = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'gcash', label: 'GCash', icon: Smartphone },
  { id: 'debit_credit', label: 'Debit/Credit', icon: CreditCard },
  { id: 'bank_transfer', label: 'Bank Transfer', icon: Landmark },
];

const EMPTY_PAYMENT_DETAILS = {
  accountNumber: '',
  cardholderName: '',
  expirationDate: '',
  cvv: '',
};

const Chair: React.FC<{ active: boolean; reserved?: boolean }> = ({ active, reserved }) => (
  <div
    className={`w-6 h-6 rounded-full transition-colors ${
      active ? (reserved ? 'bg-amber-500' : 'bg-emerald-500') : 'bg-slate-200'
    }`}
  />
);

const Tables: React.FC<TablesProps> = ({
  tables,
  orders = [],
  onUpdateTables,
  onCompleteOrder,
  onManageOrder,
  onUpdateTableOrder,
  onSyncTableQrOrders,
  cart,
  onUpdateCart,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [editingTable, setEditingTable] = useState<Table | null>(null);
  const [isSettling, setIsSettling] = useState(false);
  const [showConfirmSettle, setShowConfirmSettle] = useState(false);
  const [settlementMethod, setSettlementMethod] = useState<Order['paymentMethod']>('cash');
  const [showSuccessAlert, setShowSuccessAlert] = useState(false);
  const [settledOrder, setSettledOrder] = useState<Order | null>(null);
  const [showConfirmClear, setShowConfirmClear] = useState(false);
  const [lastSettledTable, setLastSettledTable] = useState<string | null>(null);
  const [discountAmount, setDiscountAmount] = useState<number | ''>('');
  const [discountDetails, setDiscountDetails] = useState('');
  const [amountTendered, setAmountTendered] = useState<string>('');
  const [paymentDetails, setPaymentDetails] = useState(EMPTY_PAYMENT_DETAILS);
  const [qrTable, setQrTable] = useState<Table | null>(null);
  const [generatedQrUrl, setGeneratedQrUrl] = useState<string | null>(null);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleGenerateQrCode = async (table: Table) => {
    setIsGeneratingQr(true);
    try {
      const dataUrl = await QRCode.toDataURL(getTableOrderingUrl(table.number), {
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      setGeneratedQrUrl(dataUrl);
    } catch (error) {
      console.error('Failed to generate QR code:', error);
    } finally {
      setIsGeneratingQr(false);
    }
  };

  const activeQrOrdersByTable = useMemo(() => {
    const map: Record<number, Order> = {};
    for (const order of orders) {
      if (order.tableNumber !== undefined && isActiveTableOrder(order) && !map[order.tableNumber]) {
        map[order.tableNumber] = order;
      }
    }
    return map;
  }, [orders]);

  const liveSelectedTable = useMemo(() => {
    if (!selectedTable) return null;
    const latest = tables.find((t) => t.id === selectedTable.id) || selectedTable;
    const qrOrder = activeQrOrdersByTable[latest.number];
    if (qrOrder && (latest.status === 'Empty' || (qrOrder.type === 'reservation' && latest.status !== 'Reserved'))) {
      return {
        ...latest,
        status: (qrOrder.type === 'reservation' ? 'Reserved' : 'Occupied') as Table['status'],
        occupiedSeats:
          latest.occupiedSeats > 0
            ? latest.occupiedSeats
            : Math.min(latest.seats, Math.max(1, Math.ceil(latest.seats / 2))),
        activeOrder: latest.activeOrder && latest.activeOrder.length > 0 ? latest.activeOrder : qrOrder.items,
      };
    }
    return latest;
  }, [selectedTable, tables, activeQrOrdersByTable]);

  const currentOrderItems = useMemo((): CartItem[] => {
    if (!liveSelectedTable) return [];
    const qrOrder = activeQrOrdersByTable[liveSelectedTable.number];
    if (qrOrder && qrOrder.items.length > 0) return qrOrder.items;
    if (liveSelectedTable.activeOrder && liveSelectedTable.activeOrder.length > 0) {
      return liveSelectedTable.activeOrder;
    }
    if (liveSelectedTable.status === 'Empty') return [];

    const seed = liveSelectedTable.number || 0;
    const start = seed % 4;
    const itemCount = 2 + (seed % 3);
    return INITIAL_PRODUCTS.slice(start, start + itemCount).map((p, idx) => ({
      ...p,
      quantity: 1 + ((seed + idx) % 2),
    }));
  }, [liveSelectedTable, activeQrOrdersByTable]);

  const orderSubtotal = useMemo(
    () => currentOrderItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [currentOrderItems]
  );
  const orderTax = orderSubtotal * 0.12;
  const discountVal = Number(discountAmount) || 0;
  const orderTotal = Math.max(0, orderSubtotal + orderTax - discountVal);
  const roundedOrderTotal = Math.round(orderTotal * 100) / 100;
  const parsedTendered = parseFloat(amountTendered);
  const hasTenderedInput = amountTendered.trim() !== '' && !Number.isNaN(parsedTendered) && parsedTendered >= 0;
  const roundedTendered = hasTenderedInput ? Math.round(parsedTendered * 100) / 100 : 0;
  const cashShortfall =
    settlementMethod === 'cash' &&
    hasTenderedInput &&
    Math.round(roundedTendered * 100) < Math.round(roundedOrderTotal * 100)
      ? Math.round((roundedOrderTotal - roundedTendered) * 100) / 100
      : 0;
  const changeDue = hasTenderedInput
    ? Math.max(0, Math.round((roundedTendered - roundedOrderTotal) * 100) / 100)
    : 0;
  const isCashSettlementInvalid =
    settlementMethod === 'cash' &&
    roundedOrderTotal > 0 &&
    (!hasTenderedInput || Math.round(roundedTendered * 100) < Math.round(roundedOrderTotal * 100));

  const quickCashOptions = useMemo(() => {
    const base = Math.ceil(roundedOrderTotal);
    const nextHundred = Math.ceil(base / 100) * 100;
    const candidates = [nextHundred, 500, 1000, 2000].filter((v) => v >= roundedOrderTotal && v > 0);
    return Array.from(new Set(candidates)).slice(0, 3);
  }, [roundedOrderTotal]);

  const { reservedTablesCount, occupiedTablesCount, availableTablesCount } = useMemo(() => {
    let reserved = 0;
    let occupied = 0;
    for (const t of tables) {
      const { effectiveStatus } = resolveEffectiveTableState(t, activeQrOrdersByTable[t.number]);
      if (effectiveStatus === 'Reserved') reserved++;
      else if (effectiveStatus === 'Occupied') occupied++;
    }
    return {
      reservedTablesCount: reserved,
      occupiedTablesCount: occupied,
      availableTablesCount: Math.max(0, tables.length - reserved - occupied),
    };
  }, [tables, activeQrOrdersByTable]);

  const handleTableClick = (table: Table) => {
    if (isEditing) {
      setEditingTable(table);
      return;
    }

    setSelectedTable(table);
    setShowConfirmSettle(false);
    setSettlementMethod('cash');
    setDiscountAmount('');
    setDiscountDetails('');
    setAmountTendered('');
    setPaymentDetails(EMPTY_PAYMENT_DETAILS);
  };

  const handleStartService = (table: Table) => {
    if (cart.length === 0) {
      onManageOrder(table);
      return;
    }

    const assignedItems = [...cart];
    if (onUpdateTableOrder) {
      onUpdateTableOrder(table.id, assignedItems, {
        type: 'dine_in',
        paymentMethod: 'cash',
        paymentStatus: 'pending',
      });
    } else {
      onUpdateTables(
        tables.map((t) =>
          t.id === table.id
            ? { ...t, status: 'Occupied' as const, occupiedSeats: Math.ceil(t.seats / 2), activeOrder: assignedItems }
            : t
        )
      );
    }

    setSelectedTable({
      ...table,
      status: 'Occupied',
      occupiedSeats: Math.ceil(table.seats / 2),
      activeOrder: assignedItems,
    });
    onUpdateCart([]);
  };

  const handleAddTable = () => {
    const nextNumber = tables.reduce((max, t) => Math.max(max, t.number), 0) + 1;
    onUpdateTables([
      ...tables,
      { id: `t${Date.now()}`, number: nextNumber, seats: 4, occupiedSeats: 0, status: 'Empty' },
    ]);
  };

  const handleRemoveLastTable = () => {
    if (tables.length > 0) onUpdateTables(tables.slice(0, -1));
  };

  const handleUpdateTableProps = (id: string, updates: Partial<Table>) => {
    const updatedTables = tables.map((t) => {
      if (t.id !== id) return t;
      const merged: Table = { ...t, ...updates };
      if (!merged.name?.trim()) delete merged.name;
      else merged.name = merged.name.trim().slice(0, 50);
      return merged;
    });
    onUpdateTables(updatedTables);
    setEditingTable(null);
  };

  const handleDeleteTable = (id: string) => {
    onUpdateTables(tables.filter((t) => t.id !== id));
    setEditingTable(null);
  };

  const handleClearOrder = async (tableId: string) => {
    const clearedTable = tables.find((t) => t.id === tableId);
    onUpdateTables(
      tables.map((t) =>
        t.id === tableId ? { ...t, activeOrder: [], status: 'Empty' as const, occupiedSeats: 0 } : t
      )
    );
    if (clearedTable && onSyncTableQrOrders) {
      await onSyncTableQrOrders(clearedTable.number, 'cancelled');
    }
    setShowConfirmClear(false);
    setShowConfirmSettle(false);
    setSelectedTable(null);
  };

  const handleUpdateItemQuantity = (tableId: string, productId: string, delta: number) => {
    const table = tables.find((t) => t.id === tableId);
    if (!table) return;
    const sourceItems =
      table.activeOrder && table.activeOrder.length > 0
        ? table.activeOrder
        : activeQrOrdersByTable[table.number]?.items;
    if (!sourceItems || sourceItems.length === 0) return;

    const updatedOrder = sourceItems
      .map((item) =>
        item.id === productId ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item
      )
      .filter((item) => item.quantity > 0);

    if (onUpdateTableOrder) {
      onUpdateTableOrder(tableId, updatedOrder);
    } else {
      onUpdateTables(
        tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                activeOrder: updatedOrder,
                status: updatedOrder.length === 0 ? ('Empty' as const) : t.status,
                occupiedSeats: updatedOrder.length === 0 ? 0 : t.occupiedSeats,
              }
            : t
        )
      );
    }

    setSelectedTable((prev) =>
      prev
        ? {
            ...prev,
            activeOrder: updatedOrder,
            status: updatedOrder.length === 0 ? ('Empty' as const) : prev.status,
            occupiedSeats: updatedOrder.length === 0 ? 0 : prev.occupiedSeats,
          }
        : null
    );
  };

  const handleSettleBill = () => {
    if (!liveSelectedTable || isCashSettlementInvalid) return;
    setIsSettling(true);

    window.setTimeout(() => {
      const existingLiveOrder = activeQrOrdersByTable[liveSelectedTable.number];
      const settlementOrder: Order = {
        id: existingLiveOrder?.id || `TBL-${liveSelectedTable.number}-${Date.now().toString(36).slice(-4)}`,
        items: currentOrderItems,
        total: roundedOrderTotal,
        timestamp: Date.now(),
        paymentMethod: settlementMethod,
        paymentStatus: 'paid',
        status: 'completed',
        customerName: existingLiveOrder?.customerName || `Table ${liveSelectedTable.number} Guest`,
        notes: 'Settled from Floor Plan',
        tableNumber: liveSelectedTable.number,
        type: existingLiveOrder?.type || 'dine_in',
        discountAmount: discountVal > 0 ? discountVal : undefined,
        discountDetails: discountDetails.trim() || undefined,
        ...(settlementMethod === 'cash' && (hasTenderedInput || roundedOrderTotal === 0)
          ? {
              amountTendered: hasTenderedInput ? roundedTendered : 0,
              changeAmount: hasTenderedInput ? changeDue : 0,
            }
          : {}),
        ...((settlementMethod === 'debit_credit' || settlementMethod === 'bank_transfer') && {
          paymentDetails: { ...paymentDetails },
        }),
      };

      if (existingLiveOrder && onSyncTableQrOrders) {
        onSyncTableQrOrders(liveSelectedTable.number, 'paid', settlementOrder);
      } else {
        onCompleteOrder(settlementOrder);
      }

      setSettledOrder(settlementOrder);
      onUpdateTables(
        tables.map((t) =>
          t.id === liveSelectedTable.id
            ? { ...t, status: 'Empty' as const, occupiedSeats: 0, activeOrder: [] }
            : t
        )
      );

      setLastSettledTable(getTableDisplayName(liveSelectedTable));
      setSelectedTable(null);
      setAmountTendered('');
      setIsSettling(false);
      setShowConfirmSettle(false);
      setShowSuccessAlert(true);
      window.setTimeout(() => setShowSuccessAlert(false), 3000);
    }, 400);
  };

  return (
    <div className="p-8 h-full overflow-y-auto custom-scrollbar bg-slate-50/50 relative">
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Floor Layout</h1>
          <p className="text-lime-100/85 text-sm mt-0.5">Manage seating, QR self-orders, and table occupancy</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
          <div className="bg-emerald-500/25 border border-emerald-300/40 text-emerald-100 px-3 py-1.5 rounded-xl tabular-nums backdrop-blur-sm">
            {occupiedTablesCount} Occupied
          </div>
          <div className="bg-amber-400/25 border border-amber-300/40 text-amber-100 px-3 py-1.5 rounded-xl tabular-nums backdrop-blur-sm">
            {reservedTablesCount} Reserved
          </div>
          <div className="bg-white/15 border border-white/25 text-white px-3 py-1.5 rounded-xl tabular-nums backdrop-blur-sm">
            {availableTablesCount} Available
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-12">
        <button
          onClick={() => setIsEditing((prev) => !prev)}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
            isEditing ? 'bg-primary text-white' : 'bg-slate-700 text-white hover:bg-slate-800'
          }`}
        >
          {isEditing ? 'Done Editing' : 'Edit Floor'}
        </button>
        {isEditing && (
          <>
            <span className="text-xs font-medium text-slate-500 pl-1">
              Click any table to edit its name, number, or seats
            </span>
            <button
              onClick={handleAddTable}
              className="w-8 h-8 rounded-lg bg-slate-700 text-white flex items-center justify-center hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={handleRemoveLastTable}
              className="w-8 h-8 rounded-lg bg-slate-700 text-white flex items-center justify-center hover:bg-slate-800 transition-colors"
            >
              <Minus className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-y-16 gap-x-8 items-start justify-items-center mb-24">
        {tables.map((table) => {
          const qrOrder = activeQrOrdersByTable[table.number];
          const { effectiveStatus, effectiveOccupiedSeats } = resolveEffectiveTableState(table, qrOrder);
          const topChairs = Math.ceil(table.seats / 2);
          const bottomChairs = table.seats - topChairs;
          const sizeCls = table.seats > 8 ? 'w-48 h-20' : table.seats > 4 ? 'w-36 h-20' : 'w-28 h-20';
          const stateCls = isEditing
            ? 'border-dashed border-primary bg-primary/5 ring-2 ring-primary/15'
            : effectiveStatus === 'Reserved'
              ? 'bg-amber-50/75 border-amber-400 ring-2 ring-amber-400/25'
              : effectiveStatus === 'Occupied'
                ? 'bg-emerald-50/75 border-emerald-400 ring-2 ring-emerald-500/20'
                : 'bg-white border-slate-200';

          return (
            <div key={table.id} className="flex flex-col items-center space-y-1 group animate-fade-in">
              <div className="flex space-x-2">
                {Array.from({ length: topChairs }, (_, i) => (
                  <Chair key={i} active={i < effectiveOccupiedSeats} reserved={effectiveStatus === 'Reserved'} />
                ))}
              </div>

              <button
                onClick={() => handleTableClick(table)}
                className={`relative border shadow-sm rounded-xl flex flex-col items-center justify-center transition-all hover:shadow-md active:scale-95 px-2 ${sizeCls} ${stateCls}`}
              >
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    setQrTable(table);
                    setGeneratedQrUrl(null);
                    setCopiedLink(false);
                  }}
                  className="absolute top-1 left-1 bg-primary/10 hover:bg-primary text-primary hover:text-white p-1 rounded-lg transition-colors z-10 cursor-pointer"
                  title="View & Generate Table QR Code"
                >
                  <QrCode className="w-3.5 h-3.5" />
                </div>

                <div className="absolute top-1 right-1 flex items-center space-x-0.5 text-[8px] font-bold text-slate-400">
                  <UserIcon className="w-2 h-2" />
                  <span>{table.seats}</span>
                </div>

                <h4
                  title={getTableDisplayName(table)}
                  className="text-[11px] font-bold text-slate-700 max-w-full truncate flex items-center justify-center gap-1"
                >
                  <span className="truncate">{getTableDisplayName(table)}</span>
                  {isEditing && <Edit2 className="w-2.5 h-2.5 text-primary shrink-0" />}
                </h4>
                {table.name?.trim() && (
                  <span className="text-[8px] font-semibold text-slate-400 leading-none">Table {table.number}</span>
                )}
                <span
                  className={`text-[9px] font-semibold ${
                    effectiveStatus === 'Empty'
                      ? 'text-slate-400'
                      : effectiveStatus === 'Reserved'
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                  }`}
                >
                  {effectiveStatus}
                </span>

                {qrOrder ? (
                  <span
                    className={`mt-0.5 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide ${
                      qrOrder.type === 'reservation'
                        ? 'bg-amber-500 text-white'
                        : qrOrder.type === 'takeout'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {qrOrder.type === 'reservation'
                      ? 'RESERVED'
                      : `QR · ${qrOrder.type === 'takeout' ? 'Takeout' : 'Dine In'}`}
                  </span>
                ) : effectiveStatus === 'Reserved' ? (
                  <span className="mt-0.5 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide bg-amber-500 text-white">
                    RESERVED
                  </span>
                ) : effectiveOccupiedSeats > 0 ? (
                  <div className="mt-1 w-5 h-5 bg-cyan-600 rounded flex items-center justify-center text-white text-[9px] font-bold shadow-sm">
                    {effectiveOccupiedSeats}
                  </div>
                ) : null}
              </button>

              <div className="flex space-x-2">
                {Array.from({ length: bottomChairs }, (_, i) => (
                  <Chair key={i} active={i + topChairs < effectiveOccupiedSeats} reserved={effectiveStatus === 'Reserved'} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-white px-6 py-3 rounded-2xl shadow-xl border border-slate-100 flex items-center space-x-8 text-[10px] font-bold uppercase tracking-widest text-slate-400">
        <div className="flex items-center space-x-2">
          <div className="w-3 h-3 rounded-full bg-emerald-500" />
          <span>Occupied</span>
        </div>
        <div className="flex items-center space-x-2">
          <div className="w-3 h-3 rounded-full bg-amber-500" />
          <span>Reserved</span>
        </div>
        <div className="flex items-center space-x-2">
          <div className="w-3 h-3 rounded-full bg-slate-200" />
          <span>Available</span>
        </div>
      </div>

      {showSuccessAlert && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[110] animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="bg-emerald-500 text-white px-6 py-3 rounded-2xl shadow-2xl flex items-center space-x-3 border border-emerald-400/20 backdrop-blur-sm">
            <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-black text-sm">Settlement Successful!</p>
              <p className="text-[10px] opacity-90 font-medium uppercase tracking-wider">{lastSettledTable} is now available</p>
            </div>
            <button onClick={() => setShowSuccessAlert(false)} className="ml-4 p-1 hover:bg-white/10 rounded-lg transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <InvoiceModal isOpen={!!settledOrder} onClose={() => setSettledOrder(null)} order={settledOrder} />

      {/* Table Detail Modal */}
      {liveSelectedTable &&
        createPortal(
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
            <div className="bg-white w-full max-w-md max-h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-scale-up border border-slate-200">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center text-white font-bold shrink-0">
                    {liveSelectedTable.number}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-lg font-bold text-slate-900 leading-none truncate">
                        {getTableDisplayName(liveSelectedTable)}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTable(null);
                          setShowConfirmSettle(false);
                          setEditingTable(liveSelectedTable);
                        }}
                        title="Edit Table Name & Details"
                        aria-label="Edit Table Name & Details"
                        className="p-1 rounded-lg text-slate-400 hover:text-primary hover:bg-primary/10 transition-colors shrink-0"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      {liveSelectedTable.name?.trim() && (
                        <span className="text-[10px] font-semibold text-slate-400">Table {liveSelectedTable.number} ·</span>
                      )}
                      <span
                        className={`text-[10px] font-black uppercase tracking-widest ${
                          liveSelectedTable.status === 'Empty'
                            ? 'text-slate-400'
                            : liveSelectedTable.status === 'Reserved'
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                        }`}
                      >
                        {liveSelectedTable.status}
                      </span>
                      {activeQrOrdersByTable[liveSelectedTable.number] && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            activeQrOrdersByTable[liveSelectedTable.number].type === 'reservation' ||
                            activeQrOrdersByTable[liveSelectedTable.number].type === 'takeout'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {activeQrOrdersByTable[liveSelectedTable.number].type === 'reservation'
                            ? 'Reserved'
                            : activeQrOrdersByTable[liveSelectedTable.number].type === 'takeout'
                              ? 'QR · Takeout'
                              : 'QR · Dine In'}{' '}
                          ·{' '}
                          {activeQrOrdersByTable[liveSelectedTable.number].customerOrderStatus === 'confirmed'
                            ? 'Preparing'
                            : activeQrOrdersByTable[liveSelectedTable.number].customerOrderStatus}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSelectedTable(null);
                    setShowConfirmSettle(false);
                    setShowConfirmClear(false);
                  }}
                  className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-full transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-6 flex-1 overflow-y-auto custom-scrollbar">
                {liveSelectedTable.status === 'Empty' ? (
                  <div className="text-center py-8">
                    <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-100">
                      <Utensils className="w-10 h-10 text-slate-300" />
                    </div>
                    <h4 className="text-lg font-bold text-slate-900 mb-2">Table is Empty</h4>
                    <p className="text-sm text-slate-500 mb-6">
                      {cart.length > 0
                        ? `You have ${cart.length} items in the current order ready to be assigned.`
                        : 'Ready to start a new service for this table.'}
                    </p>

                    {cart.length > 0 && (
                      <div className="mb-6 text-left bg-slate-50 p-4 rounded-2xl border border-slate-100">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">
                          Current Order Preview
                        </p>
                        <div className="space-y-2 max-h-32 overflow-y-auto pr-2 custom-scrollbar">
                          {cart.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs font-bold text-slate-600">
                              <span>
                                {item.quantity}x {item.name}
                              </span>
                              <span>{formatCurrency(item.price * item.quantity)}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between text-sm font-black text-primary">
                          <span>Total</span>
                          <span>{formatCurrency(cart.reduce((sum, item) => sum + item.price * item.quantity, 0))}</span>
                        </div>
                      </div>
                    )}

                    <button
                      onClick={() => handleStartService(liveSelectedTable)}
                      className="w-full py-3 bg-primary text-white font-bold rounded-2xl hover:bg-primary-hover transition-all shadow-lg flex items-center justify-center"
                    >
                      {cart.length > 0 ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 mr-2" />
                          Assign Order &amp; Start Service
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4 mr-2" />
                          Add Order to Start
                        </>
                      )}
                    </button>
                  </div>
                ) : !showConfirmSettle ? (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Guests</p>
                        <p className="text-xl font-black text-slate-900">
                          {liveSelectedTable.occupiedSeats} / {liveSelectedTable.seats}
                        </p>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                          {activeQrOrdersByTable[liveSelectedTable.number] ? 'Customer' : 'Status'}
                        </p>
                        <p className="text-sm font-black text-slate-900 truncate px-1 pt-1">
                          {activeQrOrdersByTable[liveSelectedTable.number]?.customerName || liveSelectedTable.status}
                        </p>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center">
                        <Utensils className="w-3 h-3 mr-2" /> Active Order
                      </h4>
                      <div className="space-y-3 max-h-48 overflow-y-auto custom-scrollbar pr-2">
                        {currentOrderItems.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex justify-between items-center bg-slate-50/50 p-2 rounded-xl border border-slate-100"
                          >
                            <div className="flex items-center space-x-3">
                              <div className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <button
                                  onClick={() => handleUpdateItemQuantity(liveSelectedTable.id, item.id, -1)}
                                  className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-slate-50 transition-colors"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-6 h-6 flex items-center justify-center text-[10px] font-black text-primary border-x border-slate-100">
                                  {item.quantity}
                                </span>
                                <button
                                  onClick={() => handleUpdateItemQuantity(liveSelectedTable.id, item.id, 1)}
                                  className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-emerald-500 hover:bg-slate-50 transition-colors"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <span className="text-sm font-medium text-slate-700">{item.name}</span>
                            </div>
                            <span className="text-sm font-bold text-slate-900">
                              {formatCurrency(item.price * item.quantity)}
                            </span>
                          </div>
                        ))}
                        {currentOrderItems.length === 0 && (
                          <p className="text-center py-4 text-slate-400 text-sm italic">No items ordered yet.</p>
                        )}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-1.5">
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>Subtotal</span>
                        <span>{formatCurrency(orderSubtotal)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>VAT (12%)</span>
                        <span>{formatCurrency(orderTax)}</span>
                      </div>
                      {discountVal > 0 && (
                        <div className="flex justify-between text-xs text-accent font-bold">
                          <span>Discount</span>
                          <span>-{formatCurrency(discountVal)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-xl font-black text-slate-900 mt-2">
                        <span>Total Due</span>
                        <span className="text-primary">{formatCurrency(orderTotal)}</span>
                      </div>

                      <div className="flex gap-3 mt-6">
                        <button
                          onClick={() => onManageOrder(liveSelectedTable)}
                          className="flex-1 py-3 px-4 bg-slate-900 text-white font-bold rounded-2xl hover:bg-slate-800 transition-all shadow-lg text-sm flex items-center justify-center"
                        >
                          <Plus className="w-4 h-4 mr-2" />
                          Add Order
                        </button>
                        <button
                          onClick={() => setShowConfirmClear(true)}
                          className="flex-1 py-3 px-4 bg-red-50 text-red-600 font-bold rounded-2xl hover:bg-red-100 transition-all text-sm flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4 mr-2" />
                          Remove Order
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-4 animate-fade-in">
                    <div className="text-center mb-6">
                      <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-amber-100">
                        <FileText className="w-8 h-8 text-amber-500" />
                      </div>
                      <h4 className="text-lg font-bold text-slate-900 mb-2">Confirm Settlement</h4>
                      <p className="text-sm text-slate-500">Finalize payment for {getTableDisplayName(liveSelectedTable)}.</p>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">
                          Select Payment Method
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {SETTLEMENT_METHODS.map((method) => (
                            <button
                              key={method.id}
                              onClick={() => setSettlementMethod(method.id)}
                              className={`flex items-center space-x-3 p-3 rounded-2xl border text-sm font-bold transition-all ${
                                settlementMethod === method.id
                                  ? 'bg-primary border-primary text-white shadow-md ring-2 ring-primary/20'
                                  : 'bg-white border-slate-200 text-slate-600 hover:border-primary/50'
                              }`}
                            >
                              <method.icon className="w-5 h-5" />
                              <span>{method.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {(settlementMethod === 'debit_credit' || settlementMethod === 'bank_transfer') && (
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 space-y-4">
                          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                            Payment Details
                          </h4>
                          <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1 ml-1">
                              Cardholder / Account Name
                            </label>
                            <input
                              type="text"
                              value={paymentDetails.cardholderName}
                              onChange={(e) => setPaymentDetails({ ...paymentDetails, cardholderName: e.target.value })}
                              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 focus:outline-none focus:border-primary text-sm"
                              placeholder="John Doe"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1 ml-1">
                              Card / Account Number
                            </label>
                            <input
                              type="text"
                              value={paymentDetails.accountNumber}
                              onChange={(e) => setPaymentDetails({ ...paymentDetails, accountNumber: e.target.value })}
                              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 focus:outline-none focus:border-primary text-sm font-mono"
                              placeholder="XXXX-XXXX-XXXX-XXXX"
                            />
                          </div>
                          <div className="flex gap-4">
                            <div className="flex-1">
                              <label className="block text-xs font-bold text-slate-500 mb-1 ml-1">Expiration</label>
                              <input
                                type="text"
                                value={paymentDetails.expirationDate}
                                onChange={(e) => setPaymentDetails({ ...paymentDetails, expirationDate: e.target.value })}
                                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 focus:outline-none focus:border-primary text-sm font-mono"
                                placeholder="MM/YY"
                              />
                            </div>
                            <div className="flex-1">
                              <label className="block text-xs font-bold text-slate-500 mb-1 ml-1">CVV</label>
                              <input
                                type="text"
                                value={paymentDetails.cvv}
                                onChange={(e) => setPaymentDetails({ ...paymentDetails, cvv: e.target.value })}
                                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 focus:outline-none focus:border-primary text-sm font-mono"
                                placeholder="123"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="mt-4 space-y-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">
                            Discount Amount (₱)
                          </label>
                          <input
                            type="number"
                            value={discountAmount}
                            onChange={(e) => setDiscountAmount(e.target.value ? Number(e.target.value) : '')}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                            placeholder="0"
                            min="0"
                          />
                        </div>
                        {discountVal > 0 && (
                          <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">
                              Discount Details
                            </label>
                            <input
                              type="text"
                              value={discountDetails}
                              onChange={(e) => setDiscountDetails(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                              placeholder="Reason (e.g. Senior Citizen)"
                            />
                          </div>
                        )}

                        {settlementMethod === 'cash' && (
                          <div>
                            <div className="flex items-center justify-between mb-2 ml-1">
                              <label className="block text-xs font-bold text-slate-500 uppercase">
                                Money Received (₱)
                              </label>
                              <button
                                type="button"
                                onClick={() => setAmountTendered(roundedOrderTotal.toFixed(2))}
                                className="text-[11px] font-bold text-primary hover:underline"
                              >
                                Use Exact ({formatCurrency(roundedOrderTotal)})
                              </button>
                            </div>
                            <input
                              type="number"
                              value={amountTendered}
                              onChange={(e) => setAmountTendered(e.target.value)}
                              className={`w-full bg-slate-50 border rounded-xl py-3 px-4 font-bold text-slate-900 tabular-nums focus:outline-none transition-colors ${
                                cashShortfall > 0
                                  ? 'border-rose-300 focus:border-rose-500 bg-rose-50/40'
                                  : 'border-slate-200 focus:border-primary'
                              }`}
                              placeholder={roundedOrderTotal.toFixed(2)}
                              min="0"
                              step="0.01"
                            />
                            {quickCashOptions.length > 0 && (
                              <div className="flex flex-wrap gap-2 mt-2.5">
                                <button
                                  type="button"
                                  onClick={() => setAmountTendered(roundedOrderTotal.toFixed(2))}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary hover:text-primary text-xs font-bold text-slate-600 transition-colors tabular-nums"
                                >
                                  Exact
                                </button>
                                {quickCashOptions.map((amt) => (
                                  <button
                                    key={amt}
                                    type="button"
                                    onClick={() => setAmountTendered(String(amt))}
                                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary hover:text-primary text-xs font-bold text-slate-600 transition-colors tabular-nums"
                                  >
                                    ₱{amt.toLocaleString()}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="bg-primary/5 p-4 rounded-2xl border border-primary/10 mt-4 space-y-2">
                        {discountVal > 0 && (
                          <div className="flex justify-between items-center text-primary">
                            <span className="text-xs font-bold uppercase">Discount</span>
                            <span className="text-md font-bold tabular-nums">-₱{discountVal.toLocaleString()}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center text-primary">
                          <span className="text-xs font-bold uppercase">Total Due</span>
                          <span className="text-xl font-black tabular-nums">{formatCurrency(roundedOrderTotal)}</span>
                        </div>
                        {settlementMethod === 'cash' && (
                          <>
                            <div className="flex justify-between items-center text-slate-600 text-xs font-bold pt-1">
                              <span className="uppercase">Money Received</span>
                              <span className="tabular-nums">{formatCurrency(hasTenderedInput ? roundedTendered : 0)}</span>
                            </div>
                            <div className="border-t border-primary/15 pt-2 flex justify-between items-center">
                              {cashShortfall > 0 ? (
                                <>
                                  <span className="text-xs font-bold uppercase text-rose-600">Insufficient Amount</span>
                                  <span className="text-sm font-black text-rose-600 tabular-nums">
                                    Short by {formatCurrency(cashShortfall)}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="text-xs font-bold uppercase text-emerald-700">Change to Customer</span>
                                  <span className="text-xl font-black text-emerald-700 tabular-nums">
                                    {formatCurrency(changeDue)}
                                  </span>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 shrink-0">
                {liveSelectedTable.status === 'Empty' ? (
                  <button
                    onClick={() => setSelectedTable(null)}
                    className="w-full py-3 px-4 border border-slate-200 bg-white text-slate-600 font-bold rounded-2xl hover:bg-slate-100 transition-colors shadow-sm text-sm"
                  >
                    Close
                  </button>
                ) : !showConfirmSettle ? (
                  <>
                    <button
                      onClick={() => setSelectedTable(null)}
                      className="flex-1 py-3 px-4 border border-slate-200 bg-white text-slate-600 font-bold rounded-2xl hover:bg-slate-100 transition-colors shadow-sm text-sm"
                    >
                      Back to Floor
                    </button>
                    <button
                      onClick={() => setShowConfirmSettle(true)}
                      disabled={currentOrderItems.length === 0}
                      className="flex-1 py-3 px-4 bg-primary text-white font-bold rounded-2xl hover:bg-primary-hover transition-all shadow-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Settle Bill
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setShowConfirmSettle(false)}
                      disabled={isSettling}
                      className="flex-1 py-3 px-4 border border-slate-200 bg-white text-slate-600 font-bold rounded-2xl hover:bg-slate-100 transition-colors shadow-sm text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSettleBill}
                      disabled={isSettling || isCashSettlementInvalid}
                      className="flex-1 py-3 px-4 bg-primary text-white font-bold rounded-2xl hover:bg-primary-hover transition-all shadow-lg text-sm flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isSettling ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Check className="w-4 h-4 mr-2" />}
                      {isSettling ? 'Processing...' : 'Complete Payment'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Clear Order Confirmation Modal */}
      {showConfirmClear &&
        liveSelectedTable &&
        createPortal(
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[10000] p-4">
            <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-8 text-center animate-fade-in border border-slate-200">
              <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <AlertTriangle className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">
                {liveSelectedTable.status === 'Reserved' ? 'Remove Reserved Order?' : 'Clear Table Order?'}
              </h3>
              <p className="text-slate-500 text-sm mb-8">
                {liveSelectedTable.status === 'Reserved'
                  ? `Are you sure you want to remove the reservation order for ${getTableDisplayName(liveSelectedTable)}? This will cancel the reservation and reset the table to empty.`
                  : `Are you sure you want to remove the current order for ${getTableDisplayName(liveSelectedTable)}? This will reset the table to empty.`}
              </p>
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={() => setShowConfirmClear(false)}
                  className="flex-1 py-3 text-slate-500 font-bold border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleClearOrder(liveSelectedTable.id);
                  }}
                  className="flex-1 py-3 bg-red-500 text-white font-bold rounded-xl hover:bg-red-600 shadow-lg transition-all"
                >
                  Yes, Remove
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Edit Table Modal */}
      {editingTable && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden animate-fade-in border border-slate-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-lg font-bold text-slate-900 truncate pr-2">Edit {getTableDisplayName(editingTable)}</h3>
              <button
                onClick={() => setEditingTable(null)}
                className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-full transition-all shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Table Name</label>
                <input
                  type="text"
                  maxLength={50}
                  autoFocus
                  value={editingTable.name ?? ''}
                  onChange={(e) => setEditingTable({ ...editingTable, name: e.target.value })}
                  placeholder={`Table ${editingTable.number}`}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-bold text-slate-900"
                />
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Customize the display name (leave blank for &ldquo;Table {editingTable.number}&rdquo;).
                </p>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Table Number</label>
                <input
                  type="number"
                  value={editingTable.number}
                  onChange={(e) => setEditingTable({ ...editingTable, number: parseInt(e.target.value, 10) || 0 })}
                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                  Seating Capacity
                </label>
                <div className="flex items-center space-x-4">
                  <button
                    onClick={() => setEditingTable({ ...editingTable, seats: Math.max(1, editingTable.seats - 1) })}
                    className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="text-xl font-black text-slate-900 w-8 text-center">{editingTable.seats}</span>
                  <button
                    onClick={() => setEditingTable({ ...editingTable, seats: editingTable.seats + 1 })}
                    className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-100 flex flex-col gap-2">
              <button
                onClick={() =>
                  handleUpdateTableProps(editingTable.id, {
                    name: editingTable.name?.trim().slice(0, 50) || undefined,
                    number: editingTable.number,
                    seats: editingTable.seats,
                  })
                }
                className="w-full py-3 bg-primary text-white font-bold rounded-2xl hover:bg-primary-hover transition-all shadow-lg text-sm"
              >
                Save Changes
              </button>
              <button
                onClick={() => handleDeleteTable(editingTable.id)}
                className="w-full py-3 bg-red-50 text-red-600 font-bold rounded-2xl hover:bg-red-100 transition-all text-sm"
              >
                Delete Table
              </button>
            </div>
          </div>
        </div>
      )}

      {qrTable && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center shadow-2xl animate-scale-up border border-slate-200">
            <div className="w-12 h-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary mx-auto mb-3">
              <QrCode className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-1">{getTableDisplayName(qrTable)} QR Code</h3>
            <p className="text-xs text-slate-500 mb-5">
              {generatedQrUrl
                ? 'Ready to scan or print for table placement'
                : 'Generate a scannable QR code to print for this table'}
            </p>

            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 mb-5 flex flex-col items-center justify-center">
              {generatedQrUrl ? (
                <div className="bg-white border-2 border-slate-900 rounded-2xl p-4 shadow-sm w-full max-w-[230px]">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-primary mb-0.5">MPSU Espresso</p>
                  <p className="text-base font-black text-slate-900 mb-2">{getTableDisplayName(qrTable)}</p>
                  <img
                    src={generatedQrUrl}
                    alt={`Scannable QR code for ${getTableDisplayName(qrTable)}`}
                    className="w-40 h-40 mx-auto rounded-lg"
                  />
                  <p className="text-[10px] font-semibold text-slate-500 mt-2">Scan with camera to order</p>
                </div>
              ) : (
                <div className="w-48 h-48 bg-white border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center">
                  <QrCode className="w-12 h-12 mb-3 text-slate-300" />
                  <span className="text-xs font-bold text-slate-700">MPSU Espresso · {getTableDisplayName(qrTable)}</span>
                  <span className="text-[11px] text-slate-400 mt-1">Click below to generate QR</span>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {!generatedQrUrl ? (
                <button
                  type="button"
                  onClick={() => handleGenerateQrCode(qrTable)}
                  disabled={isGeneratingQr}
                  className="w-full py-3 bg-primary text-white font-bold rounded-xl text-xs hover:bg-primary-hover transition-colors flex items-center justify-center space-x-2 shadow-md disabled:opacity-60"
                >
                  {isGeneratingQr ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generating QR Code...</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="w-4 h-4" />
                      <span>Generate QR Code</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="py-3 px-3 bg-slate-900 text-white font-bold rounded-xl text-xs hover:bg-slate-800 transition-colors flex items-center justify-center space-x-1.5 shadow-md"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print QR</span>
                  </button>
                  <a
                    href={generatedQrUrl}
                    download={`MPSU-Espresso-Table-${qrTable.number}-QR.png`}
                    className="py-3 px-3 bg-primary text-white font-bold rounded-xl text-xs hover:bg-primary-hover transition-colors flex items-center justify-center space-x-1.5 shadow-md"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </a>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(getTableOrderingUrl(qrTable.number));
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="w-full py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-200 transition-colors flex items-center justify-center space-x-2"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedLink ? 'Copied Link!' : 'Copy Ordering Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQrTable(null);
                  setGeneratedQrUrl(null);
                }}
                className="w-full py-2.5 bg-white border border-slate-200 text-slate-500 font-bold rounded-xl text-xs hover:bg-slate-50 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {qrTable &&
        generatedQrUrl &&
        createPortal(
          <div id="printable-qr-portal" className="hidden">
            <div className="bg-white border-4 border-slate-900 rounded-3xl p-10 text-center max-w-sm w-full mx-auto">
              <p className="text-xs font-bold uppercase tracking-widest text-lime-700 mb-1">MPSU Espresso</p>
              <h2 className="text-3xl font-black text-slate-900 mb-1">{getTableDisplayName(qrTable)}</h2>
              <p className="text-xs text-slate-500 mb-6">Self-Service Menu &amp; Payment</p>
              <img
                src={generatedQrUrl}
                alt={`Printable QR code for ${getTableDisplayName(qrTable)}`}
                className="w-64 h-64 mx-auto mb-6"
              />
              <p className="text-sm font-bold text-slate-800">Scan QR Code to Order</p>
              <p className="text-[11px] text-slate-400 mt-1 break-all">{getTableOrderingUrl(qrTable.number)}</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default Tables;
