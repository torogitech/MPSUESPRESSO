export interface MenuCardAccent {
  card: string;
  label: string;
  filterActive: string;
  filterInactive: string;
  addButton: string;
  customerAddButton: string;
  customerCartWrap: string;
  customerCartBtn: string;
}

export const ALL_CATEGORY_ACCENT: MenuCardAccent = {
  card: 'border-2 border-primary bg-lime-50/40 hover:border-primary-hover hover:shadow-primary/15',
  label: 'text-primary',
  filterActive: 'bg-primary text-white border-2 border-primary shadow-md shadow-primary/25',
  filterInactive: 'bg-lime-50 text-primary border-2 border-primary/70 hover:bg-lime-100',
  addButton: 'bg-primary/15 text-primary',
  customerAddButton: 'bg-primary/10 hover:bg-primary text-primary hover:text-white border border-primary/25',
  customerCartWrap: 'bg-primary/10 border border-primary/30 text-primary',
  customerCartBtn: 'bg-primary text-white hover:bg-primary-hover',
};

export const MENU_CARD_CATEGORY_COLORS: Record<string, MenuCardAccent> = {
  Appetizers: {
    card: 'border-2 border-amber-500 bg-amber-50/45 hover:border-amber-600 hover:shadow-amber-500/15',
    label: 'text-amber-700',
    filterActive: 'bg-amber-600 text-white border-2 border-amber-600 shadow-md shadow-amber-600/25',
    filterInactive: 'bg-amber-50 text-amber-800 border-2 border-amber-500 hover:bg-amber-100',
    addButton: 'bg-amber-100 text-amber-700',
    customerAddButton: 'bg-amber-100/80 hover:bg-amber-600 text-amber-900 hover:text-white border border-amber-300',
    customerCartWrap: 'bg-amber-100/80 border border-amber-400 text-amber-900',
    customerCartBtn: 'bg-amber-600 text-white hover:bg-amber-700',
  },
  Soups: {
    card: 'border-2 border-orange-500 bg-orange-50/45 hover:border-orange-600 hover:shadow-orange-500/15',
    label: 'text-orange-700',
    filterActive: 'bg-orange-600 text-white border-2 border-orange-600 shadow-md shadow-orange-600/25',
    filterInactive: 'bg-orange-50 text-orange-800 border-2 border-orange-500 hover:bg-orange-100',
    addButton: 'bg-orange-100 text-orange-700',
    customerAddButton: 'bg-orange-100/80 hover:bg-orange-600 text-orange-900 hover:text-white border border-orange-300',
    customerCartWrap: 'bg-orange-100/80 border border-orange-400 text-orange-900',
    customerCartBtn: 'bg-orange-600 text-white hover:bg-orange-700',
  },
  Salads: {
    card: 'border-2 border-emerald-500 bg-emerald-50/45 hover:border-emerald-600 hover:shadow-emerald-500/15',
    label: 'text-emerald-700',
    filterActive: 'bg-emerald-600 text-white border-2 border-emerald-600 shadow-md shadow-emerald-600/25',
    filterInactive: 'bg-emerald-50 text-emerald-800 border-2 border-emerald-500 hover:bg-emerald-100',
    addButton: 'bg-emerald-100 text-emerald-700',
    customerAddButton: 'bg-emerald-100/80 hover:bg-emerald-600 text-emerald-900 hover:text-white border border-emerald-300',
    customerCartWrap: 'bg-emerald-100/80 border border-emerald-400 text-emerald-900',
    customerCartBtn: 'bg-emerald-600 text-white hover:bg-emerald-700',
  },
  Seafood: {
    card: 'border-2 border-cyan-500 bg-cyan-50/45 hover:border-cyan-600 hover:shadow-cyan-500/15',
    label: 'text-cyan-700',
    filterActive: 'bg-cyan-600 text-white border-2 border-cyan-600 shadow-md shadow-cyan-600/25',
    filterInactive: 'bg-cyan-50 text-cyan-800 border-2 border-cyan-500 hover:bg-cyan-100',
    addButton: 'bg-cyan-100 text-cyan-700',
    customerAddButton: 'bg-cyan-100/80 hover:bg-cyan-600 text-cyan-900 hover:text-white border border-cyan-300',
    customerCartWrap: 'bg-cyan-100/80 border border-cyan-400 text-cyan-900',
    customerCartBtn: 'bg-cyan-600 text-white hover:bg-cyan-700',
  },
  Poultry: {
    card: 'border-2 border-yellow-500 bg-yellow-50/50 hover:border-yellow-600 hover:shadow-yellow-500/15',
    label: 'text-yellow-700',
    filterActive: 'bg-yellow-600 text-white border-2 border-yellow-600 shadow-md shadow-yellow-600/25',
    filterInactive: 'bg-yellow-50 text-yellow-800 border-2 border-yellow-500 hover:bg-yellow-100',
    addButton: 'bg-yellow-100 text-yellow-700',
    customerAddButton: 'bg-yellow-100/85 hover:bg-yellow-600 text-yellow-900 hover:text-white border border-yellow-300',
    customerCartWrap: 'bg-yellow-100/85 border border-yellow-400 text-yellow-900',
    customerCartBtn: 'bg-yellow-600 text-white hover:bg-yellow-700',
  },
  Pork: {
    card: 'border-2 border-rose-500 bg-rose-50/45 hover:border-rose-600 hover:shadow-rose-500/15',
    label: 'text-rose-700',
    filterActive: 'bg-rose-600 text-white border-2 border-rose-600 shadow-md shadow-rose-600/25',
    filterInactive: 'bg-rose-50 text-rose-800 border-2 border-rose-500 hover:bg-rose-100',
    addButton: 'bg-rose-100 text-rose-700',
    customerAddButton: 'bg-rose-100/80 hover:bg-rose-600 text-rose-900 hover:text-white border border-rose-300',
    customerCartWrap: 'bg-rose-100/80 border border-rose-400 text-rose-900',
    customerCartBtn: 'bg-rose-600 text-white hover:bg-rose-700',
  },
  'Beef & Specialty': {
    card: 'border-2 border-red-500 bg-red-50/45 hover:border-red-600 hover:shadow-red-500/15',
    label: 'text-red-700',
    filterActive: 'bg-red-600 text-white border-2 border-red-600 shadow-md shadow-red-600/25',
    filterInactive: 'bg-red-50 text-red-800 border-2 border-red-500 hover:bg-red-100',
    addButton: 'bg-red-100 text-red-700',
    customerAddButton: 'bg-red-100/80 hover:bg-red-600 text-red-900 hover:text-white border border-red-300',
    customerCartWrap: 'bg-red-100/80 border border-red-400 text-red-900',
    customerCartBtn: 'bg-red-600 text-white hover:bg-red-700',
  },
  'Rice & Noodles': {
    card: 'border-2 border-lime-600 bg-lime-50/45 hover:border-lime-700 hover:shadow-lime-600/15',
    label: 'text-lime-700',
    filterActive: 'bg-lime-600 text-white border-2 border-lime-600 shadow-md shadow-lime-600/25',
    filterInactive: 'bg-lime-50 text-lime-800 border-2 border-lime-600 hover:bg-lime-100',
    addButton: 'bg-lime-100 text-lime-700',
    customerAddButton: 'bg-lime-100/80 hover:bg-lime-600 text-lime-900 hover:text-white border border-lime-300',
    customerCartWrap: 'bg-lime-100/80 border border-lime-400 text-lime-900',
    customerCartBtn: 'bg-lime-600 text-white hover:bg-lime-700',
  },
  Desserts: {
    card: 'border-2 border-pink-500 bg-pink-50/45 hover:border-pink-600 hover:shadow-pink-500/15',
    label: 'text-pink-700',
    filterActive: 'bg-pink-600 text-white border-2 border-pink-600 shadow-md shadow-pink-600/25',
    filterInactive: 'bg-pink-50 text-pink-800 border-2 border-pink-500 hover:bg-pink-100',
    addButton: 'bg-pink-100 text-pink-700',
    customerAddButton: 'bg-pink-100/80 hover:bg-pink-600 text-pink-900 hover:text-white border border-pink-300',
    customerCartWrap: 'bg-pink-100/80 border border-pink-400 text-pink-900',
    customerCartBtn: 'bg-pink-600 text-white hover:bg-pink-700',
  },
  Beverages: {
    card: 'border-2 border-indigo-500 bg-indigo-50/45 hover:border-indigo-600 hover:shadow-indigo-500/15',
    label: 'text-indigo-700',
    filterActive: 'bg-indigo-600 text-white border-2 border-indigo-600 shadow-md shadow-indigo-600/25',
    filterInactive: 'bg-indigo-50 text-indigo-800 border-2 border-indigo-500 hover:bg-indigo-100',
    addButton: 'bg-indigo-100 text-indigo-700',
    customerAddButton: 'bg-indigo-100/80 hover:bg-indigo-600 text-indigo-900 hover:text-white border border-indigo-300',
    customerCartWrap: 'bg-indigo-100/80 border border-indigo-400 text-indigo-900',
    customerCartBtn: 'bg-indigo-600 text-white hover:bg-indigo-700',
  },
};

