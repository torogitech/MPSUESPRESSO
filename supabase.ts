/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import type {
  AuditLog,
  Expense,
  InventoryBeginningBalance,
  Order,
  Product,
  ProductIngredient,
  SalesLoss,
  Table,
  User,
} from './types';
import {
  PRODUCT_ING_TAG_PREFIX,
  PRODUCT_AVAIL_TAG_PREFIX,
  EXPENSE_META_TAG_PREFIX,
  sanitizeIngredientsList,
  extractTaggedJsonBlock,
  splitProductDescriptionAndIngredients,
} from './utils/ingredientHelpers';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY environment variables.');
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Non-persisting client for admin user creation & current-password verification
// so the active admin/user session is never overwritten.
export const supabaseAuthHelper = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

export const formatSupabaseError = (error: unknown, context?: string): string => {
  if (!error) return 'Unknown database error';
  const errObj = error as { message?: string; details?: string; hint?: string; code?: string };
  const parts = [errObj.message, errObj.details, errObj.hint].filter(Boolean);
  const msg = parts.length > 0 ? parts.join(' — ') : String(error);
  return context ? `${context}: ${msg}` : msg;
};

export const isSupabasePermissionError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string };
  return (
    errObj.code === '42501' ||
    Boolean(errObj.message && errObj.message.toLowerCase().includes('permission denied'))
  );
};

export const isMissingColumnError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string; details?: string };
  const msg = `${errObj.message || ''} ${errObj.details || ''}`.toLowerCase();
  return (
    errObj.code === 'PGRST204' ||
    errObj.code === '42703' ||
    msg.includes('schema cache') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
};

const TAG_END = ']]';

// -------------------- Row Mappers (DB snake_case <-> App camelCase) --------------------

export const mapUserFromDb = (row: Record<string, any>): User => ({
  uid: String(row.uid),
  username: String(row.username || 'User'),
  role: row.role === 'admin' ? 'admin' : 'staff',
  ...(row.email ? { email: String(row.email) } : {}),
  ...(row.photo_url ? { photoURL: String(row.photo_url) } : {}),
});

export const mapUserToDb = (user: Partial<User>): Record<string, any> => {
  const payload: Record<string, any> = {};
  if (user.uid !== undefined) payload.uid = user.uid;
  if (user.username !== undefined) payload.username = user.username;
  if (user.role !== undefined) payload.role = user.role;
  if (user.email !== undefined) payload.email = user.email;
  if (user.photoURL !== undefined) payload.photo_url = user.photoURL;
  return payload;
};

export const mapProductFromDb = (row: Record<string, any>): Product => {
  const { cleanDescription, ingredients: resolvedIngredients, taggedAvailability } =
    splitProductDescriptionAndIngredients(
      row.description,
      Array.isArray(row.ingredients) ? (row.ingredients as ProductIngredient[]) : undefined
    );

  const cleanDesc =
    row.description !== undefined && row.description !== null ? cleanDescription : undefined;

  const hasNativeAvail = row.is_available !== undefined && row.is_available !== null;
  const resolvedAvailable = hasNativeAvail
    ? Boolean(row.is_available)
    : taggedAvailability?.isAvailable !== undefined
      ? Boolean(taggedAvailability.isAvailable)
      : true;

  const resolvedReason =
    row.unavailable_reason !== undefined && row.unavailable_reason !== null
      ? String(row.unavailable_reason).trim()
      : taggedAvailability?.unavailableReason
        ? String(taggedAvailability.unavailableReason).trim()
        : '';

  return {
    id: String(row.id),
    name: String(row.name || ''),
    price: Number(row.price) || 0,
    category: String(row.category || ''),
    image: String(row.image || ''),
    stock: Number(row.stock) || 0,
    ...(cleanDesc !== undefined && cleanDesc !== '' ? { description: cleanDesc } : {}),
    ...(resolvedIngredients.length > 0 ? { ingredients: resolvedIngredients } : {}),
    ...(resolvedAvailable === false ? { isAvailable: false } : {}),
    ...(resolvedReason ? { unavailableReason: resolvedReason } : {}),
  };
};

