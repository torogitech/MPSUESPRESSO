import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  Check,
  X,
  CreditCard,
  Banknote,
  Smartphone,
  Building2,
  Info,
  Utensils,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Product, CartItem, Order, Table, Expense } from '../types';
import LazyImage from '../components/LazyImage';
import { formatCurrency } from '../utils/formatters';
import InvoiceModal from '../components/InvoiceModal';
import { getMenuCardColor } from '../utils/menuCategoryColors';
import { calculateProducibleStockFromExpenses, getProductIngredientStatus } from '../utils/ingredientHelpers';

interface POSProps {
  products: Product[];
  expenses?: Expense[];
  onCompleteOrder: (order: Order) => void | Promise<void>;
  initialTable?: Table | null;
  onUpdateTableOrder?: (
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
  ) => void | Promise<void>;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  tables: Table[];
}

const PAYMENT_METHODS: Array<{ id: Order['paymentMethod']; label: string; icon: React.ComponentType<any> }> = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'gcash', label: 'GCash', icon: Smartphone },
  { id: 'debit_credit', label: 'Debit/Credit', icon: CreditCard },
  { id: 'bank_transfer', label: 'Bank', icon: Building2 },
];

const EMPTY_PAYMENT_DETAILS = {
  accountNumber: '',
  cardholderName: '',
  expirationDate: '',
  cvv: '',
};