export const FALLBACK_MENU_CARD_COLORS: MenuCardAccent[] = [
  {
    card: 'border-2 border-teal-500 bg-teal-50/45 hover:border-teal-600 hover:shadow-teal-500/15',
    label: 'text-teal-700',
    filterActive: 'bg-teal-600 text-white border-2 border-teal-600 shadow-md shadow-teal-600/25',
    filterInactive: 'bg-teal-50 text-teal-800 border-2 border-teal-500 hover:bg-teal-100',
    addButton: 'bg-teal-100 text-teal-700',
    customerAddButton: 'bg-teal-100/80 hover:bg-teal-600 text-teal-900 hover:text-white border border-teal-300',
    customerCartWrap: 'bg-teal-100/80 border border-teal-400 text-teal-900',
    customerCartBtn: 'bg-teal-600 text-white hover:bg-teal-700',
  },
  {
    card: 'border-2 border-violet-500 bg-violet-50/45 hover:border-violet-600 hover:shadow-violet-500/15',
    label: 'text-violet-700',
    filterActive: 'bg-violet-600 text-white border-2 border-violet-600 shadow-md shadow-violet-600/25',
    filterInactive: 'bg-violet-50 text-violet-800 border-2 border-violet-500 hover:bg-violet-100',
    addButton: 'bg-violet-100 text-violet-700',
    customerAddButton: 'bg-violet-100/80 hover:bg-violet-600 text-violet-900 hover:text-white border border-violet-300',
    customerCartWrap: 'bg-violet-100/80 border border-violet-400 text-violet-900',
    customerCartBtn: 'bg-violet-600 text-white hover:bg-violet-700',
  },
  {
    card: 'border-2 border-sky-500 bg-sky-50/45 hover:border-sky-600 hover:shadow-sky-500/15',
    label: 'text-sky-700',
    filterActive: 'bg-sky-600 text-white border-2 border-sky-600 shadow-md shadow-sky-600/25',
    filterInactive: 'bg-sky-50 text-sky-800 border-2 border-sky-500 hover:bg-sky-100',
    addButton: 'bg-sky-100 text-sky-700',
    customerAddButton: 'bg-sky-100/80 hover:bg-sky-600 text-sky-900 hover:text-white border border-sky-300',
    customerCartWrap: 'bg-sky-100/80 border border-sky-400 text-sky-900',
    customerCartBtn: 'bg-sky-600 text-white hover:bg-sky-700',
  },
];

export const getMenuCardColor = (category: string): MenuCardAccent => {
  if (category === 'All') return ALL_CATEGORY_ACCENT;
  if (MENU_CARD_CATEGORY_COLORS[category]) return MENU_CARD_CATEGORY_COLORS[category];

  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash += category.charCodeAt(i);
  }
  return FALLBACK_MENU_CARD_COLORS[hash % FALLBACK_MENU_CARD_COLORS.length];
};