export const mapProductToDb = (
  product: Partial<Product> & { id?: string },
  includeNativeIngredientsColumn = true,
  includeNativeAvailabilityColumns = true
): Record<string, any> => {
  const payload: Record<string, any> = {};
  if (product.id !== undefined) payload.id = product.id;
  if (product.name !== undefined) payload.name = product.name;
  if (product.price !== undefined) payload.price = Number(product.price) || 0;
  if (product.category !== undefined) payload.category = product.category;
  if (product.image !== undefined) payload.image = product.image;
  if (product.stock !== undefined) payload.stock = Math.max(0, Math.round(Number(product.stock) || 0));

  const cleanIngredients = sanitizeIngredientsList(product.ingredients);
  const cleanDescription =
    product.description !== undefined
      ? splitProductDescriptionAndIngredients(product.description).cleanDescription
      : '';

  const isUnavailable = product.isAvailable === false;
  const cleanReason = (product.unavailableReason || '').trim().slice(0, 160);

  if (includeNativeIngredientsColumn) {
    if (product.description !== undefined) payload.description = cleanDescription;
    if (product.ingredients !== undefined) payload.ingredients = cleanIngredients;
  }

  if (includeNativeAvailabilityColumns) {
    payload.is_available = !isUnavailable;
    payload.unavailable_reason = isUnavailable && cleanReason ? cleanReason : null;
  }

  const descTags: string[] = [];
  if (!includeNativeIngredientsColumn && cleanIngredients.length > 0) {
    descTags.push(`${PRODUCT_ING_TAG_PREFIX}${JSON.stringify(cleanIngredients)}${TAG_END}`);
  }
  if (!includeNativeAvailabilityColumns && isUnavailable) {
    descTags.push(
      `${PRODUCT_AVAIL_TAG_PREFIX}${JSON.stringify({
        isAvailable: false,
        ...(cleanReason ? { unavailableReason: cleanReason } : {}),
      })}${TAG_END}`
    );
  }

  if (descTags.length > 0) {
    const baseDesc = cleanDescription || '';
    payload.description = baseDesc ? `${baseDesc}\n${descTags.join('\n')}` : descTags.join('\n');
  } else if (!includeNativeIngredientsColumn || !includeNativeAvailabilityColumns) {
    if (product.description !== undefined || !includeNativeIngredientsColumn) {
      payload.description = cleanDescription;
    }
  }

  return payload;
};

export const mapTableFromDb = (row: Record<string, any>): Table => ({
  id: String(row.id),
  number: Number(row.number) || 0,
  ...(row.name ? { name: String(row.name) } : {}),
  seats: Number(row.seats) || 4,
  occupiedSeats: Number(row.occupied_seats) || 0,
  status:
    row.status === 'Occupied' || row.status === 'Reserved' || row.status === 'Empty'
      ? row.status
      : 'Empty',
  activeOrder: Array.isArray(row.active_order) ? row.active_order : [],
});

export const mapTableToDb = (table: Partial<Table> & { id?: string }): Record<string, any> => {
  const payload: Record<string, any> = {};
  if (table.id !== undefined) payload.id = table.id;
  if (table.number !== undefined) payload.number = Number(table.number);
  if (table.name !== undefined) payload.name = table.name || null;
  if (table.seats !== undefined) payload.seats = Number(table.seats) || 4;
  if (table.occupiedSeats !== undefined) payload.occupied_seats = Number(table.occupiedSeats) || 0;
  if (table.status !== undefined) payload.status = table.status;
  if (table.activeOrder !== undefined) payload.active_order = table.activeOrder || [];
  return payload;
};

const sanitizePaymentDetails = (details: Order['paymentDetails'] | undefined) => {
  if (!details) return undefined;
  const digits = String(details.accountNumber || '').replace(/\s+/g, '');
  const maskedAccount =
    digits.length > 4 ? `****${digits.slice(-4)}` : digits;
  return {
    cardholderName: String(details.cardholderName || ''),
    accountNumber: maskedAccount,
    expirationDate: '',
    cvv: '',
  };
};

export const mapOrderFromDb = (row: Record<string, any>): Order => ({
  id: String(row.id),
  items: Array.isArray(row.items) ? row.items : [],
  total: Number(row.total) || 0,
  timestamp: Number(row.timestamp) || Date.now(),
  paymentMethod: row.payment_method || 'cash',
  ...(row.payment_status ? { paymentStatus: row.payment_status } : {}),
  status: row.status === 'cancelled' ? 'cancelled' : 'completed',
  ...(row.customer_name ? { customerName: String(row.customer_name) } : {}),
  ...(row.notes ? { notes: String(row.notes) } : {}),
  ...(row.payment_details ? { paymentDetails: row.payment_details } : {}),
  ...(row.discount_amount !== undefined && row.discount_amount !== null
    ? { discountAmount: Number(row.discount_amount) }
    : {}),
  ...(row.discount_details ? { discountDetails: String(row.discount_details) } : {}),
  ...(row.additional_amount !== undefined && row.additional_amount !== null
    ? { additionalAmount: Number(row.additional_amount) }
    : {}),
  ...(row.amount_tendered !== undefined && row.amount_tendered !== null
    ? { amountTendered: Number(row.amount_tendered) }
    : {}),
  ...(row.change_amount !== undefined && row.change_amount !== null
    ? { changeAmount: Number(row.change_amount) }
    : {}),
  ...(row.uid ? { uid: String(row.uid) } : {}),
  ...(row.processed_by ? { processedBy: String(row.processed_by) } : {}),
  ...(row.table_number !== undefined && row.table_number !== null
    ? { tableNumber: Number(row.table_number) }
    : {}),
  ...(row.customer_order_status ? { customerOrderStatus: row.customer_order_status } : {}),
  ...(row.cancel_deadline !== undefined && row.cancel_deadline !== null
    ? { cancelDeadline: Number(row.cancel_deadline) }
    : {}),
  ...(row.type ? { type: row.type } : {}),
  ...(row.stock_deducted !== undefined && row.stock_deducted !== null
    ? { stockDeducted: Boolean(row.stock_deducted) }
    : {}),
  ...(row.stock_deducted_items ? { stockDeductedItems: row.stock_deducted_items } : {}),
});

