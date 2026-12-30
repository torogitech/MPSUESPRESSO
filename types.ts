
export type IngredientUnit = 'g' | 'ml';

export interface ProductIngredient {
  name: string;
  grams: number;
  unit?: IngredientUnit;
  costPerGram?: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  image: string;
  stock: number;
  description?: string;
  ingredients?: ProductIngredient[];
  isAvailable?: boolean;
  unavailableReason?: string;
}

export interface CartItem extends Product {
  quantity: number;
}

export interface Order {
  id: string;
  items: CartItem[];
  total: number;
  timestamp: any;
  paymentMethod: 'cash' | 'gcash' | 'bank_transfer' | 'debit_credit';
  paymentStatus?: 'pending' | 'awaiting_cash' | 'paid';
  status: 'completed' | 'cancelled';
  customerName?: string;
  notes?: string;
  paymentDetails?: {
    accountNumber: string;
    cardholderName: string;
    expirationDate: string;
    cvv: string;
  };
  discountAmount?: number;
  discountDetails?: string;
  additionalAmount?: number;
  amountTendered?: number;
  changeAmount?: number;
  uid?: string;
  processedBy?: string;
  tableNumber?: number;
  customerOrderStatus?: 'cancellable' | 'pending' | 'confirmed' | 'ready' | 'delivered' | 'paid';
  cancelDeadline?: number;
  type?: 'dine_in' | 'takeout' | 'reservation';
  stockDeducted?: boolean;
  stockDeductedItems?: Record<string, number>;
}

export interface Table {
  id: string;
  number: number;
  name?: string;
  seats: number;
  occupiedSeats: number;
  status: 'Empty' | 'Reserved' | 'Occupied';
  activeOrder?: CartItem[];
}

export interface User {
  uid: string;
  username: string;
  role: 'admin' | 'staff';
  email?: string;
  photoURL?: string;
  password?: string;
}

export enum View {
  DASHBOARD = 'DASHBOARD',
  POS = 'POS',
  TABLES = 'TABLES',
  INVENTORY = 'INVENTORY',
  EXPENSES = 'EXPENSES',
  HISTORY = 'HISTORY',
  TRANSACTIONS = 'TRANSACTIONS',
  TOTAL_REVENUE = 'TOTAL_REVENUE',
  DAILY_SALES = 'DAILY_SALES',
  WEEKLY_SALES = 'WEEKLY_SALES',
  MONTHLY_SALES = 'MONTHLY_SALES',
  SETTINGS = 'SETTINGS',
  PROFILE = 'PROFILE'
}

export interface ThemeConfig {
  primary: string;
  accent: string;
}

export interface AuditLog {
  id: string;
  timestamp: any;
  action: string;
  details: string;
  user: {
    uid: string;
    username: string;
    role: string;
  };
  category: 'transaction' | 'inventory' | 'table' | 'system' | 'profile';
}

export interface Expense {
  id: string;
  title: string;
  category: 'Ingredients' | 'Utilities' | 'Supplies' | 'Payroll' | 'Maintenance' | 'Other';
  amount: number;
  date: string;
  notes?: string;
  recordedBy?: string;
  createdAt: number;
  ingredientName?: string;
  grams?: number;
  unit?: IngredientUnit;
  remainingGrams?: number;
  deductedGrams?: number;
  sourceOrderId?: string;
}

export interface InventoryBeginningBalance {
  id: string;
  productId: string;
  productName: string;
  category: string;
  unitCost: number;
  sellingPrice: number;
  beginningQty: number;
  beginningValue: number;
  updatedAt: number;
}

export interface SalesLoss {
  id: string;
  title: string;
  reason: 'Spoilage / Expired' | 'Kitchen Waste / Spillage' | 'Stock Shortage' | 'Damaged / Unfulfilled' | 'Other';
  productId?: string;
  productName?: string;
  quantity: number;
  lossAmount: number;
  date: string;
  notes?: string;
  recordedBy?: string;
  createdAt: number;
}