const POS: React.FC<POSProps> = ({
  products,
  expenses = [],
  onCompleteOrder,
  initialTable,
  onUpdateTableOrder,
  cart,
  setCart,
  tables,
}) => {
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [cartSearch, setCartSearch] = useState('');
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [settledOrder, setSettledOrder] = useState<Order | null>(null);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const [isItemRemoveConfirmOpen, setIsItemRemoveConfirmOpen] = useState(false);
  const [itemToRemoveId, setItemToRemoveId] = useState<string | null>(null);
  const [pendingPaymentMethod, setPendingPaymentMethod] = useState<Order['paymentMethod']>('cash');
  const [orderType, setOrderType] = useState<'dine_in' | 'reservation'>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>(initialTable?.id || '');
  const [customerName, setCustomerName] = useState('');
  const [paymentDetails, setPaymentDetails] = useState(EMPTY_PAYMENT_DETAILS);

  const [isOrderTypeExpanded, setIsOrderTypeExpanded] = useState(false);
  const [isTableSelectionExpanded, setIsTableSelectionExpanded] = useState(false);
  const [isPaymentMethodExpanded, setIsPaymentMethodExpanded] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [discountAmount, setDiscountAmount] = useState<number | ''>('');
  const [discountDetails, setDiscountDetails] = useState('');
  const [isCartVisible, setIsCartVisible] = useState(false);

  const cartSearchRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ show: boolean; name: string; customMessage?: string }>({
    show: false,
    name: '',
  });
  const [cartPulse, setCartPulse] = useState(false);

  useEffect(() => {
    if (initialTable) {
      setSelectedTableId(initialTable.id);
      setOrderType('dine_in');
      if (initialTable.activeOrder && initialTable.activeOrder.length > 0) {
        setCart(initialTable.activeOrder);
      }
    } else {
      setSelectedTableId('');
    }
  }, [initialTable?.id]);

  useEffect(() => {
    if (!isCartVisible) return;
    const timer = window.setTimeout(() => cartSearchRef.current?.focus(), 300);
    return () => window.clearTimeout(timer);
  }, [isCartVisible]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (!isCartVisible) setIsCartVisible(true);
        else cartSearchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCartVisible]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const filteredProducts = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === 'All' || p.category === category) &&
        (!searchLower || p.name.toLowerCase().includes(searchLower))
    );
  }, [products, category, search]);

  const filteredCart = useMemo(() => {
    const q = cartSearch.trim().toLowerCase();
    return q ? cart.filter((item) => item.name.toLowerCase().includes(q)) : cart;
  }, [cart, cartSearch]);

  const selectedTable = useMemo(() => {
    if (!selectedTableId) return null;
    return tables.find((t) => t.id === selectedTableId) || null;
  }, [tables, selectedTableId]);

  const { subtotal, tax, discountVal, total, cartItemCount } = useMemo(() => {
    let sub = 0;
    let count = 0;
    for (const item of cart) {
      sub += item.price * item.quantity;
      count += item.quantity;
    }
    const computedTax = sub * 0.12;
    const disc = Number(discountAmount) || 0;
    return {
      subtotal: sub,
      tax: computedTax,
      discountVal: disc,
      total: Math.max(0, sub + computedTax - disc),
      cartItemCount: count,
    };
  }, [cart, discountAmount]);

  const showToast = (name: string, customMessage?: string, duration = 1500) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ show: true, name, customMessage });
    toastTimerRef.current = window.setTimeout(() => {
      setToast({ show: false, name: '' });
      setCartPulse(false);
      toastTimerRef.current = null;
    }, duration);
  };

  const addToCart = (product: Product) => {
    const ingStatus = getProductIngredientStatus(product, expenses);
    const effectiveStock = calculateProducibleStockFromExpenses(product, expenses).producibleUnits;
    if (effectiveStock <= 0 || product.isAvailable === false || ingStatus.isOutOfIngredients) return;

    setLastAddedId(product.id);
    setCartPulse(true);
    showToast(product.name);

    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
    setIsItemRemoveConfirmOpen(false);
    setItemToRemoveId(null);
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item
      )
    );
  };

  const resetOrderFormState = () => {
    setCart([]);
    setCustomerName('');
    setOrderNotes('');
    setDiscountAmount('');
    setDiscountDetails('');
    setPaymentDetails(EMPTY_PAYMENT_DETAILS);
    setCartSearch('');
    setIsCartVisible(false);
  };

  const confirmOrder = async () => {
    const activeTable = selectedTable || initialTable || null;
    const newOrder: Order = {
      id: activeTable
        ? `TBL-${activeTable.number}-${Date.now().toString().slice(-6)}`
        : Math.random().toString(36).slice(2, 11),
      items: cart,
      total,
      timestamp: Date.now(),
      paymentMethod: pendingPaymentMethod,
      paymentStatus: 'paid',
      status: 'completed',
      customerName: customerName.trim() || (activeTable ? `Table ${activeTable.number} Guest` : ''),
      notes:
        orderNotes.trim() ||
        (activeTable ? `Table ${activeTable.number} ${orderType === 'reservation' ? 'Reservation' : 'Dine In'} order` : ''),
      discountAmount: discountVal > 0 ? discountVal : undefined,
      discountDetails: discountDetails.trim() || undefined,
      uid: '',
      type: orderType,
      ...(activeTable ? { tableNumber: activeTable.number } : {}),
      customerOrderStatus: 'pending',
      ...((pendingPaymentMethod === 'debit_credit' || pendingPaymentMethod === 'bank_transfer') && {
        paymentDetails: { ...paymentDetails },
      }),
    };

    await onCompleteOrder(newOrder);
    setSettledOrder(newOrder);

    const targetTableId = activeTable?.id || initialTable?.id || selectedTableId;
    if (targetTableId && onUpdateTableOrder) {
      await onUpdateTableOrder(targetTableId, cart, { skipLiveOrderSync: true, type: orderType });
    }

    resetOrderFormState();
    setIsConfirmModalOpen(false);
  };

  const handleSaveToTable = async () => {
    const tableToSave = initialTable?.id || selectedTableId;
    if (!tableToSave || !onUpdateTableOrder) return;

    const tableObj =
      tables.find((t) => t.id === tableToSave) ||
      (initialTable?.id === tableToSave ? initialTable : undefined);

    await onUpdateTableOrder(tableToSave, cart, {
      customerName: customerName.trim() || undefined,
      notes: orderNotes.trim() || undefined,
      type: orderType,
      paymentMethod: pendingPaymentMethod,
      paymentStatus: 'pending',
      discountAmount: discountVal > 0 ? discountVal : undefined,
      discountDetails: discountDetails.trim() || undefined,
    });

    const tableName = tableObj?.number || '';
    showToast(`Table ${tableName}`, `Table ${tableName} order confirmed & synced to Live Orders`, 2200);
    window.setTimeout(resetOrderFormState, 500);
  };

  const selectedPaymentMethodObj = PAYMENT_METHODS.find((m) => m.id === pendingPaymentMethod);

  return (
    <div className="flex h-full bg-slate-50 overflow-hidden relative">
      {toast.show && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-[200] animate-fade-in pointer-events-none">
          <div className="bg-slate-900/90 backdrop-blur-md text-white px-6 py-3 rounded-2xl shadow-2xl flex items-center space-x-3 border border-white/10">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <Check className="w-4 h-4" />
            </div>
            <p className="text-sm font-bold">
              {toast.customMessage ? (
                toast.customMessage
              ) : (
                <>
                  Added <span className="text-accent">{toast.name}</span> to cart
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Floating Cart Toggle Button */}
      <button
        onClick={() => setIsCartVisible((prev) => !prev)}
        className={`fixed bottom-8 right-8 z-50 w-16 h-16 rounded-full flex items-center justify-center shadow-2xl transition-all duration-300 active:scale-90 ${
          isCartVisible
            ? 'bg-slate-900 text-white rotate-180'
            : 'bg-primary text-white hover:bg-primary-hover hover:-translate-y-1'
        }`}
      >
        {isCartVisible ? (
          <X className="w-6 h-6" />
        ) : (
          <div className="relative">
            <ShoppingCart className="w-6 h-6" />
            {cartItemCount > 0 && (
              <span className="absolute -top-3 -right-3 bg-red-500 text-white text-[10px] font-black w-6 h-6 rounded-full flex items-center justify-center border-2 border-white animate-fade-in">
                {cartItemCount}
              </span>
            )}
          </div>
        )}
      </button>

      {/* Menu Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white transition-all duration-300">
        <div className="p-6 border-b border-slate-100">
          <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-2xl px-5 py-4 shadow-md shadow-emerald-950/10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-5">
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                {initialTable ? `Managing Table ${initialTable.number}` : 'Restaurant Menu'}
              </h1>
              <p className="text-sm text-lime-100/85 mt-0.5">
                {initialTable ? 'Update items for this table' : 'Select items to add to current order'}
              </p>
            </div>
            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search menu..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-white/95 border border-white/30 rounded-xl py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-lime-300 transition-colors"
              />
            </div>
          </div>

          <div className="flex space-x-2 overflow-x-auto pb-2 custom-scrollbar">
            {categories.map((cat) => {
              const catColor = getMenuCardColor(cat);
              return (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    category === cat ? catColor.filterActive : catColor.filterInactive
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
            {filteredProducts.map((product) => {
              const cardColor = getMenuCardColor(product.category);
              const ingStatus = getProductIngredientStatus(product, expenses);
              const effectiveStock = calculateProducibleStockFromExpenses(product, expenses).producibleUnits;
              const isUnavailable =
                effectiveStock <= 0 || product.isAvailable === false || ingStatus.isOutOfIngredients;
              return (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  disabled={isUnavailable}
                  className={`group flex flex-col ${cardColor.card} rounded-3xl overflow-hidden transition-all shadow-sm hover:shadow-xl hover:-translate-y-1 text-left ${
                    isUnavailable ? 'opacity-55 grayscale cursor-not-allowed' : ''
                  }`}
                >
                  <div className="aspect-square relative overflow-hidden">
                    <LazyImage src={product.image} alt={product.name} className="w-full h-full" />
                    <div className="absolute top-3 right-3 bg-white/90 backdrop-blur-md px-2 py-1 rounded-lg text-[10px] font-black text-primary shadow-sm">
                      {formatCurrency(product.price)}
                    </div>
                    {isUnavailable ? (
                      <div className="absolute bottom-3 left-3 bg-rose-600 text-white px-2.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider shadow-xs">
                        Not Available
                      </div>
                    ) : ingStatus.isLowIngredients ? (
                      <div className="absolute bottom-3 left-3 bg-amber-500 text-white px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider">
                        Low Ingredients
                      </div>
                    ) : (
                      effectiveStock > 0 &&
                      effectiveStock < 10 && (
                        <div className="absolute bottom-3 left-3 bg-amber-500 text-white px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider">
                          Low Stock: {effectiveStock}
                        </div>
                      )
                    )}
                  </div>
                  <div className="p-4 flex flex-col flex-1">
                    <span className={`text-[10px] ${cardColor.label} font-bold uppercase tracking-widest mb-1`}>
                      {product.category}
                    </span>
                    <h3 className="text-sm font-bold text-slate-800 line-clamp-2 leading-tight">{product.name}</h3>
                    {product.description && (
                      <p className="text-[10px] text-slate-500 mt-1 line-clamp-2 leading-relaxed italic">
                        {product.description}
                      </p>
                    )}
                    <div className="mt-auto pt-3 flex items-center justify-between">
                      <div
                        className={`w-8 h-8 rounded-full ${cardColor.addButton} flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity`}
                      >
                        <Plus className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Cart Sidebar */}
      <div
        className={`fixed inset-y-0 right-0 z-40 w-96 bg-slate-50 border-l border-slate-200 flex flex-col shadow-2xl transition-transform duration-300 ease-in-out ${
          isCartVisible ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className={`p-6 border-b border-slate-200 bg-white transition-transform ${cartPulse ? 'animate-bounce-subtle' : ''}`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-slate-900 flex items-center">
              <ShoppingCart
                className={`mr-3 text-primary ${cartPulse ? 'scale-125' : 'scale-100'} transition-transform w-6 h-6`}
              />
              Current Order
            </h2>
            {cart.length > 0 && (
              <button
                onClick={() => setIsClearConfirmOpen(true)}
                className="text-[10px] font-bold text-slate-400 hover:text-red-500 uppercase tracking-widest flex items-center transition-colors"
              >
                <Trash2 className="w-3 h-3 mr-1.5" />
                Clear
              </button>
            )}
          </div>

          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3 h-3 group-focus-within:text-primary transition-colors" />
            <input
              ref={cartSearchRef}
              type="text"
              placeholder="Filter items in cart..."
              value={cartSearch}
              onChange={(e) => setCartSearch(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-12 text-xs focus:outline-none focus:border-primary transition-all"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar space-y-4">
          {filteredCart.map((item) => (
            <div
              key={item.id}
              className={`bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4 animate-fade-in ${
                lastAddedId === item.id ? 'animate-highlight' : ''
              }`}
            >
              <div className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0">
                <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{item.name}</p>
                <p className="text-xs text-primary font-bold">{formatCurrency(item.price * item.quantity)}</p>
              </div>
              <div className="flex items-center space-x-2 bg-slate-50 px-2 py-1 rounded-xl border border-slate-100">
                <button
                  onClick={() => updateQuantity(item.id, -1)}
                  className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-primary"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-xs font-black text-slate-700 w-4 text-center">{item.quantity}</span>
                <button
                  onClick={() => updateQuantity(item.id, 1)}
                  className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-primary"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <button
                onClick={() => {
                  setItemToRemoveId(item.id);
                  setIsItemRemoveConfirmOpen(true);
                }}
                className="text-slate-300 hover:text-red-500 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          {cart.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center py-20 opacity-20">
              <Utensils className="w-16 h-16 mb-4" />
              <p className="text-sm font-bold">Your cart is empty</p>
            </div>
          )}
        </div>

        <div className="p-6 bg-white border-t border-slate-200 space-y-4">
          {cart.length > 0 && (
            <div className="space-y-4">
              {/* Order Type Selector */}
              <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
                <button
                  onClick={() => setIsOrderTypeExpanded((prev) => !prev)}
                  className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex items-center">
                    <Utensils className="w-3.5 h-3.5 text-slate-400 mr-2" />
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer">
                      Order Type
                    </label>
                  </div>
                  <div className="flex items-center">
                    {!isOrderTypeExpanded && (
                      <span className="text-[10px] font-bold text-primary mr-2 uppercase tracking-widest animate-fade-in">
                        {orderType.replace('_', ' ')}
                      </span>
                    )}
                    {isOrderTypeExpanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </button>
                <AnimatePresence>
                  {isOrderTypeExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <div className="p-3 bg-white border-t border-slate-100">
                        <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                          <button
                            onClick={() => setOrderType('dine_in')}
                            className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${
                              orderType === 'dine_in'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            Dine In
                          </button>
                          <button
                            onClick={() => setOrderType('reservation')}
                            className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${
                              orderType === 'reservation'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            Reservation
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Table Selection */}
              {!initialTable && (
                <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
                  <button
                    onClick={() => setIsTableSelectionExpanded((prev) => !prev)}
                    className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                  >
                    <div className="flex items-center">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 mr-2" />
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer">
                        Assign to Table
                      </label>
                    </div>
                    <div className="flex items-center">
                      {!isTableSelectionExpanded && (
                        <span className="text-[10px] font-bold text-primary mr-2 uppercase tracking-widest animate-fade-in">
                          {selectedTable ? selectedTable.name?.trim() || `T${selectedTable.number}` : 'None'}
                        </span>
                      )}
                      {isTableSelectionExpanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
                    </div>
                  </button>
                  <AnimatePresence>
                    {isTableSelectionExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <div className="p-3 bg-white border-t border-slate-100">
                          <div className="grid grid-cols-4 gap-2 max-h-24 overflow-y-auto pr-1 custom-scrollbar">
                            <button
                              onClick={() => setSelectedTableId('')}
                              className={`p-2 rounded-xl border text-[10px] font-bold transition-all ${
                                selectedTableId === ''
                                  ? 'bg-primary border-primary text-white shadow-md'
                                  : 'bg-white border-slate-200 text-slate-600 hover:border-primary/50'
                              }`}
                            >
                              None
                            </button>
                            {tables
                              .filter((t) => t.status === 'Empty' || t.id === selectedTableId)
                              .map((table) => (
                                <button
                                  key={table.id}
                                  onClick={() => setSelectedTableId(table.id)}
                                  title={table.name?.trim() || `Table ${table.number}`}
                                  className={`p-2 rounded-xl border text-[10px] font-bold transition-all truncate ${
                                    selectedTableId === table.id
                                      ? 'bg-primary border-primary text-white shadow-md'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-primary/50'
                                  }`}
                                >
                                  {table.name?.trim() || `T${table.number}`}
                                </button>
                              ))}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {/* Payment Method Selector */}
              <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
                <button
                  onClick={() => setIsPaymentMethodExpanded((prev) => !prev)}
                  className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex items-center">
                    <CreditCard className="w-3.5 h-3.5 text-slate-400 mr-2" />
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer">
                      Select Payment Method
                    </label>
                  </div>
                  <div className="flex items-center">
                    {!isPaymentMethodExpanded && (
                      <span className="text-[10px] font-bold text-primary mr-2 uppercase tracking-widest animate-fade-in">
                        {selectedPaymentMethodObj?.label}
                      </span>
                    )}
                    {isPaymentMethodExpanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
                  </div>
                </button>
                <AnimatePresence>
                  {isPaymentMethodExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <div className="p-3 bg-white border-t border-slate-100">
                        <div className="grid grid-cols-3 gap-2">
                          {PAYMENT_METHODS.map((method) => (
                            <button
                              key={method.id}
                              onClick={() => setPendingPaymentMethod(method.id)}
                              className={`flex flex-col items-center justify-center p-2 rounded-xl border transition-all ${
                                pendingPaymentMethod === method.id
                                  ? 'bg-primary border-primary text-white shadow-md'
                                  : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-primary/50'
                              }`}
                            >
                              <method.icon className="w-4 h-4 mb-1" />
                              <span className="text-[9px] font-bold whitespace-nowrap">{method.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex justify-between text-sm text-slate-500">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-500">
              <span>Tax (12%)</span>
              <span>{formatCurrency(tax)}</span>
            </div>
            {discountVal > 0 && (
              <div className="flex justify-between text-sm text-accent font-bold">
                <span>Discount</span>
                <span>-{formatCurrency(discountVal)}</span>
              </div>
            )}
            <div className="flex justify-between text-xl font-black text-slate-900 pt-2 border-t border-slate-100">
              <span>Total</span>
              <span className="text-primary">{formatCurrency(total)}</span>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={handleSaveToTable}
              disabled={cart.length === 0 || (!initialTable && !selectedTableId)}
              className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-4 rounded-2xl font-bold shadow-lg transition-all active:scale-95 disabled:opacity-50 disabled:grayscale disabled:cursor-not-allowed text-xs px-2"
            >
              {initialTable || selectedTableId ? 'Confirm Table Order' : 'Set Order'}
            </button>
            <button
              onClick={() => cart.length > 0 && setIsConfirmModalOpen(true)}
              disabled={cart.length === 0}
              className="flex-[1.5] bg-primary hover:bg-primary-hover text-white py-4 rounded-2xl font-bold shadow-lg transition-all active:scale-95 disabled:opacity-50 disabled:grayscale disabled:cursor-not-allowed text-xs"
            >
              Settle Bill
            </button>
          </div>
        </div>
      </div>

      {/* Clear Cart Confirmation Modal */}
      {isClearConfirmOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-8 text-center animate-fade-in">
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <Trash2 className="w-8 h-8 text-red-500" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Clear Order?</h3>
            <p className="text-slate-500 text-sm mb-8">Are you sure you want to remove all items from the current order?</p>
            <div className="flex gap-4">
              <button
                onClick={() => setIsClearConfirmOpen(false)}
                className="flex-1 py-3 text-slate-500 font-bold border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setCart([]);
                  setCartSearch('');
                  setIsClearConfirmOpen(false);
                }}
                className="flex-1 py-3 bg-red-500 text-white font-bold rounded-xl hover:bg-red-600 shadow-lg transition-all"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Individual Item Remove Confirmation Modal */}
      {isItemRemoveConfirmOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-8 text-center animate-fade-in">
            <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <AlertTriangle className="w-8 h-8 text-amber-500" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Remove Item?</h3>
            <p className="text-slate-500 text-sm mb-8">
              Are you sure you want to remove{' '}
              <span className="font-bold text-slate-700">{cart.find((i) => i.id === itemToRemoveId)?.name}</span> from the order?
            </p>
            <div className="flex gap-4">
              <button
                onClick={() => {
                  setIsItemRemoveConfirmOpen(false);
                  setItemToRemoveId(null);
                }}
                className="flex-1 py-3 text-slate-500 font-bold border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => itemToRemoveId && removeFromCart(itemToRemoveId)}
                className="flex-1 py-3 bg-red-500 text-white font-bold rounded-xl hover:bg-red-600 shadow-lg transition-all"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      <InvoiceModal isOpen={!!settledOrder} onClose={() => setSettledOrder(null)} order={settledOrder} />

      {/* Confirmation Modal */}
      {isConfirmModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden animate-fade-in">
            <div className="p-6 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
              <h3 className="text-xl font-bold text-slate-900">Complete Transaction</h3>
              <button onClick={() => setIsConfirmModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="p-8 space-y-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">
                    Customer Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                    placeholder="Enter guest name..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">
                    Payment Confirmation
                  </label>
                  <div className="p-4 bg-primary/5 rounded-2xl border border-primary/20 flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center text-white">
                        {React.createElement(selectedPaymentMethodObj?.icon || Info, { className: 'w-5 h-5' })}
                      </div>
                      <span className="font-bold text-slate-700 capitalize">{pendingPaymentMethod.replace('_', ' ')}</span>
                    </div>
                    <button onClick={() => setIsConfirmModalOpen(false)} className="text-primary text-[10px] font-bold underline">
                      Change
                    </button>
                  </div>
                </div>
                {(pendingPaymentMethod === 'debit_credit' || pendingPaymentMethod === 'bank_transfer') && (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 mt-4 space-y-4">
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
                        className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-4 focus:outline-none focus:border-primary text-sm"
                        placeholder="John Doe"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1 ml-1">Card / Account Number</label>
                      <input
                        type="text"
                        value={paymentDetails.accountNumber}
                        onChange={(e) => setPaymentDetails({ ...paymentDetails, accountNumber: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-4 focus:outline-none focus:border-primary text-sm font-mono"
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
                          className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-4 focus:outline-none focus:border-primary text-sm font-mono"
                          placeholder="MM/YY"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1 ml-1">CVV</label>
                        <input
                          type="text"
                          value={paymentDetails.cvv}
                          onChange={(e) => setPaymentDetails({ ...paymentDetails, cvv: e.target.value })}
                          className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-4 focus:outline-none focus:border-primary text-sm font-mono"
                          placeholder="123"
                        />
                      </div>
                    </div>
                  </div>
                )}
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
                      Discount Details (e.g. Senior Citizen)
                    </label>
                    <input
                      type="text"
                      value={discountDetails}
                      onChange={(e) => setDiscountDetails(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                      placeholder="Enter discount reason..."
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">Notes</label>
                  <textarea
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary h-20 resize-none"
                    placeholder="E.g. No spicy, extra rice..."
                  />
                </div>
              </div>

              <div className="p-4 bg-primary/5 rounded-2xl border border-primary/10">
                {discountVal > 0 && (
                  <div className="flex justify-between items-center text-primary mb-2">
                    <span className="font-bold text-xs uppercase">Discount</span>
                    <span className="text-md font-bold">-₱{discountVal.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-primary">
                  <span className="font-bold text-xs uppercase">Grand Total</span>
                  <span className="text-2xl font-black">{formatCurrency(total)}</span>
                </div>
              </div>

              <div className="flex gap-4">
                <button
                  onClick={() => setIsConfirmModalOpen(false)}
                  className="flex-1 py-4 text-slate-500 font-bold border border-slate-200 rounded-2xl hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmOrder}
                  className="flex-1 py-4 bg-primary text-white font-bold rounded-2xl hover:bg-primary-hover shadow-lg transition-all"
                >
                  Confirm Payment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default POS;
