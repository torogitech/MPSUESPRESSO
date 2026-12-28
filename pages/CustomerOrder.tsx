import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  UtensilsCrossed, 
  Search, 
  Plus, 
  Minus, 
  ShoppingCart, 
  CheckCircle2, 
  Clock, 
  Truck, 
  Smartphone, 
  Banknote, 
  ArrowLeft, 
  Check,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  ArrowRight,
  HelpCircle,
  BookOpen,
  ChefHat,
  QrCode,
  SlidersHorizontal,
  MessageSquare,
  Send,
  Bell,
  Wallet,
  Flame,
  Utensils,
  Receipt,
  XCircle,
  Timer,
  CalendarCheck,
  Users,
  Info,
  Languages,
  ShieldCheck
} from 'lucide-react';
import { Product, CartItem, Order, Table } from '../types';
import { formatCurrency } from '../utils/formatters';
import { parseOrderTimestampMs } from '../utils/salesHelpers';
import {
  CUSTOMER_TRANSLATIONS,
  CustomerLanguage,
  translateCategory,
} from '../utils/customerTranslations';
import { getMenuCardColor } from '../utils/menuCategoryColors';

const CANCEL_WINDOW_MS = 5 * 60 * 1000;
const PREFERRED_CATEGORY_ORDER = [
  'Appetizers',
  'Soups',
  'Salads',
  'Seafood',
  'Poultry',
  'Pork',
  'Beef & Specialty',
  'Rice & Noodles',
  'Desserts',
  'Beverages',
];

interface CustomerOrderProps {
  tableNumber: number;
  products: Product[];
  orders: Order[];
  tables?: Table[];
  isStaffAssisted?: boolean;
  onPlaceOrder: (order: Order) => Promise<void>;
  onProceedOrder?: (orderId: string) => Promise<void>;
  onCancelOrder?: (orderId: string) => Promise<void>;
  onAddToExistingOrder?: (orderId: string, additionalItems: CartItem[], notes?: string) => Promise<void>;
  onSelectPaymentMethod: (orderId: string, paymentMethod: 'gcash' | 'cash') => Promise<void>;
  onUpdateOrderPayment: (orderId: string, paymentMethod: 'gcash' | 'cash', paymentDetails?: any) => Promise<void>;
}

type CustomerStep = 'splash' | 'how_to_order' | 'privacy_policy' | 'menu';

const getInitialCustomerStep = (): CustomerStep => {
  if (typeof window === 'undefined') return 'splash';
  const view = new URLSearchParams(window.location.search).get('view');
  if (view === 'how-to-order') return 'how_to_order';
  if (view === 'privacy-policy') return 'privacy_policy';
  if (view === 'menu') return 'menu';
  return 'splash';
};

