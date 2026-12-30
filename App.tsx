import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Lock, BellRing, X, Database, Copy, Check, RefreshCw } from 'lucide-react';
import type { RealtimePostgresChangesPayload, User as SupabaseAuthUser } from '@supabase/supabase-js';
import LoadingScreen from './components/LoadingScreen';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import POS from './pages/POS';
import Tables from './pages/Tables';
import Inventory, { InventoryLaunchIntent } from './pages/Inventory';
import Expenses from './pages/Expenses';
import SalesAnalytics from './pages/SalesAnalytics';
import Settings from './pages/Settings';
import ProfileManagement from './pages/ProfileManagement';
import Login from './pages/Login';
import CustomerOrder from './pages/CustomerOrder';
import Transactions from './pages/Transactions';
import TotalRevenueSummary from './pages/TotalRevenueSummary';
import TodaysSales from './pages/TodaysSales';
import WeeklySales from './pages/WeeklySales';
import MonthlySales from './pages/MonthlySales';
import ErrorBoundary from './components/ErrorBoundary';
import {
  View,
  Product,
  Order,
  ThemeConfig,
  User,
  Table,
  CartItem,
  AuditLog,
  Expense,
  InventoryBeginningBalance,
  SalesLoss,
} from './types';
import { INITIAL_PRODUCTS, INITIAL_TABLES } from './constants';
import {
  supabase,
  supabaseAuthHelper,
  formatSupabaseError,
  isSupabasePermissionError,
  isMissingColumnError,
  mapUserFromDb,
  mapUserToDb,
  mapProductFromDb,
  mapProductToDb,
  mapTableFromDb,
  mapTableToDb,
  mapOrderFromDb,
  mapOrderToDb,
  mapAuditLogFromDb,
  mapExpenseFromDb,
  mapExpenseToDb,
  mapBalanceFromDb,
  mapSalesLossFromDb,
} from './supabase';
import { formatCurrency } from './utils/formatters';
import { buildOrderItemQtyMap, isActiveTableOrder, toDateKey } from './utils/salesHelpers';
import {
  IngredientDeltaInput,
  AUTO_OUT_REASON_PREFIX,
  AUTO_LOW_REASON_PREFIX,
  buildIngredientExpenseDeductionPlan,
  calculateOrderIngredientsForProduct,
  calculateProducibleStockFromExpenses,
  formatGrams,
  getIngredientExpenseSummary,
  getProductIngredientStatus,
  normalizeIngredientKey,
} from './utils/ingredientHelpers';
import {
  ChimeId,
  getSavedChimeId,
  saveChimeId,
  unlockOrderNotificationAudio,
  playNewOrderChime,
} from './utils/notificationSound';
import {
  DatabaseBackupPayload,
  exportDatabaseBackupExcel,
} from './utils/databaseBackup';

const ADMIN_EMAIL = 'igorotcoders@gmail.com';
const STAFF_ALLOWED_VIEWS = new Set<View>([View.DASHBOARD, View.POS]);

const SUPABASE_GRANT_SQL = `GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO authenticated;
GRANT SELECT ON public.products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, UPDATE ON public.tables TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tables TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.orders TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_balances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_losses TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stocks(jsonb) TO authenticated;

DROP POLICY IF EXISTS "orders_delete_admin" ON public.orders;
CREATE POLICY "orders_delete_admin" ON public.orders FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "audit_logs_delete_admin" ON public.audit_logs;
CREATE POLICY "audit_logs_delete_admin" ON public.audit_logs FOR DELETE USING (public.is_admin());`;

const isViewAllowedForUser = (view: View, user: User | null): boolean => {
  if (!user) return false;
  return user.role === 'admin' || STAFF_ALLOWED_VIEWS.has(view);
};

const darkenHex = (hex: string, amount = 20): string => {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, (num >> 16) - amount);
  const g = Math.max(0, ((num >> 8) & 0x00ff) - amount);
  const b = Math.max(0, (num & 0x0000ff) - amount);
  return `#${(0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1)}`;
};

const areProductsEqual = (a: Product, b: Product): boolean => {
  if (
    a.name !== b.name ||
    a.price !== b.price ||
    a.category !== b.category ||
    a.image !== b.image ||
    a.stock !== b.stock ||
    (a.description || '') !== (b.description || '') ||
    (a.isAvailable !== false) !== (b.isAvailable !== false) ||
    (a.unavailableReason || '') !== (b.unavailableReason || '')
  ) {
    return false;
  }
  const aIng = a.ingredients || [];
  const bIng = b.ingredients || [];
  if (aIng.length !== bIng.length) return false;
  return aIng.every(
    (item, idx) =>
      item.name === bIng[idx].name &&
      item.grams === bIng[idx].grams &&
      (item.unit || 'g') === (bIng[idx].unit || 'g') &&
      (item.costPerGram || 0) === (bIng[idx].costPerGram || 0)
  );
};

const areTablesEqual = (a: Table, b: Table): boolean => {
  if (
    a.number !== b.number ||
    (a.name || '') !== (b.name || '') ||
    a.seats !== b.seats ||
    a.occupiedSeats !== b.occupiedSeats ||
    a.status !== b.status
  ) {
    return false;
  }
  const aOrder = a.activeOrder || [];
  const bOrder = b.activeOrder || [];
  if (aOrder.length !== bOrder.length) return false;
  return aOrder.every(
    (item, idx) =>
      item.id === bOrder[idx].id &&
      item.quantity === bOrder[idx].quantity &&
      item.price === bOrder[idx].price
  );
};

const computeDefaultOccupiedSeats = (table: Table): number =>
  table.occupiedSeats > 0
    ? table.occupiedSeats
    : Math.min(table.seats || 4, Math.max(1, Math.ceil((table.seats || 4) / 2)));

const upsertListItem = <T extends { id: string }>(list: T[], item: T, prepend = false): T[] => {
  const idx = list.findIndex((existing) => existing.id === item.id);
  if (idx === -1) {
    return prepend ? [item, ...list] : [...list, item];
  }
  const copy = [...list];
  copy[idx] = item;
  return copy;
};

