import React, { useState, useMemo, useRef, useEffect, Fragment } from 'react';
import {
  Search,
  Plus,
  SortAsc,
  SortDesc,
  Trash2,
  Edit2,
  X,
  Image as ImageIcon,
  ChevronDown,
  Boxes,
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Coins,
  Receipt,
  Scale,
  Ban,
  RefreshCw,
} from 'lucide-react';
import { Product, ProductIngredient, Expense } from '../types';
import { formatCurrency } from '../utils/formatters';
import { EXPENSE_CATEGORIES, toDateKey } from '../utils/salesHelpers';
import {
  AUTO_LOW_REASON_PREFIX,
  ProducibleStockSummary,
  calculateProducibleStockFromExpenses,
  calculateProducibleUnitsFromIngredients,
  collectKnownIngredientNames,
  formatGrams,
  getAllIngredientPoolAlerts,
  getIngredientExpenseSummary,
  getProductIngredientStatus,
  splitProductDescriptionAndIngredients,
  summarizeProductIngredients,
} from '../utils/ingredientHelpers';
import LazyImage from '../components/LazyImage';

export type StockFilter = 'All' | 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Not Available';

export interface InventoryLaunchIntent {
  openExpenses?: boolean;
  ingredientName?: string;
  stockFilter?: StockFilter;
}

interface InventoryProps {
  products: Product[];
  onUpdateProducts: (products: Product[]) => void | Promise<void>;
  expenses?: Expense[];
  onAddExpense?: (expense: Omit<Expense, 'id' | 'createdAt' | 'recordedBy'>) => Promise<void>;
  onDeleteExpense?: (expenseId: string) => Promise<void>;
  onDeductProductIngredients?: (product: Product, unitQty: number) => Promise<void>;
  launchIntent?: InventoryLaunchIntent | null;
  onConsumeLaunchIntent?: () => void;
}
type SortKey = 'name' | 'price' | 'category' | 'stock';
type SortOrder = 'asc' | 'desc';

const DEFAULT_CATEGORIES = ['Coffee'];

const LEGACY_DEFAULT_CATEGORIES = new Set([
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
]);

const CUSTOM_CATEGORY_VALUE = '__custom__';

interface IngredientDraftRow {
  name: string;
  grams: string;
  costPerGram: string;
}