const CustomerOrder: React.FC<CustomerOrderProps> = ({ 
  tableNumber, 
  products, 
  orders, 
  tables = [],
  isStaffAssisted = false,
  onPlaceOrder, 
  onProceedOrder,
  onCancelOrder,
  onAddToExistingOrder,
  onSelectPaymentMethod,
  onUpdateOrderPayment 
}) => {
  const [customerStep, setCustomerStep] = useState<CustomerStep>(() =>
    isStaffAssisted ? 'menu' : getInitialCustomerStep()
  );
  const [privacyReturnStep, setPrivacyReturnStep] = useState<'splash' | 'how_to_order' | 'menu'>('splash');
  const [selectedTableNumber, setSelectedTableNumber] = useState<number | null>(() =>
    isStaffAssisted ? (tables[0]?.number ?? tableNumber) : tableNumber
  );
  const [isTakingNewOrder, setIsTakingNewOrder] = useState(false);
  const [addingToOrderId, setAddingToOrderId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [orderType, setOrderType] = useState<'dine_in' | 'takeout'>('dine_in');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(() =>
    isStaffAssisted ? null : localStorage.getItem(`mpsu_order_t${tableNumber}`)
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProceedingOrder, setIsProceedingOrder] = useState(false);
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState<'manual' | 'expired' | null>(null);
  const [language, setLanguage] = useState<CustomerLanguage>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = localStorage.getItem('mpsu_customer_lang');
    return saved === 'tl' ? 'tl' : 'en';
  });
  const t = CUSTOMER_TRANSLATIONS[language];

  const handleLanguageChange = useCallback((nextLang: CustomerLanguage) => {
    setLanguage(nextLang);
    if (typeof window !== 'undefined') {
      localStorage.setItem('mpsu_customer_lang', nextLang);
    }
  }, []);

  const renderLanguageSwitch = () => (
    <div
      role="group"
      aria-label={t.switchLabel}
      className="inline-flex items-center bg-white/10 border border-white/20 rounded-lg p-0.5 shrink-0"
    >
      <span className="px-1.5 text-lime-200 flex items-center" aria-hidden="true">
        <Languages className="w-3.5 h-3.5" />
      </span>
      <button
        type="button"
        onClick={() => handleLanguageChange('en')}
        aria-pressed={language === 'en'}
        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
          language === 'en'
            ? 'bg-lime-300 text-[#1b2e07] shadow-xs'
            : 'text-lime-100 hover:bg-white/10'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => handleLanguageChange('tl')}
        aria-pressed={language === 'tl'}
        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
          language === 'tl'
            ? 'bg-lime-300 text-[#1b2e07] shadow-xs'
            : 'text-lime-100 hover:bg-white/10'
        }`}
      >
        TL
      </button>
    </div>
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoCancelledOrderIdsRef = useRef<Set<string>>(new Set());

  const activeTableNumber = isStaffAssisted ? selectedTableNumber : tableNumber;
  const activeTableLabel = activeTableNumber !== null ? t.tableLabel(activeTableNumber) : t.walkInCounter;

  const currentTable = useMemo(
    () => (activeTableNumber !== null ? tables.find((t) => t.number === activeTableNumber) : undefined),
    [tables, activeTableNumber]
  );

  const activeReservationOrder = useMemo(() => {
    if (activeTableNumber === null) return null;
    return (
      orders.find(
        (o) =>
          o.tableNumber === activeTableNumber &&
          o.status !== 'cancelled' &&
          o.customerOrderStatus !== 'paid' &&
          o.type === 'reservation'
      ) || null
    );
  }, [orders, activeTableNumber]);

  const isTableReserved =
    !isStaffAssisted &&
    activeTableNumber !== null &&
    (currentTable?.status === 'Reserved' || Boolean(activeReservationOrder));

  const availableOtherTables = useMemo(
    () =>
      tables
        .filter((t) => t.status === 'Empty' && t.number !== activeTableNumber)
        .sort((a, b) => a.number - b.number),
    [tables, activeTableNumber]
  );

  const navigateToStep = useCallback((step: CustomerStep) => {
    setCustomerStep(step);
    if (!isStaffAssisted && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('customer', 'true');
      url.searchParams.set('table', String(tableNumber));
      if (step === 'how_to_order') {
        url.searchParams.set('view', 'how-to-order');
      } else if (step === 'privacy_policy') {
        url.searchParams.set('view', 'privacy-policy');
      } else if (step === 'menu') {
        url.searchParams.set('view', 'menu');
      } else {
        url.searchParams.delete('view');
      }
      window.history.pushState({ customerStep: step }, '', url.toString());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [isStaffAssisted, tableNumber]);

  const openPrivacyPolicy = useCallback((fromStep: 'splash' | 'how_to_order' | 'menu') => {
    setPrivacyReturnStep(fromStep);
    navigateToStep('privacy_policy');
  }, [navigateToStep]);

  useEffect(() => {
    if (isStaffAssisted) return;
    const handlePopState = () => {
      setCustomerStep(getInitialCustomerStep());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isStaffAssisted]);

  // Payment state
  const [paymentMethod, setPaymentMethod] = useState<'gcash' | 'cash'>('gcash');
  const [paymentDetails, setPaymentDetails] = useState({
    accountNumber: '',
    cardholderName: '',
    expirationDate: '',
    cvv: ''
  });
  const [isPaying, setIsPaying] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isBannerPaused, setIsBannerPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const categoryTrackRef = useRef<HTMLDivElement | null>(null);
  const categoryBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const dragStateRef = useRef<{ isDown: boolean; startX: number; scrollLeft: number; hasDragged: boolean }>({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    hasDragged: false,
  });
  const menuTouchRef = useRef<{ x: number; y: number } | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const addingTargetOrder = useMemo(() => {
    if (!addingToOrderId) return null;
    return (
      orders.find(
        (o) =>
          o.id === addingToOrderId &&
          o.status !== 'cancelled' &&
          o.customerOrderStatus !== 'paid'
      ) || null
    );
  }, [addingToOrderId, orders]);

  useEffect(() => {
    if (addingToOrderId && !addingTargetOrder) {
      setAddingToOrderId(null);
    }
  }, [addingToOrderId, addingTargetOrder]);

  // Find active order for this table if any
  const currentActiveOrder = useMemo(() => {
    if (isTakingNewOrder || addingTargetOrder) return null;
    if (activeOrderId) {
      const found = orders.find(o => o.id === activeOrderId);
      if (found && found.customerOrderStatus !== 'paid' && found.status !== 'cancelled') {
        return found;
      }
    }
    if (activeTableNumber === null) return null;
    // Fallback: search by table number among recent orders
    return orders.find(o => 
      o.tableNumber === activeTableNumber && 
      o.customerOrderStatus && 
      o.customerOrderStatus !== 'paid' && 
      o.status !== 'cancelled'
    ) || null;
  }, [orders, activeOrderId, activeTableNumber, isTakingNewOrder, addingTargetOrder]);

  const trackedPaidOrder = useMemo(() => {
    if (isTakingNewOrder || !activeOrderId) return null;
    const found = orders.find(o => o.id === activeOrderId);
    if (found && found.customerOrderStatus === 'paid' && found.status !== 'cancelled') {
      return found;
    }
    return null;
  }, [orders, activeOrderId, isTakingNewOrder]);

  const trackedCancelledOrder = useMemo(() => {
    if (isTakingNewOrder || !activeOrderId) return null;
    const found = orders.find(o => o.id === activeOrderId);
    if (found && found.status === 'cancelled') {
      return found;
    }
    return null;
  }, [orders, activeOrderId, isTakingNewOrder]);

  useEffect(() => {
    if (currentActiveOrder && !activeOrderId) {
      setActiveOrderId(currentActiveOrder.id);
      if (!isStaffAssisted && activeTableNumber !== null) {
        localStorage.setItem(`mpsu_order_t${activeTableNumber}`, currentActiveOrder.id);
      }
    }
  }, [currentActiveOrder, activeOrderId, isStaffAssisted, activeTableNumber]);

  useEffect(() => {
    if (currentActiveOrder?.paymentStatus === 'awaiting_cash') {
      setPaymentMethod('cash');
    }
  }, [currentActiveOrder?.id, currentActiveOrder?.paymentStatus]);

  useEffect(() => {
    if (trackedPaidOrder && !isStaffAssisted && activeTableNumber !== null) {
      localStorage.removeItem(`mpsu_order_t${activeTableNumber}`);
    }
  }, [trackedPaidOrder, isStaffAssisted, activeTableNumber]);

  useEffect(() => {
    if (!trackedCancelledOrder) return;
    if (!isStaffAssisted && activeTableNumber !== null) {
      localStorage.removeItem(`mpsu_order_t${activeTableNumber}`);
    }
    setActiveOrderId(null);
    setCancelledNotice((prev) =>
      prev ?? (trackedCancelledOrder.customerOrderStatus === 'cancellable' ? 'expired' : 'manual')
    );
  }, [trackedCancelledOrder, isStaffAssisted, activeTableNumber]);

  const isOrderInCancelWindow = currentActiveOrder?.customerOrderStatus === 'cancellable';
  const cancelDeadlineMs = useMemo(() => {
    if (!currentActiveOrder || currentActiveOrder.customerOrderStatus !== 'cancellable') return null;
    if (typeof currentActiveOrder.cancelDeadline === 'number') return currentActiveOrder.cancelDeadline;
    const createdMs = parseOrderTimestampMs(currentActiveOrder.timestamp) || Date.now();
    return createdMs + CANCEL_WINDOW_MS;
  }, [currentActiveOrder]);

  const cancelRemainingMs = cancelDeadlineMs !== null ? Math.max(0, cancelDeadlineMs - nowMs) : 0;
  const remainingSecs = Math.ceil(cancelRemainingMs / 1000);
  const formattedCountdown = `${String(Math.floor(remainingSecs / 60)).padStart(2, '0')}:${String(remainingSecs % 60).padStart(2, '0')}`;
  const cancelProgressPct = Math.max(0, Math.min(100, (cancelRemainingMs / CANCEL_WINDOW_MS) * 100));

  useEffect(() => {
    if (!isOrderInCancelWindow) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isOrderInCancelWindow, currentActiveOrder?.id]);

  useEffect(() => {
    if (
      !isOrderInCancelWindow ||
      !currentActiveOrder ||
      cancelDeadlineMs === null ||
      !onCancelOrder ||
      isProceedingOrder
    ) {
      return;
    }
    if (cancelRemainingMs <= 0 && !autoCancelledOrderIdsRef.current.has(currentActiveOrder.id)) {
      const expiredOrderId = currentActiveOrder.id;
      autoCancelledOrderIdsRef.current.add(expiredOrderId);
      setIsCancellingOrder(true);
      onCancelOrder(expiredOrderId)
        .then(() => {
          if (!isStaffAssisted && activeTableNumber !== null) {
            localStorage.removeItem(`mpsu_order_t${activeTableNumber}`);
          }
          setActiveOrderId(null);
          setCancelledNotice('expired');
        })
        .catch((err) => {
          console.error('Failed to auto-cancel expired order:', err);
          autoCancelledOrderIdsRef.current.delete(expiredOrderId);
        })
        .finally(() => setIsCancellingOrder(false));
    }
  }, [
    isOrderInCancelWindow,
    currentActiveOrder,
    cancelDeadlineMs,
    cancelRemainingMs,
    onCancelOrder,
    isProceedingOrder,
    isStaffAssisted,
    activeTableNumber,
  ]);

  // Compute Top 5 Most Ordered Food & Drinks from order history (with signature fallbacks if < 5)
  const topOrderedItems = useMemo(() => {
    const counts: Record<string, number> = {};
    orders.forEach(order => {
      if (order.status === 'cancelled') return;
      order.items.forEach(item => {
        counts[item.id] = (counts[item.id] || 0) + item.quantity;
      });
    });

    const ranked = products
      .map(product => ({
        ...product,
        orderCount: counts[product.id] || 0,
      }))
      .sort((a, b) => b.orderCount - a.orderCount);

    return ranked.slice(0, 5);
  }, [orders, products]);

  // Auto-slide banner every 4 seconds
  useEffect(() => {
    if (topOrderedItems.length <= 1 || isBannerPaused || currentActiveOrder) return;
    const timer = setInterval(() => {
      setActiveSlide(prev => (prev + 1) % topOrderedItems.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [topOrderedItems.length, isBannerPaused, currentActiveOrder]);

  useEffect(() => {
    if (activeSlide >= topOrderedItems.length && topOrderedItems.length > 0) {
      setActiveSlide(0);
    }
  }, [activeSlide, topOrderedItems.length]);

  const getPromoHeadline = (product: Product & { orderCount: number }, rank: number) => {
    const isDrink = product.category.toLowerCase().includes('beverage');
    if (rank === 0) {
      return isDrink ? t.promoTopDrink(product.name) : t.promoTopFood(product.name);
    }
    if (isDrink) {
      return t.promoDrinkFallback(product.name, product.description);
    }
    return t.promoFoodFallback(product.name, rank, product.description);
  };

  const categories = useMemo(() => {
    const uniqueCats = Array.from(new Set<string>(products.map(p => p.category)));
    uniqueCats.sort((a, b) => {
      const idxA = PREFERRED_CATEGORY_ORDER.indexOf(a);
      const idxB = PREFERRED_CATEGORY_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
    return ['All', ...uniqueCats];
  }, [products]);

  const updateFilterScrollEdges = useCallback(() => {
    const el = categoryTrackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateFilterScrollEdges();
    window.addEventListener('resize', updateFilterScrollEdges);
    return () => window.removeEventListener('resize', updateFilterScrollEdges);
  }, [categories, updateFilterScrollEdges]);

  const selectAndSlideCategory = useCallback((cat: string) => {
    setSelectedCategory(cat);
    const btn = categoryBtnRefs.current[cat];
    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, []);

  const stepCategory = useCallback((direction: 1 | -1) => {
    const currentIndex = categories.indexOf(selectedCategory);
    const nextIndex = Math.min(categories.length - 1, Math.max(0, currentIndex + direction));
    if (nextIndex !== currentIndex) {
      selectAndSlideCategory(categories[nextIndex]);
    }
  }, [categories, selectedCategory, selectAndSlideCategory]);

  const filteredProducts = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    return products.filter(p => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!queryLower) return true;
      return (
        p.name.toLowerCase().includes(queryLower) ||
        Boolean(p.description?.toLowerCase().includes(queryLower))
      );
    });
  }, [products, selectedCategory, searchQuery]);

  const { subtotal, tax, total, totalCartItems, cartById } = useMemo(() => {
    let sub = 0;
    let count = 0;
    const map = new Map<string, CartItem>();
    for (const item of cart) {
      sub += item.price * item.quantity;
      count += item.quantity;
      map.set(item.id, item);
    }
    const vat = sub * 0.12;
    return {
      subtotal: sub,
      tax: vat,
      total: sub + vat,
      totalCartItems: count,
      cartById: map
    };
  }, [cart]);

  const handleAddToCart = (product: Product) => {
    if (product.stock <= 0 || product.isAvailable === false) return;
    setCart(prev => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        return prev.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setCart(prev => {
      return prev.map(item => {
        if (item.id === id) {
          const newQty = item.quantity + delta;
          return newQty > 0 ? { ...item, quantity: newQty } : null;
        }
        return item;
      }).filter(Boolean) as CartItem[];
    });
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    setIsSubmitting(true);

    if (addingTargetOrder && onAddToExistingOrder) {
      try {
        await onAddToExistingOrder(addingTargetOrder.id, [...cart], customerNotes);
        setCancelledNotice(null);
        setAddingToOrderId(null);
        setActiveOrderId(addingTargetOrder.id);
        setPaymentMethod('gcash');
        setCart([]);
        setCustomerNotes('');
        setIsCartOpen(false);
      } catch (error) {
        console.error('Failed to add additional items to order:', error);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const orderId = `ORD-${Date.now().toString().slice(-6)}`;
    const cancelDeadline = Date.now() + CANCEL_WINDOW_MS;
    const newOrder: Order = {
      id: orderId,
      items: [...cart],
      total: total,
      timestamp: Date.now(),
      paymentMethod: 'cash', // Will be updated upon payment
      paymentStatus: 'pending',
      status: 'completed', // Admin status
      customerName: customerName.trim() || (activeTableNumber !== null ? t.defaultTableGuest(activeTableNumber) : t.defaultWalkInGuest),
      notes: customerNotes.trim() || (activeTableNumber !== null
        ? `Customer ${orderType === 'takeout' ? 'Takeout' : 'Dine In'} order from Table ${activeTableNumber}`
        : `Customer ${orderType === 'takeout' ? 'Takeout' : 'Dine In'} order`),
      type: orderType,
      ...(activeTableNumber !== null ? { tableNumber: activeTableNumber } : {}),
      customerOrderStatus: 'cancellable',
      cancelDeadline
    };

    try {
      await onPlaceOrder(newOrder);
      setNowMs(Date.now());
      setCancelledNotice(null);
      setIsTakingNewOrder(false);
      setActiveOrderId(orderId);
      setPaymentMethod('gcash');
      if (!isStaffAssisted && activeTableNumber !== null) {
        localStorage.setItem(`mpsu_order_t${activeTableNumber}`, orderId);
      }
      setCart([]);
      setCustomerName('');
      setCustomerNotes('');
      setIsCartOpen(false);
    } catch (error) {
      console.error('Failed to place order:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProceedOrderClick = async () => {
    if (!currentActiveOrder || !onProceedOrder || isProceedingOrder || isCancellingOrder) return;
    const orderId = currentActiveOrder.id;
    autoCancelledOrderIdsRef.current.add(orderId);
    setIsProceedingOrder(true);
    try {
      await onProceedOrder(orderId);
    } catch (error) {
      console.error('Failed to proceed order:', error);
      autoCancelledOrderIdsRef.current.delete(orderId);
    } finally {
      setIsProceedingOrder(false);
    }
  };

  const handleCancelOrderClick = async () => {
    if (!currentActiveOrder || !onCancelOrder || isCancellingOrder || isProceedingOrder) return;
    const orderId = currentActiveOrder.id;
    autoCancelledOrderIdsRef.current.add(orderId);
    setIsCancellingOrder(true);
    try {
      await onCancelOrder(orderId);
      if (!isStaffAssisted && activeTableNumber !== null) {
        localStorage.removeItem(`mpsu_order_t${activeTableNumber}`);
      }
      setActiveOrderId(null);
      setCancelledNotice('manual');
    } catch (error) {
      console.error('Failed to cancel order:', error);
      autoCancelledOrderIdsRef.current.delete(orderId);
    } finally {
      setIsCancellingOrder(false);
    }
  };

  const handleChoosePaymentMethod = async (method: 'gcash' | 'cash') => {
    setPaymentMethod(method);
    if (!currentActiveOrder || currentActiveOrder.customerOrderStatus !== 'delivered') return;
    try {
      await onSelectPaymentMethod(currentActiveOrder.id, method);
    } catch (error) {
      console.error('Failed to update payment method selection:', error);
    }
  };

  const handlePayOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentActiveOrder || paymentMethod !== 'gcash') return;

    setIsPaying(true);
    try {
      await onUpdateOrderPayment(
        currentActiveOrder.id,
        'gcash',
        paymentDetails
      );
      if (!isStaffAssisted && activeTableNumber !== null) {
        localStorage.removeItem(`mpsu_order_t${activeTableNumber}`);
      }
    } catch (error) {
      console.error('Payment failed:', error);
    } finally {
      setIsPaying(false);
    }
  };


  const stepMeta = [
    { icon: Utensils, iconWrap: 'bg-lime-100 text-lime-800 border-lime-200' },
    { icon: SlidersHorizontal, iconWrap: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    { icon: MessageSquare, iconWrap: 'bg-amber-100 text-amber-800 border-amber-200' },
    { icon: Send, iconWrap: 'bg-sky-100 text-sky-800 border-sky-200' },
    { icon: Bell, iconWrap: 'bg-teal-100 text-teal-800 border-teal-200' },
    { icon: Wallet, iconWrap: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  ];

  const orderingSteps = t.orderingSteps.map((stepItem, idx) => ({
    step: stepItem.step,
    title: stepItem.title,
    description: stepItem.description(tableNumber),
    hint: stepItem.hint,
    icon: stepMeta[idx].icon,
    iconWrap: stepMeta[idx].iconWrap,
  }));

  const featuredSplashDishes = topOrderedItems.slice(0, 3);

  if (customerStep === 'privacy_policy') {
    const returnTarget: CustomerStep = isTableReserved ? 'splash' : privacyReturnStep;

    return (
      <div className="min-h-[100dvh] w-full bg-slate-50 flex flex-col font-sans overflow-x-clip">
        <header className="bg-gradient-to-r from-[#1b2e07] via-[#365314] to-[#0f5132] text-white border-b border-emerald-950/20 sticky top-0 z-40 px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2 shadow-sm">
          <button
            type="button"
            onClick={() => navigateToStep(returnTarget)}
            className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-white hover:bg-white/15 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0 text-lime-300" />
            <span>{t.back}</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-lime-300 shrink-0" />
            <span className="text-sm font-bold text-white tracking-tight whitespace-nowrap truncate">
              {t.privacyPolicy}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderLanguageSwitch()}
            {!isTableReserved && (
              <button
                type="button"
                onClick={() => navigateToStep('menu')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-lime-300 text-[#1b2e07] text-xs font-bold hover:bg-lime-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <Utensils className="w-3.5 h-3.5 shrink-0" />
                <span>{t.orderNow}</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
          {/* Dark Forest Privacy Policy Banner */}
          <div className="bg-[#1b2e07] text-white rounded-3xl p-6 sm:p-8 mb-6 sm:mb-8 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-lime-200 mb-2 flex-wrap tabular-nums">
                  <ShieldCheck className="w-4 h-4 text-lime-300 shrink-0" />
                  <span>{t.restaurantName}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{activeTableLabel}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{t.privacyPolicyUpdated}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
                  {t.privacyPolicySubtitle}
                </h1>
                <p className="text-xs sm:text-sm text-lime-100/85 mt-2 leading-relaxed">
                  {t.privacyPolicyBannerDesc}
                </p>
              </div>

              <div className="flex flex-col gap-2 shrink-0">
                {t.privacyHighlights.map((highlight) => (
                  <div
                    key={highlight}
                    className="bg-white/10 border border-white/15 rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                    <span>{highlight}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 6 System Privacy Policy Sections */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {t.privacySections.map((section) => (
              <section
                key={section.title}
                className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between"
              >
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {section.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1.5 leading-relaxed">
                    {section.summary}
                  </p>
                  <ul className="mt-4 space-y-2.5 border-t border-slate-100 pt-3.5">
                    {section.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
          </div>

          {/* Bottom Contact & Action Card */}
          <div className="mt-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">{t.privacyContactTitle}</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
                  {t.privacyContactDesc}
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateToStep(returnTarget)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-200/70 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{t.back}</span>
              </button>
              {!isTableReserved && (
                <button
                  type="button"
                  onClick={() => navigateToStep('menu')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary text-white text-xs sm:text-sm font-bold hover:bg-primary/95 shadow-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Utensils className="w-4 h-4 shrink-0" />
                  <span>{currentActiveOrder ? t.viewActiveOrder : t.getStartedToOrder}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (isTableReserved) {
    const tableDisplayTitle = currentTable?.name?.trim()
      ? `${currentTable.name.trim()} (${t.tableLabel(activeTableNumber!)})`
      : activeTableLabel;
    const reservedSeats =
      currentTable && currentTable.occupiedSeats > 0
        ? currentTable.occupiedSeats
        : currentTable?.seats;

    return (
      <div className="min-h-[100dvh] w-full bg-gradient-to-b from-amber-50/50 via-white to-lime-50/30 flex flex-col justify-between font-sans overflow-x-clip">
        <header className="w-full bg-gradient-to-r from-[#1b2e07] via-[#365314] to-[#0f5132] text-white border-b border-emerald-950/20 shadow-sm">
          <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-lime-300 shrink-0 shadow-sm">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <span className="text-base font-bold text-white tracking-tight whitespace-nowrap">
                {t.restaurantName}
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap justify-end">
              {renderLanguageSwitch()}
              <div className="text-xs sm:text-sm font-semibold text-lime-100 flex items-center gap-2 whitespace-nowrap shrink-0 tabular-nums">
                <QrCode className="w-4 h-4 text-lime-300 shrink-0" />
                <span>{activeTableLabel}</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
                  {t.reservedBadge}
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex items-center justify-center">
          <div className="w-full bg-white border border-amber-200/90 rounded-3xl p-6 sm:p-10 shadow-xl shadow-amber-900/5 animate-scale-up">
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center mb-5 shadow-xs">
                <CalendarCheck className="w-8 h-8 sm:w-10 sm:h-10" />
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold uppercase tracking-wider mb-3">
                <Clock className="w-3.5 h-3.5" />
                <span>{t.reservationActive}</span>
              </span>

              <h1 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight [text-wrap:balance]">
                {t.tableReservedTitle(tableDisplayTitle)}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 mt-3 max-w-xl leading-relaxed">
                {t.tableReservedDesc}
              </p>
            </div>

            <div className="mt-7 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t.tableField}
                </span>
                <span className="text-sm sm:text-base font-bold text-slate-900">
                  {tableDisplayTitle}
                </span>
              </div>

              <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t.statusField}
                </span>
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-700">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  {t.reservedBadge}
                </span>
              </div>

              <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t.seatingField}
                </span>
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 tabular-nums">
                  <Users className="w-4 h-4 text-slate-400 shrink-0" />
                  {currentTable ? t.seatsOf(reservedSeats || currentTable.seats, currentTable.seats) : t.reservedSeatingFallback}
                </span>
              </div>
            </div>

            {activeReservationOrder && (
              <div className="mt-4 bg-amber-50/70 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
                <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-amber-950 space-y-1">
                  <p className="font-bold">
                    {t.reservationRef(activeReservationOrder.id)}
                    {activeReservationOrder.customerName ? ` · ${activeReservationOrder.customerName}` : ''}
                  </p>
                  {activeReservationOrder.notes && (
                    <p className="text-amber-900/80">{activeReservationOrder.notes}</p>
                  )}
                  {activeReservationOrder.items.length > 0 && (
                    <p className="text-amber-900/80 font-medium">
                      {t.preOrderedItems(activeReservationOrder.items.reduce((sum, i) => sum + i.quantity, 0))}
                    </p>
                  )}
                </div>
              </div>
            )}

            {availableOtherTables.length > 0 && (
              <div className="mt-5 pt-5 border-t border-slate-100">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  {t.currentlyAvailableTables}
                </p>
                <div className="flex flex-wrap gap-2">
                  {availableOtherTables.slice(0, 6).map((tbl) => (
                    <span
                      key={tbl.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold tabular-nums"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      {tbl.name?.trim() ? `${tbl.name.trim()} (T${tbl.number})` : t.tableLabel(tbl.number)} · {t.seatsCount(tbl.seats)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-7 pt-6 border-t border-slate-100 text-center sm:text-left">
              <p className="text-xs text-slate-500">
                {t.reservedFooterHint}
              </p>
            </div>
          </div>
        </main>

        <footer className="w-full max-w-5xl mx-auto px-4 sm:px-8 pb-5 pt-2 text-center text-xs text-slate-400 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            {t.restaurantName} <span aria-hidden="true" className="mx-1.5">·</span> {activeTableLabel} {t.reservationNoticeFooter}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <button
            type="button"
            onClick={() => openPrivacyPolicy('splash')}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-primary font-semibold underline underline-offset-2 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{t.privacyPolicy}</span>
          </button>
        </footer>
      </div>
    );
  }

  if (customerStep === 'splash') {
    return (
      <div className="min-h-[100dvh] w-full bg-gradient-to-b from-slate-50 via-white to-lime-50/40 flex flex-col justify-between font-sans overflow-x-clip">
        <header className="w-full bg-gradient-to-r from-[#1b2e07] via-[#365314] to-[#0f5132] text-white border-b border-emerald-950/20 shadow-sm">
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-lime-300 shrink-0 shadow-sm">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <span className="text-base font-bold text-white tracking-tight whitespace-nowrap">
                {t.restaurantName}
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap justify-end">
              {renderLanguageSwitch()}
              <div className="text-xs sm:text-sm font-semibold text-lime-100 flex items-center gap-2 whitespace-nowrap shrink-0 tabular-nums">
                <QrCode className="w-4 h-4 text-lime-300 shrink-0" />
                <span>{activeTableLabel}</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="text-lime-300 font-bold">{isStaffAssisted ? t.staffCustomerMode : t.qrSelfOrder}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-4 sm:py-8 flex items-center justify-center">
          <div className="w-full bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-8 lg:p-10 shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              {/* Left Welcome Hero Column */}
              <div className="lg:col-span-7 flex flex-col justify-center">
                <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-500 mb-3 tabular-nums">
                  <ChefHat className="w-4 h-4 text-primary shrink-0" />
                  <span>{activeTableLabel}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{t.dineInAndTakeout}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{t.kitchenDirect}</span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-slate-900 tracking-tight leading-[1.12] mb-4 [text-wrap:balance]">
                  {t.heroTitle}
                </h1>

                <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl mb-6">
                  {t.heroDescription(activeTableNumber)}
                </p>

                {currentActiveOrder && (
                  <div className="mb-6 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-emerald-900">
                      {t.activeOrderNotice(
                        currentActiveOrder.id,
                        currentActiveOrder.customerOrderStatus === 'cancellable'
                          ? t.statusInReview
                          : currentActiveOrder.customerOrderStatus || 'pending',
                        activeTableLabel
                      )}
                    </p>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 max-w-2xl">
                  <button
                    type="button"
                    onClick={() => navigateToStep('menu')}
                    className="min-h-[50px] px-6 py-3.5 rounded-xl bg-primary text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-md shadow-primary/20 hover:bg-primary/95 active:scale-[0.99] transition-all whitespace-nowrap"
                  >
                    <Utensils className="w-4 h-4 shrink-0" />
                    <span>{currentActiveOrder ? t.viewActiveOrder : t.getStartedToOrder}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateToStep('how_to_order')}
                    className="min-h-[50px] px-5 py-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 font-semibold text-sm sm:text-base flex items-center justify-center gap-2 hover:bg-slate-100 hover:border-slate-300 active:scale-[0.99] transition-all whitespace-nowrap"
                  >
                    <BookOpen className="w-4 h-4 shrink-0 text-primary" />
                    <span>{t.howToOrder}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPrivacyPolicy('splash')}
                    className="min-h-[50px] px-5 py-3.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold text-sm sm:text-base flex items-center justify-center gap-2 hover:bg-slate-50 hover:border-primary/40 hover:text-primary active:scale-[0.99] transition-all whitespace-nowrap"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0 text-primary" />
                    <span>{t.privacyPolicy}</span>
                  </button>
                </div>
              </div>

              {/* Right Visual Dish Highlights Column */}
              <div className="lg:col-span-5 flex flex-col justify-between bg-[#1b2e07] text-white rounded-2xl p-5 sm:p-6">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-2 text-lime-200 text-xs font-semibold">
                      <Flame className="w-4 h-4 text-lime-300 shrink-0" />
                      <span>{t.guestFavoritesToday}</span>
                    </div>
                    <span className="text-[11px] text-lime-200/80 font-mono tabular-nums">
                      {t.menuItemsCount(products.length)}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {featuredSplashDishes.length > 0 ? (
                      featuredSplashDishes.map((dish, idx) => (
                        <button
                          key={dish.id}
                          type="button"
                          onClick={() => navigateToStep('menu')}
                          className="w-full text-left bg-white/10 hover:bg-white/15 border border-white/10 rounded-xl p-2.5 flex items-center gap-3 transition-colors group"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden bg-lime-950/60 shrink-0 flex items-center justify-center">
                            {dish.image ? (
                              <img
                                src={dish.image}
                                alt={dish.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <UtensilsCrossed className="w-5 h-5 text-lime-300" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-semibold text-white truncate">
                              {dish.name}
                            </p>
                            <p className="text-[11px] text-lime-200/80 truncate">
                              {t.popularRank(idx + 1, translateCategory(dish.category, language))}
                            </p>
                          </div>
                          <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-lime-300 shrink-0">
                            {formatCurrency(dish.price)}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="bg-white/10 border border-white/10 rounded-xl p-4 text-center">
                        <UtensilsCrossed className="w-6 h-6 text-lime-300 mx-auto mb-2" />
                        <p className="text-xs text-lime-100">{t.freshDishesFallback}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-white/15 flex items-center justify-between gap-3 text-xs text-lime-100/90">
                  <span className="flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                    <span>GCash</span>
                  </span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span className="flex items-center gap-1.5">
                    <Banknote className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                    <span>Cash</span>
                  </span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                    <span>{t.liveStatus}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* 3-Column Feature Icons Row */}
            <div className="mt-8 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-lime-100 border border-lime-200 text-lime-800 flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">{t.featureBrowseTitle}</p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {t.featureBrowseDesc}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">{t.featureTrackingTitle}</p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {t.featureTrackingDesc}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">{t.featurePaymentTitle}</p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {t.featurePaymentDesc}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </main>

        <footer className="w-full max-w-6xl mx-auto px-4 sm:px-8 pb-5 pt-2 text-center text-xs text-slate-400 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            {t.restaurantName} <span aria-hidden="true" className="mx-1.5">·</span> {t.selfOrderingPortal(tableNumber)}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <button
            type="button"
            onClick={() => openPrivacyPolicy('splash')}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-primary font-semibold underline underline-offset-2 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{t.privacyPolicy}</span>
          </button>
        </footer>
      </div>
    );
  }

  if (customerStep === 'how_to_order') {
    return (
      <div className="min-h-[100dvh] w-full bg-slate-50 flex flex-col font-sans overflow-x-clip">
        <header className="bg-gradient-to-r from-[#1b2e07] via-[#365314] to-[#0f5132] text-white border-b border-emerald-950/20 sticky top-0 z-40 px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2 shadow-sm">
          <button
            type="button"
            onClick={() => navigateToStep('splash')}
            className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-white hover:bg-white/15 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0 text-lime-300" />
            <span>{t.back}</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <BookOpen className="w-4 h-4 text-lime-300 shrink-0" />
            <span className="text-sm font-bold text-white tracking-tight whitespace-nowrap truncate">
              {t.howToOrder}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderLanguageSwitch()}
            <button
              type="button"
              onClick={() => navigateToStep('menu')}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-lime-300 text-[#1b2e07] text-xs font-bold hover:bg-lime-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Utensils className="w-3.5 h-3.5 shrink-0" />
              <span>{t.orderNow}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
          {/* Dark Forest Culinary Guide Header Banner */}
          <div className="bg-[#1b2e07] text-white rounded-3xl p-6 sm:p-8 mb-6 sm:mb-8 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-lime-200 mb-2 tabular-nums">
                  <QrCode className="w-4 h-4 text-lime-300 shrink-0" />
                  <span>{t.restaurantName}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{activeTableLabel}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>{t.orderingGuide}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
                  {t.howToOrderTitle}
                </h1>
                <p className="text-xs sm:text-sm text-lime-100/85 mt-2 leading-relaxed">
                  {t.howToOrderDesc}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                <div className="bg-white/10 border border-white/10 rounded-2xl p-3 text-center">
                  <Utensils className="w-4 h-4 text-lime-300 mx-auto mb-1" />
                  <span className="block text-[11px] font-semibold text-white whitespace-nowrap">{t.dineTakeoutBadge}</span>
                </div>
                <div className="bg-white/10 border border-white/10 rounded-2xl p-3 text-center">
                  <Clock className="w-4 h-4 text-lime-300 mx-auto mb-1" />
                  <span className="block text-[11px] font-semibold text-white whitespace-nowrap">{t.liveStatus}</span>
                </div>
                <div className="bg-white/10 border border-white/10 rounded-2xl p-3 text-center">
                  <Wallet className="w-4 h-4 text-lime-300 mx-auto mb-1" />
                  <span className="block text-[11px] font-semibold text-white whitespace-nowrap">GCash / Cash</span>
                </div>
              </div>
            </div>
          </div>

          {/* 6 Visual Step Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {orderingSteps.map((item) => {
              const StepIcon = item.icon;
              return (
                <section
                  key={item.step}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between shadow-xs hover:border-primary/35 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${item.iconWrap}`}>
                        <StepIcon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-bold font-mono tabular-nums text-slate-400">
                        {t.stepPrefix(item.step)}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900">
                      {item.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                    <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{item.hint}</span>
                  </div>
                </section>
              );
            })}
          </div>

          {/* Helpful Guest Tips */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <ChefHat className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{t.customKitchenRequestsTitle}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {t.customKitchenRequestsDesc}
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{t.transparentBillTitle}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {t.transparentBillDesc}
                </p>
              </div>
            </div>
          </div>

          {/* Bottom CTA */}
          <div className="mt-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">{t.readyToOrderTitle}</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {t.readyToOrderDesc(activeTableLabel)}
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openPrivacyPolicy('how_to_order')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 hover:border-primary/40 hover:text-primary flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 text-primary" />
                <span>{t.privacyPolicy}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToStep('splash')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-200/70 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{t.backToWelcome}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToStep('menu')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary text-white text-xs sm:text-sm font-bold hover:bg-primary/95 shadow-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Utensils className="w-4 h-4 shrink-0" />
                <span>{currentActiveOrder ? t.viewActiveOrder : t.getStartedToOrder}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const isCatalogFixedLayout = !trackedPaidOrder && !currentActiveOrder;

  return (
    <div className={`${isCatalogFixedLayout ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh] overflow-x-clip'} w-full bg-slate-50 flex flex-col font-sans`}>
      {/* Compact Gradient Header */}
      <header className="bg-gradient-to-r from-[#1b2e07] via-[#365314] to-[#0f5132] text-white border-b border-emerald-950/20 shrink-0 z-40 px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center space-x-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigateToStep('splash')}
            className="w-7 h-7 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center text-lime-300 shrink-0 hover:bg-white/25 transition-colors"
            title={t.backToWelcome}
            aria-label={t.backToWelcome}
          >
            <UtensilsCrossed className="w-3.5 h-3.5" />
          </button>
          <h1 className="text-sm font-bold text-white tracking-tight whitespace-nowrap truncate">
            {t.restaurantName}
          </h1>
        </div>

        <div className="flex items-center space-x-2 shrink-0 flex-wrap justify-end gap-y-1.5">
          {renderLanguageSwitch()}

          {!isStaffAssisted && (
            <>
              <button
                type="button"
                onClick={() => navigateToStep('how_to_order')}
                aria-label={t.howToOrder}
                title={t.howToOrder}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                <span className="hidden sm:inline">{t.howToOrder}</span>
              </button>
              <button
                type="button"
                onClick={() => openPrivacyPolicy('menu')}
                aria-label={t.privacyPolicy}
                title={t.privacyPolicy}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                <span className="hidden sm:inline">{t.privacyPolicy}</span>
              </button>
            </>
          )}

          {isStaffAssisted ? (
            <div className="flex items-center gap-2">
              <select
                aria-label="Select customer table"
                value={selectedTableNumber === null ? '' : String(selectedTableNumber)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedTableNumber(val === '' ? null : parseInt(val, 10));
                  setActiveOrderId(null);
                  setIsTakingNewOrder(false);
                }}
                className="min-h-[34px] bg-white/15 border border-white/25 px-2.5 py-1 rounded-lg text-[11px] font-bold text-lime-100 focus:outline-none focus:ring-2 focus:ring-lime-300/60 cursor-pointer"
              >
                <option value="" className="text-slate-900">{t.walkInCounter}</option>
                {tables.map(tbl => (
                  <option key={tbl.id} value={String(tbl.number)} className="text-slate-900">
                    {tbl.name?.trim() ? `${tbl.name.trim()} (T${tbl.number})` : t.tableLabel(tbl.number)} ({tbl.status})
                  </option>
                ))}
              </select>
              {currentActiveOrder && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveOrderId(null);
                    setIsTakingNewOrder(true);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-lime-300 text-[#1b2e07] hover:bg-lime-200 text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.newOrder}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white/15 border border-white/20 px-2.5 py-1 rounded-lg flex items-center">
              <span className="text-[11px] font-bold text-lime-200 whitespace-nowrap tabular-nums">{activeTableLabel}</span>
            </div>
          )}

          {!currentActiveOrder && totalCartItems > 0 && (
            <button
              onClick={() => setIsCartOpen(true)}
              className="bg-lime-300 text-[#1b2e07] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-sm hover:bg-lime-200 transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span className="tabular-nums">{totalCartItems}</span>
              <span className="hidden sm:inline text-[#1b2e07]/60">·</span>
              <span className="hidden sm:inline font-mono tabular-nums">{formatCurrency(total)}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`flex-1 max-w-7xl w-full mx-auto ${isCatalogFixedLayout ? 'min-h-0 px-3.5 pt-3 sm:px-6 sm:pt-5 flex flex-col overflow-hidden' : 'px-3.5 py-4 sm:p-6 pb-8'}`}>
        {trackedPaidOrder && !currentActiveOrder ? (() => {
          const paidSubtotal = trackedPaidOrder.items.reduce(
            (sum, item) => sum + item.price * item.quantity,
            0
          );
          const paidTax = paidSubtotal * 0.12;
          const paidCustomerName =
            trackedPaidOrder.customerName ||
            (activeTableNumber !== null ? t.defaultTableGuest(activeTableNumber) : t.defaultWalkInGuest);
          const paidTableLabel =
            trackedPaidOrder.tableNumber !== undefined
              ? t.tableLabel(trackedPaidOrder.tableNumber)
              : t.walkInCounter;

          return (
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-emerald-200 p-6 sm:p-8 shadow-xl max-w-lg mx-auto text-center animate-scale-up">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                {t.orderSettledVia(
                  trackedPaidOrder.id,
                  trackedPaidOrder.paymentMethod === 'cash' ? 'Cash' : 'GCash'
                )}
              </span>
              <h2 className="text-2xl font-black text-slate-900 mt-2">{t.thankYouDiningTitle}</h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                {t.thankYouDiningDesc(paidCustomerName, formatCurrency(trackedPaidOrder.total))}
              </p>

              {/* Itemized Customer Digital Receipt */}
              <div className="mt-6 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 text-left space-y-4">
                <div className="flex items-center justify-between border-b border-dashed border-slate-300 pb-3">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                      {t.digitalReceiptTitle}
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-600">
                    #{trackedPaidOrder.id.slice(0, 8).toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 block">{t.customerField}</span>
                    <span className="font-bold text-slate-800">{paidCustomerName}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 block">{t.typeField}</span>
                    <span className="font-bold text-slate-800">
                      {paidTableLabel} · {trackedPaidOrder.type === 'takeout' ? t.takeout : t.dineIn}
                    </span>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2.5">
                    {t.orderedItems}
                  </span>
                  <div className="space-y-2">
                    {trackedPaidOrder.items.map((item, idx) => (
                      <div key={`${item.id}-${idx}`} className="flex justify-between items-start gap-3 text-xs sm:text-sm">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800">
                            {item.quantity}× {item.name}
                          </span>
                          <span className="block text-[11px] font-mono text-slate-400 tabular-nums">
                            {formatCurrency(item.price)}
                          </span>
                        </div>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums shrink-0">
                          {formatCurrency(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-dashed border-slate-300 pt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>{t.subtotal}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(paidSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>{t.vat12}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(paidTax)}</span>
                  </div>
                  {(trackedPaidOrder.additionalAmount || 0) > 0 && (
                    <div className="flex justify-between font-medium text-amber-700">
                      <span>{t.additionalCharge}</span>
                      <span className="font-mono tabular-nums">
                        +{formatCurrency(trackedPaidOrder.additionalAmount || 0)}
                      </span>
                    </div>
                  )}
                  {(trackedPaidOrder.discountAmount || 0) > 0 && (
                    <div className="flex justify-between font-bold text-emerald-700">
                      <span>
                        {t.discountField}
                        {trackedPaidOrder.discountDetails ? ` (${trackedPaidOrder.discountDetails})` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(trackedPaidOrder.discountAmount || 0)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-base font-black text-slate-900 pt-2 border-t border-slate-200">
                    <span>{t.totalAmount}</span>
                    <span className="font-mono text-primary tabular-nums">
                      {formatCurrency(trackedPaidOrder.total)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500 pt-1">
                    <span>{t.paymentField}</span>
                    <span className="font-bold uppercase text-emerald-700">
                      {trackedPaidOrder.paymentMethod.replace('_', ' ')}
                    </span>
                  </div>
                  {trackedPaidOrder.amountTendered !== undefined && (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>{t.moneyReceivedField}</span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          {formatCurrency(trackedPaidOrder.amountTendered)}
                        </span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-700">
                        <span>{t.changeField}</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrency(
                            trackedPaidOrder.changeAmount ??
                              Math.max(0, trackedPaidOrder.amountTendered - trackedPaidOrder.total)
                          )}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveOrderId(null);
                  setIsTakingNewOrder(true);
                  if (!isStaffAssisted && activeTableNumber !== null) {
                    localStorage.removeItem(`mpsu_order_t${activeTableNumber}`);
                  }
                }}
                className="mt-6 min-h-[46px] px-6 py-3 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary/95 transition-colors inline-flex items-center gap-2 shadow-sm"
              >
                <Utensils className="w-4 h-4" />
                <span>{isStaffAssisted ? t.takeAnotherOrder : t.orderAgain}</span>
              </button>
            </div>
          );
        })() : currentActiveOrder ? (
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-8 shadow-xl max-w-2xl mx-auto animate-scale-up">
            <div className="text-center mb-6 sm:mb-8">
              <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 bg-slate-100 text-slate-600 rounded-full">
                {t.orderNumber(currentActiveOrder.id)}
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
                {isOrderInCancelWindow ? t.reviewConfirmTitle : t.orderStatusTrackerTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                {currentActiveOrder.tableNumber !== undefined ? t.tableLabel(currentActiveOrder.tableNumber) : t.walkInCounter} • {currentActiveOrder.type === 'takeout' ? t.takeout : t.dineIn} • {currentActiveOrder.customerName}
              </p>
              {isStaffAssisted && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveOrderId(null);
                    setIsTakingNewOrder(true);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/95 shadow-sm transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.takeAnotherCustomerOrder}</span>
                </button>
              )}
            </div>

            {isOrderInCancelWindow ? (
              <div className="mb-6 bg-amber-50/80 border-2 border-amber-200 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                      <Timer className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-black text-amber-950">
                        {t.confirmWindowTitle}
                      </h3>
                      <p className="text-xs text-amber-900/80 mt-0.5 leading-relaxed">
                        {t.confirmWindowDesc}
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-amber-200 rounded-xl px-4 py-2 text-center shrink-0 shadow-xs">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      {t.autoCancelsIn}
                    </span>
                    <span className="text-2xl font-black font-mono tabular-nums text-slate-900">
                      {formattedCountdown}
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 bg-amber-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-all duration-1000 ease-linear"
                    style={{ width: `${cancelProgressPct}%` }}
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleCancelOrderClick}
                    disabled={isCancellingOrder || isProceedingOrder}
                    className="flex-1 py-3 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>{isCancellingOrder ? t.cancelling : t.cancelOrder}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleProceedOrderClick}
                    disabled={isProceedingOrder || isCancellingOrder}
                    className="flex-1 py-3 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-sm transition-all shadow-md shadow-primary/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>{isProceedingOrder ? t.sendingToKitchen : t.proceedToOrder}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Status Stepper */
              <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6 sm:mb-8">
                <div className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-center flex flex-col items-center ${
                  currentActiveOrder.customerOrderStatus === 'pending' 
                    ? 'bg-amber-50 border-amber-200 text-amber-700' 
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}>
                  <Clock className="w-5 h-5 sm:w-6 sm:h-6 mb-1.5 sm:mb-2" />
                  <span className="text-[11px] sm:text-xs font-bold leading-tight">{t.step1Pending}</span>
                  <span className="text-[10px] opacity-80 mt-0.5 sm:mt-1 leading-tight">{t.step1Sub}</span>
                </div>

                <div className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-center flex flex-col items-center ${
                  currentActiveOrder.customerOrderStatus === 'confirmed' || currentActiveOrder.customerOrderStatus === 'ready' || currentActiveOrder.customerOrderStatus === 'delivered' || currentActiveOrder.customerOrderStatus === 'paid'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}>
                  <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 mb-1.5 sm:mb-2" />
                  <span className="text-[11px] sm:text-xs font-bold leading-tight">
                    {currentActiveOrder.customerOrderStatus === 'ready' ? t.step2Ready : t.step2Confirmed}
                  </span>
                  <span className="text-[10px] opacity-80 mt-0.5 sm:mt-1 leading-tight">
                    {currentActiveOrder.customerOrderStatus === 'ready' ? t.step2SubReady : t.step2SubPreparing}
                  </span>
                </div>

                <div className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-center flex flex-col items-center ${
                  currentActiveOrder.customerOrderStatus === 'delivered' || currentActiveOrder.customerOrderStatus === 'paid'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}>
                  <Truck className="w-5 h-5 sm:w-6 sm:h-6 mb-1.5 sm:mb-2" />
                  <span className="text-[11px] sm:text-xs font-bold leading-tight">{t.step3Delivered}</span>
                  <span className="text-[10px] opacity-80 mt-0.5 sm:mt-1 leading-tight">{t.step3Sub}</span>
                </div>
              </div>
            )}

            {/* Order Items summary */}
            <div className="bg-slate-50 rounded-2xl p-4 sm:p-6 mb-6 border border-slate-100">
                <h3 className="text-xs font-black uppercase text-slate-400 tracking-wider mb-4">{t.orderedItems}</h3>
                <div className="space-y-3">
                  {currentActiveOrder.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center text-sm">
                      <span className="font-bold text-slate-800">{item.quantity}x {item.name}</span>
                      <span className="font-mono text-slate-600 tabular-nums">{formatCurrency(item.price * item.quantity)}</span>
                    </div>
                  ))}
                  {(currentActiveOrder.additionalAmount || 0) > 0 && (
                    <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-200/70">
                      <span className="font-semibold text-amber-700">{t.additionalCharge}</span>
                      <span className="font-mono font-semibold text-amber-700 tabular-nums">
                        +{formatCurrency(currentActiveOrder.additionalAmount || 0)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="border-t border-slate-200 mt-4 pt-4 flex justify-between items-center font-black text-slate-900 text-lg">
                  <span>{t.totalAmount}</span>
                  <span className="text-primary tabular-nums">{formatCurrency(currentActiveOrder.total)}</span>
                </div>
              </div>

              {/* Post-Delivery Thank You & Counter Settlement Section */}
              {currentActiveOrder.customerOrderStatus === 'delivered' ? (
                <div className="space-y-4">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 sm:p-6 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                      <UtensilsCrossed className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-black text-emerald-950">
                      {t.deliveredThankYouTitle}
                    </h3>
                    <p className="text-xs sm:text-sm text-emerald-800 mt-1.5 leading-relaxed max-w-md mx-auto">
                      {t.deliveredThankYouDesc(
                        currentActiveOrder.tableNumber !== undefined ? t.tableLabel(currentActiveOrder.tableNumber) : t.walkInCounter
                      )}{' '}
                      <span className="font-bold font-mono tabular-nums text-emerald-950">
                        {formatCurrency(currentActiveOrder.total)}
                      </span>
                    </p>
                  </div>

                  {onAddToExistingOrder && (
                    <div className="bg-lime-50/80 border border-lime-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-left">
                        <h4 className="text-sm font-bold text-slate-900">{t.wantSomethingElse}</h4>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                          {t.wantSomethingElseDesc}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingToOrderId(currentActiveOrder.id);
                          setCart([]);
                          setCustomerNotes('');
                          setIsCartOpen(false);
                          navigateToStep('menu');
                        }}
                        className="shrink-0 bg-primary hover:bg-primary-hover text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span>{t.orderAdditionalItems}</span>
                      </button>
                    </div>
                  )}

                  <form onSubmit={handlePayOrder} className="bg-white border-2 border-primary/20 rounded-2xl p-4 sm:p-6 shadow-sm">
                    <h3 className="text-base font-black text-slate-900 mb-2">{t.proceedToPayment}</h3>
                    <p className="text-xs text-slate-500 mb-6">{t.selectPaymentMethod}</p>

                    <div className="grid grid-cols-2 gap-4 mb-6">
                      <button
                        type="button"
                        onClick={() => handleChoosePaymentMethod('gcash')}
                        className={`p-4 rounded-2xl border flex flex-col items-center justify-center transition-all ${
                          paymentMethod === 'gcash'
                            ? 'bg-primary/10 border-primary text-primary font-bold shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Smartphone className="w-6 h-6 mb-2" />
                        <span className="text-sm">GCash</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleChoosePaymentMethod('cash')}
                        className={`p-4 rounded-2xl border flex flex-col items-center justify-center transition-all ${
                          paymentMethod === 'cash'
                            ? 'bg-primary/10 border-primary text-primary font-bold shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Banknote className="w-6 h-6 mb-2" />
                        <span className="text-sm">Cash</span>
                      </button>
                    </div>

                    {paymentMethod === 'gcash' ? (
                      <>
                        <div className="space-y-4 mb-6">
                          <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                              {t.gcashAccountName}
                            </label>
                            <input
                              type="text"
                              required
                              value={paymentDetails.cardholderName}
                              onChange={(e) => setPaymentDetails({...paymentDetails, cardholderName: e.target.value})}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary"
                              placeholder="Juan Dela Cruz"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                              {t.gcashMobileNumber}
                            </label>
                            <input
                              type="text"
                              required
                              value={paymentDetails.accountNumber}
                              onChange={(e) => setPaymentDetails({...paymentDetails, accountNumber: e.target.value})}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm font-mono focus:outline-none focus:border-primary"
                              placeholder="09123456789"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={isPaying}
                          className="w-full bg-primary text-white py-4 rounded-xl font-black text-base shadow-xl shadow-primary/20 hover:bg-primary/95 transition-all flex items-center justify-center space-x-2"
                        >
                          {isPaying ? (
                            <>{t.processingPayment}</>
                          ) : (
                            <>{t.payAmountNow(formatCurrency(currentActiveOrder.total))}</>
                          )}
                        </button>
                      </>
                    ) : (
                      <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-5 text-left">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <Banknote className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-emerald-950">{t.settleCashTitle}</p>
                            <p className="text-xs text-emerald-800 leading-relaxed mt-1">
                              {t.settleCashDesc(formatCurrency(currentActiveOrder.total))}
                            </p>
                            <div className="mt-3 pt-3 border-t border-emerald-200/80 flex items-center gap-2 text-xs font-semibold text-emerald-900">
                              <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
                              <span>{t.waitingCounterConfirm}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </form>
                </div>
              ) : isOrderInCancelWindow ? (
                <div className="text-center bg-slate-50 p-4 rounded-2xl text-slate-500 text-xs font-medium flex items-center justify-center space-x-2">
                  <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{t.confirmWindowFooterHint}</span>
                </div>
              ) : (
                <div className="text-center bg-slate-50 p-4 rounded-2xl text-slate-500 text-xs font-medium flex items-center justify-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-amber-500" />
                  <span>{t.paymentUnlockHint}</span>
                </div>
              )}
            </div>
          ) : (
            /* Menu Catalog */
            <div className="flex-1 min-h-0 flex flex-col">
              {addingTargetOrder && (
                <div className="shrink-0 mb-3 bg-lime-50 border border-lime-300 text-slate-900 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start sm:items-center gap-2.5">
                    <UtensilsCrossed className="w-4 h-4 text-primary shrink-0 mt-0.5 sm:mt-0" />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900">
                        {t.addingToOrderBanner(addingTargetOrder.id)}
                      </p>
                      <p className="text-[11px] text-slate-600">{t.addingToOrderSub}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingToOrderId(null);
                      setCart([]);
                      setCustomerNotes('');
                      setIsCartOpen(false);
                    }}
                    className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-white border border-lime-300 text-xs font-bold text-slate-700 hover:bg-lime-100 transition-colors inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t.backToOrder}</span>
                  </button>
                </div>
              )}
              {cancelledNotice && (
                <div className="shrink-0 mb-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      {cancelledNotice === 'expired'
                        ? t.cancelledExpiredNotice
                        : t.cancelledManualNotice}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCancelledNotice(null)}
                    className="text-xs font-bold text-rose-700 hover:underline shrink-0"
                  >
                    {t.dismiss}
                  </button>
                </div>
              )}
              {/* Fixed Top Section: Banner, Available Menu Header, Search & Category Filter */}
              <div className="shrink-0 space-y-3 sm:space-y-4 pb-3 sm:pb-4 bg-slate-50">
                {/* Auto-Sliding Advertisement Banner for Top 5 Most Ordered Food & Drinks */}
                {topOrderedItems.length > 0 && (
                  <section
                    aria-label="Most Ordered Promotions"
                    onMouseEnter={() => setIsBannerPaused(true)}
                    onMouseLeave={() => setIsBannerPaused(false)}
                    onTouchStart={(e) => {
                      setIsBannerPaused(true);
                      setTouchStartX(e.touches[0].clientX);
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartX !== null && topOrderedItems.length > 1) {
                        const diff = touchStartX - e.changedTouches[0].clientX;
                        if (Math.abs(diff) > 40) {
                          setActiveSlide(prev =>
                            diff > 0
                              ? (prev + 1) % topOrderedItems.length
                              : (prev - 1 + topOrderedItems.length) % topOrderedItems.length
                          );
                        }
                      }
                      setTouchStartX(null);
                      setIsBannerPaused(false);
                    }}
                    className="relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-900 h-40 sm:h-52 md:h-60"
                  >
                    <div
                      className="flex h-full transition-transform duration-500 ease-out"
                      style={{ transform: `translateX(-${activeSlide * 100}%)` }}
                    >
                      {topOrderedItems.map((item, idx) => (
                        <div key={item.id} className="w-full h-full flex-shrink-0 relative">
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/75 to-slate-900/25" />
                          <div className="absolute inset-0 px-10 py-3 sm:px-14 sm:py-6 md:px-16 md:py-8 flex flex-col justify-center max-w-2xl">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-lime-300 mb-1 sm:mb-2">
                            <span>{t.mostOrdered(idx + 1)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{translateCategory(item.category, language)}</span>
                            {item.orderCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{t.ordersCount(item.orderCount)}</span>
                              </>
                            )}
                          </div>
                          <h2 className="text-lg sm:text-2xl md:text-3xl font-bold text-white tracking-tight mb-1 sm:mb-2 line-clamp-1">
                            {item.name}
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-2 mb-3 sm:mb-5">
                            {getPromoHeadline(item, idx)}
                          </p>
                          <div className="flex items-center gap-3 sm:gap-4">
                            <button
                              type="button"
                              onClick={() => handleAddToCart(item)}
                              className="bg-primary hover:bg-primary-hover text-white px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-md whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{t.orderNow}</span>
                            </button>
                            <span className="text-sm sm:text-lg font-bold text-white font-mono tabular-nums">
                              {formatCurrency(item.price)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Manual Slide Controls */}
                  {topOrderedItems.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveSlide(prev => (prev - 1 + topOrderedItems.length) % topOrderedItems.length)}
                        aria-label="Previous featured dish"
                        className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors backdrop-blur-xs"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSlide(prev => (prev + 1) % topOrderedItems.length)}
                        aria-label="Next featured dish"
                        className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors backdrop-blur-xs"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>

                      {/* Slide Indicators */}
                      <div className="absolute bottom-2.5 sm:bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-5 flex items-center gap-1.5">
                        {topOrderedItems.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveSlide(idx)}
                            aria-label={`View featured item ${idx + 1}: ${item.name}`}
                            className={`h-1.5 rounded-full transition-all ${
                              activeSlide === idx ? 'w-6 bg-lime-300' : 'w-2 bg-white/40 hover:bg-white/70'
                            }`}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </section>
              )}

                {/* Available Menus Header, Search & Categories */}
                <section aria-label={t.availableMenu} className="space-y-3 sm:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                      {t.availableMenu}
                    </h2>
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      {t.itemCountLabel(filteredProducts.length)}
                    </span>
                  </div>

                  {/* Dine In / Takeout Selector */}
                  <div
                    role="group"
                    aria-label={t.orderType}
                    className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-1 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setOrderType('dine_in')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                        orderType === 'dine_in'
                          ? 'bg-primary text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <UtensilsCrossed className="w-3.5 h-3.5" />
                      <span>{t.dineIn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderType('takeout')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                        orderType === 'takeout'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{t.takeout}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row gap-3 sm:gap-4 items-stretch md:items-center justify-between">
                  <div className="relative w-full md:w-80 lg:w-96 shrink-0">
                    <Search className="absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                    <input
                      type="text"
                      placeholder={t.searchPlaceholder}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl sm:rounded-2xl py-2.5 sm:py-3.5 pl-10 sm:pl-12 pr-4 text-sm shadow-xs focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* Continuous Sliding Category Filters */}
                  <div className="flex-1 min-w-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const el = categoryTrackRef.current;
                        if (selectedCategory !== categories[0]) {
                          stepCategory(-1);
                        } else if (el) {
                          el.scrollBy({ left: -180, behavior: 'smooth' });
                        }
                      }}
                      disabled={selectedCategory === categories[0] && !canScrollLeft}
                      aria-label="Previous category filter"
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center shrink-0 shadow-xs transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div
                      ref={categoryTrackRef}
                      onScroll={updateFilterScrollEdges}
                      onMouseDown={(e) => {
                        const el = categoryTrackRef.current;
                        if (!el) return;
                        dragStateRef.current = {
                          isDown: true,
                          startX: e.pageX - el.offsetLeft,
                          scrollLeft: el.scrollLeft,
                          hasDragged: false,
                        };
                      }}
                      onMouseMove={(e) => {
                        const el = categoryTrackRef.current;
                        if (!el || !dragStateRef.current.isDown) return;
                        const x = e.pageX - el.offsetLeft;
                        const walk = x - dragStateRef.current.startX;
                        if (Math.abs(walk) > 6) {
                          dragStateRef.current.hasDragged = true;
                        }
                        el.scrollLeft = dragStateRef.current.scrollLeft - walk;
                      }}
                      onMouseUp={() => {
                        dragStateRef.current.isDown = false;
                      }}
                      onMouseLeave={() => {
                        dragStateRef.current.isDown = false;
                      }}
                      className="flex-1 min-w-0 flex gap-2 overflow-x-auto scroll-smooth snap-x snap-proximity py-0.5 cursor-grab active:cursor-grabbing select-none touch-pan-x [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {categories.map(cat => {
                        const catColor = getMenuCardColor(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            ref={(el) => {
                              categoryBtnRefs.current[cat] = el;
                            }}
                            onClick={() => {
                              if (dragStateRef.current.hasDragged) {
                                dragStateRef.current.hasDragged = false;
                                return;
                              }
                              selectAndSlideCategory(cat);
                            }}
                            className={`snap-start px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs font-bold whitespace-nowrap transition-all shrink-0 ${
                              selectedCategory === cat ? catColor.filterActive : catColor.filterInactive
                            }`}
                          >
                            {translateCategory(cat, language)}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const el = categoryTrackRef.current;
                        const lastCat = categories[categories.length - 1];
                        if (selectedCategory !== lastCat) {
                          stepCategory(1);
                        } else if (el) {
                          el.scrollBy({ left: 180, behavior: 'smooth' });
                        }
                      }}
                      disabled={selectedCategory === categories[categories.length - 1] && !canScrollRight}
                      aria-label="Next category filter"
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center shrink-0 shadow-xs transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  </div>
                </section>
              </div>

              {/* Scrollable Listed Menu Grid */}
              <div
                className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-0.5 ${totalCartItems > 0 ? 'pb-24 sm:pb-6' : 'pb-6'}`}
                onTouchStart={(e) => {
                    menuTouchRef.current = {
                      x: e.touches[0].clientX,
                      y: e.touches[0].clientY,
                    };
                  }}
                  onTouchEnd={(e) => {
                    if (!menuTouchRef.current) return;
                    const dx = menuTouchRef.current.x - e.changedTouches[0].clientX;
                    const dy = menuTouchRef.current.y - e.changedTouches[0].clientY;
                    menuTouchRef.current = null;
                    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                      stepCategory(dx > 0 ? 1 : -1);
                    }
                  }}
                >
                {filteredProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center">
                    <p className="text-sm font-semibold text-slate-600 mb-3">
                      {t.noMenuMatch}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        selectAndSlideCategory('All');
                        setSearchQuery('');
                      }}
                      className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover transition-colors"
                    >
                      {t.showAllMenuItems}
                    </button>
                  </div>
                ) : (
                  <div key={selectedCategory} className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5 md:gap-6 animate-fade-in">
                    {filteredProducts.map(product => {
                      const cartItem = cartById.get(product.id);
                      const cardColor = getMenuCardColor(product.category);
                      const isUnavailable = product.stock <= 0 || product.isAvailable === false;
                      return (
                        <div 
                          key={product.id}
                          className={`${cardColor.card} rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs hover:shadow-xl hover:-translate-y-0.5 transition-all flex flex-col justify-between group ${
                            isUnavailable ? 'opacity-65' : ''
                          }`}
                        >
                          <div>
                            <div className="h-32 sm:h-44 md:h-48 overflow-hidden bg-slate-100 relative">
                              <img 
                                src={product.image} 
                                alt={product.name} 
                                className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ${
                                  isUnavailable ? 'grayscale' : ''
                                }`}
                                referrerPolicy="no-referrer"
                              />
                              <span className={`absolute top-2 right-2 sm:top-3 sm:right-3 bg-white/95 backdrop-blur-xs px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-black ${cardColor.label} shadow-xs font-mono tabular-nums`}>
                                {formatCurrency(product.price)}
                              </span>
                              {isUnavailable && (
                                <span className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3 bg-rose-600 text-white px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-xs">
                                  Not Available
                                </span>
                              )}
                            </div>
                            <div className="p-3 sm:p-5">
                              <span className={`text-[10px] font-bold ${cardColor.label} uppercase tracking-wider block truncate`}>
                                {translateCategory(product.category, language)}
                              </span>
                              <h3 className="text-xs sm:text-base font-bold text-slate-900 mt-0.5 sm:mt-1 mb-1 sm:mb-2 line-clamp-2 leading-snug">
                                {product.name}
                              </h3>
                              {product.description && (
                                <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-2 leading-relaxed">
                                  {product.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="p-3 sm:p-5 pt-0">
                            {isUnavailable ? (
                              <button
                                type="button"
                                disabled
                                className="w-full bg-slate-200 text-slate-500 py-2 sm:py-3 rounded-xl sm:rounded-2xl font-bold text-[11px] sm:text-xs cursor-not-allowed flex items-center justify-center"
                              >
                                <span>Not Available</span>
                              </button>
                            ) : cartItem ? (
                              <div className={`flex items-center justify-between ${cardColor.customerCartWrap} rounded-xl sm:rounded-2xl p-1`}>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQuantity(product.id, -1)}
                                  aria-label={`Decrease quantity of ${product.name}`}
                                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-white ${cardColor.label} flex items-center justify-center shadow-xs hover:bg-slate-50`}
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="text-xs sm:text-sm font-bold tabular-nums px-2">
                                  {t.inCart(cartItem.quantity)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQuantity(product.id, 1)}
                                  aria-label={`Increase quantity of ${product.name}`}
                                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl ${cardColor.customerCartBtn} flex items-center justify-center shadow-xs transition-colors`}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAddToCart(product)}
                                className={`w-full ${cardColor.customerAddButton} py-2 sm:py-3 rounded-xl sm:rounded-2xl font-bold text-[11px] sm:text-xs transition-all flex items-center justify-center space-x-1.5`}
                              >
                                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                <span>{t.addToOrder}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
      </main>

      {/* Mobile Floating Bottom Cart Bar */}
      {!currentActiveOrder && totalCartItems > 0 && !isCartOpen && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-lg">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="w-full bg-primary text-white py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-between shadow-md active:scale-[0.99] transition-transform"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4" />
              <span className="tabular-nums">{t.itemCountLabel(totalCartItems)}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span>{t.viewOrder}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
            </span>
          </button>
        </div>
      )}

      {/* Cart Drawer Modal */}
      {isCartOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl animate-scale-up">
            <div className="p-4 sm:p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900">
                  {addingTargetOrder ? t.additionalOrderTitle : t.yourTableOrder}
                </h2>
                <p className="text-xs text-slate-500">
                  {addingTargetOrder
                    ? `${t.orderNumber(addingTargetOrder.id)} · ${activeTableLabel}`
                    : activeTableLabel}
                </p>
              </div>
              <button 
                onClick={() => setIsCartOpen(false)}
                aria-label="Close cart"
                className="p-2 hover:bg-slate-200 rounded-xl transition-colors text-slate-500"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {cart.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <ShoppingCart className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  <p className="text-sm font-medium">{t.cartEmpty}</p>
                </div>
              ) : (
                <div className="space-y-3 sm:space-y-4">
                  {cart.map(item => (
                    <div key={item.id} className="flex items-center justify-between gap-2 bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-100">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-bold text-slate-800 truncate">{item.name}</h4>
                        <p className="text-xs text-primary font-mono font-bold tabular-nums">{formatCurrency(item.price)}</p>
                      </div>
                      <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0">
                        <button
                          onClick={() => handleUpdateQuantity(item.id, -1)}
                          className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-bold text-sm w-4 text-center">{item.quantity}</span>
                        <button
                          onClick={() => handleUpdateQuantity(item.id, 1)}
                          className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="pt-4 space-y-3">
                    {!addingTargetOrder && (
                      <>
                        {isStaffAssisted && tables.length > 0 && (
                          <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">{t.assignTable}</label>
                            <select
                              value={selectedTableNumber === null ? '' : String(selectedTableNumber)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSelectedTableNumber(val === '' ? null : parseInt(val, 10));
                              }}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:border-primary"
                            >
                              <option value="">{t.walkInNoTable}</option>
                              {tables.map(tbl => (
                                <option key={tbl.id} value={String(tbl.number)}>
                                  {tbl.name?.trim() ? `${tbl.name.trim()} (T${tbl.number})` : t.tableLabel(tbl.number)} ({tbl.status})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">{t.orderType}</label>
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setOrderType('dine_in')}
                              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                                orderType === 'dine_in'
                                  ? 'bg-primary/10 border-primary text-primary shadow-xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <UtensilsCrossed className="w-4 h-4" />
                              <span>{t.dineIn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setOrderType('takeout')}
                              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                                orderType === 'takeout'
                                  ? 'bg-amber-50 border-amber-500 text-amber-700 shadow-xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <ShoppingBag className="w-4 h-4" />
                              <span>{t.takeout}</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t.yourNameOptional}</label>
                          <input
                            type="text"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary"
                            placeholder={t.enterYourName}
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t.specialInstructionsOptional}</label>
                      <textarea
                        value={customerNotes}
                        onChange={(e) => setCustomerNotes(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary"
                        placeholder={addingTargetOrder ? t.additionalNotesPlaceholder : t.specialInstructionsPlaceholder}
                        rows={2}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-6 border-t border-slate-100 bg-slate-50 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{t.subtotal}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{t.vat12}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(tax)}</span>
                  </div>
                  {addingTargetOrder ? (
                    <>
                      <div className="flex justify-between text-xs font-semibold text-slate-700 pt-1">
                        <span>{t.additionalItemsTotal}</span>
                        <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>{t.currentOrderBalance}</span>
                        <span className="font-mono tabular-nums">{formatCurrency(addingTargetOrder.total)}</span>
                      </div>
                      <div className="flex justify-between text-lg font-black text-slate-900 pt-2 border-t border-slate-200">
                        <span>{t.newCombinedTotal}</span>
                        <span className="text-primary font-mono tabular-nums">
                          {formatCurrency(addingTargetOrder.total + total)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-lg font-black text-slate-900 pt-2 border-t border-slate-200">
                      <span>{t.totalAmount}</span>
                      <span className="text-primary">{formatCurrency(total)}</span>
                    </div>
                  )}
                </div>

                <button
                  onClick={handleCheckoutSubmit}
                  disabled={isSubmitting}
                  className="w-full bg-primary text-white py-4 rounded-2xl font-black text-base shadow-lg shadow-primary/20 hover:bg-primary/95 transition-all flex items-center justify-center space-x-2"
                >
                  {addingTargetOrder
                    ? (isSubmitting ? t.addingToOrderBtn : t.addToExistingOrderBtn)
                    : (isSubmitting ? t.placingOrder : t.placeOrderBtn)}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerOrder;