export const mapOrderToDb = (order: Partial<Order> & { id?: string }): Record<string, any> => {
  const payload: Record<string, any> = {};
  if (order.id !== undefined) payload.id = order.id;
  if (order.items !== undefined) payload.items = order.items;
  if (order.total !== undefined) payload.total = Number(order.total) || 0;
  if (order.timestamp !== undefined) payload.timestamp = Number(order.timestamp) || Date.now();
  if (order.paymentMethod !== undefined) payload.payment_method = order.paymentMethod;
  if (order.paymentStatus !== undefined) payload.payment_status = order.paymentStatus;
  if (order.status !== undefined) payload.status = order.status;
  if (order.customerName !== undefined) payload.customer_name = order.customerName;
  if (order.notes !== undefined) payload.notes = order.notes;
  if (order.paymentDetails !== undefined) {
    payload.payment_details = sanitizePaymentDetails(order.paymentDetails);
  }
  if (order.discountAmount !== undefined) payload.discount_amount = Number(order.discountAmount);
  if (order.discountDetails !== undefined) payload.discount_details = order.discountDetails;
  if (order.additionalAmount !== undefined) payload.additional_amount = Number(order.additionalAmount);
  if (order.amountTendered !== undefined) payload.amount_tendered = Number(order.amountTendered);
  if (order.changeAmount !== undefined) payload.change_amount = Number(order.changeAmount);
  if (order.uid !== undefined) payload.uid = order.uid;
  if (order.processedBy !== undefined) payload.processed_by = order.processedBy;
  if (order.tableNumber !== undefined) payload.table_number = Number(order.tableNumber);
  if (order.customerOrderStatus !== undefined) payload.customer_order_status = order.customerOrderStatus;
  if (order.cancelDeadline !== undefined) payload.cancel_deadline = Number(order.cancelDeadline);
  if (order.type !== undefined) payload.type = order.type;
  if (order.stockDeducted !== undefined) payload.stock_deducted = Boolean(order.stockDeducted);
  if (order.stockDeductedItems !== undefined) payload.stock_deducted_items = order.stockDeductedItems;
  return payload;
};

export const mapAuditLogFromDb = (row: Record<string, any>): AuditLog => ({
  id: String(row.id),
  timestamp: Number(row.timestamp) || Date.now(),
  action: String(row.action || ''),
  details: String(row.details || ''),
  user: row.user_info || { uid: '', username: 'System', role: 'staff' },
  category: row.category || 'system',
});

export const mapExpenseFromDb = (row: Record<string, any>): Expense => {
  const extracted = extractTaggedJsonBlock<{
    ingredientName?: string;
    grams?: number;
    unit?: 'g' | 'ml';
    remainingGrams?: number;
    deductedGrams?: number;
    sourceOrderId?: string;
  }>(row.notes, EXPENSE_META_TAG_PREFIX);

  const meta = extracted.data || {};
  const ingredientName =
    row.ingredient_name !== undefined && row.ingredient_name !== null
      ? String(row.ingredient_name)
      : meta.ingredientName;
  const grams =
    row.grams !== undefined && row.grams !== null ? Number(row.grams) : meta.grams;
  const rawUnit = row.unit !== undefined && row.unit !== null ? String(row.unit) : meta.unit;
  const unit: Expense['unit'] = rawUnit === 'ml' ? 'ml' : rawUnit === 'g' ? 'g' : undefined;
  const remainingGrams =
    row.remaining_grams !== undefined && row.remaining_grams !== null
      ? Number(row.remaining_grams)
      : meta.remainingGrams;
  const deductedGrams =
    row.deducted_grams !== undefined && row.deducted_grams !== null
      ? Number(row.deducted_grams)
      : meta.deductedGrams;
  const sourceOrderId =
    row.source_order_id !== undefined && row.source_order_id !== null
      ? String(row.source_order_id)
      : meta.sourceOrderId;

  const cleanNotes = extracted.cleanText;

  return {
    id: String(row.id),
    title: String(row.title || ''),
    category: row.category || 'Other',
    amount: Number(row.amount) || 0,
    date: String(row.date || ''),
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    ...(row.recorded_by ? { recordedBy: String(row.recorded_by) } : {}),
    createdAt: Number(row.created_at) || Date.now(),
    ...(ingredientName ? { ingredientName } : {}),
    ...(grams !== undefined && Number.isFinite(grams) && grams > 0 ? { grams } : {}),
    ...(unit ? { unit } : {}),
    ...(remainingGrams !== undefined && Number.isFinite(remainingGrams)
      ? { remainingGrams }
      : {}),
    ...(deductedGrams !== undefined && Number.isFinite(deductedGrams) && deductedGrams > 0
      ? { deductedGrams }
      : {}),
    ...(sourceOrderId ? { sourceOrderId } : {}),
  };
};