const Inventory: React.FC<InventoryProps> = ({
  products,
  onUpdateProducts,
  expenses = [],
  onAddExpense,
  onDeleteExpense,
  onDeductProductIngredients,
  launchIntent,
  onConsumeLaunchIntent,
}) => {
  const todayKey = toDateKey(new Date());
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('All');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<number | 'all'>(10);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const [ingredientRows, setIngredientRows] = useState<IngredientDraftRow[]>([]);
  const [deductInitialStockOnSave, setDeductInitialStockOnSave] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<Expense['category']>('Ingredients');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseIngredientName, setExpenseIngredientName] = useState('');
  const [expenseGrams, setExpenseGrams] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayKey);
  const [expenseNotes, setExpenseNotes] = useState('');
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [expenseSavedMsg, setExpenseSavedMsg] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const expenseFormScrollRef = useRef<HTMLDivElement>(null);

  const [formData, setFormData] = useState<Partial<Product>>({
    name: '',
    price: 0,
    category: 'Coffee',
    stock: 0,
    description: '',
    image: 'https://picsum.photos/seed/new/200/200',
  });

  useEffect(() => {
    if (!launchIntent) return;
    if (launchIntent.stockFilter) {
      setStockFilter(launchIntent.stockFilter);
      setCurrentPage(1);
    }
    if (launchIntent.openExpenses) {
      setExpenseDate(todayKey);
      if (launchIntent.ingredientName?.trim()) {
        const name = launchIntent.ingredientName.trim();
        setExpenseTitle(`${name} Restock`);
        setExpenseCategory('Ingredients');
        setExpenseIngredientName(name);
      }
      setIsExpenseModalOpen(true);
    }
    onConsumeLaunchIntent?.();
  }, [launchIntent, onConsumeLaunchIntent, todayKey]);

  const knownIngredientNames = useMemo(
    () => collectKnownIngredientNames(products, expenses),
    [products, expenses]
  );

  const ingredientPoolAlerts = useMemo(
    () => getAllIngredientPoolAlerts(expenses, products),
    [expenses, products]
  );

  const lowOrOutIngredientAlerts = useMemo(
    () => ingredientPoolAlerts.filter((a) => a.status === 'out' || a.status === 'low'),
    [ingredientPoolAlerts]
  );

  const productIngredientStatusMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getProductIngredientStatus>>();
    for (const p of products) {
      map.set(p.id, getProductIngredientStatus(p, expenses));
    }
    return map;
  }, [products, expenses]);

  const productProducibleStockMap = useMemo(() => {
    const map = new Map<string, ProducibleStockSummary>();
    for (const p of products) {
      map.set(p.id, calculateProducibleStockFromExpenses(p, expenses));
    }
    return map;
  }, [products, expenses]);

  const parsedIngredientDrafts = useMemo<ProductIngredient[]>(() => {
    return ingredientRows
      .map((row) => {
        const name = row.name.trim().slice(0, 80);
        const grams = Math.round((parseFloat(row.grams) || 0) * 100) / 100;
        const costPerGram = Math.round((parseFloat(row.costPerGram) || 0) * 10000) / 10000;
        return {
          name,
          grams,
          ...(costPerGram > 0 ? { costPerGram } : {}),
        };
      })
      .filter((ing) => ing.name.length > 0 && ing.grams > 0);
  }, [ingredientRows]);

  const draftProducibleSummary = useMemo(
    () =>
      calculateProducibleUnitsFromIngredients(
        parsedIngredientDrafts,
        expenses,
        Number(formData.stock) || 0
      ),
    [parsedIngredientDrafts, expenses, formData.stock]
  );

  const totalRecipeGrams = useMemo(
    () => Math.round(parsedIngredientDrafts.reduce((sum, ing) => sum + ing.grams, 0) * 100) / 100,
    [parsedIngredientDrafts]
  );

  const totalExpensesAmount = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const availableCategories = useMemo(() => {
    const seen = new Set(DEFAULT_CATEGORIES);
    const customList: string[] = [];
    for (const p of products) {
      const trimmed = p.category?.trim();
      if (trimmed && !seen.has(trimmed) && !LEGACY_DEFAULT_CATEGORIES.has(trimmed)) {
        seen.add(trimmed);
        customList.push(trimmed);
      }
    }
    customList.sort((a, b) => a.localeCompare(b));
    return [...DEFAULT_CATEGORIES, ...customList];
  }, [products]);

  const { totalStockValue, lowStockCount, criticalStockCount, stockHealth } = useMemo(() => {
    let stockValue = 0;
    let low = 0;
    let critical = 0;

    for (const p of products) {
      const producible = productProducibleStockMap.get(p.id);
      const effectiveLevel = producible ? producible.producibleUnits : p.stock;
      stockValue += p.price * effectiveLevel;
      if (effectiveLevel > 0 && effectiveLevel < 10) low++;
      if (effectiveLevel < 5) critical++;
    }

    const health =
      products.length > 0 ? Math.round(((products.length - low) / products.length) * 100) : 0;

    return {
      totalStockValue: stockValue,
      lowStockCount: low,
      criticalStockCount: critical,
      stockHealth: health,
    };
  }, [products, productProducibleStockMap]);

  const sortedAndFilteredProducts = useMemo(() => {
    const searchLower = searchTerm.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (
        searchLower &&
        !p.name.toLowerCase().includes(searchLower) &&
        !p.category.toLowerCase().includes(searchLower)
      ) {
        return false;
      }
      const ingStatus = productIngredientStatusMap.get(p.id);
      const effectiveLevel = productProducibleStockMap.get(p.id)?.producibleUnits ?? p.stock;
      const isUnavailable =
        effectiveLevel <= 0 || p.isAvailable === false || Boolean(ingStatus?.isOutOfIngredients);
      if (stockFilter === 'In Stock') return !isUnavailable;
      if (stockFilter === 'Low Stock')
        return (!isUnavailable && effectiveLevel < 10) || Boolean(ingStatus?.isLowIngredients);
      if (stockFilter === 'Out of Stock') return effectiveLevel === 0;
      if (stockFilter === 'Not Available') return isUnavailable;
      return true;
    });

    const dir = sortOrder === 'asc' ? 1 : -1;
    return filtered.sort((a, b) => {
      if (sortKey === 'name' || sortKey === 'category') {
        return a[sortKey].localeCompare(b[sortKey], undefined, { sensitivity: 'base' }) * dir;
      }
      if (sortKey === 'stock') {
        const aLevel = productProducibleStockMap.get(a.id)?.producibleUnits ?? a.stock;
        const bLevel = productProducibleStockMap.get(b.id)?.producibleUnits ?? b.stock;
        return (aLevel - bLevel) * dir;
      }
      return (a[sortKey] - b[sortKey]) * dir;
    });
  }, [
    products,
    searchTerm,
    stockFilter,
    sortKey,
    sortOrder,
    productIngredientStatusMap,
    productProducibleStockMap,
  ]);

  const totalPages = itemsPerPage === 'all' ? 1 : Math.max(1, Math.ceil(sortedAndFilteredProducts.length / itemsPerPage));

  const paginatedProducts = useMemo(() => {
    if (itemsPerPage === 'all') return sortedAndFilteredProducts;
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedAndFilteredProducts.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedAndFilteredProducts, currentPage, itemsPerPage]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddExpense || isSavingExpense) return;
    const parsedAmount = parseFloat(expenseAmount);
    if (!expenseTitle.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) return;
    const parsedGrams =
      expenseCategory === 'Ingredients'
        ? Math.round((parseFloat(expenseGrams) || 0) * 100) / 100
        : 0;
    const resolvedIngName =
      expenseCategory === 'Ingredients'
        ? (expenseIngredientName.trim() || expenseTitle.trim()).slice(0, 80)
        : '';

    setIsSavingExpense(true);
    try {
      await onAddExpense({
        title: expenseTitle.trim().slice(0, 120),
        category: expenseCategory,
        amount: Math.round(parsedAmount * 100) / 100,
        date: expenseDate || todayKey,
        ...(expenseNotes.trim() ? { notes: expenseNotes.trim().slice(0, 300) } : {}),
        ...(parsedGrams > 0
          ? {
              ingredientName: resolvedIngName,
              grams: parsedGrams,
              remainingGrams: parsedGrams,
            }
          : {}),
      });
      setExpenseTitle('');
      setExpenseAmount('');
      setExpenseIngredientName('');
      setExpenseGrams('');
      setExpenseNotes('');
      setExpenseSavedMsg(true);
      window.setTimeout(() => setExpenseSavedMsg(false), 3000);
    } finally {
      setIsSavingExpense(false);
    }
  };

  const toggleProductAvailability = (product: Product) => {
    const ingStatus = productIngredientStatusMap.get(product.id);
    const currentlyUnavailable =
      product.isAvailable === false || Boolean(ingStatus?.isOutOfIngredients);

    onUpdateProducts(
      products.map((p) => {
        if (p.id !== product.id) return p;
        if (currentlyUnavailable) {
          const next = { ...p };
          delete next.isAvailable;
          delete next.unavailableReason;
          return next;
        }
        return {
          ...p,
          isAvailable: false,
          unavailableReason: ingStatus?.isLowIngredients
            ? ingStatus.reason
            : 'Marked not available by admin',
        };
      })
    );
  };

  const handleMarkLowIngredientItemsUnavailable = async (productIds?: string[]) => {
    const targetIds = new Set(productIds);
    const nextProducts = products.map((p) => {
      const ingStatus = productIngredientStatusMap.get(p.id);
      if (!ingStatus) return p;
      const shouldTarget =
        targetIds.size > 0
          ? targetIds.has(p.id)
          : ingStatus.isOutOfIngredients || ingStatus.isLowIngredients;
      if (!shouldTarget || p.isAvailable === false) return p;
      return {
        ...p,
        isAvailable: false,
        unavailableReason:
          ingStatus.reason || `${AUTO_LOW_REASON_PREFIX} Low or depleted ingredients`,
      };
    });
    await onUpdateProducts(nextProducts);
  };

  const handlePrefillIngredientRestock = (ingredientName: string) => {
    setExpenseTitle(`${ingredientName} Restock`);
    setExpenseCategory('Ingredients');
    setExpenseIngredientName(ingredientName);
    setExpenseDate(todayKey);
    if (!isExpenseModalOpen) {
      setIsExpenseModalOpen(true);
    }
    window.setTimeout(() => {
      expenseFormScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
  };

  const confirmDelete = () => {
    if (!productToDelete) return;
    onUpdateProducts(products.filter((p) => p.id !== productToDelete));
    setIsDeleteConfirmOpen(false);
    setProductToDelete(null);
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setIsCustomCategory(false);
    setCustomCategory('');
    setIngredientRows([]);
    setDeductInitialStockOnSave(false);
    setFormData({
      name: '',
      price: 0,
      category: 'Coffee',
      stock: 50,
      description: '',
      image: `https://picsum.photos/seed/${Math.random()}/200/200`,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (product: Product) => {
    const { cleanDescription, ingredients } = splitProductDescriptionAndIngredients(
      product.description,
      product.ingredients
    );
    setEditingProduct({
      ...product,
      ...(cleanDescription ? { description: cleanDescription } : { description: undefined }),
      ...(ingredients.length > 0 ? { ingredients } : { ingredients: undefined }),
    });
    const trimmedCategory = product.category?.trim() || '';
    const isListed = availableCategories.includes(trimmedCategory);
    setIsCustomCategory(!isListed && trimmedCategory.length > 0);
    setCustomCategory(!isListed ? trimmedCategory : '');
    setIngredientRows(
      ingredients.map((ing) => ({
        name: ing.name,
        grams: String(ing.grams),
        costPerGram: ing.costPerGram ? String(ing.costPerGram) : '',
      }))
    );
    setDeductInitialStockOnSave(false);
    setFormData({
      ...product,
      description: cleanDescription,
      ingredients,
    });
    setIsModalOpen(true);
  };

  const handleAddIngredientRow = () => {
    setIngredientRows((prev) => [...prev, { name: '', grams: '', costPerGram: '' }]);
  };

  const handleUpdateIngredientRow = (
    idx: number,
    field: keyof IngredientDraftRow,
    value: string
  ) => {
    setIngredientRows((prev) =>
      prev.map((row, rIdx) => (rIdx === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveIngredientRow = (idx: number) => {
    setIngredientRows((prev) => prev.filter((_, rIdx) => rIdx !== idx));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setFormData((prev) => ({ ...prev, image: reader.result as string }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProduct) return;
    const resolvedCategory = (isCustomCategory ? customCategory : formData.category || '').trim().slice(0, 80);
    if (!resolvedCategory) return;

    setIsSavingProduct(true);
    try {
      const { cleanDescription } = splitProductDescriptionAndIngredients(formData.description);
      const calculatedStock = draftProducibleSummary.hasTrackedExpenseStock
        ? draftProducibleSummary.producibleUnits
        : Math.max(0, Number(formData.stock) || 0);
      const payload: Partial<Product> = {
        ...formData,
        stock: calculatedStock,
        name: (formData.name || '').trim().slice(0, 120),
        category: resolvedCategory,
        description: cleanDescription,
        ingredients: parsedIngredientDrafts,
      };

      const savedProduct: Product = editingProduct
        ? { ...editingProduct, ...(payload as Product) }
        : { ...(payload as Product), id: Math.random().toString(36).slice(2, 11) };

      if (editingProduct) {
        await onUpdateProducts(
          products.map((p) => (p.id === editingProduct.id ? savedProduct : p))
        );
      } else {
        await onUpdateProducts([...products, savedProduct]);
      }

      if (
        !editingProduct &&
        !draftProducibleSummary.hasTrackedExpenseStock &&
        deductInitialStockOnSave &&
        savedProduct.stock > 0 &&
        parsedIngredientDrafts.length > 0 &&
        onDeductProductIngredients
      ) {
        await onDeductProductIngredients(savedProduct, savedProduct.stock);
      }

      setIsModalOpen(false);
    } finally {
      setIsSavingProduct(false);
    }
  };

  const SortIndicator = ({ column }: { column: SortKey }) =>
    sortKey === column ? (
      sortOrder === 'asc' ? (
        <SortAsc className="w-3 h-3 ml-1 text-primary inline" />
      ) : (
        <SortDesc className="w-3 h-3 ml-1 text-primary inline" />
      )
    ) : (
      <div className="w-3 h-3 ml-1 opacity-20 inline-block" />
    );

  return (
    <Fragment>
      <div className="p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in bg-white">
        <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 mb-8">
          <h1 className="text-2xl font-bold text-white tracking-tight">Stock Management</h1>
          <p className="text-lime-100/85 text-sm mt-0.5">Monitor levels and manage restaurant assets</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-gradient-to-br from-indigo-700 via-blue-700 to-sky-600 border border-blue-500/30 shadow-md shadow-blue-600/15 p-6 rounded-3xl text-white hover:-translate-y-0.5 transition-all duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <Coins className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-blue-50/90">Asset Value</span>
            </div>
            <p className="text-blue-50 text-sm font-medium mb-1">Total Stock Value</p>
            <p className="text-3xl font-bold text-white tabular-nums">₱{totalStockValue.toLocaleString()}</p>
          </div>
          <div className="bg-gradient-to-br from-rose-600 via-red-600 to-orange-700 border border-red-500/30 shadow-md shadow-red-600/15 p-6 rounded-3xl text-white hover:-translate-y-0.5 transition-all duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <CircleAlert className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-rose-50/90">&lt; 5 Units</span>
            </div>
            <p className="text-rose-50 text-sm font-medium mb-1">Critical Levels</p>
            <p className="text-3xl font-bold text-white tabular-nums">{criticalStockCount} Items</p>
          </div>
          <div className="bg-gradient-to-br from-amber-700 via-orange-600 to-rose-600 border border-orange-500/30 shadow-md shadow-orange-600/15 p-6 rounded-3xl text-white hover:-translate-y-0.5 transition-all duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-amber-50/90">1–9 Units</span>
            </div>
            <p className="text-amber-50 text-sm font-medium mb-1">Low Stock Alerts</p>
            <p className="text-3xl font-bold text-white tabular-nums">{lowStockCount} Items</p>
          </div>
          <div className="bg-gradient-to-br from-lime-700 via-emerald-600 to-teal-600 border border-emerald-500/30 shadow-md shadow-emerald-600/15 p-6 rounded-3xl text-white hover:-translate-y-0.5 transition-all duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center backdrop-blur-sm">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <span className="text-xs font-medium text-emerald-50/90">Availability</span>
            </div>
            <p className="text-emerald-50 text-sm font-medium mb-1">Stock Health</p>
            <p className="text-3xl font-bold text-white tabular-nums">{stockHealth}%</p>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-6 gap-4">
          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-80">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Filter inventory..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 pl-12 pr-4 text-slate-900 focus:outline-none focus:border-primary"
              />
            </div>
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as StockFilter)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none"
            >
              <option value="All">All Levels</option>
              <option value="In Stock">Available / In Stock</option>
              <option value="Low Stock">Low Stock / Low Ingredients</option>
              <option value="Not Available">Not Available</option>
              <option value="Out of Stock">Out of Stock (0 Qty)</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => {
                setExpenseDate(todayKey);
                setIsExpenseModalOpen(true);
              }}
              className="relative flex-1 lg:flex-none flex items-center justify-center space-x-2 bg-slate-900 hover:bg-slate-800 px-5 py-3 rounded-xl transition-all text-white font-bold whitespace-nowrap shrink-0"
            >
              <Receipt className="w-4 h-4" />
              <span>Expenses</span>
              {lowOrOutIngredientAlerts.length > 0 && (
                <span className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">
                  {lowOrOutIngredientAlerts.length} Low
                </span>
              )}
            </button>
            <button
              onClick={handleOpenAdd}
              className="flex-1 lg:flex-none flex items-center justify-center space-x-2 bg-primary hover:bg-primary-hover px-6 py-3 rounded-xl transition-all text-white font-bold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Item</span>
            </button>
          </div>
        </div>

        {/* Bought Ingredient Low / Out of Stock Restock Notification Banner */}
        {lowOrOutIngredientAlerts.length > 0 && (
          <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-amber-950">
                  Bought Ingredients Low on Stock — Restock Needed ({lowOrOutIngredientAlerts.length})
                </p>
                <p className="text-xs text-amber-900 mt-0.5">
                  {lowOrOutIngredientAlerts
                    .map(
                      (a) =>
                        `${a.pool.ingredientName} (${formatGrams(a.pool.totalRemainingGrams)} left${a.status === 'out' ? ' · Out/Unavailable' : ' · Low'})`
                    )
                    .join(' · ')}
                  . Items with no usable ingredients are marked <strong>Not Available</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setExpenseDate(todayKey);
                setIsExpenseModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Restock in Expenses</span>
            </button>
          </div>
        )}

        {/* Main Inventory Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-slate-500 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">
                <tr>
                  <th className="py-4 px-6 cursor-pointer" onClick={() => handleSort('name')}>
                    Item <SortIndicator column="name" />
                  </th>
                  <th className="py-4 px-6 text-center cursor-pointer" onClick={() => handleSort('category')}>
                    Category <SortIndicator column="category" />
                  </th>
                  <th className="py-4 px-6 text-right cursor-pointer" onClick={() => handleSort('price')}>
                    Price <SortIndicator column="price" />
                  </th>
                  <th className="py-4 px-6 text-center cursor-pointer" onClick={() => handleSort('stock')}>
                    Current Level <SortIndicator column="stock" />
                  </th>
                  <th className="py-4 px-6 text-center">Status</th>
                  <th className="py-4 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="text-sm divide-y divide-slate-100">
                {paginatedProducts.map((product) => {
                  const ingStatus = productIngredientStatusMap.get(product.id);
                  const producible = productProducibleStockMap.get(product.id);
                  const currentLevel = producible ? producible.producibleUnits : product.stock;
                  const hasTrackedExpenseStock = Boolean(producible?.hasTrackedExpenseStock);
                  const limitingIngredient = producible?.limitingIngredient || null;
                  const missingExpenseIngredients = producible?.missingExpenseIngredients || [];
                  const isOutOfIngredients = Boolean(ingStatus?.isOutOfIngredients);
                  const isLowIngredients = Boolean(ingStatus?.isLowIngredients);
                  const isManuallyUnavailable = product.isAvailable === false;
                  const isNotAvailable = currentLevel <= 0 || isManuallyUnavailable || isOutOfIngredients;
                  const { ingredients: resolvedIngredients } = splitProductDescriptionAndIngredients(
                    product.description,
                    product.ingredients
                  );
                  return (
                    <tr key={product.id} className="hover:bg-slate-50 transition-colors group">
                      <td className="py-4 px-6">
                        <div className="flex items-center space-x-4">
                          <LazyImage src={product.image} alt={product.name} className="w-10 h-10 rounded-lg shrink-0" />
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 block">{product.name}</span>
                            {resolvedIngredients.length > 0 && (
                              <span
                                className={`text-[11px] font-medium block mt-0.5 truncate max-w-xs ${
                                  isOutOfIngredients
                                    ? 'text-rose-600'
                                    : isLowIngredients
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                {summarizeProductIngredients(resolvedIngredients)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <span className="px-2 py-1 bg-slate-100 text-slate-500 rounded text-[10px] font-bold uppercase">
                          {product.category}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right font-mono font-bold text-primary">
                        ₱{product.price.toLocaleString()}
                      </td>
                      <td className="py-4 px-6">
                        <div className="flex flex-col items-center space-y-1.5 min-w-[140px]">
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-black text-slate-900 text-base tabular-nums">
                              {currentLevel}
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              {hasTrackedExpenseStock ? 'can make' : 'units'}
                            </span>
                          </div>
                          <div className="w-full max-w-[96px] h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                !isNotAvailable ? 'bg-lime-500' : 'bg-red-500'
                              }`}
                              style={{ width: `${Math.min(100, currentLevel)}%` }}
                            />
                          </div>
                          {hasTrackedExpenseStock && limitingIngredient && (
                            <span
                              className={`text-[10px] font-medium text-center max-w-[165px] truncate ${
                                currentLevel <= 0
                                  ? 'text-rose-600'
                                  : currentLevel < 5
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                              }`}
                              title={producible?.breakdown
                                .map((b) =>
                                  b.remainingGrams !== null
                                    ? `${b.name}: ${formatGrams(b.remainingGrams)} left (${b.possibleUnits} servings @ ${formatGrams(b.requiredGrams)})`
                                    : `${b.name}: not in Expenses`
                                )
                                .join(' · ')}
                            >
                              {limitingIngredient.name}: {formatGrams(limitingIngredient.remainingGrams)} left
                            </span>
                          )}
                          {hasTrackedExpenseStock && missingExpenseIngredients.length > 0 && (
                            <span
                              className="text-[9px] text-slate-400 max-w-[165px] truncate"
                              title={`Not yet recorded in Expenses: ${missingExpenseIngredients.join(', ')}`}
                            >
                              Not in Expenses: {missingExpenseIngredients.join(', ')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-tighter ${
                              isNotAvailable
                                ? 'bg-red-600 text-white'
                                : isLowIngredients
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {isNotAvailable
                              ? 'Not Available'
                              : isLowIngredients
                                ? 'Low Ingredients'
                                : 'In Stock'}
                          </span>
                          {(isOutOfIngredients || isLowIngredients || product.unavailableReason) && (
                            <span className="text-[10px] text-slate-500 max-w-[160px] truncate" title={ingStatus?.reason || product.unavailableReason}>
                              {isOutOfIngredients
                                ? `No ${ingStatus?.depletedIngredients.map((d) => d.name).join(', ')} left`
                                : isLowIngredients
                                  ? `Low: ${ingStatus?.lowIngredients.map((l) => `${l.name} (${formatGrams(l.remainingGrams)})`).join(', ')}`
                                  : product.unavailableReason}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleProductAvailability(product)}
                          title={isNotAvailable ? 'Mark Available' : 'Mark Not Available'}
                          aria-label={isNotAvailable ? `Mark ${product.name} available` : `Mark ${product.name} not available`}
                          className={`p-2 transition-colors rounded-lg ${
                            isManuallyUnavailable || isOutOfIngredients
                              ? 'text-emerald-600 hover:bg-emerald-50'
                              : 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                          }`}
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(product)}
                          className="p-2 text-slate-400 hover:text-blue-600 transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setProductToDelete(product.id);
                            setIsDeleteConfirmOpen(true);
                          }}
                          className="p-2 text-slate-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-6 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-4">
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Show:</span>
              <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
                {[10, 100, 500, 'all'].map((value) => (
                  <button
                    key={value}
                    onClick={() => {
                      setItemsPerPage(value as number | 'all');
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${
                      itemsPerPage === value ? 'bg-primary text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    {value === 'all' ? 'All' : value}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2">
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex space-x-1">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronDown className="w-4 h-4 rotate-90" />
                </button>

                <div className="flex space-x-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    const pageNum =
                      totalPages <= 5
                        ? i + 1
                        : currentPage <= 3
                          ? i + 1
                          : currentPage >= totalPages - 2
                            ? totalPages - 4 + i
                            : currentPage - 2 + i;

                    return (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-8 h-8 flex items-center justify-center rounded-lg border text-xs font-bold transition-all ${
                          currentPage === pageNum
                            ? 'bg-primary border-primary text-white shadow-md'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-primary'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                </div>

                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronDown className="w-4 h-4 -rotate-90" />
                </button>
              </div>
            </div>
          </div>

          {sortedAndFilteredProducts.length === 0 && (
            <div className="py-20 text-center text-slate-300">
              <Boxes className="w-12 h-12 mb-4 opacity-10 mx-auto" />
              <p className="text-sm">No items matching your current filters.</p>
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {isDeleteConfirmOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-8 text-center animate-scale-up">
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <Trash2 className="w-8 h-8 text-red-500" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Delete Item?</h3>
            <p className="text-slate-500 text-sm mb-8">Are you sure you want to permanently delete this item from inventory?</p>
            <div className="flex gap-4">
              <button
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="flex-1 py-3 text-slate-500 font-bold border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 py-3 bg-red-500 text-white font-bold rounded-xl hover:bg-red-600 shadow-lg transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal for Add/Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col animate-scale-up">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0">
              <h2 className="text-xl font-bold text-slate-900">{editingProduct ? 'Edit Product' : 'Add New Item'}</h2>
              <button
                type="button"
                disabled={isSavingProduct}
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-900 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Item Name</label>
                    <input
                      required
                      type="text"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Category</label>
                    <select
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                      value={isCustomCategory ? CUSTOM_CATEGORY_VALUE : formData.category}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === CUSTOM_CATEGORY_VALUE) {
                          setIsCustomCategory(true);
                        } else {
                          setIsCustomCategory(false);
                          setCustomCategory('');
                          setFormData({ ...formData, category: val });
                        }
                      }}
                    >
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      <option value={CUSTOM_CATEGORY_VALUE}>+ Add Category Manually</option>
                    </select>

                    {isCustomCategory && (
                      <div className="mt-2.5">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                          New Category Name
                        </label>
                        <input
                          required
                          type="text"
                          maxLength={80}
                          autoFocus
                          value={customCategory}
                          onChange={(e) => setCustomCategory(e.target.value)}
                          placeholder="Type category name..."
                          className="w-full bg-white border border-primary/50 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                        />
                      </div>
                    )}
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Price (₱)</label>
                    <input
                      required
                      type="number"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                      {draftProducibleSummary.hasTrackedExpenseStock
                        ? 'Current Level (From Expenses)'
                        : 'Initial Stock'}
                    </label>
                    {draftProducibleSummary.hasTrackedExpenseStock ? (
                      <div className="w-full bg-emerald-50/70 border border-emerald-200 rounded-xl py-2.5 px-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-lg font-black text-emerald-950 tabular-nums">
                            {draftProducibleSummary.producibleUnits} can make
                          </span>
                          {draftProducibleSummary.limitingIngredient && (
                            <span className="text-[11px] font-semibold text-emerald-800 truncate">
                              Limited by {draftProducibleSummary.limitingIngredient.name}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <input
                        required
                        type="number"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 focus:outline-none focus:border-primary"
                        value={formData.stock}
                        onChange={(e) => setFormData({ ...formData, stock: Number(e.target.value) })}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Menu Description (separate from Ingredients) */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest">
                    Menu Description
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Shown to customers &amp; cashiers
                  </span>
                </div>
                <textarea
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary min-h-[76px] resize-y"
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Optional customer-facing menu description (ingredients are edited separately below)..."
                />
              </div>

              {/* Recipe Ingredients per serving (Grams) -> Deducted to Expenses */}
              <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Scale className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Ingredients (Measured in Grams)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        e.g. 18g of Espresso per serving — automatically deducted to Expenses
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddIngredientRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Ingredient</span>
                  </button>
                </div>

                <datalist id="inventory-ingredient-suggestions">
                  {knownIngredientNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>

                {ingredientRows.length > 0 ? (
                  <div className="space-y-2.5">
                    {ingredientRows.map((row, idx) => {
                      const pool = row.name.trim()
                        ? getIngredientExpenseSummary(expenses, row.name)
                        : null;
                      const gramsNum = Math.max(0, parseFloat(row.grams) || 0);
                      const costPerGramNum = Math.max(0, parseFloat(row.costPerGram) || 0);
                      const servingCost =
                        costPerGramNum > 0
                          ? gramsNum * costPerGramNum
                          : pool && pool.weightedCostPerGram > 0
                            ? gramsNum * pool.weightedCostPerGram
                            : 0;

                      return (
                        <div
                          key={idx}
                          className="bg-white border border-slate-200 rounded-xl p-3 space-y-2"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                            <div className="sm:col-span-5">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                Ingredient Name
                              </label>
                              <input
                                type="text"
                                list="inventory-ingredient-suggestions"
                                maxLength={80}
                                value={row.name}
                                onChange={(e) =>
                                  handleUpdateIngredientRow(idx, 'name', e.target.value)
                                }
                                placeholder="e.g. Espresso"
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2 px-3 text-sm text-slate-900 focus:outline-none focus:border-primary"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                Grams (g)
                              </label>
                              <div className="relative">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  value={row.grams}
                                  onChange={(e) =>
                                    handleUpdateIngredientRow(idx, 'grams', e.target.value)
                                  }
                                  placeholder="18"
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2 pl-3 pr-7 text-sm font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                  g
                                </span>
                              </div>
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                Cost / g (₱ Opt.)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.costPerGram}
                                onChange={(e) =>
                                  handleUpdateIngredientRow(idx, 'costPerGram', e.target.value)
                                }
                                placeholder={
                                  pool && pool.weightedCostPerGram > 0
                                    ? pool.weightedCostPerGram.toFixed(2)
                                    : '0.00'
                                }
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2 px-3 text-sm font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleRemoveIngredientRow(idx)}
                                aria-label="Remove ingredient"
                                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {(pool || servingCost > 0) && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100">
                              {pool ? (
                                <span className="text-emerald-700 font-semibold tabular-nums">
                                  Expenses Stock: {formatGrams(pool.totalRemainingGrams)} left @{' '}
                                  {formatCurrency(pool.weightedCostPerGram)}/g
                                </span>
                              ) : (
                                <span className="text-slate-500">
                                  Logs an Ingredients expense when deducted
                                </span>
                              )}
                              {servingCost > 0 && (
                                <span className="font-mono font-bold text-slate-700 tabular-nums">
                                  {formatGrams(gramsNum)} = {formatCurrency(servingCost)} / serving
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-emerald-900">
                          Total per serving: {formatGrams(totalRecipeGrams)}
                        </span>
                        <span className="text-[11px] text-emerald-700">
                          Deducted per order sold
                        </span>
                      </div>

                      {!editingProduct && (Number(formData.stock) || 0) > 0 && totalRecipeGrams > 0 && (
                        <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer pt-1 border-t border-emerald-200/70">
                          <input
                            type="checkbox"
                            checked={deductInitialStockOnSave}
                            onChange={(e) => setDeductInitialStockOnSave(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-primary focus:ring-primary"
                          />
                          <span>
                            Also deduct initial stock ({Number(formData.stock) || 0} &times;{' '}
                            {formatGrams(totalRecipeGrams)} ={' '}
                            <strong>
                              {formatGrams((Number(formData.stock) || 0) * totalRecipeGrams)}
                            </strong>
                            ) to Expenses now
                          </span>
                        </label>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic text-center py-2">
                    No ingredients added yet. Click &quot;Add Ingredient&quot; to set gram measurements (e.g. 18g Espresso).
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 text-center">
                  Image Selection
                </label>
                <div className="flex flex-col items-center space-y-4 p-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <div className="w-24 h-24 rounded-2xl overflow-hidden bg-white shadow-inner flex items-center justify-center">
                    {formData.image ? (
                      <img src={formData.image} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-8 h-8 text-slate-200" />
                    )}
                  </div>
                  <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    Upload Custom Image
                  </button>
                </div>
              </div>

              <div className="flex space-x-4 pt-2">
                <button
                  type="button"
                  disabled={isSavingProduct}
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-4 text-slate-500 font-bold border border-slate-200 rounded-2xl hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="flex-1 py-4 bg-primary text-white font-bold rounded-2xl hover:bg-primary-hover shadow-lg transition-all disabled:opacity-50"
                >
                  {isSavingProduct ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock & Store Expenses Modal */}
      {isExpenseModalOpen && (
        <div
          onClick={() => !isSavingExpense && setIsExpenseModalOpen(false)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col animate-scale-up my-auto"
          >
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Record &amp; Track Expenses</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {expenses.length} recorded {expenses.length === 1 ? 'entry' : 'entries'} · Total{' '}
                  {formatCurrency(totalExpensesAmount)}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingExpense}
                onClick={() => setIsExpenseModalOpen(false)}
                aria-label="Close expenses modal"
                className="text-slate-400 hover:text-slate-900 transition-colors p-1.5 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div ref={expenseFormScrollRef} className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
              {expenseSavedMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Expense saved and synced to Sales Analytics &amp; Revenue Summary.</span>
                </div>
              )}

              {lowOrOutIngredientAlerts.length > 0 && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/75 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-rose-950">
                          Bought Items Low / Empty on Stock — Restock Required
                        </p>
                        <p className="text-xs text-rose-900/90 mt-0.5">
                          These ingredients need to be restocked again. Menu items without enough remaining grams are automatically marked <strong>Not Available</strong> since no ingredients can be used.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {lowOrOutIngredientAlerts.map((alert) => {
                      const isOut = alert.status === 'out';
                      const unblockedLowItems = alert.affectedProducts.filter(
                        (ap) => !ap.isMarkedUnavailable
                      );
                      return (
                        <div
                          key={alert.pool.ingredientName}
                          className={`rounded-xl border p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isOut ? 'border-rose-200' : 'border-amber-200'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {alert.pool.ingredientName}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                  isOut
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {isOut ? 'Empty / Needs Restock' : `Low Stock (${alert.remainingPct}%)`}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 tabular-nums">
                              Remaining: <strong>{formatGrams(alert.pool.totalRemainingGrams)}</strong> of{' '}
                              {formatGrams(alert.pool.totalPurchasedGrams)}
                              {alert.servingsLeft !== null && (
                                <span> · ~{alert.servingsLeft} serving{alert.servingsLeft === 1 ? '' : 's'} left</span>
                              )}
                            </p>
                            {alert.affectedProducts.length > 0 && (
                              <p className="text-[11px] text-slate-500">
                                Affected menu items:{' '}
                                {alert.affectedProducts
                                  .map(
                                    (ap) =>
                                      `${ap.name}${ap.isMarkedUnavailable ? ' (Not Available)' : ''}`
                                  )
                                  .join(', ')}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {unblockedLowItems.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleMarkLowIngredientItemsUnavailable(
                                    unblockedLowItems.map((u) => u.id)
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors whitespace-nowrap"
                              >
                                Mark Items Not Available
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePrefillIngredientRestock(alert.pool.ingredientName)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Restock</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmitExpense} className="space-y-4 pb-6 border-b border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                      Expense Description *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={expenseTitle}
                      onChange={(e) => setExpenseTitle(e.target.value)}
                      placeholder="e.g. Fresh pork restock, Cooking gas"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                      Category *
                    </label>
                    <select
                      value={expenseCategory}
                      onChange={(e) => setExpenseCategory(e.target.value as Expense['category'])}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                      Amount (₱) *
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={expenseAmount}
                      onChange={(e) => setExpenseAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                      Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={expenseDate}
                      onChange={(e) => setExpenseDate(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={expenseNotes}
                      onChange={(e) => setExpenseNotes(e.target.value)}
                      placeholder="Supplier or receipt no."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                {expenseCategory === 'Ingredients' && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                        Ingredient Name (for Gram Deduction)
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={expenseIngredientName}
                        onChange={(e) => setExpenseIngredientName(e.target.value)}
                        placeholder={expenseTitle.trim() || 'e.g. Espresso'}
                        className="w-full bg-white border border-emerald-200 rounded-xl py-2 px-3 text-sm text-slate-900 focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                        Quantity in Grams (g) — Optional
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={expenseGrams}
                          onChange={(e) => setExpenseGrams(e.target.value)}
                          placeholder="e.g. 1000"
                          className="w-full bg-white border border-emerald-200 rounded-xl py-2 pl-3 pr-8 text-sm font-mono text-slate-900 focus:outline-none focus:border-primary tabular-nums"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          g
                        </span>
                      </div>
                      {(parseFloat(expenseAmount) || 0) > 0 && (parseFloat(expenseGrams) || 0) > 0 && (
                        <p className="text-[11px] font-semibold text-emerald-700 mt-1 tabular-nums">
                          Unit cost: {formatCurrency((parseFloat(expenseAmount) || 0) / (parseFloat(expenseGrams) || 1))} / g
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={
                      isSavingExpense || !onAddExpense || !expenseTitle.trim() || (parseFloat(expenseAmount) || 0) <= 0
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isSavingExpense ? 'Saving...' : 'Add Expense'}</span>
                  </button>
                </div>
              </form>

              {ingredientPoolAlerts.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Ingredient Gram Balances (Deducted by Menu Recipes)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {ingredientPoolAlerts.map((alert) => {
                      const { pool, status } = alert;
                      const cardStyle =
                        status === 'out'
                          ? 'border-rose-300 bg-rose-50/60'
                          : status === 'low'
                            ? 'border-amber-300 bg-amber-50/60'
                            : 'border-emerald-200/80 bg-emerald-50/40';
                      const remTextStyle =
                        status === 'out'
                          ? 'text-rose-700'
                          : status === 'low'
                            ? 'text-amber-700'
                            : 'text-emerald-700';

                      return (
                        <div
                          key={pool.ingredientName}
                          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${cardStyle}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {pool.ingredientName}
                              </p>
                              {status !== 'healthy' && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                    status === 'out'
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-amber-500 text-white'
                                  }`}
                                >
                                  {status === 'out' ? 'Needs Restock' : 'Low Stock'}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 tabular-nums mt-0.5">
                              {formatGrams(pool.totalPurchasedGrams)} bought · -{formatGrams(pool.totalDeductedGrams)} used
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className={`text-sm font-black tabular-nums ${remTextStyle}`}>
                              {formatGrams(pool.totalRemainingGrams)} left
                            </p>
                            {status !== 'healthy' ? (
                              <button
                                type="button"
                                onClick={() => handlePrefillIngredientRestock(pool.ingredientName)}
                                className="text-[11px] font-bold text-slate-800 hover:text-primary underline mt-0.5"
                              >
                                Restock now
                              </button>
                            ) : (
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {formatCurrency(pool.remainingValue)} value
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Recent Expenses ({expenses.length})
                </h3>
                {expenses.length > 0 ? (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <tr>
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-3">Description</th>
                          <th className="py-2.5 px-3">Category</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                          {onDeleteExpense && <th className="py-2.5 px-4 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {expenses.slice(0, 15).map((exp) => {
                          const hasGrams = exp.grams !== undefined && exp.grams > 0;
                          const remGrams =
                            exp.remainingGrams !== undefined
                              ? exp.remainingGrams
                              : hasGrams
                                ? Math.max(0, (exp.grams || 0) - (exp.deductedGrams || 0))
                                : 0;
                          return (
                            <tr key={exp.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap tabular-nums">
                                {exp.date}
                              </td>
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-slate-900">{exp.title}</p>
                                {hasGrams && (
                                  <p className="text-[11px] font-medium text-emerald-700 tabular-nums mt-0.5">
                                    {exp.sourceOrderId
                                      ? `Deducted ${formatGrams(exp.deductedGrams || exp.grams || 0)}`
                                      : `${formatGrams(exp.grams || 0)} · -${formatGrams(exp.deductedGrams || 0)} used · ${formatGrams(remGrams)} left`}
                                  </p>
                                )}
                                {exp.notes && <p className="text-xs text-slate-500 truncate max-w-[200px]">{exp.notes}</p>}
                              </td>
                              <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">{exp.category}</td>
                              <td className="py-2.5 px-4 text-right font-mono font-bold text-amber-700 tabular-nums whitespace-nowrap">
                                {formatCurrency(exp.amount)}
                              </td>
                            {onDeleteExpense && (
                              <td className="py-2.5 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => onDeleteExpense(exp.id)}
                                  aria-label={`Delete expense ${exp.title}`}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                    No expenses recorded yet. Enter your first purchase or operating expense above.
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 px-6 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(false)}
                className="px-5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </Fragment>
  );
};

export default Inventory;
