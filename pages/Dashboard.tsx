import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  Armchair,
  Check,
  ChefHat,
  Truck,
  ChevronDown,
  Clock,
  MessageSquare,
  Banknote,
  CheckCircle2,
  Volume2,
  VolumeX,
  BellRing,
  Printer,
  X,
  ArrowLeft,
  Table2,
  LayoutGrid,
  User as UserIcon,
  Combine,
  Split,
  Music,
  Play,
  RefreshCw,
  Ban,
  ArrowRight,
  Scale,
  Gauge,
} from 'lucide-react';
import { Expense, Order, Product, Table, User } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { parseOrderTimestampMs } from '../utils/salesHelpers';
import {
  collectKnownIngredientNames,
  formatGrams,
  getAllIngredientPoolAlerts,
  getIngredientExpenseSummary,
  getIngredientPreferredUnit,
  normalizeIngredientKey,
} from '../utils/ingredientHelpers';
import {
  ChimeId,
  CHIME_OPTIONS,
  getChimeOption,
  getSavedChimeId,
  saveChimeId,
  playNewOrderChime,
} from '../utils/notificationSound';
import InvoiceModal from '../components/InvoiceModal';

interface DashboardProps {
  orders: Order[];
  inventory: Product[];
  expenses?: Expense[];
  tables: Table[];
  user: User | null;
  onUpdateOrderStatus?: (orderId: string, status: 'confirmed' | 'ready' | 'delivered') => Promise<void>;
  onUpdateOrderAdditionalAmount?: (orderId: string, additionalAmount: number) => Promise<void>;
  onConfirmCashPayment?: (
    orderId: string,
    paymentOptions?: {
      discountAmount?: number;
      discountDetails?: string;
      amountTendered?: number;
      changeAmount?: number;
    }
  ) => Promise<void>;
  onMergeTables?: (sourceTableNumber: number, targetTableNumber: number, customName?: string) => Promise<void>;
  onSplitTable?: (tableId: string) => Promise<void>;
  isOrderSoundMuted?: boolean;
  onToggleOrderSoundMute?: () => void;
  onTestOrderSound?: (chimeId?: ChimeId) => Promise<boolean> | boolean | void;
  selectedOrderChime?: ChimeId;
  onSelectOrderChime?: (chimeId: ChimeId) => Promise<boolean> | boolean | void;
  onOpenRestockExpenses?: (ingredientName?: string) => void;
  onViewUnavailableInventory?: () => void;
  onMarkLowIngredientItemsUnavailable?: (productIds: string[]) => Promise<void>;
  onCalibrateStock?: (payload: {
    ingredientName: string;
    rawQuantity: number;
    inputUnit: 'g' | 'ml' | 'l';
    amountOverride?: number;
    notes?: string;
  }) => Promise<{ deductedQty: number; unit: 'g' | 'ml'; amount: number; displayQty: string }>;
}

type ChannelFilter = 'all' | 'qr' | 'dine_in' | 'takeout' | 'reservation';
type LiveStage = 'new' | 'preparing' | 'ready' | 'payment';
interface LiveOrderEntry {
  order: Order;
  stage: LiveStage;
  queuePosition?: number;
}

const getOrderTsFallback = (ts: any): number => {
  const ms = parseOrderTimestampMs(ts);
  return ms > 0 ? ms : Date.now();
};