const App: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<View>(View.DASHBOARD);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [activeTable, setActiveTable] = useState<Table | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [theme, setTheme] = useState<ThemeConfig>({
    primary: '#4d7c0f',
    accent: '#bef264',
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isOrderSoundMuted, setIsOrderSoundMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mpsu_order_sound_muted') === 'true';
    } catch {
      return false;
    }
  });
  const [selectedOrderChime, setSelectedOrderChime] = useState<ChimeId>(() => getSavedChimeId());
  const [newOrderAlert, setNewOrderAlert] = useState<Order | null>(null);
  const [selectedDailySalesDate, setSelectedDailySalesDate] = useState<string | null>(null);
  const [inventoryLaunchIntent, setInventoryLaunchIntent] = useState<InventoryLaunchIntent | null>(null);
  const [expensePrefillIngredient, setExpensePrefillIngredient] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [inventoryBalances, setInventoryBalances] = useState<InventoryBeginningBalance[]>([]);
  const [salesLosses, setSalesLosses] = useState<SalesLoss[]>([]);
  const [dbSyncEpoch, setDbSyncEpoch] = useState(0);
  const [permissionSetupError, setPermissionSetupError] = useState<string | null>(null);
  const [copiedGrantSql, setCopiedGrantSql] = useState(false);

  const isOrderSoundMutedRef = useRef(isOrderSoundMuted);
  const selectedOrderChimeRef = useRef<ChimeId>(selectedOrderChime);
  const currentUserRef = useRef<User | null>(currentUser);
  const isInitialOrdersSnapshotRef = useRef(true);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const alertedOrderIdsRef = useRef<Set<string>>(new Set());
  const lastOrderStatusRef = useRef<Map<string, string>>(new Map());
  const hasSeededProductsRef = useRef(false);
  const hasSeededTablesRef = useRef(false);
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;
  const expensesRef = useRef<Expense[]>(expenses);
  expensesRef.current = expenses;
  const supportsProductIngredientsColRef = useRef(true);
  const supportsProductAvailabilityColsRef = useRef(true);
  const supportsExpenseIngredientColsRef = useRef(true);
  const isSyncingIngredientAvailRef = useRef(false);

  const urlParams = new URLSearchParams(window.location.search);
  const customerTableParam = urlParams.get('table');
  const isCustomerMode = urlParams.get('customer') === 'true' || customerTableParam !== null;
  const tableNumber = customerTableParam ? parseInt(customerTableParam, 10) : 1;

  const findOrder = useCallback(
    async (orderId: string): Promise<Order | undefined> => {
      const local = orders.find((o) => o.id === orderId);
      if (local) return local;
      const { data, error } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
      if (error || !data) return undefined;
      return mapOrderFromDb(data);
    },
    [orders]
  );

  const findTableById = useCallback(
    async (tableId: string): Promise<Table | undefined> => {
      const local = tables.find((t) => t.id === tableId);
      if (local) return local;
      const { data, error } = await supabase.from('tables').select('*').eq('id', tableId).maybeSingle();
      if (error || !data) return undefined;
      return mapTableFromDb(data);
    },
    [tables]
  );

  const findTableByNumber = useCallback(
    async (tableNum: number): Promise<Table | undefined> => {
      const local = tables.find((t) => t.number === tableNum);
      if (local) return local;
      const { data, error } = await supabase
        .from('tables')
        .select('*')
        .eq('number', tableNum)
        .limit(1)
        .maybeSingle();
      if (error || !data) return undefined;
      return mapTableFromDb(data);
    },
    [tables]
  );

  const logAction = useCallback(
    async (action: string, details: string, category: AuditLog['category']) => {
      const activeUser = currentUserRef.current;
      if (!activeUser?.uid) return;

      const logId = `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      const timestamp = Date.now();
      const userInfo = {
        uid: activeUser.uid,
        username: activeUser.username,
        role: activeUser.role,
      };

      const { error } = await supabase.from('audit_logs').insert({
        id: logId,
        timestamp,
        action,
        details,
        user_info: userInfo,
        category,
      });

      if (error) {
        console.error(formatSupabaseError(error, 'Failed to create audit log'));
        return;
      }

      if (activeUser.role === 'admin') {
        const newLog: AuditLog = { id: logId, timestamp, action, details, user: userInfo, category };
        setAuditLogs((prev) => upsertListItem(prev, newLog, true).slice(0, 200));
      }
    },
    []
  );

  const syncTableOccupancy = async (
    tableNum: number,
    nextOrderItems?: CartItem[],
    forceEmpty = false,
    orderType?: Order['type']
  ) => {
    try {
      const targetTable = await findTableByNumber(tableNum);
      if (!targetTable) return;

      if (forceEmpty) {
        const updates = { status: 'Empty' as const, occupiedSeats: 0, activeOrder: [] as CartItem[] };
        const { error } = await supabase
          .from('tables')
          .update(mapTableToDb(updates))
          .eq('id', targetTable.id);
        if (error) {
          console.error(formatSupabaseError(error, 'Failed to reset table occupancy'));
          return;
        }
        setTables((prev) =>
          prev.map((t) => (t.id === targetTable.id ? { ...t, ...updates } : t))
        );
        return;
      }

      const seatsCount = targetTable.seats || 4;
      const occupied =
        targetTable.occupiedSeats > 0
          ? Math.min(seatsCount, targetTable.occupiedSeats)
          : Math.min(seatsCount, Math.max(1, Math.ceil(seatsCount / 2)));
      const nextStatus: Table['status'] = orderType === 'reservation' ? 'Reserved' : 'Occupied';
      const updates = {
        status: nextStatus,
        occupiedSeats: occupied,
        activeOrder: nextOrderItems || [],
      };

      const { error } = await supabase
        .from('tables')
        .update(mapTableToDb(updates))
        .eq('id', targetTable.id);
      if (error) {
        console.error(formatSupabaseError(error, 'Failed to sync table occupancy'));
        return;
      }
      setTables((prev) =>
        prev.map((t) => (t.id === targetTable.id ? { ...t, ...updates } : t))
      );
    } catch (error) {
      console.error('Failed to sync table occupancy:', error);
    }
  };

  const upsertProductsSafe = useCallback(async (items: Product[]) => {
    if (items.length === 0) return;
    const { error } = await supabase
      .from('products')
      .upsert(
        items.map((p) =>
          mapProductToDb(
            p,
            supportsProductIngredientsColRef.current,
            supportsProductAvailabilityColsRef.current
          )
        )
      );
    if (error && isMissingColumnError(error)) {
      const errMsg = `${(error as { message?: string; details?: string }).message || ''} ${(error as { details?: string }).details || ''}`.toLowerCase();
      if (errMsg.includes('is_available') || errMsg.includes('unavailable_reason')) {
        supportsProductAvailabilityColsRef.current = false;
      } else if (errMsg.includes('ingredients')) {
        supportsProductIngredientsColRef.current = false;
      } else {
        supportsProductIngredientsColRef.current = false;
        supportsProductAvailabilityColsRef.current = false;
      }
      const { error: retryErr } = await supabase
        .from('products')
        .upsert(
          items.map((p) =>
            mapProductToDb(
              p,
              supportsProductIngredientsColRef.current,
              supportsProductAvailabilityColsRef.current
            )
          )
        );
      if (retryErr) {
        if (isMissingColumnError(retryErr)) {
          supportsProductIngredientsColRef.current = false;
          supportsProductAvailabilityColsRef.current = false;
          const { error: finalErr } = await supabase
            .from('products')
            .upsert(items.map((p) => mapProductToDb(p, false, false)));
          if (finalErr) {
            throw new Error(formatSupabaseError(finalErr, 'Failed to save products'));
          }
          return;
        }
        throw new Error(formatSupabaseError(retryErr, 'Failed to save products'));
      }
      return;
    }
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to save products'));
    }
  }, []);

  const upsertExpensesSafe = useCallback(async (items: Expense[]) => {
    if (items.length === 0) return;
    const { error } = await supabase
      .from('expenses')
      .upsert(items.map((e) => mapExpenseToDb(e, supportsExpenseIngredientColsRef.current)));
    if (error && supportsExpenseIngredientColsRef.current && isMissingColumnError(error)) {
      supportsExpenseIngredientColsRef.current = false;
      const { error: retryErr } = await supabase
        .from('expenses')
        .upsert(items.map((e) => mapExpenseToDb(e, false)));
      if (retryErr) {
        throw new Error(formatSupabaseError(retryErr, 'Failed to save expenses'));
      }
      return;
    }
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to save expenses'));
    }
  }, []);

  const applyIngredientExpenseDeduction = useCallback(
    async (options: {
      deltas: IngredientDeltaInput[];
      sourceOrderId?: string;
      contextLabel?: string;
    }) => {
      if (options.deltas.length === 0) return;
      if (currentUserRef.current?.role !== 'admin') return;

      const plan = buildIngredientExpenseDeductionPlan({
        deltas: options.deltas,
        expenses: expensesRef.current,
        recordedBy: (currentUserRef.current?.username || 'Admin').slice(0, 80),
        sourceOrderId: options.sourceOrderId,
        contextLabel: options.contextLabel,
      });

      const hasChanges =
        plan.updatedExpenses.length > 0 ||
        plan.createdExpenses.length > 0 ||
        plan.deletedExpenseIds.length > 0;
      if (!hasChanges) return;

      try {
        if (plan.deletedExpenseIds.length > 0) {
          const { error: delErr } = await supabase
            .from('expenses')
            .delete()
            .in('id', plan.deletedExpenseIds);
          if (delErr) {
            console.error(formatSupabaseError(delErr, 'Failed to restore ingredient expenses'));
          }
        }

        const toUpsert = [...plan.updatedExpenses, ...plan.createdExpenses];
        if (toUpsert.length > 0) {
          await upsertExpensesSafe(toUpsert);
        }

        setExpenses((prev) => {
          const deletedSet = new Set(plan.deletedExpenseIds);
          const updatedMap = new Map(plan.updatedExpenses.map((e) => [e.id, e]));
          let next = prev
            .filter((e) => !deletedSet.has(e.id))
            .map((e) => updatedMap.get(e.id) || e);
          for (const created of plan.createdExpenses) {
            next = upsertListItem(next, created, true);
          }
          expensesRef.current = next;
          return next;
        });

        if (plan.summaryParts.length > 0) {
          await logAction(
            plan.totalGramsRestored > 0 && plan.totalGramsDeducted === 0
              ? 'Ingredient Expense Restored'
              : 'Ingredient Expense Deducted',
            `${options.contextLabel ? `${options.contextLabel}: ` : ''}${plan.summaryParts.join(', ')}`,
            'inventory'
          );
        }
      } catch (err) {
        console.error('Ingredient expense deduction error:', err);
      }
    },
    [logAction, upsertExpensesSafe]
  );

  const syncOrderStockDeduction = async (
    targetItems: CartItem[],
    previousMap: Record<string, number> = {},
    options?: { orderId?: string }
  ): Promise<{ nextMap: Record<string, number>; deductedUnits: number }> => {
    const targetMap = buildOrderItemQtyMap(targetItems);
    const deltas: Array<{ productId: string; delta: number }> = [];
    let deductedUnits = 0;

    const allProductIds = new Set([...Object.keys(previousMap), ...Object.keys(targetMap)]);
    for (const productId of allProductIds) {
      const delta = (targetMap[productId] || 0) - (previousMap[productId] || 0);
      if (delta !== 0) {
        deltas.push({ productId, delta });
        deductedUnits += delta;
      }
    }

    if (deltas.length === 0) {
      return { nextMap: targetMap, deductedUnits: 0 };
    }

    const { error: rpcError } = await supabase.rpc('adjust_product_stocks', { deltas });
    if (rpcError) {
      // Fallback: update rows directly if RPC is unavailable
      const productIds = deltas.map((d) => d.productId);
      const { data: rows, error: fetchError } = await supabase
        .from('products')
        .select('id, stock')
        .in('id', productIds);
      if (fetchError) {
        throw new Error(formatSupabaseError(fetchError, 'Failed to sync product stock'));
      }
      const stockMap = new Map<string, number>(
        (rows || []).map((r) => [String(r.id), Number(r.stock) || 0])
      );
      await Promise.all(
        deltas.map(async (d) => {
          if (!stockMap.has(d.productId)) return;
          const nextStock = Math.max(0, (stockMap.get(d.productId) || 0) - d.delta);
          const { error: updErr } = await supabase
            .from('products')
            .update({ stock: nextStock })
            .eq('id', d.productId);
          if (updErr) {
            throw new Error(formatSupabaseError(updErr, `Failed to update stock for ${d.productId}`));
          }
        })
      );
    }

    // Reflect stock changes immediately in local state
    const deltaMap = new Map(deltas.map((d) => [d.productId, d.delta]));
    setProducts((prev) =>
      prev.map((p) =>
        deltaMap.has(p.id)
          ? { ...p, stock: Math.max(0, p.stock - (deltaMap.get(p.id) || 0)) }
          : p
      )
    );

    // Deduct or restore gram-measured ingredients in Expenses
    const ingredientDeltas: IngredientDeltaInput[] = [];
    for (const d of deltas) {
      const prod =
        productsRef.current.find((p) => p.id === d.productId) ||
        targetItems.find((item) => item.id === d.productId);
      ingredientDeltas.push(...calculateOrderIngredientsForProduct(prod, d.delta));
    }
    if (ingredientDeltas.length > 0) {
      await applyIngredientExpenseDeduction({
        deltas: ingredientDeltas,
        sourceOrderId: options?.orderId,
        contextLabel: options?.orderId ? `Order #${options.orderId.slice(0, 8).toUpperCase()}` : undefined,
      });
    }

    return { nextMap: targetMap, deductedUnits };
  };

  const cancelOrderWithStockRestore = async (order: Order | undefined, orderId: string) => {
    if (order?.stockDeducted && currentUserRef.current) {
      await syncOrderStockDeduction([], order.stockDeductedItems || {}, { orderId });
      const { error } = await supabase
        .from('orders')
        .update(
          mapOrderToDb({
            status: 'cancelled',
            stockDeducted: false,
            stockDeductedItems: {},
          })
        )
        .eq('id', orderId);
      if (error) throw new Error(formatSupabaseError(error, 'Failed to cancel order'));

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: 'cancelled', stockDeducted: false, stockDeductedItems: {} }
            : o
        )
      );
      await logAction(
        'Stock Restored',
        `Restored inventory stock after cancelling order #${orderId}`,
        'inventory'
      );
      return;
    }

    const { error } = await supabase
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', orderId);
    if (error) throw new Error(formatSupabaseError(error, 'Failed to cancel order'));

    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' } : o))
    );
  };

  const handlePlaceCustomerOrder = async (order: Order) => {
    const timestampedOrder: Order = { ...order, timestamp: Date.now() };
    const { error } = await supabase.from('orders').upsert(mapOrderToDb(timestampedOrder));
    if (error) {
      throw new Error(formatSupabaseError(error, `Failed to place order ${order.id}`));
    }
    setOrders((prev) => upsertListItem(prev, timestampedOrder, true));
    if (timestampedOrder.customerOrderStatus !== 'cancellable' && timestampedOrder.tableNumber !== undefined) {
      await syncTableOccupancy(
        timestampedOrder.tableNumber,
        timestampedOrder.items,
        false,
        timestampedOrder.type
      );
    }
  };

  const handleProceedCustomerOrder = useCallback(
    async (orderId: string) => {
      try {
        const targetOrder = await findOrder(orderId);
        if (
          !targetOrder ||
          targetOrder.status === 'cancelled' ||
          targetOrder.customerOrderStatus !== 'cancellable'
        ) {
          return;
        }

        const now = Date.now();
        const { error } = await supabase
          .from('orders')
          .update(mapOrderToDb({ customerOrderStatus: 'pending', timestamp: now }))
          .eq('id', orderId);
        if (error) {
          console.error(formatSupabaseError(error, `Failed to proceed order ${orderId}`));
          return;
        }

        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, customerOrderStatus: 'pending', timestamp: now } : o
          )
        );

        if (targetOrder.tableNumber !== undefined) {
          await syncTableOccupancy(
            targetOrder.tableNumber,
            targetOrder.items,
            false,
            targetOrder.type
          );
        }
      } catch (error) {
        console.error('Failed to proceed customer order:', error);
      }
    },
    [findOrder]
  );

  const handleAddCustomerOrderItems = useCallback(
    async (orderId: string, additionalItems: CartItem[], extraNotes?: string) => {
      if (additionalItems.length === 0) return;
      const targetOrder = await findOrder(orderId);
      if (!targetOrder || targetOrder.status === 'cancelled' || targetOrder.customerOrderStatus === 'paid') {
        throw new Error('This order can no longer accept additional items.');
      }

      const mergedMap = new Map<string, CartItem>();
      targetOrder.items.forEach((item) => {
        mergedMap.set(item.id, { ...item });
      });
      additionalItems.forEach((item) => {
        const existing = mergedMap.get(item.id);
        if (existing) {
          mergedMap.set(item.id, {
            ...existing,
            quantity: existing.quantity + item.quantity,
          });
        } else {
          mergedMap.set(item.id, { ...item });
        }
      });
      const mergedItems = Array.from(mergedMap.values());

      const addedSubtotal = additionalItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const addedTotalWithVat = addedSubtotal * 1.12;
      const nextTotal = Math.round(((targetOrder.total || 0) + addedTotalWithVat) * 100) / 100;

      const addedSummary = additionalItems.map((item) => `${item.quantity}x ${item.name}`).join(', ');
      const cleanedExtraNotes = extraNotes?.trim();
      const additionLine = cleanedExtraNotes
        ? `Additional Order: ${addedSummary} (${cleanedExtraNotes})`
        : `Additional Order: ${addedSummary}`;
      const nextNotes = targetOrder.notes?.trim()
        ? `${targetOrder.notes.trim()} | ${additionLine}`
        : additionLine;

      const now = Date.now();
      const updates: Partial<Order> = {
        items: mergedItems,
        total: nextTotal,
        notes: nextNotes,
        timestamp: now,
        customerOrderStatus: 'pending',
        paymentStatus: 'pending',
      };

      const { error } = await supabase
        .from('orders')
        .update(mapOrderToDb(updates))
        .eq('id', orderId);
      if (error) {
        throw new Error(formatSupabaseError(error, `Failed to add items to order ${orderId}`));
      }

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...updates } : o))
      );

      if (targetOrder.tableNumber !== undefined) {
        await syncTableOccupancy(
          targetOrder.tableNumber,
          mergedItems,
          false,
          targetOrder.type
        );
      }
    },
    [findOrder]
  );

  const handleCancelCustomerOrder = async (orderId: string) => {
    const targetOrder = currentUserRef.current ? await findOrder(orderId) : undefined;
    if (
      targetOrder &&
      (targetOrder.status === 'cancelled' || targetOrder.customerOrderStatus !== 'cancellable')
    ) {
      return;
    }
    await cancelOrderWithStockRestore(targetOrder, orderId);
  };

  const cancelCustomerOrderRef = useRef(handleCancelCustomerOrder);
  cancelCustomerOrderRef.current = handleCancelCustomerOrder;
  const autoExpiredOrderIdsRef = useRef<Set<string>>(new Set());

  const handleSelectCustomerPaymentMethod = async (
    orderId: string,
    paymentMethod: 'gcash' | 'cash'
  ) => {
    const paymentStatus: Order['paymentStatus'] =
      paymentMethod === 'cash' ? 'awaiting_cash' : 'pending';
    const { error } = await supabase
      .from('orders')
      .update(mapOrderToDb({ paymentMethod, paymentStatus }))
      .eq('id', orderId);
    if (error) {
      throw new Error(formatSupabaseError(error, `Failed to update payment method for ${orderId}`));
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, paymentMethod, paymentStatus } : o))
    );
  };

  const handleUpdateOrderPayment = async (
    orderId: string,
    paymentMethod: 'gcash' | 'cash',
    paymentDetails?: Order['paymentDetails'],
    paymentAdjustmentOptions?: {
      discountAmount?: number;
      discountDetails?: string;
      amountTendered?: number;
      changeAmount?: number;
    }
  ) => {
    const paidOrder = await findOrder(orderId);
    const resolvedMethod =
      paidOrder?.paymentStatus === 'paid' ? paidOrder.paymentMethod : paymentMethod;

    let stockSyncFields: { stockDeducted?: boolean; stockDeductedItems?: Record<string, number> } = {};
    if (paidOrder && currentUserRef.current) {
      const { nextMap } = await syncOrderStockDeduction(
        paidOrder.items,
        paidOrder.stockDeductedItems || {},
        { orderId }
      );
      stockSyncFields = { stockDeducted: true, stockDeductedItems: nextMap };
    }

    let adjustmentUpdates: Partial<Order> = {};
    let appliedDiscountForLog = 0;
    if (paymentAdjustmentOptions && paidOrder) {
      const existingDiscount = Number(paidOrder.discountAmount || 0);
      const grossTotal = Math.max(
        0,
        Math.round((Number(paidOrder.total || 0) + existingDiscount) * 100) / 100
      );
      const hasDiscountArg = paymentAdjustmentOptions.discountAmount !== undefined;
      const appliedDiscount = hasDiscountArg
        ? Math.round(
            Math.max(0, Math.min(grossTotal, Number(paymentAdjustmentOptions.discountAmount) || 0)) *
              100
          ) / 100
        : existingDiscount;
      const nextTotal = hasDiscountArg
        ? Math.round(Math.max(0, grossTotal - appliedDiscount) * 100) / 100
        : Math.max(0, Number(paidOrder.total || 0));
      const trimmedDetails =
        appliedDiscount > 0
          ? (paymentAdjustmentOptions.discountDetails ?? paidOrder.discountDetails ?? '').trim()
          : '';

      appliedDiscountForLog = hasDiscountArg ? appliedDiscount : 0;

      const resolvedTendered =
        paymentAdjustmentOptions.amountTendered !== undefined
          ? Math.max(
              0,
              Math.round(Number(paymentAdjustmentOptions.amountTendered) * 100) / 100
            )
          : paidOrder.amountTendered;

      const resolvedChange =
        resolvedTendered !== undefined
          ? Math.max(
              0,
              Math.round((Number(resolvedTendered) - nextTotal) * 100) / 100
            )
          : undefined;

      adjustmentUpdates = {
        ...(hasDiscountArg
          ? {
              discountAmount: appliedDiscount,
              discountDetails: trimmedDetails,
              total: nextTotal,
            }
          : {}),
        ...(resolvedTendered !== undefined
          ? {
              amountTendered: resolvedTendered,
              changeAmount:
                paymentAdjustmentOptions.changeAmount !== undefined
                  ? Math.max(0, Math.round(Number(paymentAdjustmentOptions.changeAmount) * 100) / 100)
                  : resolvedChange,
            }
          : {}),
      };
    }

    const updates: Partial<Order> = {
      paymentMethod: resolvedMethod,
      paymentStatus: 'paid',
      ...(resolvedMethod === 'gcash' && paymentDetails ? { paymentDetails } : {}),
      customerOrderStatus: 'paid',
      status: 'completed',
      ...stockSyncFields,
      ...adjustmentUpdates,
    };

    const { error } = await supabase
      .from('orders')
      .update(mapOrderToDb(updates))
      .eq('id', orderId);
    if (error) {
      throw new Error(formatSupabaseError(error, `Failed to update payment for ${orderId}`));
    }

    const localUpdates: Partial<Order> = {
      ...updates,
      ...(adjustmentUpdates.discountDetails === '' ? { discountDetails: undefined } : {}),
    };

    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, ...localUpdates } : o))
    );

    const tableNum = paidOrder?.tableNumber;
    if (tableNum !== undefined) {
      const hasOtherActiveOrders = orders.some(
        (o) => o.id !== orderId && o.tableNumber === tableNum && isActiveTableOrder(o)
      );
      if (!hasOtherActiveOrders) {
        await syncTableOccupancy(tableNum, undefined, true);
      }
    }

    if (currentUser && paidOrder) {
      const discountNote =
        appliedDiscountForLog > 0
          ? ` with discount ₱${appliedDiscountForLog.toFixed(2)}${adjustmentUpdates.discountDetails ? ` (${adjustmentUpdates.discountDetails})` : ''}`
          : '';
      const tenderedNote =
        adjustmentUpdates.amountTendered !== undefined
          ? ` (Received ₱${Number(adjustmentUpdates.amountTendered).toFixed(2)}, Change ₱${Number(adjustmentUpdates.changeAmount ?? 0).toFixed(2)})`
          : '';
      await logAction(
        'Payment Confirmed',
        `Confirmed ${resolvedMethod.toUpperCase()} payment for order #${orderId} (${tableNum !== undefined ? `Table ${tableNum}` : 'Takeout'})${discountNote}${tenderedNote}`,
        'transaction'
      );
    }
  };

  const handleUpdateCustomerOrderStatus = async (
    orderId: string,
    customerOrderStatus: 'confirmed' | 'ready' | 'delivered'
  ) => {
    const targetOrder = await findOrder(orderId);
    if (targetOrder && currentUserRef.current) {
      const { nextMap, deductedUnits } = await syncOrderStockDeduction(
        targetOrder.items,
        targetOrder.stockDeductedItems || {},
        { orderId }
      );
      const updates: Partial<Order> = {
        customerOrderStatus,
        stockDeducted: true,
        stockDeductedItems: nextMap,
      };
      const { error } = await supabase
        .from('orders')
        .update(mapOrderToDb(updates))
        .eq('id', orderId);
      if (error) {
        throw new Error(formatSupabaseError(error, `Failed to update order status for ${orderId}`));
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...updates } : o))
      );

      if (deductedUnits > 0) {
        await logAction(
          'Stock Deducted',
          `Deducted ${deductedUnits} unit(s) from inventory upon confirming order #${orderId}`,
          'inventory'
        );
      }
      return;
    }

    const { error } = await supabase
      .from('orders')
      .update(mapOrderToDb({ customerOrderStatus }))
      .eq('id', orderId);
    if (error) {
      throw new Error(formatSupabaseError(error, `Failed to update order status for ${orderId}`));
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, customerOrderStatus } : o))
    );
  };

  const handleUpdateOrderAdditionalAmount = async (orderId: string, additionalAmount: number) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;
    const sanitizedAdditional = Math.max(0, Number(additionalAmount) || 0);
    const baseTotal = Math.max(0, targetOrder.total - (targetOrder.additionalAmount || 0));
    const nextTotal = baseTotal + sanitizedAdditional;

    const { error } = await supabase
      .from('orders')
      .update(mapOrderToDb({ additionalAmount: sanitizedAdditional, total: nextTotal }))
      .eq('id', orderId);
    if (error) {
      throw new Error(formatSupabaseError(error, `Failed to update additional amount for ${orderId}`));
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, additionalAmount: sanitizedAdditional, total: nextTotal } : o
      )
    );
  };

  const handleSyncTableQrOrders = async (
    tableNum: number,
    action: 'paid' | 'cancelled',
    settlementOrder?: Partial<Order>
  ) => {
    try {
      const activeQrOrders = orders.filter((o) => {
        if (o.tableNumber !== tableNum) return false;
        if (action === 'cancelled') {
          return (
            o.status !== 'cancelled' &&
            o.customerOrderStatus !== 'paid' &&
            (Boolean(o.customerOrderStatus) || o.type === 'reservation')
          );
        }
        return isActiveTableOrder(o);
      });
      if (activeQrOrders.length === 0) return;

      const updatedOrdersMap = new Map<string, Partial<Order>>();

      await Promise.all(
        activeQrOrders.map(async (ord, idx) => {
          if (action === 'paid') {
            const finalItems = idx === 0 && settlementOrder?.items ? settlementOrder.items : ord.items;
            let stockSyncFields: { stockDeducted?: boolean; stockDeductedItems?: Record<string, number> } = {};
            if (currentUserRef.current) {
              const { nextMap } = await syncOrderStockDeduction(
                finalItems,
                ord.stockDeductedItems || {},
                { orderId: ord.id }
              );
              stockSyncFields = { stockDeducted: true, stockDeductedItems: nextMap };
            }

            const updates: Partial<Order> = {
              customerOrderStatus: 'paid',
              status: 'completed',
              paymentStatus: 'paid',
              ...(settlementOrder?.paymentMethod ? { paymentMethod: settlementOrder.paymentMethod } : {}),
              ...(settlementOrder?.total !== undefined ? { total: settlementOrder.total } : {}),
              ...(settlementOrder?.items ? { items: settlementOrder.items } : {}),
              ...(settlementOrder?.discountAmount !== undefined ? { discountAmount: settlementOrder.discountAmount } : {}),
              ...(settlementOrder?.discountDetails ? { discountDetails: settlementOrder.discountDetails } : {}),
              ...(settlementOrder?.amountTendered !== undefined ? { amountTendered: settlementOrder.amountTendered } : {}),
              ...(settlementOrder?.changeAmount !== undefined ? { changeAmount: settlementOrder.changeAmount } : {}),
              ...(settlementOrder?.paymentDetails ? { paymentDetails: settlementOrder.paymentDetails } : {}),
              ...stockSyncFields,
            };

            const { error } = await supabase
              .from('orders')
              .update(mapOrderToDb(updates))
              .eq('id', ord.id);
            if (!error) updatedOrdersMap.set(ord.id, updates);
          } else {
            let updates: Partial<Order> = { status: 'cancelled' };
            if (ord.stockDeducted && currentUserRef.current) {
              await syncOrderStockDeduction([], ord.stockDeductedItems || {}, { orderId: ord.id });
              updates = { status: 'cancelled', stockDeducted: false, stockDeductedItems: {} };
            }
            const { error } = await supabase
              .from('orders')
              .update(mapOrderToDb(updates))
              .eq('id', ord.id);
            if (!error) updatedOrdersMap.set(ord.id, updates);
          }
        })
      );

      if (updatedOrdersMap.size > 0) {
        setOrders((prev) =>
          prev.map((o) =>
            updatedOrdersMap.has(o.id) ? { ...o, ...updatedOrdersMap.get(o.id)! } : o
          )
        );
      }
    } catch (error) {
      console.error('Failed to sync table QR orders:', error);
    }
  };

  const handleMergeTables = useCallback(
    async (sourceTableNumber: number, targetTableNumber: number, customName?: string) => {
      if (sourceTableNumber === targetTableNumber) return;

      const sourceTable = await findTableByNumber(sourceTableNumber);
      const targetTable = await findTableByNumber(targetTableNumber);
      if (!sourceTable || !targetTable || sourceTable.id === targetTable.id) return;

      const mergeCartItems = (lists: CartItem[][]): CartItem[] => {
        const merged = new Map<string, CartItem>();
        for (const list of lists) {
          for (const item of list) {
            const existing = merged.get(item.id);
            if (existing) {
              merged.set(item.id, {
                ...existing,
                quantity: existing.quantity + item.quantity,
              });
            } else {
              merged.set(item.id, { ...item });
            }
          }
        }
        return Array.from(merged.values());
      };

      const sourceOrders = orders.filter(
        (o) => o.tableNumber === sourceTableNumber && isActiveTableOrder(o)
      );
      const targetOrders = orders.filter(
        (o) => o.tableNumber === targetTableNumber && isActiveTableOrder(o)
      );
      const allActiveOrders = [...targetOrders, ...sourceOrders].sort((a, b) => {
        const diff = Number(a.timestamp || 0) - Number(b.timestamp || 0);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });

      const updatedOrdersMap = new Map<string, Partial<Order>>();
      let mergedOrderItems: CartItem[] = [];

      if (allActiveOrders.length === 1) {
        const singleOrder = allActiveOrders[0];
        mergedOrderItems = [...singleOrder.items];
        if (singleOrder.tableNumber !== targetTableNumber) {
          const mergeNote = `Moved from Table ${sourceTableNumber} to Table ${targetTableNumber}`;
          const nextNotes = singleOrder.notes?.trim()
            ? `${singleOrder.notes.trim()} | ${mergeNote}`
            : mergeNote;
          const updates: Partial<Order> = {
            tableNumber: targetTableNumber,
            notes: nextNotes,
          };
          const { error } = await supabase
            .from('orders')
            .update(mapOrderToDb(updates))
            .eq('id', singleOrder.id);
          if (error) {
            throw new Error(formatSupabaseError(error, 'Failed to move order to combined table'));
          }
          updatedOrdersMap.set(singleOrder.id, updates);
        }
      } else if (allActiveOrders.length > 1) {
        const primaryOrder = allActiveOrders[0];
        const absorbedOrders = allActiveOrders.slice(1);
        mergedOrderItems = mergeCartItems(allActiveOrders.map((o) => o.items));

        const stageRank: Record<string, number> = {
          pending: 0,
          confirmed: 1,
          ready: 2,
          delivered: 3,
        };
        let resolvedStage: Order['customerOrderStatus'] = 'delivered';
        let lowestRank = 99;
        for (const o of allActiveOrders) {
          const normalized = o.customerOrderStatus === 'cancellable' ? 'pending' : o.customerOrderStatus || 'pending';
          const rank = stageRank[normalized] ?? 0;
          if (rank < lowestRank) {
            lowestRank = rank;
            resolvedStage = normalized as Order['customerOrderStatus'];
          }
        }

        const mergedDeductedMap: Record<string, number> = {};
        let anyStockDeducted = false;
        for (const o of allActiveOrders) {
          if (o.stockDeducted) anyStockDeducted = true;
          const map = o.stockDeductedItems || {};
          for (const [pid, qty] of Object.entries(map)) {
            mergedDeductedMap[pid] = (mergedDeductedMap[pid] || 0) + Number(qty || 0);
          }
        }

        const mergedTotal =
          Math.round(allActiveOrders.reduce((sum, o) => sum + Number(o.total || 0), 0) * 100) / 100;
        const mergedAdditional =
          Math.round(
            allActiveOrders.reduce((sum, o) => sum + Number(o.additionalAmount || 0), 0) * 100
          ) / 100;
        const mergedDiscount =
          Math.round(
            allActiveOrders.reduce((sum, o) => sum + Number(o.discountAmount || 0), 0) * 100
          ) / 100;

        const realCustomerNames = Array.from(
          new Set(
            allActiveOrders
              .map((o) => o.customerName?.trim() || '')
              .filter((name) => name && !/^Table \d+ Guest$/i.test(name))
          )
        );
        const mergedCustomerName =
          realCustomerNames.length > 0
            ? realCustomerNames.join(' & ')
            : primaryOrder.customerName || `Table ${targetTableNumber} Guest`;

        const mergeSummaryNote = `Combined Table ${sourceTableNumber} & Table ${targetTableNumber}`;
        const existingNotes = allActiveOrders
          .map((o) => o.notes?.trim() || '')
          .filter(Boolean);
        const mergedNotes = Array.from(new Set([...existingNotes, mergeSummaryNote])).join(' | ');

        const mergedType: Order['type'] = allActiveOrders.every((o) => o.type === 'reservation')
          ? 'reservation'
          : 'dine_in';

        const primaryUpdates: Partial<Order> = {
          tableNumber: targetTableNumber,
          items: mergedOrderItems,
          total: mergedTotal,
          additionalAmount: mergedAdditional > 0 ? mergedAdditional : undefined,
          discountAmount: mergedDiscount > 0 ? mergedDiscount : undefined,
          customerName: mergedCustomerName,
          notes: mergedNotes,
          type: mergedType,
          customerOrderStatus: resolvedStage,
          paymentStatus: 'pending',
          stockDeducted: anyStockDeducted,
          stockDeductedItems: mergedDeductedMap,
          cancelDeadline: undefined,
        };

        const { error: primaryErr } = await supabase
          .from('orders')
          .update(mapOrderToDb(primaryUpdates))
          .eq('id', primaryOrder.id);
        if (primaryErr) {
          throw new Error(formatSupabaseError(primaryErr, 'Failed to combine table orders'));
        }
        updatedOrdersMap.set(primaryOrder.id, primaryUpdates);

        await Promise.all(
          absorbedOrders.map(async (ord) => {
            const cancelNote = `Merged into Table ${targetTableNumber} (#${primaryOrder.id.slice(0, 8).toUpperCase()})`;
            const absorbedUpdates: Partial<Order> = {
              status: 'cancelled',
              notes: ord.notes?.trim() ? `${ord.notes.trim()} | ${cancelNote}` : cancelNote,
            };
            const { error: absErr } = await supabase
              .from('orders')
              .update(mapOrderToDb(absorbedUpdates))
              .eq('id', ord.id);
            if (absErr) {
              throw new Error(formatSupabaseError(absErr, `Failed to consolidate order ${ord.id}`));
            }
            updatedOrdersMap.set(ord.id, absorbedUpdates);
          })
        );
      }

      const mergedActiveItems =
        mergedOrderItems.length > 0
          ? mergedOrderItems
          : mergeCartItems([targetTable.activeOrder || [], sourceTable.activeOrder || []]);

      const mergedSeats = (targetTable.seats || 4) + (sourceTable.seats || 4);
      const sourceEffOcc =
        sourceTable.occupiedSeats > 0
          ? sourceTable.occupiedSeats
          : sourceOrders.length > 0
            ? Math.min(sourceTable.seats || 4, Math.max(1, Math.ceil((sourceTable.seats || 4) / 2)))
            : 0;
      const targetEffOcc =
        targetTable.occupiedSeats > 0
          ? targetTable.occupiedSeats
          : targetOrders.length > 0
            ? Math.min(targetTable.seats || 4, Math.max(1, Math.ceil((targetTable.seats || 4) / 2)))
            : 0;
      const mergedOccupiedSeats = Math.min(mergedSeats, sourceEffOcc + targetEffOcc);

      const hasReservedOnly =
        (targetTable.status === 'Reserved' || sourceTable.status === 'Reserved') &&
        targetTable.status !== 'Occupied' &&
        sourceTable.status !== 'Occupied' &&
        allActiveOrders.every((o) => o.type === 'reservation');

      const mergedStatus: Table['status'] = hasReservedOnly
        ? 'Reserved'
        : targetTable.status === 'Occupied' ||
            sourceTable.status === 'Occupied' ||
            mergedActiveItems.length > 0 ||
            allActiveOrders.length > 0
          ? 'Occupied'
          : 'Empty';

      const targetBaseLabel = targetTable.name?.trim() || `Table ${targetTable.number}`;
      const resolvedMergedName = customName?.trim()
        ? customName.trim()
        : `${targetBaseLabel} + T${sourceTable.number}`;

      const targetTableUpdates: Partial<Table> = {
        name: resolvedMergedName,
        seats: mergedSeats,
        occupiedSeats: mergedOccupiedSeats,
        status: mergedStatus,
        activeOrder: mergedActiveItems,
      };

      const { error: updateTargetErr } = await supabase
        .from('tables')
        .update(mapTableToDb(targetTableUpdates))
        .eq('id', targetTable.id);
      if (updateTargetErr) {
        throw new Error(formatSupabaseError(updateTargetErr, 'Failed to update combined table'));
      }

      const { error: deleteSourceErr } = await supabase
        .from('tables')
        .delete()
        .eq('id', sourceTable.id);
      if (deleteSourceErr) {
        throw new Error(formatSupabaseError(deleteSourceErr, 'Failed to remove merged source table'));
      }

      if (updatedOrdersMap.size > 0) {
        setOrders((prev) =>
          prev.map((o) =>
            updatedOrdersMap.has(o.id) ? { ...o, ...updatedOrdersMap.get(o.id)! } : o
          )
        );
      }

      setTables((prev) =>
        prev
          .filter((t) => t.id !== sourceTable.id)
          .map((t) => (t.id === targetTable.id ? { ...t, ...targetTableUpdates } : t))
          .sort((a, b) => a.number - b.number)
      );

      await logAction(
        'Tables Combined',
        `Combined Table ${sourceTableNumber} into Table ${targetTableNumber} (${resolvedMergedName}, ${mergedSeats} seats)`,
        'table'
      );
    },
    [findTableByNumber, orders, logAction]
  );

  const handleSplitTable = useCallback(
    async (tableId: string) => {
      const targetTable = await findTableById(tableId);
      if (!targetTable) return;

      const currentName = targetTable.name?.trim() || '';
      const match = currentName.match(/^(.*?)\s*\+\s*T(\d+)\s*$/i);
      if (!match) return;

      const strippedName = match[1].trim();
      const parsedNum = parseInt(match[2], 10);
      const existingNumbers = new Set(tables.map((t) => t.number));
      let restoredNumber = parsedNum;
      if (!Number.isFinite(restoredNumber) || restoredNumber <= 0 || existingNumbers.has(restoredNumber)) {
        restoredNumber = 1;
        while (existingNumbers.has(restoredNumber)) restoredNumber++;
      }

      const seatsToRestore = targetTable.seats >= 6 ? 4 : Math.max(1, Math.floor(targetTable.seats / 2));
      const remainingSeats = Math.max(1, targetTable.seats - seatsToRestore);
      const nextTargetName = strippedName === `Table ${targetTable.number}` ? '' : strippedName;
      const nextTargetUpdates: Partial<Table> = {
        name: nextTargetName,
        seats: remainingSeats,
        occupiedSeats: Math.min(remainingSeats, targetTable.occupiedSeats),
      };

      const restoredTable: Table = {
        id: `t-${restoredNumber}-${Date.now()}`,
        number: restoredNumber,
        name: '',
        seats: seatsToRestore,
        occupiedSeats: 0,
        status: 'Empty',
        activeOrder: [],
      };

      const { error: updateErr } = await supabase
        .from('tables')
        .update(mapTableToDb(nextTargetUpdates))
        .eq('id', targetTable.id);
      if (updateErr) {
        throw new Error(formatSupabaseError(updateErr, 'Failed to separate combined table'));
      }

      const { error: insertErr } = await supabase
        .from('tables')
        .insert(mapTableToDb(restoredTable));
      if (insertErr) {
        throw new Error(formatSupabaseError(insertErr, 'Failed to restore separated table'));
      }

      setTables((prev) =>
        [
          ...prev.map((t) => (t.id === targetTable.id ? { ...t, ...nextTargetUpdates } : t)),
          restoredTable,
        ].sort((a, b) => a.number - b.number)
      );

      await logAction(
        'Table Separated',
        `Separated Table ${restoredNumber} from Table ${targetTable.number}`,
        'table'
      );
    },
    [findTableById, tables, logAction]
  );

  const fetchAllSupabaseRows = async (
    tableName: string,
    orderColumn?: string,
    ascending = true
  ): Promise<Record<string, any>[]> => {
    const pageSize = 1000;
    const allRows: Record<string, any>[] = [];
    let from = 0;

    while (true) {
      let queryBuilder = supabase.from(tableName).select('*');
      if (orderColumn) {
        queryBuilder = queryBuilder.order(orderColumn, { ascending });
      }
      const { data, error } = await queryBuilder.range(from, from + pageSize - 1);
      if (error) {
        if (isSupabasePermissionError(error)) {
          setPermissionSetupError(
            (prev) => prev || formatSupabaseError(error, 'Supabase table privileges required')
          );
        }
        throw new Error(formatSupabaseError(error, `Failed to export ${tableName}`));
      }
      const batch = data || [];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
      from += pageSize;
    }

    return allRows;
  };

  const upsertRowsInChunks = async (tableName: string, rows: Record<string, any>[]) => {
    const chunkSize = 200;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const slice = rows.slice(i, i + chunkSize);
      const { error } = await supabase.from(tableName).upsert(slice);
      if (error) {
        if (isSupabasePermissionError(error)) {
          setPermissionSetupError(
            (prev) => prev || formatSupabaseError(error, 'Supabase table privileges required')
          );
        }
        throw new Error(formatSupabaseError(error, `Failed to save ${tableName}`));
      }
    }
  };

  const clearNonUserTable = async (tableName: string) => {
    const { error } = await supabase.from(tableName).delete().not('id', 'is', null);
    if (error) {
      if (isSupabasePermissionError(error)) {
        setPermissionSetupError(
          (prev) => prev || formatSupabaseError(error, 'Supabase table privileges required')
        );
      }
      throw new Error(formatSupabaseError(error, `Failed to clear ${tableName}`));
    }
  };

  const handleExportDatabaseBackup = async (): Promise<DatabaseBackupPayload> => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') {
      throw new Error('Only administrators can export a database backup.');
    }

    const [
      productRows,
      tableRows,
      orderRows,
      expenseRows,
      balanceRows,
      lossRows,
      auditRows,
    ] = await Promise.all([
      fetchAllSupabaseRows('products'),
      fetchAllSupabaseRows('tables', 'number', true),
      fetchAllSupabaseRows('orders', 'timestamp', false),
      fetchAllSupabaseRows('expenses', 'created_at', false),
      fetchAllSupabaseRows('inventory_balances'),
      fetchAllSupabaseRows('sales_losses', 'created_at', false),
      fetchAllSupabaseRows('audit_logs', 'timestamp', false),
    ]);

    const payload: DatabaseBackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      products: productRows.map(mapProductFromDb),
      tables: tableRows.map(mapTableFromDb),
      orders: orderRows.map(mapOrderFromDb),
      expenses: expenseRows.map(mapExpenseFromDb),
      inventoryBalances: balanceRows.map(mapBalanceFromDb),
      salesLosses: lossRows.map(mapSalesLossFromDb),
      auditLogs: auditRows.map(mapAuditLogFromDb),
    };

    exportDatabaseBackupExcel(payload);

    await logAction(
      'Database Backup Exported',
      `Exported full backup (${payload.products.length} menu items, ${payload.tables.length} tables, ${payload.orders.length} orders, ${payload.expenses.length} expenses)`,
      'system'
    );

    return payload;
  };

  const handleImportDatabaseBackup = async (
    payload: DatabaseBackupPayload,
    mode: 'merge' | 'replace'
  ): Promise<void> => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') {
      throw new Error('Only administrators can upload or restore database data.');
    }

    try {
      localStorage.removeItem('mpsu_skip_auto_seed');
    } catch {
      // Ignore storage errors
    }

    if (mode === 'replace') {
      await clearNonUserTable('orders');
      await clearNonUserTable('tables');
      await clearNonUserTable('products');
      await clearNonUserTable('expenses');
      await clearNonUserTable('inventory_balances');
      await clearNonUserTable('sales_losses');
      await clearNonUserTable('audit_logs');
    }

    if (payload.products.length > 0) {
      await upsertProductsSafe(payload.products);
    }

    if (payload.tables.length > 0) {
      let tablesToWrite = payload.tables;
      if (mode === 'merge') {
        const { data: existingTableRows } = await supabase.from('tables').select('id, number');
        const idByNumber = new Map<number, string>(
          (existingTableRows || []).map((r) => [Number(r.number), String(r.id)])
        );
        tablesToWrite = payload.tables.map((t) => ({
          ...t,
          id: idByNumber.get(t.number) || t.id,
        }));
      }
      await upsertRowsInChunks('tables', tablesToWrite.map(mapTableToDb));
    }

    if (payload.orders.length > 0) {
      await upsertRowsInChunks('orders', payload.orders.map(mapOrderToDb));
    }

    if (payload.expenses.length > 0) {
      await upsertExpensesSafe(payload.expenses);
    }

    if (payload.inventoryBalances.length > 0) {
      await upsertRowsInChunks(
        'inventory_balances',
        payload.inventoryBalances.map((b) => ({
          id: b.id,
          product_id: b.productId,
          product_name: b.productName,
          category: b.category,
          unit_cost: Number(b.unitCost) || 0,
          selling_price: Number(b.sellingPrice) || 0,
          beginning_qty: Number(b.beginningQty) || 0,
          beginning_value: Number(b.beginningValue) || 0,
          updated_at: Number(b.updatedAt) || Date.now(),
        }))
      );
    }

    if (payload.salesLosses.length > 0) {
      await upsertRowsInChunks(
        'sales_losses',
        payload.salesLosses.map((l) => ({
          id: l.id,
          title: l.title,
          reason: l.reason,
          product_id: l.productId ?? null,
          product_name: l.productName ?? null,
          quantity: Number(l.quantity) || 0,
          loss_amount: Number(l.lossAmount) || 0,
          date: l.date,
          notes: l.notes ?? null,
          recorded_by: l.recordedBy ?? null,
          created_at: Number(l.createdAt) || Date.now(),
        }))
      );
    }

    if (payload.auditLogs.length > 0) {
      await upsertRowsInChunks(
        'audit_logs',
        payload.auditLogs.map((a) => ({
          id: a.id,
          timestamp: Number(a.timestamp) || Date.now(),
          action: a.action,
          details: a.details,
          user_info: a.user || { uid: '', username: 'System', role: 'admin' },
          category: a.category || 'system',
        }))
      );
    }

    setDbSyncEpoch((n) => n + 1);
    await logAction(
      mode === 'replace' ? 'Database Restored' : 'Database Data Imported',
      `Imported ${payload.products.length} menu items, ${payload.tables.length} tables, ${payload.orders.length} orders, ${payload.expenses.length} expenses (${mode} mode)`,
      'system'
    );
  };

  const handleResetToDefault = async (): Promise<void> => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') {
      throw new Error('Only administrators can reset system data.');
    }

    await clearNonUserTable('orders');
    await clearNonUserTable('tables');
    await clearNonUserTable('products');
    await clearNonUserTable('expenses');
    await clearNonUserTable('inventory_balances');
    await clearNonUserTable('sales_losses');
    await clearNonUserTable('notifications');
    await clearNonUserTable('audit_logs');

    hasSeededProductsRef.current = true;
    hasSeededTablesRef.current = true;
    try {
      localStorage.setItem('mpsu_skip_auto_seed', 'true');
    } catch {
      // Ignore storage errors
    }

    setOrders([]);
    setTables([]);
    setProducts([]);
    setExpenses([]);
    setInventoryBalances([]);
    setSalesLosses([]);
    setAuditLogs([]);
    setCart([]);
    setActiveTable(null);
    setSelectedDailySalesDate(null);
    setNewOrderAlert(null);
    setTheme({ primary: '#4d7c0f', accent: '#bef264' });
    knownOrderIdsRef.current.clear();
    alertedOrderIdsRef.current.clear();
    setDbSyncEpoch((n) => n + 1);
  };

  // Resolve authenticated Supabase user profile
  const resolveAuthSession = useCallback(async (authUser: SupabaseAuthUser | null) => {
    if (!authUser) {
      setCurrentUser(null);
      setIsAuthReady(true);
      setIsLoading(false);
      return;
    }

    const email = authUser.email || undefined;
    const defaultRole: User['role'] = email?.toLowerCase() === ADMIN_EMAIL ? 'admin' : 'staff';
    const meta = authUser.user_metadata || {};
    const fallbackUser: User = {
      uid: authUser.id,
      username: String(meta.username || meta.full_name || email?.split('@')[0] || 'User'),
      role: meta.role === 'admin' ? 'admin' : defaultRole,
      email,
      ...(meta.avatar_url ? { photoURL: String(meta.avatar_url) } : {}),
    };

    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('uid', authUser.id)
        .maybeSingle();

      if (error) {
        if (isSupabasePermissionError(error)) {
          setPermissionSetupError((prev) => prev || formatSupabaseError(error, 'Supabase table privileges required'));
        } else {
          console.error(formatSupabaseError(error, 'Error loading user profile'));
        }
        setCurrentUser(fallbackUser);
      } else if (data) {
        setCurrentUser(mapUserFromDb(data));
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from('users')
          .upsert(mapUserToDb(fallbackUser))
          .select('*')
          .single();

        if (insertError) {
          if (isSupabasePermissionError(insertError)) {
            setPermissionSetupError((prev) => prev || formatSupabaseError(insertError, 'Supabase table privileges required'));
          } else {
            console.error(formatSupabaseError(insertError, 'Error creating user profile'));
          }
          setCurrentUser(fallbackUser);
        } else {
          setCurrentUser(mapUserFromDb(inserted));
        }
      }
    } catch (error) {
      console.error('Failed to resolve user profile:', error);
      setCurrentUser(fallbackUser);
    } finally {
      setIsAuthReady(true);
      setIsLoading(false);
    }
  }, []);

  // Auth Listener
  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      resolveAuthSession(data.session?.user ?? null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      resolveAuthSession(session?.user ?? null);
    });

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [resolveAuthSession, dbSyncEpoch]);

  useEffect(() => {
    isOrderSoundMutedRef.current = isOrderSoundMuted;
    try {
      localStorage.setItem('mpsu_order_sound_muted', String(isOrderSoundMuted));
    } catch {
      // Ignore storage errors
    }
  }, [isOrderSoundMuted]);

  useEffect(() => {
    selectedOrderChimeRef.current = selectedOrderChime;
    saveChimeId(selectedOrderChime);
  }, [selectedOrderChime]);

  useEffect(() => {
    currentUserRef.current = currentUser;
    if (currentUser && currentUser.role === 'staff' && !STAFF_ALLOWED_VIEWS.has(currentView)) {
      setCurrentView(View.DASHBOARD);
      setActiveTable(null);
    }
  }, [currentUser, currentView]);

  useEffect(() => {
    if (isCustomerMode || !currentUser) return;
    const handleUnlockAudio = () => unlockOrderNotificationAudio();
    window.addEventListener('pointerdown', handleUnlockAudio, { passive: true });
    window.addEventListener('keydown', handleUnlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlockAudio);
      window.removeEventListener('keydown', handleUnlockAudio);
    };
  }, [isCustomerMode, currentUser]);

  useEffect(() => {
    if (!newOrderAlert) return;
    const timer = window.setTimeout(() => setNewOrderAlert(null), 12000);
    return () => window.clearTimeout(timer);
  }, [newOrderAlert]);

  // Core Data Sync & Realtime Listeners (Products, Tables, Orders)
  useEffect(() => {
    if (!isCustomerMode && (!isAuthReady || !currentUser?.uid)) return;

    let isActive = true;
    isInitialOrdersSnapshotRef.current = true;
    knownOrderIdsRef.current.clear();
    alertedOrderIdsRef.current.clear();

    const loadInitialCoreData = async () => {
      const [productsRes, tablesRes, ordersRes] = await Promise.all([
        supabase.from('products').select('*'),
        supabase.from('tables').select('*').order('number', { ascending: true }),
        supabase.from('orders').select('*').order('timestamp', { ascending: false }).limit(100),
      ]);

      if (!isActive) return;

      const skipAutoSeed = (() => {
        try {
          return localStorage.getItem('mpsu_skip_auto_seed') === 'true';
        } catch {
          return false;
        }
      })();

      if (productsRes.error) {
        if (isSupabasePermissionError(productsRes.error)) {
          setPermissionSetupError((prev) => prev || formatSupabaseError(productsRes.error, 'Supabase table privileges required'));
        } else {
          console.error(formatSupabaseError(productsRes.error, 'Failed to fetch products'));
        }
      } else {
        const prods = (productsRes.data || []).map(mapProductFromDb);
        if (
          prods.length === 0 &&
          !skipAutoSeed &&
          !hasSeededProductsRef.current &&
          currentUserRef.current?.email?.toLowerCase() === ADMIN_EMAIL
        ) {
          hasSeededProductsRef.current = true;
          try {
            await upsertProductsSafe(INITIAL_PRODUCTS);
            if (isActive) {
              setProducts(INITIAL_PRODUCTS);
            }
          } catch (seedErr) {
            console.error(formatSupabaseError(seedErr, 'Failed to seed initial products'));
          }
        } else {
          setProducts(prods);
        }
      }

      if (tablesRes.error) {
        if (isSupabasePermissionError(tablesRes.error)) {
          setPermissionSetupError((prev) => prev || formatSupabaseError(tablesRes.error, 'Supabase table privileges required'));
        } else {
          console.error(formatSupabaseError(tablesRes.error, 'Failed to fetch tables'));
        }
      } else {
        const tabs = (tablesRes.data || []).map(mapTableFromDb).sort((a, b) => a.number - b.number);
        if (
          tabs.length === 0 &&
          !skipAutoSeed &&
          !hasSeededTablesRef.current &&
          currentUserRef.current?.email?.toLowerCase() === ADMIN_EMAIL
        ) {
          hasSeededTablesRef.current = true;
          const { error: seedErr } = await supabase
            .from('tables')
            .upsert(INITIAL_TABLES.map(mapTableToDb));
          if (seedErr) {
            console.error(formatSupabaseError(seedErr, 'Failed to seed initial tables'));
          } else if (isActive) {
            setTables([...INITIAL_TABLES].sort((a, b) => a.number - b.number));
          }
        } else {
          setTables(tabs);
        }
      }

      if (ordersRes.error) {
        if (isSupabasePermissionError(ordersRes.error)) {
          setPermissionSetupError((prev) => prev || formatSupabaseError(ordersRes.error, 'Supabase table privileges required'));
        } else {
          console.error(formatSupabaseError(ordersRes.error, 'Failed to fetch orders'));
        }
      } else {
        const ords = (ordersRes.data || []).map(mapOrderFromDb);
        setOrders(ords);
        for (const o of ords) {
          knownOrderIdsRef.current.add(o.id);
          lastOrderStatusRef.current.set(o.id, o.customerOrderStatus || '');
          if (o.customerOrderStatus !== 'cancellable') {
            alertedOrderIdsRef.current.add(o.id);
          }
        }
      }
      isInitialOrdersSnapshotRef.current = false;
    };

    loadInitialCoreData();

    const coreChannel = supabase
      .channel(`mpsu-core-${isCustomerMode ? 'customer' : currentUser?.uid || 'anon'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id || '');
            if (oldId) setProducts((prev) => prev.filter((p) => p.id !== oldId));
            return;
          }
          if (payload.new) {
            const mapped = mapProductFromDb(payload.new);
            setProducts((prev) => upsertListItem(prev, mapped));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tables' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id || '');
            if (oldId) setTables((prev) => prev.filter((t) => t.id !== oldId));
            return;
          }
          if (payload.new) {
            const mapped = mapTableFromDb(payload.new);
            setTables((prev) => upsertListItem(prev, mapped).sort((a, b) => a.number - b.number));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id || '');
            if (oldId) setOrders((prev) => prev.filter((o) => o.id !== oldId));
            return;
          }
          if (!payload.new) return;
          const orderData = mapOrderFromDb(payload.new);
          setOrders((prev) =>
            upsertListItem(prev, orderData, true)
              .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
              .slice(0, 100)
          );

          if (isInitialOrdersSnapshotRef.current) return;

          const prevStatus = lastOrderStatusRef.current.get(orderData.id);
          const nextStatus = orderData.customerOrderStatus || '';
          if (nextStatus === 'pending' && prevStatus !== undefined && prevStatus !== 'pending') {
            alertedOrderIdsRef.current.delete(orderData.id);
          }
          lastOrderStatusRef.current.set(orderData.id, nextStatus);

          knownOrderIdsRef.current.add(orderData.id);
          if (
            !isCustomerMode &&
            currentUserRef.current &&
            orderData.customerOrderStatus === 'pending' &&
            orderData.status !== 'cancelled' &&
            !orderData.uid &&
            !alertedOrderIdsRef.current.has(orderData.id)
          ) {
            alertedOrderIdsRef.current.add(orderData.id);
            if (!isOrderSoundMutedRef.current) {
              void playNewOrderChime(selectedOrderChimeRef.current);
            }
            setNewOrderAlert(orderData);
          }
        }
      )
      .subscribe();

    return () => {
      isActive = false;
      isInitialOrdersSnapshotRef.current = true;
      knownOrderIdsRef.current.clear();
      alertedOrderIdsRef.current.clear();
      lastOrderStatusRef.current.clear();
      supabase.removeChannel(coreChannel);
    };
  }, [isAuthReady, isCustomerMode, currentUser?.uid, dbSyncEpoch]);

  // Admin Listeners (Audit Logs, Users, Expenses, Inventory Balances, Sales Losses)
  useEffect(() => {
    if (!isAuthReady || isCustomerMode || currentUser?.role !== 'admin') {
      setAuditLogs([]);
      setUsers([]);
      setExpenses([]);
      setInventoryBalances([]);
      setSalesLosses([]);
      return;
    }

    let isActive = true;

    const loadAdminData = async () => {
      const [auditRes, usersRes, expensesRes, balancesRes, lossesRes] = await Promise.all([
        supabase.from('audit_logs').select('*').order('timestamp', { ascending: false }).limit(200),
        supabase.from('users').select('*').order('username', { ascending: true }),
        supabase.from('expenses').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('inventory_balances').select('*').limit(300),
        supabase.from('sales_losses').select('*').order('created_at', { ascending: false }).limit(200),
      ]);

      if (!isActive) return;

      const handleAdminReadErr = (err: unknown, label: string) => {
        if (isSupabasePermissionError(err)) {
          setPermissionSetupError((prev) => prev || formatSupabaseError(err, 'Supabase table privileges required'));
        } else {
          console.error(formatSupabaseError(err, label));
        }
      };

      if (auditRes.error) handleAdminReadErr(auditRes.error, 'Failed to fetch audit_logs');
      else setAuditLogs((auditRes.data || []).map(mapAuditLogFromDb));

      if (usersRes.error) handleAdminReadErr(usersRes.error, 'Failed to fetch users');
      else setUsers((usersRes.data || []).map(mapUserFromDb));

      if (expensesRes.error) handleAdminReadErr(expensesRes.error, 'Failed to fetch expenses');
      else setExpenses((expensesRes.data || []).map(mapExpenseFromDb));

      if (balancesRes.error) handleAdminReadErr(balancesRes.error, 'Failed to fetch inventory_balances');
      else setInventoryBalances((balancesRes.data || []).map(mapBalanceFromDb));

      if (lossesRes.error) handleAdminReadErr(lossesRes.error, 'Failed to fetch sales_losses');
      else setSalesLosses((lossesRes.data || []).map(mapSalesLossFromDb));
    };

    loadAdminData();

    const adminChannel = supabase
      .channel(`mpsu-admin-${currentUser.uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_logs' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive || !payload.new || payload.eventType === 'DELETE') return;
          const mapped = mapAuditLogFromDb(payload.new);
          setAuditLogs((prev) =>
            upsertListItem(prev, mapped, true)
              .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
              .slice(0, 200)
          );
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldUid = String(payload.old?.uid || '');
            if (oldUid) setUsers((prev) => prev.filter((u) => u.uid !== oldUid));
            return;
          }
          if (payload.new) {
            const mapped = mapUserFromDb(payload.new);
            setUsers((prev) => {
              const idx = prev.findIndex((u) => u.uid === mapped.uid);
              const next = idx === -1 ? [...prev, mapped] : prev.map((u, i) => (i === idx ? mapped : u));
              return next.sort((a, b) => a.username.localeCompare(b.username));
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id || '');
            if (oldId) setExpenses((prev) => prev.filter((e) => e.id !== oldId));
            return;
          }
          if (payload.new) {
            const mapped = mapExpenseFromDb(payload.new);
            setExpenses((prev) =>
              upsertListItem(prev, mapped, true)
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, 200)
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'inventory_balances' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id || '');
            if (oldId) setInventoryBalances((prev) => prev.filter((b) => b.id !== oldId));
            return;
          }
          if (payload.new) {
            const mapped = mapBalanceFromDb(payload.new);
            setInventoryBalances((prev) => upsertListItem(prev, mapped));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sales_losses' },
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!isActive) return;
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id || '');
            if (oldId) setSalesLosses((prev) => prev.filter((l) => l.id !== oldId));
            return;
          }
          if (payload.new) {
            const mapped = mapSalesLossFromDb(payload.new);
            setSalesLosses((prev) =>
              upsertListItem(prev, mapped, true)
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, 200)
            );
          }
        }
      )
      .subscribe();

    return () => {
      isActive = false;
      supabase.removeChannel(adminChannel);
    };
  }, [isAuthReady, isCustomerMode, currentUser?.uid, currentUser?.role, dbSyncEpoch]);

  // Auto-cancel unconfirmed cancellable customer orders once their 5-minute countdown expires
  useEffect(() => {
    if (isCustomerMode || !currentUser) return;
    const cancellableOrders = orders.filter(
      (o) =>
        o.customerOrderStatus === 'cancellable' &&
        o.status !== 'cancelled' &&
        typeof o.cancelDeadline === 'number'
    );
    if (cancellableOrders.length === 0) return;

    const cancelExpiredOrders = (nowMs: number) => {
      cancellableOrders.forEach((o) => {
        if (
          (o.cancelDeadline as number) <= nowMs &&
          !autoExpiredOrderIdsRef.current.has(o.id)
        ) {
          autoExpiredOrderIdsRef.current.add(o.id);
          cancelCustomerOrderRef.current(o.id).catch((err) => {
            console.error(`Failed to auto-cancel expired order ${o.id}:`, err);
            autoExpiredOrderIdsRef.current.delete(o.id);
          });
        }
      });
    };

    const now = Date.now();
    const expired = cancellableOrders.filter((o) => (o.cancelDeadline as number) <= now);
    if (expired.length > 0) {
      cancelExpiredOrders(now);
      return;
    }

    const earliestDeadline = Math.min(...cancellableOrders.map((o) => o.cancelDeadline as number));
    const waitMs = Math.max(250, earliestDeadline - now + 150);
    const timer = window.setTimeout(() => {
      cancelExpiredOrders(Date.now());
    }, waitMs);

    return () => window.clearTimeout(timer);
  }, [orders, isCustomerMode, currentUser]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--primary-color', theme.primary);
    root.style.setProperty('--accent-color', theme.accent);
    root.style.setProperty('--primary-hover', darkenHex(theme.primary));
  }, [theme]);

  useEffect(() => {
    document.body.classList.toggle('overflow-hidden', !isCustomerMode);
    document.body.classList.toggle('overflow-y-auto', isCustomerMode);
    return () => {
      document.body.classList.add('overflow-hidden');
      document.body.classList.remove('overflow-y-auto');
    };
  }, [isCustomerMode]);

  const handleLogout = () => setShowLogoutConfirm(true);

  const executeLogout = async () => {
    try {
      await supabase.auth.signOut();
      setCurrentView(View.DASHBOARD);
      setCart([]);
      setActiveTable(null);
      setShowLogoutConfirm(false);
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  const handleCompleteOrder = async (order: Order) => {
    if (!currentUserRef.current) return;
    knownOrderIdsRef.current.add(order.id);

    const existingTableOrder =
      order.tableNumber !== undefined
        ? orders.find((o) => o.tableNumber === order.tableNumber && isActiveTableOrder(o))
        : undefined;

    const targetOrderId = existingTableOrder ? existingTableOrder.id : order.id;
    knownOrderIdsRef.current.add(targetOrderId);

    const previousDeductedMap = existingTableOrder?.stockDeductedItems || {};
    const { nextMap } = await syncOrderStockDeduction(order.items, previousDeductedMap, {
      orderId: targetOrderId,
    });
    const actorName = currentUser?.username || 'System';

    if (existingTableOrder) {
      const updates: Partial<Order> = {
        items: order.items,
        total: order.total + (existingTableOrder.additionalAmount || 0),
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus || 'paid',
        customerName: order.customerName || existingTableOrder.customerName,
        notes: order.notes || existingTableOrder.notes,
        discountAmount: order.discountAmount,
        discountDetails: order.discountDetails,
        amountTendered: order.amountTendered,
        changeAmount: order.changeAmount,
        paymentDetails: order.paymentDetails,
        type: order.type || existingTableOrder.type,
        stockDeducted: true,
        stockDeductedItems: nextMap,
        uid: currentUserRef.current.uid,
        processedBy: actorName,
      };
      const { error } = await supabase
        .from('orders')
        .update(mapOrderToDb(updates))
        .eq('id', targetOrderId);
      if (error) {
        throw new Error(formatSupabaseError(error, `Failed to update order ${targetOrderId}`));
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === targetOrderId ? { ...o, ...updates } : o))
      );
    } else {
      const newOrder: Order = {
        ...order,
        id: targetOrderId,
        uid: currentUserRef.current.uid,
        processedBy: actorName,
        stockDeducted: true,
        stockDeductedItems: nextMap,
        timestamp: Date.now(),
      };
      const { error } = await supabase.from('orders').upsert(mapOrderToDb(newOrder));
      if (error) {
        throw new Error(formatSupabaseError(error, `Failed to save order ${targetOrderId}`));
      }
      setOrders((prev) => upsertListItem(prev, newOrder, true));
    }

    await logAction(
      'Order Completed',
      `Order ${targetOrderId} settled for ${formatCurrency(order.total)} via ${order.paymentMethod.replace('_', ' ')}`,
      'transaction'
    );
  };

  const updateInventory = async (updatedProducts: Product[]) => {
    const existingMap = new Map<string, Product>(products.map((p) => [p.id, p]));
    const nextIds = new Set(updatedProducts.map((p) => p.id));

    const deletedIds = products.filter((p) => !nextIds.has(p.id)).map((p) => p.id);
    const upsertedProducts = updatedProducts.filter((nextProd) => {
      const prevProd = existingMap.get(nextProd.id);
      return !prevProd || !areProductsEqual(prevProd, nextProd);
    });

    const changeCount = deletedIds.length + upsertedProducts.length;
    if (changeCount === 0) return;

    if (deletedIds.length > 0) {
      const { error } = await supabase.from('products').delete().in('id', deletedIds);
      if (error) throw new Error(formatSupabaseError(error, 'Failed to delete removed products'));
    }

    if (upsertedProducts.length > 0) {
      await upsertProductsSafe(upsertedProducts);
    }

    productsRef.current = updatedProducts;
    setProducts(updatedProducts);
    await logAction(
      'Inventory Update',
      `Updated ${changeCount} item(s) in inventory`,
      'inventory'
    );
  };

  const handleDeductProductIngredients = async (product: Product, unitQty: number) => {
    if (!product.ingredients || product.ingredients.length === 0 || unitQty <= 0) return;
    const deltas = calculateOrderIngredientsForProduct(product, unitQty);
    if (deltas.length === 0) return;
    await applyIngredientExpenseDeduction({
      deltas,
      contextLabel: `${product.name} (${unitQty} unit${unitQty === 1 ? '' : 's'})`,
    });
  };

  const handleMarkLowIngredientItemsUnavailable = async (productIds: string[]) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin' || productIds.length === 0) return;
    const targetIds = new Set(productIds);
    const nextProducts = productsRef.current.map((p) => {
      if (!targetIds.has(p.id) || p.isAvailable === false) return p;
      const status = getProductIngredientStatus(p, expensesRef.current);
      return {
        ...p,
        isAvailable: false,
        unavailableReason:
          status.reason || `${AUTO_LOW_REASON_PREFIX} Low or depleted ingredients`,
      };
    });
    await updateInventory(nextProducts);
  };

  const handleCalibrateStock = async (payload: {
    ingredientName: string;
    rawQuantity: number;
    inputUnit: 'g' | 'ml' | 'l';
    amountOverride?: number;
    notes?: string;
  }): Promise<{ deductedQty: number; unit: 'g' | 'ml'; amount: number; displayQty: string }> => {
    if (!currentUserRef.current || currentUserRef.current.role !== 'admin') {
      throw new Error('Only administrators can record stock calibration.');
    }
    const cleanName = payload.ingredientName.trim().slice(0, 80);
    const rawQty = Number(payload.rawQuantity);
    if (!cleanName) {
      throw new Error('Please select or enter an ingredient stock item.');
    }
    if (!Number.isFinite(rawQty) || rawQty <= 0) {
      throw new Error('Please enter a wasted quantity greater than 0.');
    }

    const targetUnit: 'g' | 'ml' = payload.inputUnit === 'g' ? 'g' : 'ml';
    const deductQty =
      payload.inputUnit === 'l'
        ? Math.round(rawQty * 1000 * 100) / 100
        : Math.round(rawQty * 100) / 100;

    if (deductQty <= 0) {
      throw new Error('Please enter a wasted quantity greater than 0.');
    }

    const pool = getIngredientExpenseSummary(expensesRef.current, cleanName);
    let costPerUnit = pool && pool.weightedCostPerGram > 0 ? pool.weightedCostPerGram : 0;
    if (costPerUnit <= 0) {
      const targetKey = normalizeIngredientKey(cleanName);
      for (const prod of productsRef.current) {
        for (const ing of prod.ingredients || []) {
          if (
            normalizeIngredientKey(ing.name) === targetKey &&
            ing.costPerGram &&
            ing.costPerGram > 0
          ) {
            costPerUnit = ing.costPerGram;
            break;
          }
        }
        if (costPerUnit > 0) break;
      }
    }

    const hasOverride =
      payload.amountOverride !== undefined &&
      Number.isFinite(Number(payload.amountOverride)) &&
      Number(payload.amountOverride) > 0;
    const computedCost = hasOverride
      ? Math.round(Number(payload.amountOverride) * 100) / 100
      : costPerUnit > 0
        ? Math.max(0.01, Math.round(deductQty * costPerUnit * 100) / 100)
        : 0;

    if (!Number.isFinite(computedCost) || computedCost <= 0) {
      throw new Error(
        'Please enter an expense cost greater than ₱0.00 so this calibration can be recorded in Expenses.'
      );
    }

    const displayQty =
      payload.inputUnit === 'l'
        ? `${Math.round(rawQty * 100) / 100}L (${formatGrams(deductQty, 'ml')})`
        : formatGrams(deductQty, targetUnit);

    await applyIngredientExpenseDeduction({
      deltas: [
        {
          name: cleanName,
          gramsDelta: deductQty,
          ...(targetUnit === 'ml' ? { unit: 'ml' as const } : {}),
          costPerGram: 0,
        },
      ],
      contextLabel: `Calibration Waste (${cleanName})`,
    });

    const now = Date.now();
    const cleanNotes = payload.notes?.trim()
      ? `Calibration waste: ${payload.notes.trim()}`.slice(0, 300)
      : `Calibration waste deducted (${displayQty})`;

    const calibrationExpense: Expense = {
      id: `EXP-CAL-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: `Calibration Waste: ${cleanName} (${displayQty})`.slice(0, 120),
      category: 'Ingredients',
      amount: computedCost,
      date: toDateKey(new Date()),
      notes: cleanNotes,
      recordedBy: (currentUserRef.current?.username || currentUser?.username || 'Admin').slice(0, 80),
      createdAt: now,
      ingredientName: cleanName,
      ...(targetUnit === 'ml' ? { unit: 'ml' as const } : {}),
      grams: deductQty,
      deductedGrams: deductQty,
      remainingGrams: 0,
      sourceOrderId: `CALIBRATION-${now}`,
    };

    await upsertExpensesSafe([calibrationExpense]);

    setExpenses((prev) => {
      const next = upsertListItem(prev, calibrationExpense, true);
      expensesRef.current = next;
      return next;
    });

    await logAction(
      'Calibration Recorded',
      `Deducted ${displayQty} of ${cleanName} as calibration expense (${formatCurrency(computedCost)})`,
      'inventory'
    );

    return {
      deductedQty: deductQty,
      unit: targetUnit,
      amount: computedCost,
      displayQty,
    };
  };

  // Automatically mark items Not Available when their tracked Expenses ingredients run out (or < 1 serving left),
  // and automatically restore availability when the ingredient is restocked in Record & Track Expenses.
  useEffect(() => {
    if (
      !isAuthReady ||
      isCustomerMode ||
      currentUser?.role !== 'admin' ||
      products.length === 0 ||
      expenses.length === 0 ||
      isSyncingIngredientAvailRef.current
    ) {
      return;
    }

    const changedProducts: Product[] = [];
    const nextProducts = products.map((product) => {
      if (!product.ingredients || product.ingredients.length === 0) return product;
      const status = getProductIngredientStatus(product, expenses);
      const producible = calculateProducibleStockFromExpenses(product, expenses);
      const nextStock = producible.hasTrackedExpenseStock
        ? producible.producibleUnits
        : product.stock;

      let updated: Product = { ...product, stock: nextStock };

      if (status.isOutOfIngredients) {
        updated = {
          ...updated,
          isAvailable: false,
          unavailableReason: status.reason,
        };
      } else {
        const wasAutoDisabledOut =
          product.isAvailable === false &&
          Boolean(product.unavailableReason?.startsWith(AUTO_OUT_REASON_PREFIX));
        const wasAutoDisabledLow =
          product.isAvailable === false &&
          Boolean(product.unavailableReason?.startsWith(AUTO_LOW_REASON_PREFIX)) &&
          !status.isLowIngredients;

        if (wasAutoDisabledOut || wasAutoDisabledLow) {
          delete updated.isAvailable;
          delete updated.unavailableReason;
        }
      }

      if (!areProductsEqual(product, updated)) {
        changedProducts.push(updated);
        return updated;
      }

      return product;
    });

    if (changedProducts.length === 0) return;

    isSyncingIngredientAvailRef.current = true;
    productsRef.current = nextProducts;
    setProducts(nextProducts);
    void upsertProductsSafe(changedProducts)
      .catch((err) => {
        console.error(formatSupabaseError(err, 'Failed to sync ingredient availability'));
      })
      .finally(() => {
        isSyncingIngredientAvailRef.current = false;
      });
  }, [isAuthReady, isCustomerMode, currentUser?.role, products, expenses, upsertProductsSafe]);

  const handleAddExpense = async (expense: Omit<Expense, 'id' | 'createdAt' | 'recordedBy'>) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') return;
    const expenseId = `EXP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const parsedGrams =
      expense.grams !== undefined && Number(expense.grams) > 0
        ? Math.round(Number(expense.grams) * 100) / 100
        : undefined;
    const resolvedRemaining =
      parsedGrams !== undefined
        ? expense.remainingGrams !== undefined
          ? Math.max(0, Math.round(Number(expense.remainingGrams) * 100) / 100)
          : parsedGrams
        : undefined;
    const resolvedDeducted =
      expense.deductedGrams !== undefined && Number(expense.deductedGrams) > 0
        ? Math.round(Number(expense.deductedGrams) * 100) / 100
        : undefined;

    const resolvedUnit = expense.unit === 'ml' ? ('ml' as const) : undefined;
    const newExpense: Expense = {
      id: expenseId,
      title: expense.title.trim().slice(0, 120),
      category: expense.category,
      amount: Math.max(0.01, Number(expense.amount) || 0),
      date: expense.date,
      ...(expense.notes?.trim() ? { notes: expense.notes.trim().slice(0, 300) } : {}),
      ...(expense.ingredientName?.trim()
        ? { ingredientName: expense.ingredientName.trim().slice(0, 80) }
        : parsedGrams !== undefined && expense.category === 'Ingredients'
          ? { ingredientName: expense.title.trim().slice(0, 80) }
          : {}),
      ...(parsedGrams !== undefined && resolvedUnit ? { unit: resolvedUnit } : {}),
      ...(parsedGrams !== undefined ? { grams: parsedGrams } : {}),
      ...(resolvedRemaining !== undefined ? { remainingGrams: resolvedRemaining } : {}),
      ...(resolvedDeducted !== undefined ? { deductedGrams: resolvedDeducted } : {}),
      ...(expense.sourceOrderId ? { sourceOrderId: expense.sourceOrderId } : {}),
      recordedBy: (currentUser?.username || 'Admin').slice(0, 80),
      createdAt: Date.now(),
    };

    await upsertExpensesSafe([newExpense]);

    setExpenses((prev) => {
      const next = upsertListItem(prev, newExpense, true);
      expensesRef.current = next;
      return next;
    });
    const unitLabel = resolvedUnit || 'g';
    await logAction(
      'Expense Recorded',
      `Added expense "${newExpense.title}" (${formatCurrency(newExpense.amount)}${parsedGrams ? `, ${parsedGrams}${unitLabel}` : ''})`,
      'transaction'
    );
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') return;
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to delete expense'));
    }
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    await logAction('Expense Deleted', `Removed expense record #${expenseId}`, 'transaction');
  };

  const handleSaveInventoryBalances = async (
    balances: Array<{
      productId: string;
      productName: string;
      category: string;
      unitCost: number;
      sellingPrice: number;
      beginningQty: number;
    }>
  ) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin' || balances.length === 0) return;

    const updatedAt = Date.now();
    const mappedBalances: InventoryBeginningBalance[] = balances.map((item) => {
      const cleanQty = Math.max(0, Number(item.beginningQty) || 0);
      const cleanCost = Math.max(0, Number(item.unitCost) || 0);
      const cleanPrice = Math.max(0, Number(item.sellingPrice) || 0);
      return {
        id: item.productId,
        productId: item.productId,
        productName: item.productName.slice(0, 120),
        category: item.category.slice(0, 80),
        unitCost: cleanCost,
        sellingPrice: cleanPrice,
        beginningQty: cleanQty,
        beginningValue: Math.round(cleanQty * cleanCost * 100) / 100,
        updatedAt,
      };
    });

    const { error } = await supabase.from('inventory_balances').upsert(
      mappedBalances.map((b) => ({
        id: b.id,
        product_id: b.productId,
        product_name: b.productName,
        category: b.category,
        unit_cost: b.unitCost,
        selling_price: b.sellingPrice,
        beginning_qty: b.beginningQty,
        beginning_value: b.beginningValue,
        updated_at: b.updatedAt,
      }))
    );

    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to save inventory balances'));
    }

    setInventoryBalances((prev) => {
      let next = [...prev];
      for (const item of mappedBalances) {
        next = upsertListItem(next, item);
      }
      return next;
    });

    await logAction(
      'Beginning Balances Updated',
      `Updated beginning inventory balances for ${balances.length} items`,
      'inventory'
    );
  };

  const handleAddSalesLoss = async (loss: Omit<SalesLoss, 'id' | 'createdAt' | 'recordedBy'>) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') return;
    const lossId = `LOSS-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newLoss: SalesLoss = {
      id: lossId,
      title: loss.title.trim().slice(0, 120),
      reason: loss.reason,
      ...(loss.productId ? { productId: loss.productId.slice(0, 128) } : {}),
      ...(loss.productName ? { productName: loss.productName.slice(0, 120) } : {}),
      quantity: Math.max(0, Number(loss.quantity) || 0),
      lossAmount: Math.max(0, Number(loss.lossAmount) || 0),
      date: loss.date,
      ...(loss.notes?.trim() ? { notes: loss.notes.trim().slice(0, 300) } : {}),
      recordedBy: (currentUser?.username || 'Admin').slice(0, 80),
      createdAt: Date.now(),
    };

    const { error } = await supabase.from('sales_losses').insert({
      id: newLoss.id,
      title: newLoss.title,
      reason: newLoss.reason,
      product_id: newLoss.productId ?? null,
      product_name: newLoss.productName ?? null,
      quantity: newLoss.quantity,
      loss_amount: newLoss.lossAmount,
      date: newLoss.date,
      notes: newLoss.notes ?? null,
      recorded_by: newLoss.recordedBy ?? null,
      created_at: newLoss.createdAt,
    });

    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to record sales loss'));
    }

    setSalesLosses((prev) => upsertListItem(prev, newLoss, true));
    await logAction(
      'Sales Loss Recorded',
      `Logged sales loss "${newLoss.title}" (${formatCurrency(newLoss.lossAmount)})`,
      'transaction'
    );
  };

  const handleDeleteSalesLoss = async (lossId: string) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') return;
    const { error } = await supabase.from('sales_losses').delete().eq('id', lossId);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to delete sales loss'));
    }
    setSalesLosses((prev) => prev.filter((l) => l.id !== lossId));
    await logAction('Sales Loss Deleted', `Removed sales loss record #${lossId}`, 'transaction');
  };

  const handleUpdateTables = async (updatedTables: Table[]) => {
    const existingMap = new Map<string, Table>(tables.map((t) => [t.id, t]));
    const nextIds = new Set(updatedTables.map((t) => t.id));

    const deletedIds = tables.filter((t) => !nextIds.has(t.id)).map((t) => t.id);
    const upsertedTables = updatedTables.filter((nextTable) => {
      const prevTable = existingMap.get(nextTable.id);
      return !prevTable || !areTablesEqual(prevTable, nextTable);
    });

    const changeCount = deletedIds.length + upsertedTables.length;
    if (changeCount === 0) return;

    if (deletedIds.length > 0) {
      const { error } = await supabase.from('tables').delete().in('id', deletedIds);
      if (error) throw new Error(formatSupabaseError(error, 'Failed to remove tables'));
    }

    if (upsertedTables.length > 0) {
      const { error } = await supabase.from('tables').upsert(upsertedTables.map(mapTableToDb));
      if (error) throw new Error(formatSupabaseError(error, 'Failed to update tables'));
    }

    setTables([...updatedTables].sort((a, b) => a.number - b.number));
    await logAction('Table Layout Update', `Updated ${changeCount} table(s) in floor plan`, 'table');
  };

  const handleManageOrder = (table: Table) => {
    setActiveTable(table);
    setCurrentView(View.POS);
  };

  const handleUpdateTableOrder = async (
    tableId: string,
    items: CartItem[],
    options?: {
      customerName?: string;
      notes?: string;
      type?: 'dine_in' | 'reservation';
      paymentMethod?: Order['paymentMethod'];
      paymentStatus?: Order['paymentStatus'];
      discountAmount?: number;
      discountDetails?: string;
      skipLiveOrderSync?: boolean;
    }
  ) => {
    const table = await findTableById(tableId);
    if (!table) return;

    const updateData: Partial<Table> = { activeOrder: items };
    if (items.length === 0) {
      updateData.status = 'Empty';
      updateData.occupiedSeats = 0;
    } else if (options?.type === 'reservation') {
      updateData.status = 'Reserved';
      updateData.occupiedSeats = computeDefaultOccupiedSeats(table);
    } else if (table.status === 'Empty') {
      updateData.status = 'Occupied';
      updateData.occupiedSeats = computeDefaultOccupiedSeats(table);
    }

    const { error: tableError } = await supabase
      .from('tables')
      .update(mapTableToDb(updateData))
      .eq('id', tableId);
    if (tableError) {
      throw new Error(formatSupabaseError(tableError, `Failed to update table ${tableId}`));
    }
    setTables((prev) => prev.map((t) => (t.id === tableId ? { ...t, ...updateData } : t)));

    if (options?.skipLiveOrderSync) return;

    const existingLiveOrder = orders.find(
      (o) => o.tableNumber === table.number && isActiveTableOrder(o)
    );

    if (items.length === 0) {
      if (existingLiveOrder) {
        await cancelOrderWithStockRestore(existingLiveOrder, existingLiveOrder.id);
      }
      return;
    }

    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const discount = options?.discountAmount || 0;
    const baseTotal = Math.max(0, subtotal * 1.12 - discount);

    if (existingLiveOrder) {
      let stockSyncFields: { stockDeducted?: boolean; stockDeductedItems?: Record<string, number> } = {};
      if (existingLiveOrder.stockDeducted && currentUserRef.current) {
        const { nextMap } = await syncOrderStockDeduction(
          items,
          existingLiveOrder.stockDeductedItems || {},
          { orderId: existingLiveOrder.id }
        );
        stockSyncFields = { stockDeducted: true, stockDeductedItems: nextMap };
      }
      const orderUpdates: Partial<Order> = {
        items,
        total: baseTotal + (existingLiveOrder.additionalAmount || 0),
        ...(options?.customerName ? { customerName: options.customerName } : {}),
        ...(options?.notes ? { notes: options.notes } : {}),
        ...(options?.type ? { type: options.type } : {}),
        ...(options?.paymentMethod ? { paymentMethod: options.paymentMethod } : {}),
        ...(options?.paymentStatus ? { paymentStatus: options.paymentStatus } : {}),
        ...(discount > 0 ? { discountAmount: discount, discountDetails: options?.discountDetails } : {}),
        ...stockSyncFields,
      };
      const { error: orderUpdErr } = await supabase
        .from('orders')
        .update(mapOrderToDb(orderUpdates))
        .eq('id', existingLiveOrder.id);
      if (orderUpdErr) {
        throw new Error(formatSupabaseError(orderUpdErr, `Failed to update order ${existingLiveOrder.id}`));
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === existingLiveOrder.id ? { ...o, ...orderUpdates } : o))
      );
      return;
    }

    const orderId = `TBL-${table.number}-${Date.now().toString().slice(-6)}`;
    knownOrderIdsRef.current.add(orderId);
    const newLiveOrder: Order = {
      id: orderId,
      items,
      total: baseTotal,
      timestamp: Date.now(),
      paymentMethod: options?.paymentMethod || 'cash',
      paymentStatus: options?.paymentStatus || 'pending',
      status: 'completed',
      customerName: options?.customerName?.trim() || `Table ${table.number} Guest`,
      notes:
        options?.notes?.trim() ||
        `Table ${table.number} ${options?.type === 'reservation' ? 'Reservation' : 'Dine In'} order`,
      type: options?.type || 'dine_in',
      tableNumber: table.number,
      customerOrderStatus: 'pending',
      ...(discount > 0 ? { discountAmount: discount, discountDetails: options?.discountDetails } : {}),
      uid: currentUserRef.current?.uid,
      processedBy: currentUser?.username || 'System',
    };

    const { error: insertErr } = await supabase.from('orders').upsert(mapOrderToDb(newLiveOrder));
    if (insertErr) {
      throw new Error(formatSupabaseError(insertErr, `Failed to create live order ${orderId}`));
    }
    setOrders((prev) => upsertListItem(prev, newLiveOrder, true));

    await logAction(
      'Table Order Confirmed',
      `Order ${orderId} synced for Table ${table.number} (${formatCurrency(baseTotal)})`,
      'transaction'
    );
  };

  const handleUpdateUser = async (updatedData: Partial<User>) => {
    if (!currentUserRef.current) return;
    const uid = currentUserRef.current.uid;
    const { error } = await supabase
      .from('users')
      .update(mapUserToDb(updatedData))
      .eq('uid', uid);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to update profile'));
    }
    await logAction(
      'Profile Update',
      `User updated their profile: ${Object.keys(updatedData).join(', ')}`,
      'profile'
    );
    setCurrentUser((prev) => (prev ? { ...prev, ...updatedData } : null));
  };

  const handleAdminAddUser = async (newUser: User) => {
    if (!currentUserRef.current || currentUser?.role !== 'admin') return;

    const email = newUser.email?.trim() || '';
    const password = newUser.password || Math.random().toString(36).slice(-10);

    const { data: signUpData, error: signUpError } = await supabaseAuthHelper.auth.signUp({
      email,
      password,
      options: {
        data: {
          username: newUser.username,
          role: newUser.role,
        },
      },
    });

    if (signUpError) {
      if (signUpError.message.toLowerCase().includes('already registered')) {
        throw new Error('EMAIL_EXISTS');
      }
      throw new Error(signUpError.message || 'Failed to create Auth account');
    }

    const createdAuthUser = signUpData.user;
    if (!createdAuthUser) {
      throw new Error('Failed to create Auth account');
    }
    if (Array.isArray(createdAuthUser.identities) && createdAuthUser.identities.length === 0) {
      throw new Error('EMAIL_EXISTS');
    }

    const newUid = createdAuthUser.id;
    const profile: User = {
      uid: newUid,
      username: newUser.username,
      role: newUser.role,
      email,
    };

    const { error: profileError } = await supabase
      .from('users')
      .upsert(mapUserToDb(profile));
    if (profileError) {
      throw new Error(formatSupabaseError(profileError, 'Failed to save user profile'));
    }

    setUsers((prev) => [...prev, profile].sort((a, b) => a.username.localeCompare(b.username)));

    const emailContent = `
      Hello ${newUser.username},

      You have been added as a ${newUser.role} to the MPSU Espresso system.

      Your login details:
      Email: ${email}
      Password: ${password}

      Please log in at: ${window.location.origin}

      For security, please change your password after your first login.
    `;

    await supabase.from('notifications').insert({
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      recipient: email,
      subject: 'Your MPSU Espresso Account Details',
      content: emailContent,
      timestamp: Date.now(),
      status: 'sent_mock',
    });

    await logAction(
      'User Created',
      `Admin created user: ${newUser.username} (${newUser.role})`,
      'system'
    );
  };

  const handleAdminUpdateUser = async (uid: string, updatedData: Partial<User>) => {
    const { uid: _ignored, password: _ignoredPwd, ...rest } = updatedData;
    const { error } = await supabase
      .from('users')
      .update(mapUserToDb(rest))
      .eq('uid', uid);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to update user'));
    }
    setUsers((prev) =>
      prev
        .map((u) => (u.uid === uid ? { ...u, ...rest } : u))
        .sort((a, b) => a.username.localeCompare(b.username))
    );
    await logAction(
      'User Updated',
      `Admin updated user ${uid}: ${Object.keys(rest).join(', ')}`,
      'system'
    );
  };

  const handleAdminDeleteUser = async (uid: string) => {
    const { error } = await supabase.from('users').delete().eq('uid', uid);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to delete user'));
    }
    setUsers((prev) => prev.filter((u) => u.uid !== uid));
    await logAction('User Deleted', `Admin deleted user ${uid}`, 'system');
  };

  const handleToggleOrderSoundMute = () => {
    void unlockOrderNotificationAudio();
    setIsOrderSoundMuted((prev) => !prev);
  };

  const handleSelectOrderChime = (chimeId: ChimeId): Promise<boolean> => {
    setSelectedOrderChime(chimeId);
    selectedOrderChimeRef.current = chimeId;
    saveChimeId(chimeId);
    return playNewOrderChime(chimeId);
  };

  const handleTestOrderSound = (chimeId?: ChimeId): Promise<boolean> => {
    return playNewOrderChime(chimeId || selectedOrderChimeRef.current);
  };

  const navigateSalesView = (targetView: View) => {
    if (targetView === View.DAILY_SALES) {
      setSelectedDailySalesDate(null);
    }
    setCurrentView(targetView);
  };

  if (isCustomerMode) {
    return (
      <CustomerOrder
        tableNumber={tableNumber}
        products={products}
        orders={orders}
        tables={tables}
        onPlaceOrder={handlePlaceCustomerOrder}
        onProceedOrder={handleProceedCustomerOrder}
        onCancelOrder={handleCancelCustomerOrder}
        onAddToExistingOrder={handleAddCustomerOrderItems}
        onSelectPaymentMethod={handleSelectCustomerPaymentMethod}
        onUpdateOrderPayment={handleUpdateOrderPayment}
      />
    );
  }

  if (isLoading) return <LoadingScreen />;

  if (!currentUser) {
    return <Login />;
  }

  const isAdmin = currentUser.role === 'admin';

  return (
    <ErrorBoundary>
      <div className="flex h-screen bg-white overflow-hidden">
        <Sidebar
          currentView={currentView}
          onViewChange={(view) => {
            if (!isViewAllowedForUser(view, currentUser)) {
              setCurrentView(View.DASHBOARD);
              setActiveTable(null);
              return;
            }
            setCurrentView(view);
            if (view !== View.POS) setActiveTable(null);
          }}
          onLogout={handleLogout}
          user={currentUser}
        />
        <main className="flex-1 min-w-0 h-full overflow-hidden bg-white">
          {currentView === View.DASHBOARD && (
            <Dashboard
              orders={orders}
              inventory={products}
              expenses={isAdmin ? expenses : []}
              tables={tables}
              user={currentUser}
              onUpdateOrderStatus={handleUpdateCustomerOrderStatus}
              onUpdateOrderAdditionalAmount={handleUpdateOrderAdditionalAmount}
              onConfirmCashPayment={(orderId, paymentOptions) =>
                handleUpdateOrderPayment(orderId, 'cash', undefined, paymentOptions)
              }
              onMergeTables={handleMergeTables}
              onSplitTable={handleSplitTable}
              isOrderSoundMuted={isOrderSoundMuted}
              onToggleOrderSoundMute={handleToggleOrderSoundMute}
              onTestOrderSound={handleTestOrderSound}
              selectedOrderChime={selectedOrderChime}
              onSelectOrderChime={handleSelectOrderChime}
              onOpenRestockExpenses={(ingredientName) => {
                setExpensePrefillIngredient(ingredientName || null);
                setCurrentView(View.EXPENSES);
              }}
              onViewUnavailableInventory={() => {
                setInventoryLaunchIntent({ stockFilter: 'Not Available' });
                setCurrentView(View.INVENTORY);
              }}
              onMarkLowIngredientItemsUnavailable={handleMarkLowIngredientItemsUnavailable}
              onCalibrateStock={isAdmin ? handleCalibrateStock : undefined}
            />
          )}
          {currentView === View.POS && (
            <POS
              products={products}
              expenses={isAdmin ? expenses : []}
              onCompleteOrder={handleCompleteOrder}
              initialTable={activeTable}
              onUpdateTableOrder={handleUpdateTableOrder}
              cart={cart}
              setCart={setCart}
              tables={tables}
            />
          )}
          {currentView === View.TABLES && isAdmin && (
            <Tables
              tables={tables}
              orders={orders}
              onUpdateTables={handleUpdateTables}
              onCompleteOrder={handleCompleteOrder}
              onManageOrder={handleManageOrder}
              onUpdateTableOrder={handleUpdateTableOrder}
              onSyncTableQrOrders={handleSyncTableQrOrders}
              cart={cart}
              onUpdateCart={setCart}
            />
          )}
          {currentView === View.TRANSACTIONS && isAdmin && (
            <Transactions
              orders={orders}
              user={currentUser}
              onViewSalesPage={navigateSalesView}
            />
          )}
          {currentView === View.TOTAL_REVENUE && isAdmin && (
            <TotalRevenueSummary
              orders={orders}
              products={products}
              expenses={expenses}
              inventoryBalances={inventoryBalances}
              salesLosses={salesLosses}
              user={currentUser}
              onBack={() => setCurrentView(View.TRANSACTIONS)}
              onNavigateView={navigateSalesView}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              onSaveInventoryBalances={handleSaveInventoryBalances}
              onAddSalesLoss={handleAddSalesLoss}
              onDeleteSalesLoss={handleDeleteSalesLoss}
            />
          )}
          {currentView === View.DAILY_SALES && isAdmin && (
            <TodaysSales
              orders={orders}
              initialDate={selectedDailySalesDate}
              onBack={() => {
                setSelectedDailySalesDate(null);
                setCurrentView(View.TRANSACTIONS);
              }}
              onNavigateView={navigateSalesView}
            />
          )}
          {currentView === View.WEEKLY_SALES && isAdmin && (
            <WeeklySales
              orders={orders}
              onBack={() => setCurrentView(View.TRANSACTIONS)}
              onNavigateView={navigateSalesView}
              onInspectDay={(dateKey) => {
                setSelectedDailySalesDate(dateKey);
                setCurrentView(View.DAILY_SALES);
              }}
            />
          )}
          {currentView === View.MONTHLY_SALES && isAdmin && (
            <MonthlySales
              orders={orders}
              onBack={() => setCurrentView(View.TRANSACTIONS)}
              onNavigateView={navigateSalesView}
              onInspectDay={(dateKey) => {
                setSelectedDailySalesDate(dateKey);
                setCurrentView(View.DAILY_SALES);
              }}
            />
          )}
          {currentView === View.INVENTORY && isAdmin && (
            <Inventory
              products={products}
              onUpdateProducts={updateInventory}
              expenses={expenses}
              onOpenExpensesPage={(ingredientName) => {
                setExpensePrefillIngredient(ingredientName || null);
                setCurrentView(View.EXPENSES);
              }}
              onDeductProductIngredients={handleDeductProductIngredients}
              launchIntent={inventoryLaunchIntent}
              onConsumeLaunchIntent={() => setInventoryLaunchIntent(null)}
            />
          )}
          {currentView === View.EXPENSES && isAdmin && (
            <Expenses
              products={products}
              expenses={expenses}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              onUpdateProducts={updateInventory}
              onBackToInventory={() => setCurrentView(View.INVENTORY)}
              prefillIngredientName={expensePrefillIngredient}
              onConsumePrefill={() => setExpensePrefillIngredient(null)}
            />
          )}
          {currentView === View.HISTORY && isAdmin && (
            <SalesAnalytics
              orders={orders}
              products={products}
              expenses={expenses}
              inventoryBalances={inventoryBalances}
              salesLosses={salesLosses}
              user={currentUser}
              onAddSalesLoss={handleAddSalesLoss}
              onDeleteSalesLoss={handleDeleteSalesLoss}
            />
          )}
          {currentView === View.SETTINGS && isAdmin && (
            <Settings
              theme={theme}
              onThemeChange={setTheme}
              onExportBackup={handleExportDatabaseBackup}
              onImportBackup={handleImportDatabaseBackup}
              onResetToDefault={handleResetToDefault}
              auditLogs={auditLogs}
              users={users}
              onAddUser={handleAdminAddUser}
              onUpdateUser={handleAdminUpdateUser}
              onDeleteUser={handleAdminDeleteUser}
              currentAdminId={currentUser.uid}
            />
          )}
          {currentView === View.PROFILE && isAdmin && (
            <ProfileManagement user={currentUser} onUpdateUser={handleUpdateUser} />
          )}
          {!isViewAllowedForUser(currentView, currentUser) && (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <Lock className="w-16 h-16 mb-4 opacity-20" />
              <h2 className="text-xl font-bold">Access Restricted</h2>
              <p>This section is available for administrators only.</p>
            </div>
          )}
        </main>
      </div>

      {newOrderAlert && (
        <div
          role="alert"
          className="fixed top-5 right-5 z-[9990] max-w-sm w-[calc(100%-2.5rem)] bg-gradient-to-br from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-2xl shadow-2xl border border-lime-400/30 p-4 animate-scale-up"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-lime-400/20 border border-lime-300/30 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 text-lime-300" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-white tracking-tight">New Customer Order!</p>
                <button
                  type="button"
                  onClick={() => setNewOrderAlert(null)}
                  aria-label="Dismiss new order notification"
                  className="p-1 rounded-lg text-lime-100/70 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-lime-100/90 mt-0.5 truncate">
                #{newOrderAlert.id.slice(0, 8).toUpperCase()} ·{' '}
                {newOrderAlert.customerName ||
                  (newOrderAlert.tableNumber !== undefined
                    ? `Table ${newOrderAlert.tableNumber}`
                    : 'Walk-in Guest')}
              </p>
              <div className="flex items-center gap-2 mt-2 text-[11px] font-semibold">
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-lime-100">
                  {newOrderAlert.type === 'takeout'
                    ? 'Takeout'
                    : newOrderAlert.type === 'reservation'
                      ? 'Reserved'
                      : 'Dine In'}
                  {newOrderAlert.tableNumber !== undefined ? ` · T${newOrderAlert.tableNumber}` : ''}
                </span>
                <span className="text-lime-300 tabular-nums">
                  {formatCurrency(newOrderAlert.total)}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentView(View.DASHBOARD);
                    setNewOrderAlert(null);
                  }}
                  className="flex-1 py-1.5 px-3 rounded-xl bg-lime-400 hover:bg-lime-300 text-slate-950 text-xs font-bold transition-colors"
                >
                  View Live Orders
                </button>
                <button
                  type="button"
                  onClick={() => setNewOrderAlert(null)}
                  className="py-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {permissionSetupError && isAdmin && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 border border-slate-200 animate-scale-up max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Supabase Permissions Setup Needed</h2>
                  <p className="text-xs text-slate-500">
                    Run these GRANT statements once in your Supabase Dashboard SQL Editor, then click Retry.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPermissionSetupError(null)}
                aria-label="Dismiss permission setup modal"
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="bg-slate-950 text-lime-200 text-xs p-4 rounded-xl overflow-auto custom-scrollbar max-h-64 font-mono leading-relaxed mb-4">
              {SUPABASE_GRANT_SQL}
            </pre>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(SUPABASE_GRANT_SQL);
                  setCopiedGrantSql(true);
                  window.setTimeout(() => setCopiedGrantSql(false), 2000);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-sm font-semibold transition-colors"
              >
                {copiedGrantSql ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedGrantSql ? 'Copied SQL' : 'Copy SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPermissionSetupError(null);
                  setDbSyncEpoch((n) => n + 1);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-xl text-sm font-bold transition-colors shadow-sm"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Connection</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showLogoutConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 animate-scale-up border border-slate-200">
            <h2 className="text-xl font-bold text-slate-800 mb-2">Confirm Logout</h2>
            <p className="text-slate-600 mb-6">
              Are you sure you want to log out of the system?
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors font-medium"
              >
                Cancel
              </button>
              <button
                onClick={executeLogout}
                className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-lg transition-colors font-medium"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </ErrorBoundary>
  );
};

export default App;