export const mapExpenseToDb = (
  expense: Partial<Expense> & { id?: string },
  includeNativeIngredientColumns = true
): Record<string, any> => {
  const cleanNotes =
    expense.notes !== undefined && expense.notes !== null
      ? extractTaggedJsonBlock(expense.notes, EXPENSE_META_TAG_PREFIX).cleanText
      : '';

  const meta: Record<string, unknown> = {};
  if (expense.ingredientName) meta.ingredientName = expense.ingredientName;
  if (expense.grams !== undefined && expense.grams > 0) meta.grams = expense.grams;
  if (expense.unit === 'ml') meta.unit = 'ml';
  if (expense.remainingGrams !== undefined) meta.remainingGrams = expense.remainingGrams;
  if (expense.deductedGrams !== undefined && expense.deductedGrams > 0) {
    meta.deductedGrams = expense.deductedGrams;
  }
  if (expense.sourceOrderId) meta.sourceOrderId = expense.sourceOrderId;

  const hasMeta = Object.keys(meta).length > 0;

  const payload: Record<string, any> = {
    ...(expense.id !== undefined ? { id: expense.id } : {}),
    ...(expense.title !== undefined ? { title: expense.title } : {}),
    ...(expense.category !== undefined ? { category: expense.category } : {}),
    ...(expense.amount !== undefined ? { amount: Number(expense.amount) || 0 } : {}),
    ...(expense.date !== undefined ? { date: expense.date } : {}),
    ...(expense.recordedBy !== undefined ? { recorded_by: expense.recordedBy ?? null } : {}),
    ...(expense.createdAt !== undefined ? { created_at: Number(expense.createdAt) || Date.now() } : {}),
  };

  if (includeNativeIngredientColumns) {
    const unitTag =
      expense.unit === 'ml'
        ? `${EXPENSE_META_TAG_PREFIX}${JSON.stringify({ unit: 'ml' })}${TAG_END}`
        : '';
    payload.notes = unitTag
      ? cleanNotes
        ? `${cleanNotes}\n${unitTag}`
        : unitTag
      : cleanNotes || null;
    payload.ingredient_name = expense.ingredientName ?? null;
    payload.grams = expense.grams ?? null;
    payload.remaining_grams = expense.remainingGrams ?? null;
    payload.deducted_grams = expense.deductedGrams ?? null;
    payload.source_order_id = expense.sourceOrderId ?? null;
  } else {
    const tagBlock = hasMeta
      ? `${EXPENSE_META_TAG_PREFIX}${JSON.stringify(meta)}${TAG_END}`
      : '';
    payload.notes = tagBlock
      ? cleanNotes
        ? `${cleanNotes}\n${tagBlock}`
        : tagBlock
      : cleanNotes || null;
  }

  return payload;
};

export const mapBalanceFromDb = (row: Record<string, any>): InventoryBeginningBalance => ({
  id: String(row.id),
  productId: String(row.product_id),
  productName: String(row.product_name || ''),
  category: String(row.category || ''),
  unitCost: Number(row.unit_cost) || 0,
  sellingPrice: Number(row.selling_price) || 0,
  beginningQty: Number(row.beginning_qty) || 0,
  beginningValue: Number(row.beginning_value) || 0,
  updatedAt: Number(row.updated_at) || Date.now(),
});

export const mapSalesLossFromDb = (row: Record<string, any>): SalesLoss => ({
  id: String(row.id),
  title: String(row.title || ''),
  reason: row.reason || 'Other',
  ...(row.product_id ? { productId: String(row.product_id) } : {}),
  ...(row.product_name ? { productName: String(row.product_name) } : {}),
  quantity: Number(row.quantity) || 0,
  lossAmount: Number(row.loss_amount) || 0,
  date: String(row.date || ''),
  ...(row.notes ? { notes: String(row.notes) } : {}),
  ...(row.recorded_by ? { recordedBy: String(row.recorded_by) } : {}),
  createdAt: Number(row.created_at) || Date.now(),
});