const formatRelativeTime = (ts: any): string => {
  const diffMins = Math.floor(Math.max(0, Date.now() - getOrderTsFallback(ts)) / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins === 1) return '1 min ago';
  if (diffMins < 60) return `${diffMins} min ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs === 1) return '1 hr ago';
  if (diffHrs < 24) return `${diffHrs} hrs ago`;
  return `${Math.floor(diffHrs / 24)}d ago`;
};

const formatItemsSummary = (items: Order['items']): string =>
  items.map((item) => (item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name)).join(' · ');

const getOrderChannelLabel = (order: Order): string => {
  if (order.tableNumber !== undefined) {
    return `Table ${order.tableNumber}${order.type === 'reservation' ? ' · Reserved' : ''}`;
  }
  if (order.type === 'takeout') return 'Takeout';
  if (order.type === 'reservation') return 'Reserved';
  return 'Dine In';
};

const getChannelPillMeta = (type?: Order['type'], emphasizeTakeout = false) => {
  if (type === 'reservation') return { label: 'Reserved', cls: 'bg-amber-100 text-amber-800' };
  if (type === 'takeout') {
    return {
      label: 'Takeout',
      cls: emphasizeTakeout ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800',
    };
  }
  return { label: 'Dine In', cls: 'bg-sky-100 text-sky-700' };
};

const sortOldestFirst = (a: Order, b: Order) => {
  const diff = getOrderTsFallback(a.timestamp) - getOrderTsFallback(b.timestamp);
  return diff !== 0 ? diff : a.id.localeCompare(b.id);
};

const sortPaymentOrders = (a: Order, b: Order) => {
  const aCash = a.paymentStatus === 'awaiting_cash' ? 1 : 0;
  const bCash = b.paymentStatus === 'awaiting_cash' ? 1 : 0;
  return bCash !== aCash ? bCash - aCash : sortOldestFirst(a, b);
};

const matchesChannelFilter = (order: Order, channelFilter: ChannelFilter): boolean => {
  if (channelFilter === 'qr') return order.tableNumber !== undefined;
  if (channelFilter === 'dine_in') return order.type === 'dine_in' || (!order.type && order.tableNumber === undefined);
  if (channelFilter === 'takeout') return order.type === 'takeout';
  if (channelFilter === 'reservation') return order.type === 'reservation';
  return true;
};

const Dashboard: React.FC<DashboardProps> = ({
  orders,
  inventory,
  expenses = [],
  tables,
  user,
  onUpdateOrderStatus,
  onUpdateOrderAdditionalAmount,
  onConfirmCashPayment,
  onMergeTables,
  onSplitTable,
  isOrderSoundMuted = false,
  onToggleOrderSoundMute,
  onTestOrderSound,
  selectedOrderChime,
  onSelectOrderChime,
  onOpenRestockExpenses,
  onViewUnavailableInventory,
  onMarkLowIngredientItemsUnavailable,
  onCalibrateStock,
}) => {
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [additionalInputs, setAdditionalInputs] = useState<Record<string, string>>({});
  const [savingAdditionalId, setSavingAdditionalId] = useState<string | null>(null);
  const [confirmingPaymentId, setConfirmingPaymentId] = useState<string | null>(null);
  const [pendingConfirmOrder, setPendingConfirmOrder] = useState<Order | null>(null);
  const [verifyDiscountScope, setVerifyDiscountScope] = useState<string>('all');
  const [verifyDiscountItemQtys, setVerifyDiscountItemQtys] = useState<Record<number, number>>({});
  const [verifyDiscountPercent, setVerifyDiscountPercent] = useState<string>('');
  const [verifyDiscountDetails, setVerifyDiscountDetails] = useState<string>('');
  const [verifyPaymentAmount, setVerifyPaymentAmount] = useState<string>('');
  const [confirmOrderModalTarget, setConfirmOrderModalTarget] = useState<Order | null>(null);
  const [isOrderSlipPreviewOpen, setIsOrderSlipPreviewOpen] = useState(false);
  const [confirmedOrderAlert, setConfirmedOrderAlert] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [liveViewMode, setLiveViewMode] = useState<'board' | 'table'>('table');
  const [tableViewStageFilter, setTableViewStageFilter] = useState<'all' | LiveStage>('all');
  const [selectedLiveTableNumber, setSelectedLiveTableNumber] = useState<number | null>(null);
  const [dragSourceTableNumber, setDragSourceTableNumber] = useState<number | null>(null);
  const [dragTargetTableNumber, setDragTargetTableNumber] = useState<number | null>(null);
  const [mergePrompt, setMergePrompt] = useState<{ sourceTableNumber: number; targetTableNumber: number } | null>(null);
  const [mergeCustomName, setMergeCustomName] = useState('');
  const [isMergingTables, setIsMergingTables] = useState(false);
  const [isSplittingTable, setIsSplittingTable] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [localChimeId, setLocalChimeId] = useState<ChimeId>(() => getSavedChimeId());
  const [isChimeMenuOpen, setIsChimeMenuOpen] = useState(false);
  const [chimeStatus, setChimeStatus] = useState<'playing' | 'played' | 'blocked' | null>(null);
  const [isMarkingLowUnavailable, setIsMarkingLowUnavailable] = useState(false);
  const [isCalibrateModalOpen, setIsCalibrateModalOpen] = useState(false);
  const [calIngredientName, setCalIngredientName] = useState('');
  const [calIsCustomIngredient, setCalIsCustomIngredient] = useState(false);
  const [calCustomIngredient, setCalCustomIngredient] = useState('');
  const [calQuantity, setCalQuantity] = useState('');
  const [calUnit, setCalUnit] = useState<'g' | 'ml' | 'l'>('g');
  const [calAmount, setCalAmount] = useState('');
  const [calAmountTouched, setCalAmountTouched] = useState(false);
  const [calNotes, setCalNotes] = useState('');
  const [calError, setCalError] = useState<string | null>(null);
  const [isSavingCalibration, setIsSavingCalibration] = useState(false);
  const [calibrationSuccessBanner, setCalibrationSuccessBanner] = useState<string | null>(null);
  const chimeMenuRef = React.useRef<HTMLDivElement | null>(null);
  const chimeFeedbackTimerRef = React.useRef<number | null>(null);

  const activeChimeId = selectedOrderChime || localChimeId;
  const activeChimeOption = getChimeOption(activeChimeId);

  React.useEffect(() => {
    if (!isChimeMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (chimeMenuRef.current && !chimeMenuRef.current.contains(event.target as Node)) {
        setIsChimeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isChimeMenuOpen]);

  React.useEffect(() => {
    return () => {
      if (chimeFeedbackTimerRef.current) {
        window.clearTimeout(chimeFeedbackTimerRef.current);
      }
    };
  }, []);

  const triggerChimePreview = async (targetChimeId: ChimeId, shouldSelect: boolean) => {
    if (chimeFeedbackTimerRef.current) {
      window.clearTimeout(chimeFeedbackTimerRef.current);
    }
    setChimeStatus('playing');
    if (shouldSelect) {
      setLocalChimeId(targetChimeId);
      saveChimeId(targetChimeId);
    }
    let played = true;
    try {
      const result = shouldSelect && onSelectOrderChime
        ? await onSelectOrderChime(targetChimeId)
        : !shouldSelect && onTestOrderSound
          ? await onTestOrderSound(targetChimeId)
          : await playNewOrderChime(targetChimeId);
      if (result === false) played = false;
    } catch {
      played = false;
    }
    setChimeStatus(played ? 'played' : 'blocked');
    chimeFeedbackTimerRef.current = window.setTimeout(() => {
      setChimeStatus(null);
    }, 1800);
  };

  const tablesByNumber = useMemo(
    () => new Map(tables.map((t) => [t.number, t])),
    [tables]
  );

  const getTableLabel = (tableNumber?: number, compact = false): string => {
    if (tableNumber === undefined) return '';
    const matched = tablesByNumber.get(tableNumber);
    const customName = matched?.name?.trim();
    if (customName) {
      if (compact) return customName;
      const alreadyMentionsNumber =
        customName.includes(`Table ${tableNumber}`) || customName.includes(`T${tableNumber}`);
      return alreadyMentionsNumber ? customName : `${customName} (T${tableNumber})`;
    }
    return compact ? `T${tableNumber}` : `Table ${tableNumber}`;
  };

  const lowOrOutIngredientAlerts = useMemo(
    () =>
      getAllIngredientPoolAlerts(expenses, inventory).filter(
        (alert) => alert.status === 'out' || alert.status === 'low'
      ),
    [expenses, inventory]
  );

  const unblockedLowProductIds = useMemo(() => {
    const ids = new Set<string>();
    for (const alert of lowOrOutIngredientAlerts) {
      for (const ap of alert.affectedProducts) {
        if (!ap.isMarkedUnavailable) ids.add(ap.id);
      }
    }
    return Array.from(ids);
  }, [lowOrOutIngredientAlerts]);

  const unavailableProducts = useMemo(
    () => inventory.filter((p) => p.isAvailable === false || p.stock <= 0),
    [inventory]
  );

  const criticalStockItems = useMemo(
    () => inventory.filter((p) => p.stock > 0 && p.stock < 5 && p.isAvailable !== false),
    [inventory]
  );

  const handleMarkLowUnavailableFromOverview = async () => {
    if (!onMarkLowIngredientItemsUnavailable || unblockedLowProductIds.length === 0 || isMarkingLowUnavailable) {
      return;
    }
    setIsMarkingLowUnavailable(true);
    try {
      await onMarkLowIngredientItemsUnavailable(unblockedLowProductIds);
    } finally {
      setIsMarkingLowUnavailable(false);
    }
  };

  const knownCalIngredients = useMemo(() => {
    const names = collectKnownIngredientNames(inventory, expenses);
    return names.map((name) => {
      const pool = getIngredientExpenseSummary(expenses, name);
      const preferredUnit = getIngredientPreferredUnit(name, expenses, inventory);
      return {
        name,
        unit: pool?.unit || preferredUnit,
        remainingGrams: pool ? pool.totalRemainingGrams : null,
        weightedCostPerGram: pool?.weightedCostPerGram || 0,
      };
    });
  }, [inventory, expenses]);

  const activeCalIngredientName = (
    calIsCustomIngredient ? calCustomIngredient : calIngredientName
  ).trim();

  const activeCalPool = useMemo(
    () =>
      activeCalIngredientName
        ? getIngredientExpenseSummary(expenses, activeCalIngredientName)
        : null,
    [expenses, activeCalIngredientName]
  );

  const activeCalUnitCost = useMemo(() => {
    if (activeCalPool && activeCalPool.weightedCostPerGram > 0) {
      return activeCalPool.weightedCostPerGram;
    }
    if (!activeCalIngredientName) return 0;
    const key = normalizeIngredientKey(activeCalIngredientName);
    for (const prod of inventory) {
      for (const ing of prod.ingredients || []) {
        if (normalizeIngredientKey(ing.name) === key && ing.costPerGram && ing.costPerGram > 0) {
          return ing.costPerGram;
        }
      }
    }
    return 0;
  }, [activeCalPool, activeCalIngredientName, inventory]);

  const calParsedRawQty = Math.max(0, Number(calQuantity) || 0);
  const calDeductedQty =
    calUnit === 'l'
      ? Math.round(calParsedRawQty * 1000 * 100) / 100
      : Math.round(calParsedRawQty * 100) / 100;
  const calTargetUnit: 'g' | 'ml' = calUnit === 'g' ? 'g' : 'ml';
  const calEstimatedCost =
    calDeductedQty > 0 && activeCalUnitCost > 0
      ? Math.max(0.01, Math.round(calDeductedQty * activeCalUnitCost * 100) / 100)
      : 0;

  React.useEffect(() => {
    if (!isCalibrateModalOpen || calAmountTouched) return;
    if (calEstimatedCost > 0) {
      setCalAmount(calEstimatedCost.toFixed(2));
    } else {
      setCalAmount('');
    }
  }, [isCalibrateModalOpen, calAmountTouched, calEstimatedCost]);

  const openCalibrateModal = () => {
    const firstOption = knownCalIngredients[0];
    const defaultName = firstOption?.name || '';
    const defaultIsCustom = knownCalIngredients.length === 0;
    const defaultUnit: 'g' | 'ml' | 'l' =
      firstOption?.unit === 'ml' ? 'ml' : 'g';

    setCalIngredientName(defaultName);
    setCalIsCustomIngredient(defaultIsCustom);
    setCalCustomIngredient('');
    setCalQuantity('');
    setCalUnit(defaultUnit);
    setCalAmount('');
    setCalAmountTouched(false);
    setCalNotes('');
    setCalError(null);
    setIsCalibrateModalOpen(true);
  };

  const closeCalibrateModal = () => {
    if (isSavingCalibration) return;
    setIsCalibrateModalOpen(false);
    setCalError(null);
  };

  const handleSelectCalIngredient = (value: string) => {
    setCalError(null);
    setCalAmountTouched(false);
    if (value === '__custom__') {
      setCalIsCustomIngredient(true);
      setCalIngredientName('');
      return;
    }
    setCalIsCustomIngredient(false);
    setCalIngredientName(value);
    const preferred = getIngredientPreferredUnit(value, expenses, inventory);
    setCalUnit(preferred === 'ml' ? 'ml' : 'g');
  };

  const handleSubmitCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCalibrateStock || isSavingCalibration) return;
    setCalError(null);

    if (!activeCalIngredientName) {
      setCalError('Please select or enter an ingredient stock item.');
      return;
    }
    if (!Number.isFinite(calParsedRawQty) || calParsedRawQty <= 0) {
      setCalError('Please enter a wasted quantity greater than 0.');
      return;
    }

    const parsedOverride = Number(calAmount);
    if (calAmount.trim() !== '' && (!Number.isFinite(parsedOverride) || parsedOverride <= 0)) {
      setCalError('Please enter a valid expense cost greater than ₱0.00.');
      return;
    }

    if (calAmount.trim() === '' && calEstimatedCost <= 0) {
      setCalError('No purchase cost history found for this stock item. Please enter the Expense Cost (₱).');
      return;
    }

    setIsSavingCalibration(true);
    try {
      const result = await onCalibrateStock({
        ingredientName: activeCalIngredientName,
        rawQuantity: calParsedRawQty,
        inputUnit: calUnit,
        amountOverride: calAmount.trim() !== '' ? parsedOverride : undefined,
        notes: calNotes.trim() || undefined,
      });
      setIsCalibrateModalOpen(false);
      setCalibrationSuccessBanner(
        `Calibration recorded: deducted ${result.displayQty} from ${activeCalIngredientName} stock and logged ${formatCurrency(result.amount)} in Expenses.`
      );
    } catch (err: any) {
      setCalError(err?.message || 'Failed to record stock calibration.');
    } finally {
      setIsSavingCalibration(false);
    }
  };

  const { liveOrdersByColumn, awaitingCashCount, allLiveOrderRows } = useMemo(() => {
    const newOrders: Order[] = [];
    const preparingOrders: Order[] = [];
    const readyOrders: Order[] = [];
    const paymentOrders: Order[] = [];
    let awaitingCash = 0;

    for (const order of orders) {
      if (order.status === 'cancelled' || !order.customerOrderStatus) continue;
      if (!matchesChannelFilter(order, channelFilter)) continue;

      switch (order.customerOrderStatus) {
        case 'pending':
          newOrders.push(order);
          break;
        case 'confirmed':
          preparingOrders.push(order);
          break;
        case 'ready':
          readyOrders.push(order);
          break;
        case 'delivered':
          paymentOrders.push(order);
          if (order.paymentStatus === 'awaiting_cash') awaitingCash++;
          break;
      }
    }

    newOrders.sort(sortOldestFirst);
    preparingOrders.sort(sortOldestFirst);
    readyOrders.sort(sortOldestFirst);
    paymentOrders.sort(sortPaymentOrders);

    const rows: LiveOrderEntry[] = [
      ...newOrders.map((order, idx) => ({ order, stage: 'new' as const, queuePosition: idx + 1 })),
      ...preparingOrders.map((order) => ({ order, stage: 'preparing' as const })),
      ...readyOrders.map((order) => ({ order, stage: 'ready' as const })),
      ...paymentOrders.map((order) => ({ order, stage: 'payment' as const })),
    ];

    return {
      liveOrdersByColumn: { newOrders, preparingOrders, readyOrders, paymentOrders },
      awaitingCashCount: awaitingCash,
      allLiveOrderRows: rows,
    };
  }, [orders, channelFilter]);

  const { liveOrdersByTableNumber, unassignedLiveOrderRows } = useMemo(() => {
    const tableMap = new Map<number, LiveOrderEntry[]>();
    const unassigned: LiveOrderEntry[] = [];

    for (const entry of allLiveOrderRows) {
      if (tableViewStageFilter !== 'all' && entry.stage !== tableViewStageFilter) continue;
      if (entry.order.tableNumber === undefined) {
        unassigned.push(entry);
        continue;
      }
      const list = tableMap.get(entry.order.tableNumber);
      if (list) list.push(entry);
      else tableMap.set(entry.order.tableNumber, [entry]);
    }

    return { liveOrdersByTableNumber: tableMap, unassignedLiveOrderRows: unassigned };
  }, [allLiveOrderRows, tableViewStageFilter]);

  const sortedFloorTables = useMemo(() => {
    const baseTables = [...tables].sort((a, b) => a.number - b.number);
    if (tableViewStageFilter === 'all') return baseTables;
    return baseTables.filter((t) => (liveOrdersByTableNumber.get(t.number)?.length || 0) > 0);
  }, [tables, tableViewStageFilter, liveOrdersByTableNumber]);

  const selectedTableLiveEntries = useMemo(() => {
    if (selectedLiveTableNumber === null) return [];
    return allLiveOrderRows.filter((entry) => entry.order.tableNumber === selectedLiveTableNumber);
  }, [allLiveOrderRows, selectedLiveTableNumber]);

  const selectedFloorTable = useMemo(() => {
    if (selectedLiveTableNumber === null) return null;
    return (
      tablesByNumber.get(selectedLiveTableNumber) || {
        id: `t-${selectedLiveTableNumber}`,
        number: selectedLiveTableNumber,
        seats: 4,
        occupiedSeats: 1,
        status: 'Occupied' as const,
      }
    );
  }, [tablesByNumber, selectedLiveTableNumber]);

  const modalOrder = useMemo(() => {
    if (!confirmOrderModalTarget) return null;
    return orders.find((o) => o.id === confirmOrderModalTarget.id) || confirmOrderModalTarget;
  }, [confirmOrderModalTarget, orders]);

  const mergeSourceTable = useMemo(
    () => (mergePrompt ? tablesByNumber.get(mergePrompt.sourceTableNumber) || null : null),
    [mergePrompt, tablesByNumber]
  );

  const mergeTargetTable = useMemo(
    () => (mergePrompt ? tablesByNumber.get(mergePrompt.targetTableNumber) || null : null),
    [mergePrompt, tablesByNumber]
  );

  const mergePreviewEntries = useMemo(() => {
    if (!mergePrompt) return { sourceEntries: [] as LiveOrderEntry[], targetEntries: [] as LiveOrderEntry[] };
    return {
      sourceEntries: allLiveOrderRows.filter((e) => e.order.tableNumber === mergePrompt.sourceTableNumber),
      targetEntries: allLiveOrderRows.filter((e) => e.order.tableNumber === mergePrompt.targetTableNumber),
    };
  }, [mergePrompt, allLiveOrderRows]);

  const openMergePrompt = (sourceNum: number, targetNum: number) => {
    if (!onMergeTables || sourceNum === targetNum) return;
    const src = tablesByNumber.get(sourceNum);
    const tgt = tablesByNumber.get(targetNum);
    if (!src || !tgt) return;
    const baseTargetLabel = tgt.name?.trim() || `Table ${tgt.number}`;
    setMergeCustomName(`${baseTargetLabel} + T${src.number}`);
    setMergeError(null);
    setMergePrompt({ sourceTableNumber: sourceNum, targetTableNumber: targetNum });
  };

  const handleConfirmMergeTables = async () => {
    if (!mergePrompt || !onMergeTables || isMergingTables) return;
    setIsMergingTables(true);
    setMergeError(null);
    try {
      await onMergeTables(
        mergePrompt.sourceTableNumber,
        mergePrompt.targetTableNumber,
        mergeCustomName.trim() || undefined
      );
      if (selectedLiveTableNumber === mergePrompt.sourceTableNumber) {
        setSelectedLiveTableNumber(mergePrompt.targetTableNumber);
      }
      setMergePrompt(null);
      setMergeCustomName('');
    } catch (err: any) {
      setMergeError(err?.message || 'Failed to combine tables.');
    } finally {
      setIsMergingTables(false);
    }
  };

  const handleSplitSelectedTable = async () => {
    if (!selectedFloorTable || !onSplitTable || isSplittingTable) return;
    setIsSplittingTable(true);
    try {
      await onSplitTable(selectedFloorTable.id);
    } finally {
      setIsSplittingTable(false);
    }
  };

  const handleStatusMove = async (orderId: string, nextStatus: 'confirmed' | 'ready' | 'delivered') => {
    if (!onUpdateOrderStatus || updatingOrderId) return;
    setUpdatingOrderId(orderId);
    try {
      await onUpdateOrderStatus(orderId, nextStatus);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleProceedToPreparing = async (order: Order) => {
    if (!onUpdateOrderStatus || updatingOrderId) return;
    setUpdatingOrderId(order.id);
    try {
      await onUpdateOrderStatus(order.id, 'confirmed');
      setIsOrderSlipPreviewOpen(false);
      setConfirmOrderModalTarget(null);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const computeOrderDiscountSelection = (order: Order) => {
    const existingDiscount = Number(order.discountAmount || 0);
    const grossAmount = Math.max(
      0,
      Math.round((Number(order.total || 0) + existingDiscount) * 100) / 100
    );

    const categoriesInOrder: Array<{ category: string; subtotal: number; itemCount: number }> = [];
    const catMap = new Map<string, { category: string; subtotal: number; itemCount: number }>();

    order.items.forEach((item) => {
      const cat = (item.category || 'Uncategorized').trim() || 'Uncategorized';
      const lineTotal = (Number(item.price) || 0) * Math.max(0, Number(item.quantity) || 0);
      const prev = catMap.get(cat);
      if (prev) {
        prev.subtotal = Math.round((prev.subtotal + lineTotal) * 100) / 100;
        prev.itemCount += Math.max(0, Number(item.quantity) || 0);
      } else {
        const entry = {
          category: cat,
          subtotal: Math.round(lineTotal * 100) / 100,
          itemCount: Math.max(0, Number(item.quantity) || 0),
        };
        catMap.set(cat, entry);
        categoriesInOrder.push(entry);
      }
    });

    let discountableBase = grossAmount;
    let scopeSummary = 'All Orders';

    if (verifyDiscountScope.startsWith('category:')) {
      const targetCat = verifyDiscountScope.slice('category:'.length);
      const matchingSubtotal = order.items.reduce((sum, item) => {
        const cat = (item.category || 'Uncategorized').trim() || 'Uncategorized';
        if (cat !== targetCat) return sum;
        return sum + (Number(item.price) || 0) * Math.max(0, Number(item.quantity) || 0);
      }, 0);
      discountableBase = Math.min(grossAmount, Math.round(matchingSubtotal * 100) / 100);
      scopeSummary = targetCat;
    } else if (verifyDiscountScope === 'custom') {
      const selectedLabels: string[] = [];
      const matchingSubtotal = order.items.reduce((sum, item, idx) => {
        const maxQty = Math.max(0, Number(item.quantity) || 0);
        const chosenQty = Math.max(
          0,
          Math.min(maxQty, verifyDiscountItemQtys[idx] ?? 0)
        );
        if (chosenQty > 0) {
          selectedLabels.push(chosenQty > 1 ? `${item.name} ×${chosenQty}` : item.name);
        }
        return sum + (Number(item.price) || 0) * chosenQty;
      }, 0);
      discountableBase = Math.min(grossAmount, Math.round(matchingSubtotal * 100) / 100);
      scopeSummary =
        selectedLabels.length > 0
          ? selectedLabels.slice(0, 3).join(', ') +
            (selectedLabels.length > 3 ? ` +${selectedLabels.length - 3} more` : '')
          : 'No items selected';
    }

    return {
      existingDiscount,
      grossAmount,
      categoriesInOrder,
      discountableBase,
      scopeSummary,
    };
  };

  const openVerifyPaymentModal = (order: Order) => {
    const existingDiscount = Number(order.discountAmount || 0);
    const grossAmount = Math.max(
      0,
      Math.round((Number(order.total || 0) + existingDiscount) * 100) / 100
    );
    const initialQtys: Record<number, number> = {};
    order.items.forEach((item, idx) => {
      initialQtys[idx] = Math.max(0, Number(item.quantity) || 0);
    });
    setVerifyDiscountScope('all');
    setVerifyDiscountItemQtys(initialQtys);

    if (existingDiscount > 0 && grossAmount > 0) {
      const existingPercent = Math.min(
        100,
        Math.round((existingDiscount / grossAmount) * 100 * 100) / 100
      );
      setVerifyDiscountPercent(existingPercent > 0 ? String(existingPercent) : '');
    } else {
      setVerifyDiscountPercent('');
    }
    setVerifyDiscountDetails(order.discountDetails || '');
    setVerifyPaymentAmount(order.amountTendered !== undefined ? String(order.amountTendered) : '');
    setPendingConfirmOrder(order);
  };

  const handleConfirmCashPayment = async (order: Order) => {
    if (!onConfirmCashPayment || confirmingPaymentId) return;
    const resolvedMethod = order.paymentStatus === 'paid' ? order.paymentMethod : 'cash';
    const { grossAmount, discountableBase, scopeSummary } = computeOrderDiscountSelection(order);
    const parsedPercent = Math.max(0, Math.min(100, parseFloat(verifyDiscountPercent) || 0));
    const appliedDiscount = Math.round(discountableBase * (parsedPercent / 100) * 100) / 100;
    const finalTotal = Math.round(Math.max(0, grossAmount - appliedDiscount) * 100) / 100;
    const customNote = verifyDiscountDetails.trim();
    const trimmedDetails =
      appliedDiscount > 0
        ? customNote
          ? verifyDiscountScope === 'all'
            ? customNote
            : customNote.includes(scopeSummary)
              ? customNote
              : `${customNote} · ${scopeSummary}`
          : verifyDiscountScope === 'all'
            ? `${parsedPercent}%`
            : `${parsedPercent}% (${scopeSummary})`
        : '';

    const rawPayment = verifyPaymentAmount.trim();
    const parsedPayment = parseFloat(rawPayment);
    const hasPaymentInput = rawPayment !== '' && !Number.isNaN(parsedPayment) && parsedPayment >= 0;
    const roundedPayment = hasPaymentInput ? Math.round(parsedPayment * 100) / 100 : undefined;

    if (roundedPayment !== undefined && roundedPayment < finalTotal) {
      return;
    }

    setConfirmingPaymentId(order.id);
    const resolvedTendered = roundedPayment !== undefined ? roundedPayment : order.amountTendered;
    const updatedChange =
      resolvedTendered !== undefined
        ? Math.max(0, Math.round((Number(resolvedTendered) - finalTotal) * 100) / 100)
        : order.changeAmount;

    const paidSnapshot: Order = {
      ...order,
      paymentMethod: resolvedMethod,
      paymentStatus: 'paid',
      customerOrderStatus: 'paid',
      status: 'completed',
      total: finalTotal,
      discountAmount: appliedDiscount,
      discountDetails: trimmedDetails || undefined,
      ...(resolvedTendered !== undefined ? { amountTendered: resolvedTendered } : {}),
      ...(updatedChange !== undefined ? { changeAmount: updatedChange } : {}),
    };
    try {
      await onConfirmCashPayment(order.id, {
        discountAmount: appliedDiscount,
        discountDetails: trimmedDetails,
        ...(resolvedTendered !== undefined
          ? { amountTendered: resolvedTendered, changeAmount: updatedChange ?? 0 }
          : {}),
      });
      setPendingConfirmOrder(null);
      setVerifyDiscountScope('all');
      setVerifyDiscountItemQtys({});
      setVerifyDiscountPercent('');
      setVerifyDiscountDetails('');
      setVerifyPaymentAmount('');
      setConfirmedOrderAlert(paidSnapshot);
    } finally {
      setConfirmingPaymentId(null);
    }
  };

  const handleSaveAdditionalAmount = async (order: Order) => {
    if (!onUpdateOrderAdditionalAmount || savingAdditionalId) return;
    const rawValue =
      additionalInputs[order.id] ?? (order.additionalAmount ? String(order.additionalAmount) : '0');
    const parsed = Math.max(0, parseFloat(rawValue) || 0);
    setSavingAdditionalId(order.id);
    try {
      await onUpdateOrderAdditionalAmount(order.id, parsed);
    } finally {
      setSavingAdditionalId(null);
    }
  };

  const renderOrderCard = (order: Order, column: 'new' | 'preparing' | 'ready', queuePosition?: number) => {
    const isUpdating = updatingOrderId === order.id;
    const isSavingAdditional = savingAdditionalId === order.id;
    const channelPill = getChannelPillMeta(order.type);
    const inputValue =
      additionalInputs[order.id] ??
      (order.additionalAmount !== undefined && order.additionalAmount > 0 ? String(order.additionalAmount) : '');
    const parsedInput = Math.max(0, parseFloat(inputValue) || 0);
    const hasPendingChange = parsedInput !== (order.additionalAmount || 0);
    const isFirstPriority = column === 'new' && queuePosition === 1;

    return (
      <div
        key={order.id}
        className={`bg-white rounded-2xl border p-4 shadow-sm transition-all ${
          isFirstPriority
            ? 'border-emerald-400 ring-1 ring-emerald-400/40'
            : 'border-slate-200/80 hover:border-slate-300'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-slate-900 text-sm tabular-nums truncate">
              #{order.id.slice(0, 8).toUpperCase()}
            </span>
            {column === 'new' && queuePosition !== undefined && (
              <span
                className={`text-[10px] font-bold tabular-nums whitespace-nowrap ${
                  isFirstPriority ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                · {isFirstPriority ? '1st Priority' : `#${queuePosition}`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${channelPill.cls}`}>
              {channelPill.label}
            </span>
            {column === 'ready' ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500 text-white whitespace-nowrap">
                Ready
              </span>
            ) : order.tableNumber !== undefined ? (
              <span
                title={getTableLabel(order.tableNumber)}
                className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap max-w-[110px] truncate"
              >
                {getTableLabel(order.tableNumber, true)}
              </span>
            ) : null}
          </div>
        </div>

        <p className="text-sm font-semibold text-slate-800 truncate">
          {order.customerName || (order.tableNumber ? `Table ${order.tableNumber}` : 'Walk-in Guest')}
        </p>

        {order.items.length > 0 ? (
          <ul className="mt-2 space-y-1 max-h-28 overflow-y-auto custom-scrollbar pr-1">
            {order.items.map((item, idx) => (
              <li key={`${order.id}-card-${item.id}-${idx}`} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="truncate">
                  <span className="font-bold text-slate-800 tabular-nums">{item.quantity}×</span>{' '}
                  {item.name}
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">
                  {formatCurrency(item.price * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-400 italic mt-1">No items listed</p>
        )}

        {order.notes && (
          <div className="mt-2.5 bg-amber-50/80 border border-amber-200/80 rounded-xl px-2.5 py-2 flex items-start gap-2">
            <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700">
                Special Instructions
              </span>
              <p className="text-xs text-amber-950 leading-snug break-words">{order.notes}</p>
            </div>
          </div>
        )}

        {onUpdateOrderAdditionalAmount && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-100">
            <label
              htmlFor={`additional-${order.id}`}
              className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
            >
              Additional Amount (₱)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id={`additional-${order.id}`}
                type="number"
                min="0"
                step="1"
                placeholder="0.00"
                value={inputValue}
                onChange={(e) => setAdditionalInputs((prev) => ({ ...prev, [order.id]: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
              />
              <button
                type="button"
                onClick={() => handleSaveAdditionalAmount(order)}
                disabled={isSavingAdditional || !hasPendingChange}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {isSavingAdditional ? 'Saving...' : 'Apply'}
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 gap-2">
          <div>
            <span className="text-sm font-bold text-slate-900 tabular-nums">
              {formatCurrency(order.total)}
            </span>
            {(order.additionalAmount || 0) > 0 && (
              <span className="block text-[10px] font-semibold text-amber-700 tabular-nums">
                Includes +{formatCurrency(order.additionalAmount || 0)} add-on
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
            {formatRelativeTime(order.timestamp)}
          </span>
        </div>

        {onUpdateOrderStatus && (
          <div className="mt-3">
            {column === 'new' && (
              <button
                type="button"
                onClick={() => {
                  setIsOrderSlipPreviewOpen(false);
                  setConfirmOrderModalTarget(order);
                }}
                disabled={isUpdating}
                className="w-full py-2 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isUpdating ? 'Confirming...' : 'Confirm Order'}</span>
              </button>
            )}
            {column === 'preparing' && (
              <button
                onClick={() => handleStatusMove(order.id, 'ready')}
                disabled={isUpdating}
                className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <ChefHat className="w-3.5 h-3.5" />
                <span>{isUpdating ? 'Updating...' : 'Mark Ready'}</span>
              </button>
            )}
            {column === 'ready' && (
              <button
                onClick={() => handleStatusMove(order.id, 'delivered')}
                disabled={isUpdating}
                className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{isUpdating ? 'Delivering...' : 'Mark Delivered'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderPaymentOrderCard = (order: Order, variant: 'board' | 'tableModal') => {
    const isPaid = order.paymentStatus === 'paid';
    const isAwaitingCash = order.paymentStatus === 'awaiting_cash';
    const isConfirming = confirmingPaymentId === order.id;
    const channelPill = getChannelPillMeta(order.type, true);
    const shortTable = order.tableNumber !== undefined ? getTableLabel(order.tableNumber, true) : null;

    const cardSurface =
      variant === 'tableModal'
        ? 'border-emerald-200 bg-emerald-50/40'
        : isAwaitingCash
          ? 'bg-emerald-50/60 border-emerald-300'
          : isPaid
            ? 'bg-emerald-50/40 border-emerald-200'
            : 'bg-white border-slate-200/80 hover:border-slate-300';

    const statusBadgeClass = isPaid
      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
      : isAwaitingCash
        ? 'bg-amber-100 text-amber-900 border border-amber-200'
        : 'bg-slate-100 text-slate-600';

    const actionText = isConfirming
      ? 'Confirming...'
      : isPaid
        ? shortTable
          ? `Complete & Clear ${shortTable}`
          : 'Complete Order'
        : shortTable
          ? `Confirm Cash & Clear ${shortTable}`
          : 'Confirm Cash Payment';

    return (
      <div key={order.id} className={`rounded-2xl border p-4 shadow-sm transition-all ${cardSurface}`}>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="font-bold text-slate-900 text-sm tabular-nums">
            #{order.id.slice(0, 8).toUpperCase()}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${channelPill.cls}`}>
              {channelPill.label}
            </span>
            {order.tableNumber !== undefined && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 whitespace-nowrap tabular-nums">
                T{order.tableNumber}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800 truncate">
            {order.customerName || (order.tableNumber !== undefined ? `Table ${order.tableNumber}` : 'Walk-in Guest')}
          </p>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${statusBadgeClass}`}>
            {isPaid ? 'Paid' : isAwaitingCash ? 'Cash' : 'Unpaid'}
          </span>
        </div>

        <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
          {formatItemsSummary(order.items)}
        </p>

        {order.notes && (
          <div className="mt-2.5 bg-amber-50/90 border border-amber-200/80 rounded-xl px-2.5 py-2 flex items-start gap-2">
            <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-950 leading-snug break-words">{order.notes}</p>
          </div>
        )}

        <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 gap-2">
          <div>
            <span className="text-sm font-bold text-slate-900 tabular-nums">
              {formatCurrency(order.total)}
            </span>
            {(order.additionalAmount || 0) > 0 && (
              <span className="block text-[10px] font-semibold text-amber-700 tabular-nums">
                +{formatCurrency(order.additionalAmount || 0)} add-on
              </span>
            )}
            {(order.discountAmount || 0) > 0 && (
              <span className="block text-[10px] font-semibold text-emerald-700 tabular-nums">
                -{formatCurrency(order.discountAmount || 0)} discount
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
            {formatRelativeTime(order.timestamp)}
          </span>
        </div>

        {onConfirmCashPayment && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => openVerifyPaymentModal(order)}
              disabled={isConfirming}
              className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{actionText}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const closeOrderInfoModal = () => {
    if (modalOrder && updatingOrderId === modalOrder.id) return;
    setIsOrderSlipPreviewOpen(false);
    setConfirmOrderModalTarget(null);
  };

  return (
    <div className="p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in bg-white">
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Overview</h1>
          <p className="text-lime-100/85 text-sm mt-0.5">
            Welcome back, <span className="text-lime-300 font-bold">{user?.username}</span> ({user?.role})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user?.role === 'admin' && onCalibrateStock && (
            <button
              type="button"
              onClick={openCalibrateModal}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-sm flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Gauge className="w-4 h-4 shrink-0" />
              <span>Calibrate</span>
            </button>
          )}
          <div className="text-lime-100 text-sm flex items-center bg-white/10 px-4 py-2 rounded-xl border border-white/20 whitespace-nowrap shrink-0 backdrop-blur-sm">
            <Calendar className="w-4 h-4 mr-2 text-lime-300" />
            {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </div>
        </div>
      </div>

      {calibrationSuccessBanner && (
        <div
          role="status"
          className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-emerald-900 shadow-sm"
        >
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{calibrationSuccessBanner}</span>
          </div>
          <div className="flex items-center gap-2">
            {onOpenRestockExpenses && (
              <button
                type="button"
                onClick={() => onOpenRestockExpenses()}
                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
              >
                View in Expenses
              </button>
            )}
            <button
              type="button"
              onClick={() => setCalibrationSuccessBanner(null)}
              className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors"
              aria-label="Dismiss calibration notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Overview Notifications: Bought Ingredient Restock Alerts, Unavailable Items & Low Stock */}
      {((user?.role === 'admin' && (lowOrOutIngredientAlerts.length > 0 || criticalStockItems.length > 0)) ||
        unavailableProducts.length > 0) && (
        <div className="mb-8 space-y-4">
          {user?.role === 'admin' && lowOrOutIngredientAlerts.length > 0 && (() => {
            const outCount = lowOrOutIngredientAlerts.filter((a) => a.status === 'out').length;
            const lowCount = lowOrOutIngredientAlerts.filter((a) => a.status === 'low').length;
            return (
              <div
                role="alert"
                className="rounded-3xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 via-amber-50/70 to-white p-5 shadow-md shadow-rose-950/5"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="relative w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <AlertTriangle className="w-5 h-5" />
                      <span
                        className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 ring-2 ring-white animate-ping"
                        aria-hidden="true"
                      />
                      <span
                        className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 ring-2 ring-white"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-rose-950 tracking-tight">
                          Bought Ingredients Low / Empty — Restock Needed
                        </h3>
                        {outCount > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wide">
                            {outCount} Empty / Unavailable
                          </span>
                        )}
                        {lowCount > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black uppercase tracking-wide">
                            {lowCount} Low Stock
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-rose-900/90 mt-1 leading-relaxed">
                        These bought ingredients need to be restocked again in Record &amp; Track Expenses. Menu items with depleted ingredients are marked <strong>Not Available</strong> so no empty ingredients are used.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onMarkLowIngredientItemsUnavailable && unblockedLowProductIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkLowUnavailableFromOverview()}
                        disabled={isMarkingLowUnavailable}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-rose-300 hover:bg-rose-50 text-rose-800 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        <Ban className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isMarkingLowUnavailable
                            ? 'Updating...'
                            : `Mark ${unblockedLowProductIds.length} Low Item${unblockedLowProductIds.length === 1 ? '' : 's'} Not Available`}
                        </span>
                      </button>
                    )}
                    {onOpenRestockExpenses && (
                      <button
                        type="button"
                        onClick={() => onOpenRestockExpenses()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>Restock in Expenses</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {lowOrOutIngredientAlerts.map((alert) => {
                    const isOut = alert.status === 'out';
                    return (
                      <div
                        key={alert.pool.ingredientName}
                        className={`rounded-2xl border bg-white p-3.5 flex items-center justify-between gap-3 shadow-xs ${
                          isOut ? 'border-rose-200' : 'border-amber-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Scale className={`w-3.5 h-3.5 shrink-0 ${isOut ? 'text-rose-600' : 'text-amber-600'}`} />
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {alert.pool.ingredientName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                isOut ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isOut ? 'Empty' : `${alert.remainingPct}% left`}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 tabular-nums">
                            <strong>{formatGrams(alert.pool.totalRemainingGrams, alert.pool.unit)}</strong> of{' '}
                            {formatGrams(alert.pool.totalPurchasedGrams, alert.pool.unit)} left
                            {alert.servingsLeft !== null && (
                              <span> · ~{alert.servingsLeft} serving{alert.servingsLeft === 1 ? '' : 's'}</span>
                            )}
                          </p>
                          {alert.affectedProducts.length > 0 && (
                            <p className="text-[11px] text-slate-500 truncate" title={alert.affectedProducts.map((ap) => ap.name).join(', ')}>
                              Menu:{' '}
                              {alert.affectedProducts
                                .map((ap) => `${ap.name}${ap.isMarkedUnavailable ? ' (Not Available)' : ''}`)
                                .join(', ')}
                            </p>
                          )}
                        </div>
                        {onOpenRestockExpenses && (
                          <button
                            type="button"
                            onClick={() => onOpenRestockExpenses(alert.pool.ingredientName)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Restock</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {unavailableProducts.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/85 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 bg-rose-100 text-rose-700 rounded-xl flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-rose-950 font-bold text-sm">
                    {unavailableProducts.length} Menu Item{unavailableProducts.length === 1 ? '' : 's'} Marked Not Available
                  </h4>
                  <p className="text-rose-900/90 text-xs mt-0.5 leading-relaxed">
                    {unavailableProducts
                      .slice(0, 6)
                      .map((p) =>
                        p.unavailableReason
                          ? `${p.name} (${p.unavailableReason})`
                          : p.stock <= 0
                            ? `${p.name} (Out of stock)`
                            : p.name
                      )
                      .join(' · ')}
                    {unavailableProducts.length > 6 ? ` · +${unavailableProducts.length - 6} more` : ''}
                  </p>
                </div>
              </div>
              {user?.role === 'admin' && onViewUnavailableInventory && (
                <button
                  type="button"
                  onClick={onViewUnavailableInventory}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-rose-200 hover:bg-rose-100/70 text-rose-800 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>View in Inventory</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {criticalStockItems.length > 0 && user?.role === 'admin' && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center space-x-4 min-w-0">
                <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-700" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-amber-950 font-bold text-sm">Low Unit Stock Alert</h4>
                  <p className="text-amber-800 text-xs truncate">
                    {criticalStockItems.length} item{criticalStockItems.length === 1 ? '' : 's'} running low ({criticalStockItems.slice(0, 4).map((i) => `${i.name}: ${i.stock}`).join(', ')}{criticalStockItems.length > 4 ? ` +${criticalStockItems.length - 4} more` : ''}).
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex -space-x-2">
                  {criticalStockItems.slice(0, 3).map((item) => (
                    <img
                      key={item.id}
                      src={item.image}
                      className="w-8 h-8 rounded-full border-2 border-white object-cover"
                      title={item.name}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                    />
                  ))}
                  {criticalStockItems.length > 3 && (
                    <div className="w-8 h-8 rounded-full border-2 border-white bg-amber-200 text-amber-800 text-[10px] font-bold flex items-center justify-center">
                      +{criticalStockItems.length - 3}
                    </div>
                  )}
                </div>
                {onViewUnavailableInventory && (
                  <button
                    type="button"
                    onClick={onViewUnavailableInventory}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    <span>Manage Stock</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Orders Board */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900">Live orders</h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              Live
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLiveViewMode((prev) => (prev === 'board' ? 'table' : 'board'))}
              aria-pressed={liveViewMode === 'table'}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                liveViewMode === 'table'
                  ? 'bg-primary text-white border-primary shadow-sm'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {liveViewMode === 'table' ? (
                <>
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>Switch to Board View</span>
                </>
              ) : (
                <>
                  <Table2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Switch to Table View</span>
                </>
              )}
            </button>
            {onToggleOrderSoundMute && (
              <button
                type="button"
                onClick={onToggleOrderSoundMute}
                aria-pressed={!isOrderSoundMuted}
                title={isOrderSoundMuted ? 'Unmute new order bell' : 'Mute new order bell'}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  isOrderSoundMuted
                    ? 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200/70'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/80'
                }`}
              >
                {isOrderSoundMuted ? <VolumeX className="w-3.5 h-3.5 shrink-0" /> : <Volume2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{isOrderSoundMuted ? 'Sound Muted' : 'Sound On'}</span>
              </button>
            )}
            <div ref={chimeMenuRef} className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsChimeMenuOpen((prev) => !prev)}
                aria-expanded={isChimeMenuOpen}
                aria-haspopup="listbox"
                title="Choose live order notification chime"
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Music className="w-3.5 h-3.5 shrink-0 text-primary" />
                <span className="max-w-[130px] truncate">{activeChimeOption.label}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isChimeMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => void triggerChimePreview(activeChimeId, false)}
                title={`Test "${activeChimeOption.label}" chime`}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                  chimeStatus === 'playing' || chimeStatus === 'played'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs'
                    : chimeStatus === 'blocked'
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <BellRing className={`w-3.5 h-3.5 shrink-0 ${chimeStatus === 'playing' ? 'animate-bounce text-emerald-600' : 'text-primary'}`} />
                <span>
                  {chimeStatus === 'playing'
                    ? 'Playing...'
                    : chimeStatus === 'played'
                      ? 'Chime Played'
                      : chimeStatus === 'blocked'
                        ? 'Audio Blocked'
                        : 'Test Chime'}
                </span>
              </button>

              {isChimeMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Select notification chime"
                  className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-50 animate-scale-up"
                >
                  <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Available Chimes ({CHIME_OPTIONS.length})
                    </span>
                    <span className="text-[10px] text-slate-400">Click to select &amp; preview</span>
                  </div>
                  <div className="space-y-1 max-h-72 overflow-y-auto custom-scrollbar">
                    {CHIME_OPTIONS.map((chime) => {
                      const isSelected = chime.id === activeChimeId;
                      return (
                        <div
                          key={chime.id}
                          className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors ${
                            isSelected
                              ? 'bg-emerald-50 border border-emerald-200'
                              : 'hover:bg-slate-50 border border-transparent'
                          }`}
                        >
                          <button
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              void triggerChimePreview(chime.id, true);
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs font-bold truncate ${isSelected ? 'text-emerald-900' : 'text-slate-800'}`}>
                                {chime.label}
                              </span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">{chime.description}</p>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void triggerChimePreview(chime.id, false);
                            }}
                            title={`Preview ${chime.label}`}
                            aria-label={`Preview ${chime.label}`}
                            className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-primary hover:text-primary text-slate-500 flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="relative">
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as ChannelFilter)}
                aria-label="Filter live orders by channel"
                className="appearance-none bg-slate-50 border border-slate-200 rounded-xl pl-4 pr-9 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">All channels</option>
                <option value="qr">QR Table</option>
                <option value="dine_in">Dine In</option>
                <option value="takeout">Takeout</option>
                <option value="reservation">Reservation</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        {liveViewMode === 'board' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {/* Column 1: New */}
            <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 min-h-[320px]">
              <div className="flex items-center gap-2 mb-4 px-1">
                <h3 className="text-sm font-bold text-slate-800">New</h3>
                <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full bg-slate-900 text-white text-[11px] font-bold tabular-nums">
                  {liveOrdersByColumn.newOrders.length}
                </span>
              </div>
              <div className="space-y-3">
                {liveOrdersByColumn.newOrders.length > 0 ? (
                  liveOrdersByColumn.newOrders.map((order, idx) => renderOrderCard(order, 'new', idx + 1))
                ) : (
                  <div className="py-12 text-center text-slate-400">
                    <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-xs font-medium">No new orders waiting</p>
                  </div>
                )}
              </div>
            </div>

            {/* Column 2: Preparing */}
            <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 min-h-[320px]">
              <div className="flex items-center gap-2 mb-4 px-1">
                <h3 className="text-sm font-bold text-slate-800">Preparing</h3>
                <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full bg-slate-900 text-white text-[11px] font-bold tabular-nums">
                  {liveOrdersByColumn.preparingOrders.length}
                </span>
              </div>
              <div className="space-y-3">
                {liveOrdersByColumn.preparingOrders.length > 0 ? (
                  liveOrdersByColumn.preparingOrders.map((order) => renderOrderCard(order, 'preparing'))
                ) : (
                  <div className="py-12 text-center text-slate-400">
                    <ChefHat className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-xs font-medium">Nothing currently preparing</p>
                  </div>
                )}
              </div>
            </div>

            {/* Column 3: Ready */}
            <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 min-h-[320px]">
              <div className="flex items-center gap-2 mb-4 px-1">
                <h3 className="text-sm font-bold text-slate-800">Ready</h3>
                <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full bg-slate-900 text-white text-[11px] font-bold tabular-nums">
                  {liveOrdersByColumn.readyOrders.length}
                </span>
              </div>
              <div className="space-y-3">
                {liveOrdersByColumn.readyOrders.length > 0 ? (
                  liveOrdersByColumn.readyOrders.map((order) => renderOrderCard(order, 'ready'))
                ) : (
                  <div className="py-12 text-center text-slate-400">
                    <Check className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-xs font-medium">No orders ready yet</p>
                  </div>
                )}
              </div>
            </div>

            {/* Column 4: Payment */}
            <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 min-h-[320px]">
              <div className="flex items-center justify-between gap-2 mb-4 px-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-800">Payment</h3>
                  <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full bg-slate-900 text-white text-[11px] font-bold tabular-nums">
                    {liveOrdersByColumn.paymentOrders.length}
                  </span>
                </div>
                {awaitingCashCount > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold tabular-nums whitespace-nowrap">
                    {awaitingCashCount} cash
                  </span>
                )}
              </div>
              <div className="space-y-3">
                {liveOrdersByColumn.paymentOrders.length > 0 ? (
                  liveOrdersByColumn.paymentOrders.map((order) => renderPaymentOrderCard(order, 'board'))
                ) : (
                  <div className="py-12 text-center text-slate-400">
                    <Banknote className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-xs font-medium">No pending payments</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3">
              <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/80">
                {(
                  [
                    { id: 'all', label: 'All Tables', count: tables.length },
                    { id: 'new', label: 'New', count: liveOrdersByColumn.newOrders.length },
                    { id: 'preparing', label: 'Preparing', count: liveOrdersByColumn.preparingOrders.length },
                    { id: 'ready', label: 'Ready', count: liveOrdersByColumn.readyOrders.length },
                    { id: 'payment', label: 'Payment', count: liveOrdersByColumn.paymentOrders.length },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTableViewStageFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      tableViewStageFilter === tab.id
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 px-2 text-[11px] font-semibold text-slate-500">
                {onMergeTables && (
                  <div className="inline-flex items-center gap-1.5 text-primary font-semibold">
                    <Combine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Drag a table onto another to combine</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>Occupied</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>Reserved</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-200" aria-hidden="true" />
                  <span>Empty</span>
                </div>
              </div>
            </div>

            <div className="bg-slate-50/50 border border-slate-100 rounded-2xl p-6 sm:p-8">
              {sortedFloorTables.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-y-12 gap-x-8 items-start justify-items-center">
                  {sortedFloorTables.map((table) => {
                    const tableEntries = liveOrdersByTableNumber.get(table.number) || [];
                    const primaryEntry = tableEntries[0];
                    const hasLiveOrders = tableEntries.length > 0;
                    const hasReservedOrder = tableEntries.some((e) => e.order.type === 'reservation');
                    const effectiveStatus =
                      hasReservedOrder || table.status === 'Reserved'
                        ? 'Reserved'
                        : table.status !== 'Empty'
                          ? table.status
                          : hasLiveOrders
                            ? 'Occupied'
                            : 'Empty';
                    const effectiveOccupiedSeats =
                      table.occupiedSeats > 0
                        ? table.occupiedSeats
                        : hasLiveOrders
                          ? Math.min(table.seats, Math.max(1, Math.ceil(table.seats / 2)))
                          : 0;
                    const topChairs = Math.ceil(table.seats / 2);
                    const bottomChairs = table.seats - topChairs;
                    const isFirstPriorityTable = tableEntries.some(
                      (e) => e.stage === 'new' && e.queuePosition === 1
                    );

                    const activeBadgeText =
                      primaryEntry?.order.type === 'reservation'
                        ? 'RESERVED'
                        : primaryEntry?.order.type === 'takeout'
                          ? 'QR · TAKEOUT'
                          : 'QR · DINE IN';

                    const primaryStageText = primaryEntry
                      ? primaryEntry.stage === 'new'
                        ? isFirstPriorityTable
                          ? 'New · 1st Priority'
                          : 'New Order'
                        : primaryEntry.stage === 'preparing'
                          ? 'Preparing'
                          : primaryEntry.stage === 'ready'
                            ? 'Ready'
                            : 'Payment'
                      : null;

                    const isDragSource = dragSourceTableNumber === table.number;
                    const isDragTarget =
                      dragTargetTableNumber === table.number &&
                      dragSourceTableNumber !== null &&
                      dragSourceTableNumber !== table.number;

                    const chairColor = effectiveStatus === 'Reserved' ? 'bg-amber-500' : 'bg-emerald-500';
                    const cardSizeClass =
                      table.seats >= 8 ? 'w-44 h-20' : table.seats > 4 ? 'w-36 h-20' : 'w-28 h-20';
                    const cardStateClass = isDragTarget
                      ? 'bg-lime-100 border-primary border-2 ring-4 ring-primary/40 scale-[1.05] shadow-lg'
                      : effectiveStatus === 'Reserved'
                        ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-400/25 hover:bg-amber-100 hover:border-amber-600 hover:ring-4 hover:ring-amber-500/35 hover:-translate-y-0.5 hover:shadow-lg'
                        : effectiveStatus === 'Occupied'
                          ? 'bg-emerald-50/80 border-emerald-400 ring-2 ring-emerald-500/20 hover:bg-emerald-100 hover:border-emerald-600 hover:ring-4 hover:ring-emerald-500/35 hover:-translate-y-0.5 hover:shadow-lg'
                          : 'bg-white border-slate-200 hover:bg-lime-100/90 hover:border-primary hover:ring-4 hover:ring-primary/35 hover:-translate-y-0.5 hover:shadow-lg';

                    return (
                      <div
                        key={table.id}
                        data-table-number={table.number}
                        onDragOver={(e) => {
                          if (!onMergeTables || dragSourceTableNumber === null || dragSourceTableNumber === table.number) {
                            return;
                          }
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragTargetTableNumber !== table.number) {
                            setDragTargetTableNumber(table.number);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            if (dragTargetTableNumber === table.number) {
                              setDragTargetTableNumber(null);
                            }
                          }
                        }}
                        onDrop={(e) => {
                          if (!onMergeTables) return;
                          e.preventDefault();
                          const transferred = parseInt(e.dataTransfer.getData('text/plain'), 10);
                          const sourceNum =
                            dragSourceTableNumber !== null
                              ? dragSourceTableNumber
                              : Number.isFinite(transferred)
                                ? transferred
                                : null;
                          setDragSourceTableNumber(null);
                          setDragTargetTableNumber(null);
                          if (sourceNum !== null && sourceNum !== table.number) {
                            openMergePrompt(sourceNum, table.number);
                          }
                        }}
                        className={`flex flex-col items-center space-y-1.5 group transition-all ${
                          isDragSource ? 'opacity-50 scale-95' : ''
                        }`}
                      >
                        <div className="flex flex-wrap justify-center gap-1.5 max-w-[220px]">
                          {Array.from({ length: topChairs }, (_, i) => (
                            <div
                              key={i}
                              className={`w-6 h-6 rounded-full transition-colors ${
                                i < effectiveOccupiedSeats ? chairColor : 'bg-slate-200 group-hover:bg-lime-200'
                              }`}
                            />
                          ))}
                        </div>

                        <div
                          role="button"
                          tabIndex={0}
                          draggable={Boolean(onMergeTables)}
                          onDragStart={(e) => {
                            if (!onMergeTables) return;
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(table.number));
                            setDragSourceTableNumber(table.number);
                          }}
                          onDragEnd={() => {
                            setDragSourceTableNumber(null);
                            setDragTargetTableNumber(null);
                          }}
                          onClick={() => setSelectedLiveTableNumber(table.number)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedLiveTableNumber(table.number);
                            }
                          }}
                          title={
                            onMergeTables
                              ? `${getTableLabel(table.number)} · Drag onto another table to combine`
                              : getTableLabel(table.number)
                          }
                          className={`relative border shadow-sm rounded-xl flex flex-col items-center justify-center transition-all active:scale-95 px-2.5 select-none ${
                            onMergeTables ? 'cursor-table-grab' : 'cursor-table-pointer'
                          } ${cardSizeClass} ${cardStateClass}`}
                        >
                          <div className="absolute top-1.5 right-1.5 flex items-center space-x-0.5 text-[9px] font-bold text-slate-400 tabular-nums">
                            <UserIcon className="w-2.5 h-2.5" />
                            <span>{table.seats}</span>
                          </div>
                          {isDragTarget ? (
                            <div className="flex flex-col items-center justify-center text-primary text-center px-1">
                              <Combine className="w-4 h-4 mb-0.5" />
                              <span className="text-[10px] font-bold leading-tight">Drop to combine</span>
                            </div>
                          ) : (
                            <>
                              <h4
                                title={getTableLabel(table.number)}
                                className="text-[11px] font-bold text-slate-700 max-w-full truncate"
                              >
                                {getTableLabel(table.number, true)}
                              </h4>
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

                              {hasLiveOrders ? (
                                primaryEntry.order.customerOrderStatus ? (
                                  <span
                                    className={`mt-0.5 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide whitespace-nowrap ${
                                      primaryEntry.order.type === 'reservation'
                                        ? 'bg-amber-500 text-white'
                                        : primaryEntry.order.type === 'takeout'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-600 text-white'
                                    }`}
                                  >
                                    {activeBadgeText}
                                  </span>
                                ) : (
                                  <div className="mt-0.5 w-5 h-5 bg-cyan-600 rounded flex items-center justify-center text-white text-[9px] font-bold shadow-sm tabular-nums">
                                    {tableEntries.length}
                                  </div>
                                )
                              ) : effectiveStatus === 'Reserved' ? (
                                <span className="mt-0.5 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide whitespace-nowrap bg-amber-500 text-white">
                                  RESERVED
                                </span>
                              ) : effectiveOccupiedSeats > 0 ? (
                                <div className="mt-0.5 w-5 h-5 bg-cyan-600 rounded flex items-center justify-center text-white text-[9px] font-bold shadow-sm tabular-nums">
                                  {effectiveOccupiedSeats}
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap justify-center gap-1.5 max-w-[220px]">
                          {Array.from({ length: bottomChairs }, (_, i) => (
                            <div
                              key={i}
                              className={`w-6 h-6 rounded-full transition-colors ${
                                i + topChairs < effectiveOccupiedSeats ? chairColor : 'bg-slate-200 group-hover:bg-lime-200'
                              }`}
                            />
                          ))}
                        </div>

                        {hasLiveOrders && primaryStageText && (
                          <div className="pt-0.5 text-center">
                            <span
                              className={`text-[10px] font-semibold tabular-nums ${
                                isFirstPriorityTable ? 'text-emerald-700' : 'text-slate-600'
                              }`}
                            >
                              {primaryStageText}
                              {tableEntries.length > 1 ? ` (+${tableEntries.length - 1})` : ''}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center text-slate-400">
                  <Armchair className="w-9 h-9 mx-auto mb-2 opacity-30" />
                  <p className="text-xs font-medium">No tables currently have orders in this stage.</p>
                </div>
              )}
            </div>

            {unassignedLiveOrderRows.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-slate-800 mb-3">
                  Takeout &amp; Counter Orders ({unassignedLiveOrderRows.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {unassignedLiveOrderRows.map(({ order, stage, queuePosition }) =>
                    stage === 'payment'
                      ? renderPaymentOrderCard(order, 'board')
                      : renderOrderCard(order, stage, queuePosition)
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Selected Table Live Orders Modal */}
      {selectedLiveTableNumber !== null &&
        selectedFloorTable &&
        createPortal(
          <div
            onClick={() => setSelectedLiveTableNumber(null)}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9996] flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-lg max-h-[88vh] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-scale-up"
            >
              <div className="p-5 px-6 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {getTableLabel(selectedFloorTable.number)} · Live Orders
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {selectedFloorTable.seats} seats · {selectedTableLiveEntries.length} active{' '}
                    {selectedTableLiveEntries.length === 1 ? 'order' : 'orders'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLiveTableNumber(null)}
                  aria-label="Close table live orders"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto custom-scrollbar space-y-4 flex-1 bg-slate-50/40">
                {selectedTableLiveEntries.length > 0 ? (
                  selectedTableLiveEntries.map(({ order, stage, queuePosition }) =>
                    stage === 'payment'
                      ? renderPaymentOrderCard(order, 'tableModal')
                      : renderOrderCard(order, stage, queuePosition)
                  )
                ) : (
                  <div className="py-12 text-center text-slate-400">
                    <Armchair className="w-9 h-9 mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-medium text-slate-600">
                      {getTableLabel(selectedFloorTable.number)} has no active live orders
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      New dine-in or QR orders for this table will appear here automatically.
                    </p>
                  </div>
                )}
              </div>

              <div className="p-4 px-6 bg-white border-t border-slate-200 shrink-0 flex items-center justify-between gap-3">
                {onSplitTable && /\+\s*T\d+\s*$/i.test(selectedFloorTable.name || '') && (
                  <button
                    type="button"
                    disabled={isSplittingTable}
                    onClick={handleSplitSelectedTable}
                    className="py-2.5 px-4 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Split className="w-3.5 h-3.5 shrink-0" />
                    <span>{isSplittingTable ? 'Separating...' : 'Separate Table'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedLiveTableNumber(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Combine / Merge Tables Confirmation Modal */}
      {mergePrompt &&
        mergeSourceTable &&
        mergeTargetTable &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="merge-tables-title"
            onClick={() => {
              if (!isMergingTables) setMergePrompt(null);
            }}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9998] flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-up"
            >
              <div className="p-6 bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <Combine className="w-5 h-5 text-lime-300" />
                  </div>
                  <div>
                    <h3 id="merge-tables-title" className="text-lg font-bold text-white leading-tight">
                      Combine Tables
                    </h3>
                    <p className="text-xs text-lime-100/85">
                      Merge seating capacity and active orders together
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isMergingTables}
                  onClick={() => setMergePrompt(null)}
                  aria-label="Cancel combine tables"
                  className="p-1.5 rounded-xl text-lime-100/80 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Combining</span>
                    <span className="font-bold text-slate-900">
                      {getTableLabel(mergeSourceTable.number, true)} ({mergeSourceTable.seats} seats) →{' '}
                      {getTableLabel(mergeTargetTable.number, true)} ({mergeTargetTable.seats} seats)
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Combined Seating</span>
                    <span className="font-bold text-primary tabular-nums">
                      {mergeSourceTable.seats + mergeTargetTable.seats} seats
                    </span>
                  </div>
                  {(mergePreviewEntries.sourceEntries.length > 0 ||
                    mergePreviewEntries.targetEntries.length > 0) && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                      <span className="text-slate-500">Active Orders to Merge</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {mergePreviewEntries.sourceEntries.length +
                          mergePreviewEntries.targetEntries.length}{' '}
                        order(s)
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="combined-table-name"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5"
                  >
                    Combined Table Label
                  </label>
                  <input
                    id="combined-table-name"
                    type="text"
                    maxLength={40}
                    value={mergeCustomName}
                    onChange={(e) => setMergeCustomName(e.target.value)}
                    placeholder={`Table ${mergeTargetTable.number} + T${mergeSourceTable.number}`}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-primary"
                  />
                </div>

                {mergeError && (
                  <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {mergeError}
                  </p>
                )}
              </div>

              <div className="p-6 pt-0 flex gap-3">
                <button
                  type="button"
                  disabled={isMergingTables}
                  onClick={() => setMergePrompt(null)}
                  className="flex-1 py-3 px-4 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMergingTables}
                  onClick={handleConfirmMergeTables}
                  className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#2e520d] to-[#0f5132] hover:from-[#24420a] hover:to-[#0b3f27] text-white font-bold text-sm transition-all shadow-md shadow-emerald-950/15 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Combine className="w-4 h-4 shrink-0" />
                  <span>{isMergingTables ? 'Combining...' : 'Combine Tables'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Pre-Confirmation Verification Alert */}
      {pendingConfirmOrder &&
        createPortal(
          (() => {
            const {
              grossAmount,
              categoriesInOrder,
              discountableBase,
              scopeSummary,
            } = computeOrderDiscountSelection(pendingConfirmOrder);
            const parsedVerifyPercent = Math.max(
              0,
              Math.min(100, parseFloat(verifyDiscountPercent) || 0)
            );
            const effectiveVerifyDiscount =
              Math.round(discountableBase * (parsedVerifyPercent / 100) * 100) / 100;
            const confirmedTotalAmount =
              Math.round(Math.max(0, grossAmount - effectiveVerifyDiscount) * 100) / 100;

            const rawPayment = verifyPaymentAmount.trim();
            const parsedPayment = parseFloat(rawPayment);
            const hasPaymentInput =
              rawPayment !== '' && !Number.isNaN(parsedPayment) && parsedPayment >= 0;
            const roundedPaymentAmount = hasPaymentInput
              ? Math.round(parsedPayment * 100) / 100
              : 0;
            const paymentShortfall = hasPaymentInput
              ? Math.max(0, Math.round((confirmedTotalAmount - roundedPaymentAmount) * 100) / 100)
              : 0;
            const changeToCustomer = hasPaymentInput
              ? Math.max(0, Math.round((roundedPaymentAmount - confirmedTotalAmount) * 100) / 100)
              : 0;

            const handleScopeChange = (nextScope: string) => {
              setVerifyDiscountScope(nextScope);
              if (nextScope === 'all') {
                const fullQtys: Record<number, number> = {};
                pendingConfirmOrder.items.forEach((item, idx) => {
                  fullQtys[idx] = Math.max(0, Number(item.quantity) || 0);
                });
                setVerifyDiscountItemQtys(fullQtys);
              } else if (nextScope.startsWith('category:')) {
                const targetCat = nextScope.slice('category:'.length);
                const catQtys: Record<number, number> = {};
                pendingConfirmOrder.items.forEach((item, idx) => {
                  const cat = (item.category || 'Uncategorized').trim() || 'Uncategorized';
                  catQtys[idx] = cat === targetCat ? Math.max(0, Number(item.quantity) || 0) : 0;
                });
                setVerifyDiscountItemQtys(catQtys);
              }
            };

            return (
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="verify-payment-title"
                onClick={() => {
                  if (!confirmingPaymentId) setPendingConfirmOrder(null);
                }}
                className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9998] flex items-center justify-center p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white w-full max-w-md max-h-[90vh] flex flex-col rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-up"
                >
                  <div className="p-6 bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <h3 id="verify-payment-title" className="text-lg font-bold text-white leading-tight">
                          Verify Payment Details
                        </h3>
                        <p className="text-xs text-amber-50/90">Double-check table and customer before confirming</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!!confirmingPaymentId}
                      onClick={() => setPendingConfirmOrder(null)}
                      aria-label="Cancel payment verification"
                      className="p-1.5 rounded-xl text-amber-100 hover:text-white hover:bg-white/15 transition-colors disabled:opacity-40"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Are you sure you want to confirm final payment for this order? Please verify that this is the right table and customer.
                    </p>
                    <div className="bg-amber-50/70 rounded-2xl border border-amber-200/90 p-4 space-y-3 text-sm">
                      <div className="flex justify-between items-center gap-3">
                        <span className="text-slate-600">Table / Order Type</span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 font-extrabold text-sm">
                          {getOrderChannelLabel(pendingConfirmOrder)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center gap-3">
                        <span className="text-slate-600">Customer Name</span>
                        <span className="font-bold text-slate-900 text-right">
                          {pendingConfirmOrder.customerName ||
                            (pendingConfirmOrder.tableNumber !== undefined
                              ? `Table ${pendingConfirmOrder.tableNumber} Guest`
                              : 'Walk-in Guest')}
                        </span>
                      </div>
                      <div className="flex justify-between items-center gap-3">
                        <span className="text-slate-600">Order ID</span>
                        <span className="font-mono font-semibold text-slate-700 text-xs">
                          #{pendingConfirmOrder.id.slice(0, 8).toUpperCase()}
                        </span>
                      </div>
                      <div className="flex justify-between items-start gap-3">
                        <span className="text-slate-600 shrink-0">Items</span>
                        <span className="text-xs text-slate-700 font-medium text-right line-clamp-2">
                          {formatItemsSummary(pendingConfirmOrder.items)}
                        </span>
                      </div>

                      <div className="pt-2.5 border-t border-amber-200/80 space-y-2.5">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label
                              htmlFor="verify-discount-scope"
                              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                            >
                              Order to be Discounted
                            </label>
                            <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                              Base: {formatCurrency(discountableBase)}
                            </span>
                          </div>
                          <select
                            id="verify-discount-scope"
                            value={verifyDiscountScope}
                            disabled={!!confirmingPaymentId}
                            onChange={(e) => handleScopeChange(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 disabled:opacity-50"
                          >
                            <option value="all">
                              All Orders (Entire Order — {formatCurrency(grossAmount)})
                            </option>
                            {categoriesInOrder.map((cat) => (
                              <option key={cat.category} value={`category:${cat.category}`}>
                                {cat.category} Only ({cat.itemCount}{' '}
                                {cat.itemCount === 1 ? 'item' : 'items'} — {formatCurrency(cat.subtotal)})
                              </option>
                            ))}
                            <option value="custom">Select Specific Ordered Item(s)</option>
                          </select>

                          {verifyDiscountScope.startsWith('category:') && (
                            <p className="mt-1.5 text-[11px] text-emerald-800 bg-emerald-50/80 border border-emerald-200/80 rounded-lg px-2.5 py-1.5">
                              Applies to:{' '}
                              <span className="font-semibold">
                                {pendingConfirmOrder.items
                                  .filter(
                                    (item) =>
                                      ((item.category || 'Uncategorized').trim() || 'Uncategorized') ===
                                      verifyDiscountScope.slice('category:'.length)
                                  )
                                  .map((item) =>
                                    item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name
                                  )
                                  .join(', ')}
                              </span>
                            </p>
                          )}

                          {verifyDiscountScope === 'custom' && pendingConfirmOrder.items.length > 0 && (
                            <div className="mt-2 bg-white border border-amber-200/90 rounded-xl p-2.5 space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                              <div className="flex items-center justify-between pb-1 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                <span>Select items to discount</span>
                                <button
                                  type="button"
                                  onClick={() => handleScopeChange('all')}
                                  className="text-emerald-700 hover:underline normal-case font-semibold"
                                >
                                  Select All
                                </button>
                              </div>
                              {pendingConfirmOrder.items.map((item, idx) => {
                                const maxQty = Math.max(1, Number(item.quantity) || 1);
                                const selectedQty = Math.max(
                                  0,
                                  Math.min(maxQty, verifyDiscountItemQtys[idx] ?? 0)
                                );
                                const isChecked = selectedQty > 0;
                                const lineDiscountable = (Number(item.price) || 0) * selectedQty;
                                return (
                                  <div
                                    key={`${item.id}-${idx}`}
                                    className="flex items-center justify-between gap-2 text-xs py-1"
                                  >
                                    <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        disabled={!!confirmingPaymentId}
                                        onChange={(e) => {
                                          const checked = e.target.checked;
                                          setVerifyDiscountItemQtys((prev) => ({
                                            ...prev,
                                            [idx]: checked ? maxQty : 0,
                                          }));
                                        }}
                                        className="rounded border-amber-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                                      />
                                      <span className="truncate">
                                        <span className="font-semibold text-slate-800">{item.name}</span>
                                        <span className="text-[10px] text-slate-400 ml-1">
                                          ({item.category || 'Item'})
                                        </span>
                                      </span>
                                    </label>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {maxQty > 1 && isChecked && (
                                        <div className="flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                                          <button
                                            type="button"
                                            disabled={!!confirmingPaymentId || selectedQty <= 1}
                                            onClick={() =>
                                              setVerifyDiscountItemQtys((prev) => ({
                                                ...prev,
                                                [idx]: Math.max(1, selectedQty - 1),
                                              }))
                                            }
                                            className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-40"
                                          >
                                            -
                                          </button>
                                          <span className="px-1.5 text-[11px] font-bold text-slate-800 tabular-nums">
                                            {selectedQty}/{maxQty}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={!!confirmingPaymentId || selectedQty >= maxQty}
                                            onClick={() =>
                                              setVerifyDiscountItemQtys((prev) => ({
                                                ...prev,
                                                [idx]: Math.min(maxQty, selectedQty + 1),
                                              }))
                                            }
                                            className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-40"
                                          >
                                            +
                                          </button>
                                        </div>
                                      )}
                                      <span className="font-mono font-semibold text-slate-700 tabular-nums w-16 text-right">
                                        {formatCurrency(lineDiscountable)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label
                              htmlFor="verify-discount-percent"
                              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                            >
                              Discount (%)
                            </label>
                            {effectiveVerifyDiscount > 0 && (
                              <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                                {parsedVerifyPercent}% of {formatCurrency(discountableBase)} = -
                                {formatCurrency(effectiveVerifyDiscount)}
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              id="verify-discount-percent"
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={verifyDiscountPercent}
                              disabled={!!confirmingPaymentId}
                              onChange={(e) => setVerifyDiscountPercent(e.target.value)}
                              placeholder="0"
                              className="w-full bg-white border border-amber-200 rounded-xl pl-3 pr-9 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 disabled:opacity-50"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                              %
                            </span>
                          </div>
                        </div>
                        {effectiveVerifyDiscount > 0 && (
                          <div>
                            <label
                              htmlFor="verify-discount-details"
                              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                            >
                              Discount Details (Optional)
                            </label>
                            <input
                              id="verify-discount-details"
                              type="text"
                              value={verifyDiscountDetails}
                              disabled={!!confirmingPaymentId}
                              onChange={(e) => setVerifyDiscountDetails(e.target.value)}
                              placeholder="e.g. Senior Citizen, PWD, Promo"
                              className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 disabled:opacity-50"
                            />
                          </div>
                        )}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label
                              htmlFor="verify-payment-amount"
                              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                            >
                              Payment Amount (₱)
                            </label>
                            <button
                              type="button"
                              disabled={!!confirmingPaymentId}
                              onClick={() => setVerifyPaymentAmount(confirmedTotalAmount.toFixed(2))}
                              className="text-[11px] font-bold text-emerald-700 hover:underline disabled:opacity-50"
                            >
                              Use Exact ({formatCurrency(confirmedTotalAmount)})
                            </button>
                          </div>
                          <input
                            id="verify-payment-amount"
                            type="number"
                            min="0"
                            step="0.01"
                            value={verifyPaymentAmount}
                            disabled={!!confirmingPaymentId}
                            onChange={(e) => setVerifyPaymentAmount(e.target.value)}
                            placeholder={confirmedTotalAmount.toFixed(2)}
                            className={`w-full bg-white border rounded-xl px-3 py-2 text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 disabled:opacity-50 ${
                              paymentShortfall > 0
                                ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15 bg-rose-50/40'
                                : 'border-amber-200 focus:border-emerald-600 focus:ring-emerald-500/15'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-amber-200/80 space-y-1.5">
                        {effectiveVerifyDiscount > 0 && (
                          <>
                            <div className="flex justify-between items-center text-xs text-slate-600">
                              <span>Original Amount</span>
                              <span className="font-mono font-semibold tabular-nums">
                                {formatCurrency(grossAmount)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-xs font-semibold text-emerald-700">
                              <span>
                                Discount (
                                {verifyDiscountDetails.trim()
                                  ? verifyDiscountScope === 'all'
                                    ? verifyDiscountDetails.trim()
                                    : `${verifyDiscountDetails.trim()} · ${scopeSummary}`
                                  : verifyDiscountScope === 'all'
                                    ? `${parsedVerifyPercent}% · All Orders`
                                    : `${parsedVerifyPercent}% · ${scopeSummary}`}
                                )
                              </span>
                              <span className="font-mono tabular-nums">
                                -{formatCurrency(effectiveVerifyDiscount)}
                              </span>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-slate-800">Amount to Confirm</span>
                          <span className="text-xl font-black text-emerald-700 tabular-nums">
                            {formatCurrency(confirmedTotalAmount)}
                          </span>
                        </div>
                        {hasPaymentInput && (
                          <>
                            <div className="flex justify-between items-center text-xs text-slate-600 pt-1">
                              <span>Payment Received</span>
                              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                {formatCurrency(roundedPaymentAmount)}
                              </span>
                            </div>
                            <div className="pt-1.5 border-t border-amber-200/70 flex justify-between items-center">
                              {paymentShortfall > 0 ? (
                                <>
                                  <span className="text-xs font-bold uppercase text-rose-600">
                                    Insufficient Amount
                                  </span>
                                  <span className="text-sm font-black text-rose-600 tabular-nums">
                                    Short by {formatCurrency(paymentShortfall)}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="font-bold text-emerald-800">Change to Customer</span>
                                  <span className="text-lg font-black text-emerald-700 tabular-nums">
                                    {formatCurrency(changeToCustomer)}
                                  </span>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex gap-3 shrink-0">
                    <button
                      type="button"
                      disabled={!!confirmingPaymentId}
                      onClick={() => setPendingConfirmOrder(null)}
                      className="flex-1 py-3 px-4 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!!confirmingPaymentId || paymentShortfall > 0}
                      onClick={() => handleConfirmCashPayment(pendingConfirmOrder)}
                      className="flex-1 py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-colors shadow-md shadow-emerald-950/15 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{confirmingPaymentId ? 'Confirming...' : 'Yes, Confirm Payment'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}

      {/* Cash Payment Confirmation Alert */}
      {confirmedOrderAlert &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="payment-confirmed-title"
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9998] flex items-center justify-center p-4"
          >
            <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-up">
              <div className="p-6 bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6 text-lime-300" />
                  </div>
                  <div>
                    <h3 id="payment-confirmed-title" className="text-lg font-bold text-white leading-tight">
                      Payment Confirmed
                    </h3>
                    <p className="text-xs text-lime-100/85">Payment has been made successfully</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmedOrderAlert(null)}
                  aria-label="Close payment confirmation alert"
                  className="p-1.5 rounded-xl text-lime-100/80 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-sm text-slate-600 leading-relaxed">
                  {confirmedOrderAlert.paymentMethod === 'cash' ? 'Cash payment' : 'Payment'} for order{' '}
                  <span className="font-mono font-bold text-slate-900">
                    #{confirmedOrderAlert.id.slice(0, 8).toUpperCase()}
                  </span>{' '}
                  has been confirmed and recorded. You can now print a receipt for the customer.
                </p>

                <div className="bg-slate-50 rounded-2xl border border-slate-200/80 p-4 space-y-2.5 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Customer</span>
                    <span className="font-bold text-slate-900">
                      {confirmedOrderAlert.customerName ||
                        (confirmedOrderAlert.tableNumber !== undefined
                          ? `Table ${confirmedOrderAlert.tableNumber}`
                          : 'Walk-in Guest')}
                    </span>
                  </div>
                  {confirmedOrderAlert.tableNumber !== undefined && (
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500">Table</span>
                      <span className="font-bold text-slate-900">Table {confirmedOrderAlert.tableNumber}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Payment Method</span>
                    <span className="font-bold uppercase text-emerald-700">
                      {confirmedOrderAlert.paymentMethod.replace('_', ' ')}
                    </span>
                  </div>

                  {confirmedOrderAlert.items.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-200">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                        Ordered Items ({confirmedOrderAlert.items.reduce((sum, i) => sum + i.quantity, 0)})
                      </span>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {confirmedOrderAlert.items.map((item, idx) => (
                          <div key={`${item.id}-${idx}`} className="flex justify-between items-center text-xs gap-2">
                            <span className="font-medium text-slate-700 truncate">
                              {item.quantity}× {item.name}
                            </span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                              {formatCurrency(item.price * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(confirmedOrderAlert.discountAmount || 0) > 0 && (
                    <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-emerald-700 font-semibold">
                      <span>
                        Discount
                        {confirmedOrderAlert.discountDetails ? ` (${confirmedOrderAlert.discountDetails})` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(confirmedOrderAlert.discountAmount || 0)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                    <span className="font-bold text-slate-700">Amount Paid</span>
                    <span className="text-xl font-black text-primary tabular-nums">
                      {formatCurrency(confirmedOrderAlert.total)}
                    </span>
                  </div>
                  {confirmedOrderAlert.amountTendered !== undefined && (
                    <>
                      <div className="flex justify-between items-center text-xs text-slate-600">
                        <span>Money Received</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(confirmedOrderAlert.amountTendered)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-bold text-emerald-700">
                        <span>Change Given</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrency(
                            confirmedOrderAlert.changeAmount ??
                              Math.max(0, confirmedOrderAlert.amountTendered - confirmedOrderAlert.total)
                          )}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="p-6 pt-0 flex gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmedOrderAlert(null)}
                  className="flex-1 py-3 px-4 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-bold text-sm transition-colors"
                >
                  Done
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptOrder(confirmedOrderAlert);
                    setConfirmedOrderAlert(null);
                  }}
                  className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#2e520d] to-[#0f5132] hover:from-[#24420a] hover:to-[#0b3f27] text-white font-bold text-sm transition-all shadow-md shadow-emerald-950/15 flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>Print Receipt</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Confirmed Order Information Modal & Print Preview */}
      {modalOrder &&
        (() => {
          const isMovingToPrep = updatingOrderId === modalOrder.id;
          const resolvedModalItems =
            modalOrder.items && modalOrder.items.length > 0
              ? modalOrder.items
              : modalOrder.tableNumber !== undefined
                ? tablesByNumber.get(modalOrder.tableNumber)?.activeOrder || []
                : [];
          const totalItemQty = resolvedModalItems.reduce((sum, item) => sum + item.quantity, 0);
          const itemsSubtotal = resolvedModalItems.reduce(
            (sum, item) => sum + item.price * item.quantity,
            0
          );
          const orderChannelLabel = getOrderChannelLabel(modalOrder);
          const resolvedCustomerName =
            modalOrder.customerName ||
            (modalOrder.tableNumber !== undefined ? `Table ${modalOrder.tableNumber} Guest` : 'Walk-in Guest');
          const formattedOrderTime = formatDateTime(getOrderTsFallback(modalOrder.timestamp));
          const pendingCustomerOrders = liveOrdersByColumn.newOrders.some((o) => o.id === modalOrder.id)
            ? liveOrdersByColumn.newOrders
            : [modalOrder, ...liveOrdersByColumn.newOrders];

          const printableSlipSheet = (
            <div className="max-w-md mx-auto bg-white p-7 border border-slate-200 rounded-2xl shadow-sm text-slate-900 font-sans print:max-w-none print:border-none print:shadow-none print:p-0">
              <div className="text-center mb-5">
                <img
                  src="https://s13.gifyu.com/images/bqN3M.png"
                  alt="MPSU Espresso Logo"
                  className="w-12 h-12 mx-auto mb-2.5 object-contain"
                  referrerPolicy="no-referrer"
                />
                <h1 className="text-xl font-bold text-slate-900">MPSU Espresso</h1>
                <p className="text-xs text-slate-500 mt-0.5">Table Kitchen Order List</p>
              </div>

              <div className="space-y-1.5 text-sm border-y-2 border-dashed border-slate-200 py-4 mb-4">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Table / Type</span>
                  <span className="font-bold text-slate-900">{orderChannelLabel}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Customer</span>
                  <span className="font-bold text-slate-900 text-right">{resolvedCustomerName}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Order ID</span>
                  <span className="font-mono font-bold text-slate-800">
                    #{modalOrder.id.slice(0, 8).toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Time</span>
                  <span className="text-xs font-medium text-slate-700 tabular-nums text-right">
                    {formattedOrderTime}
                  </span>
                </div>
              </div>

              <table className="w-full text-left text-sm mb-4">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-2">Qty</th>
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resolvedModalItems.length > 0 ? (
                    resolvedModalItems.map((item, idx) => (
                      <tr key={`slip-${item.id}-${idx}`}>
                        <td className="py-2.5 pr-2 font-bold text-slate-800 tabular-nums align-top whitespace-nowrap">
                          {item.quantity}×
                        </td>
                        <td className="py-2.5 font-semibold text-slate-800 pr-2">
                          <div>{item.name}</div>
                          <div className="text-[11px] font-normal text-slate-500 tabular-nums">
                            {formatCurrency(item.price)} each
                          </div>
                        </td>
                        <td className="py-2.5 text-right font-semibold text-slate-900 tabular-nums align-top whitespace-nowrap">
                          {formatCurrency(item.price * item.quantity)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-xs text-slate-400">
                        No ordered items attached
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {modalOrder.notes && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 mb-4 text-xs print:bg-white print:border-slate-300">
                  <p className="font-bold text-amber-900 print:text-slate-900 mb-0.5">Special Instructions</p>
                  <p className="text-amber-950 print:text-slate-800 break-words">{modalOrder.notes}</p>
                </div>
              )}

              <div className="border-t-2 border-dashed border-slate-200 pt-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Total Items</span>
                  <span className="font-bold text-slate-800 tabular-nums">{totalItemQty}</span>
                </div>
                {(modalOrder.additionalAmount || 0) > 0 && (
                  <div className="flex justify-between text-xs text-amber-700 print:text-slate-700">
                    <span>Additional Amount</span>
                    <span className="font-semibold tabular-nums">
                      +{formatCurrency(modalOrder.additionalAmount || 0)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
                  <span>Order Total</span>
                  <span className="tabular-nums text-primary print:text-slate-900">
                    {formatCurrency(modalOrder.total)}
                  </span>
                </div>
              </div>
            </div>
          );

          return (
            <>
              {createPortal(
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="confirm-table-order-title"
                  onClick={closeOrderInfoModal}
                  className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9998] flex items-center justify-center p-4"
                >
                  {!isOrderSlipPreviewOpen ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="bg-white w-full max-w-xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-scale-up"
                    >
                      <div className="p-6 bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-5 h-5 text-lime-300" />
                          </div>
                          <div>
                            <h3 id="confirm-table-order-title" className="text-lg font-bold text-white leading-tight">
                              Order Information · {orderChannelLabel}
                            </h3>
                            <p className="text-xs text-lime-100/85 tabular-nums">
                              #{modalOrder.id.slice(0, 8).toUpperCase()} · {formattedOrderTime}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isMovingToPrep}
                          onClick={closeOrderInfoModal}
                          aria-label="Close order information modal"
                          className="p-1.5 rounded-xl text-lime-100/80 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-5">
                        <div className="bg-slate-50 rounded-2xl border border-slate-200/80 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                          <div>
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                              Table / Type
                            </span>
                            <span className="font-bold text-slate-900">{orderChannelLabel}</span>
                          </div>
                          <div>
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                              Customer
                            </span>
                            <span className="font-bold text-slate-900 break-words">{resolvedCustomerName}</span>
                          </div>
                          <div>
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                              Status
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-xs font-bold">
                              New · Waiting
                            </span>
                          </div>
                          <div className="sm:text-right">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                              Payment
                            </span>
                            <span className="font-bold uppercase text-slate-800 text-xs">
                              {modalOrder.paymentMethod.replace('_', ' ')}
                              {modalOrder.paymentStatus === 'paid' ? ' (Paid)' : ''}
                            </span>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                              List of Orders · {resolvedCustomerName} ({totalItemQty}{' '}
                              {totalItemQty === 1 ? 'item' : 'items'})
                            </h4>
                            <span className="text-xs font-semibold text-slate-500 tabular-nums">
                              {resolvedModalItems.length} {resolvedModalItems.length === 1 ? 'dish' : 'dishes'}
                            </span>
                          </div>
                          <div className="border border-slate-200 rounded-2xl overflow-hidden">
                            <table className="w-full text-left">
                              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                                <tr>
                                  <th className="py-2.5 px-4">Item</th>
                                  <th className="py-2.5 px-3 text-center">Qty</th>
                                  <th className="py-2.5 px-4 text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-sm">
                                {resolvedModalItems.length > 0 ? (
                                  resolvedModalItems.map((item, idx) => (
                                    <tr key={`${item.id}-${idx}`}>
                                      <td className="py-3 px-4">
                                        <div className="flex items-center gap-2.5">
                                          {item.image && (
                                            <img
                                              src={item.image}
                                              alt={item.name}
                                              referrerPolicy="no-referrer"
                                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                                            />
                                          )}
                                          <div className="min-w-0">
                                            <p className="font-semibold text-slate-800 leading-snug">{item.name}</p>
                                            <p className="text-[11px] text-slate-400 tabular-nums">
                                              {item.category ? `${item.category} · ` : ''}
                                              {formatCurrency(item.price)} each
                                            </p>
                                          </div>
                                        </div>
                                      </td>
                                      <td className="py-3 px-3 text-center font-bold text-slate-700 tabular-nums whitespace-nowrap">
                                        × {item.quantity}
                                      </td>
                                      <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                        {formatCurrency(item.price * item.quantity)}
                                      </td>
                                    </tr>
                                  ))
                                ) : (
                                  <tr>
                                    <td colSpan={3} className="py-6 px-4 text-center text-xs text-slate-400">
                                      No food or drink items are listed for this order.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {modalOrder.notes && (
                          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5">
                            <MessageSquare className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-amber-800">Special Instructions</span>
                              <p className="text-xs text-amber-950 mt-0.5 break-words">{modalOrder.notes}</p>
                            </div>
                          </div>
                        )}

                        <div className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
                          <div className="flex justify-between text-xs text-slate-500">
                            <span>Items Subtotal</span>
                            <span className="font-semibold text-slate-700 tabular-nums">
                              {formatCurrency(itemsSubtotal)}
                            </span>
                          </div>
                          {(modalOrder.additionalAmount || 0) > 0 && (
                            <div className="flex justify-between text-xs text-amber-700 font-medium">
                              <span>Additional Amount</span>
                              <span className="tabular-nums">+{formatCurrency(modalOrder.additionalAmount || 0)}</span>
                            </div>
                          )}
                          {(modalOrder.discountAmount || 0) > 0 && (
                            <div className="flex justify-between text-xs text-emerald-700 font-medium">
                              <span>Discount</span>
                              <span className="tabular-nums">-{formatCurrency(modalOrder.discountAmount || 0)}</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center pt-1.5 border-t border-slate-100">
                            <span className="font-bold text-slate-800">Order Total</span>
                            <span className="text-xl font-black text-primary tabular-nums">
                              {formatCurrency(modalOrder.total)}
                            </span>
                          </div>
                        </div>

                        {pendingCustomerOrders.length > 0 && (
                          <div className="pt-4 border-t border-slate-200">
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                                Pending Customer Orders Queue ({pendingCustomerOrders.length})
                              </h4>
                              <span className="text-[11px] text-slate-400">
                                Click an order to inspect before preparing
                              </span>
                            </div>
                            <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                              {pendingCustomerOrders.map((pendingOrd, idx) => {
                                const isCurrent = pendingOrd.id === modalOrder.id;
                                const pendingItems =
                                  pendingOrd.items && pendingOrd.items.length > 0
                                    ? pendingOrd.items
                                    : pendingOrd.tableNumber !== undefined
                                      ? tablesByNumber.get(pendingOrd.tableNumber)?.activeOrder || []
                                      : [];
                                const pendingCustomer =
                                  pendingOrd.customerName ||
                                  (pendingOrd.tableNumber !== undefined
                                    ? `Table ${pendingOrd.tableNumber} Guest`
                                    : 'Walk-in Guest');
                                return (
                                  <button
                                    key={`queue-${pendingOrd.id}`}
                                    type="button"
                                    disabled={isMovingToPrep}
                                    onClick={() => setConfirmOrderModalTarget(pendingOrd)}
                                    className={`w-full text-left rounded-xl border p-3 transition-all ${
                                      isCurrent
                                        ? 'bg-emerald-50/80 border-primary ring-1 ring-primary/30'
                                        : 'bg-slate-50/70 border-slate-200 hover:bg-white hover:border-slate-300'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="text-[11px] font-bold text-slate-500 tabular-nums shrink-0">
                                          #{idx + 1}
                                        </span>
                                        <span className="text-xs font-bold text-slate-900 truncate">
                                          {pendingCustomer}
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 whitespace-nowrap shrink-0">
                                          {getOrderChannelLabel(pendingOrd)}
                                        </span>
                                        {isCurrent && (
                                          <span className="px-2 py-0.5 rounded-full bg-primary text-white text-[10px] font-bold whitespace-nowrap shrink-0">
                                            Selected
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                                        {formatCurrency(pendingOrd.total)}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                                      {pendingItems.length > 0
                                        ? formatItemsSummary(pendingItems)
                                        : 'No items listed'}
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="p-6 pt-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsOrderSlipPreviewOpen(true)}
                          disabled={isMovingToPrep}
                          className="flex-1 py-3 px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Printer className="w-4 h-4 shrink-0" />
                          <span>Print Order List</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleProceedToPreparing(modalOrder)}
                          disabled={isMovingToPrep}
                          className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#2e520d] to-[#0f5132] hover:from-[#24420a] hover:to-[#0b3f27] text-white font-bold text-sm transition-all shadow-md shadow-emerald-950/15 flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap"
                        >
                          <ChefHat className="w-4 h-4 shrink-0" />
                          <span>{isMovingToPrep ? 'Proceeding...' : 'Proceed to Preparing'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-scale-up"
                    >
                      <div className="p-4 px-6 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setIsOrderSlipPreviewOpen(false)}
                            disabled={isMovingToPrep}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back</span>
                          </button>
                          <div className="min-w-0">
                            <h3 id="confirm-table-order-title" className="text-base font-bold text-slate-900 truncate">
                              Print Preview · {orderChannelLabel}
                            </h3>
                            <p className="text-xs text-slate-500 truncate">Review order slip before printing</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isMovingToPrep}
                          onClick={closeOrderInfoModal}
                          aria-label="Close print preview"
                          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors shrink-0"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto bg-slate-100/90 p-6">{printableSlipSheet}</div>

                      <div className="p-4 px-6 bg-white border-t border-slate-200 flex flex-col sm:flex-row gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => window.print()}
                          disabled={isMovingToPrep}
                          className="flex-1 py-3 px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-bold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <Printer className="w-4 h-4 shrink-0" />
                          <span>Print Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleProceedToPreparing(modalOrder)}
                          disabled={isMovingToPrep}
                          className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#2e520d] to-[#0f5132] hover:from-[#24420a] hover:to-[#0b3f27] text-white font-bold text-sm transition-all shadow-md shadow-emerald-950/15 flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap"
                        >
                          <ChefHat className="w-4 h-4 shrink-0" />
                          <span>{isMovingToPrep ? 'Proceeding...' : 'Proceed to Preparing'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>,
                document.body
              )}

              {createPortal(
                <div id="printable-order-slip-portal" className="hidden">
                  {printableSlipSheet}
                </div>,
                document.body
              )}
            </>
          );
        })()}

      <InvoiceModal isOpen={!!receiptOrder} onClose={() => setReceiptOrder(null)} order={receiptOrder} />

      {isCalibrateModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4 animate-fade-in"
            onClick={closeCalibrateModal}
          >
            <div
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] px-6 py-4 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                    <Gauge className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold tracking-tight truncate">
                      Calibrate Stock & Record Expense
                    </h2>
                    <p className="text-xs text-lime-100/85">
                      Deduct wasted grams, milliliters, or liters from stock and log as expense
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeCalibrateModal}
                  disabled={isSavingCalibration}
                  className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
                  aria-label="Close calibration modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmitCalibration} className="p-6 space-y-4">
                {calError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{calError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Ingredient / Stock Item
                  </label>
                  {knownCalIngredients.length > 0 ? (
                    <select
                      value={calIsCustomIngredient ? '__custom__' : calIngredientName}
                      onChange={(e) => handleSelectCalIngredient(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      {knownCalIngredients.map((item) => (
                        <option key={item.name} value={item.name}>
                          {item.name}
                          {item.remainingGrams !== null
                            ? ` (${formatGrams(item.remainingGrams, item.unit)} left)`
                            : ' (No expense stock yet)'}
                        </option>
                      ))}
                      <option value="__custom__">+ Enter Other Ingredient...</option>
                    </select>
                  ) : null}

                  {(calIsCustomIngredient || knownCalIngredients.length === 0) && (
                    <input
                      type="text"
                      value={calCustomIngredient}
                      onChange={(e) => {
                        setCalCustomIngredient(e.target.value);
                        setCalAmountTouched(false);
                      }}
                      placeholder="e.g., Espresso Beans, Fresh Milk, Matcha Powder"
                      className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                        knownCalIngredients.length > 0 ? 'mt-2' : ''
                      }`}
                      required
                    />
                  )}

                  {activeCalPool && (
                    <div className="mt-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600 font-medium">
                        Current Stock:{' '}
                        <strong className="text-slate-900">
                          {formatGrams(activeCalPool.totalRemainingGrams, activeCalPool.unit)}
                        </strong>
                      </span>
                      {calDeductedQty > 0 && (
                        <span className="text-amber-800 font-semibold">
                          After Deduction:{' '}
                          <strong>
                            {formatGrams(
                              Math.max(0, activeCalPool.totalRemainingGrams - calDeductedQty),
                              activeCalPool.unit
                            )}
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Wasted Quantity & Unit
                  </label>
                  <div className="grid grid-cols-3 gap-2 mb-2.5">
                    {[
                      { id: 'g' as const, label: 'Grams (g)' },
                      { id: 'l' as const, label: 'Liters (L)' },
                      { id: 'ml' as const, label: 'Milliliters (ml)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setCalUnit(opt.id);
                          setCalAmountTouched(false);
                        }}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                          calUnit === opt.id
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      value={calQuantity}
                      onChange={(e) => {
                        setCalQuantity(e.target.value);
                        setCalAmountTouched(false);
                      }}
                      placeholder={
                        calUnit === 'l'
                          ? 'Enter wasted liters (e.g. 0.5)'
                          : calUnit === 'ml'
                            ? 'Enter wasted milliliters (e.g. 250)'
                            : 'Enter wasted grams (e.g. 36)'
                      }
                      className="w-full px-3.5 py-2.5 pr-16 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      required
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      {calUnit === 'l' ? 'L' : calTargetUnit}
                    </span>
                  </div>
                  {calUnit === 'l' && calParsedRawQty > 0 && (
                    <p className="mt-1.5 text-xs text-sky-700 font-semibold">
                      Converts to {formatGrams(calDeductedQty, 'ml')} deducted from liquid stock (1 L = 1,000 ml).
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Expense Cost (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={calAmount}
                    onChange={(e) => {
                      setCalAmount(e.target.value);
                      setCalAmountTouched(true);
                    }}
                    placeholder={
                      activeCalUnitCost > 0
                        ? 'Auto-calculated from stock unit cost'
                        : 'Enter wasted stock cost in ₱ (e.g. 45.00)'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    required
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {activeCalUnitCost > 0
                      ? `Auto-estimated at ${formatCurrency(activeCalUnitCost)} per ${activeCalPool?.unit || calTargetUnit} from purchase history. You may adjust if needed.`
                      : 'Enter the peso cost of the wasted stock to record it in Expenses.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Calibration Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={calNotes}
                    onChange={(e) => setCalNotes(e.target.value)}
                    placeholder="e.g., Morning espresso grinder dial-in, milk steam test"
                    maxLength={240}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={closeCalibrateModal}
                    disabled={isSavingCalibration}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingCalibration}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2e520d] to-[#0f5132] hover:from-[#24420a] hover:to-[#0b3f27] text-white text-sm font-bold shadow-md shadow-emerald-950/15 transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    <Gauge className="w-4 h-4 shrink-0" />
                    <span>{isSavingCalibration ? 'Recording...' : 'Deduct Stock & Record Expense'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default Dashboard;
