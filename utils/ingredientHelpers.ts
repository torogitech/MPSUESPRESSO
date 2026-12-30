import { Expense, IngredientUnit, Product, ProductIngredient } from '../types';
import { toDateKey } from './salesHelpers';

export const PRODUCT_ING_TAG_PREFIX = '[[MPSU_ING:';
export const PRODUCT_AVAIL_TAG_PREFIX = '[[MPSU_AVAIL:';
export const EXPENSE_META_TAG_PREFIX = '[[MPSU_EXP:';

export const sanitizeIngredientsList = (raw: unknown): ProductIngredient[] => {
  if (!Array.isArray(raw)) return [];
  const list: ProductIngredient[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const name = String(item.name || '').trim().slice(0, 80);
    const grams = Math.round((Number(item.grams) || 0) * 100) / 100;
    const unit: IngredientUnit | undefined = item.unit === 'ml' ? 'ml' : undefined;
    const rawCost = Number(item.costPerGram);
    const costPerGram =
      Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost * 10000) / 10000 : undefined;
    if (name && grams > 0) {
      list.push({
        name,
        grams,
        ...(unit ? { unit } : {}),
        ...(costPerGram !== undefined ? { costPerGram } : {}),
      });
    }
  }
  return list;
};

/**
 * Extracts and strips one or more `[[TAG_PREFIX<json>]]` blocks from text.
 * Uses balanced JSON bracket/brace scanning so arrays ending in `]` (producing `]]]`)
 * and strings containing `]` or `]]` are parsed accurately without truncating the JSON.
 */
export const extractTaggedJsonBlock = <T,>(
  rawText: string | null | undefined,
  tagPrefix: string
): { cleanText: string; data: T | null } => {
  const source = typeof rawText === 'string' ? rawText : '';
  if (!source || !source.includes(tagPrefix)) {
    return { cleanText: source, data: null };
  }

  let working = source;
  let lastParsed: T | null = null;
  let guard = 0;

  while (guard < 10) {
    guard += 1;
    const startIdx = working.indexOf(tagPrefix);
    if (startIdx === -1) break;

    let jsonStart = startIdx + tagPrefix.length;
    while (jsonStart < working.length && /\s/.test(working[jsonStart])) {
      jsonStart += 1;
    }

    const opener = working[jsonStart];
    if (opener !== '[' && opener !== '{') {
      break;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let jsonEnd = -1;

    for (let i = jsonStart; i < working.length; i += 1) {
      const ch = working[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '[' || ch === '{') {
        depth += 1;
      } else if (ch === ']' || ch === '}') {
        depth -= 1;
        if (depth === 0) {
          jsonEnd = i + 1;
          break;
        }
      }
    }

    if (jsonEnd === -1) {
      break;
    }

    let closeIdx = jsonEnd;
    while (closeIdx < working.length && /\s/.test(working[closeIdx])) {
      closeIdx += 1;
    }
    if (working.slice(closeIdx, closeIdx + 2) !== ']]') {
      break;
    }

    const jsonSlice = working.slice(jsonStart, jsonEnd);
    try {
      lastParsed = JSON.parse(jsonSlice) as T;
    } catch {
      break;
    }

    const before = working.slice(0, startIdx).replace(/[\r\n]+$/, '');
    const after = working.slice(closeIdx + 2).replace(/^[\r\n]+/, '');
    working = before && after ? `${before}\n${after}` : `${before}${after}`;
  }

  return {
    cleanText: working.trim(),
    data: lastParsed,
  };
};

export const splitProductDescriptionAndIngredients = (
  description?: string | null,
  existingIngredients?: ProductIngredient[]
): {
  cleanDescription: string;
  ingredients: ProductIngredient[];
  taggedAvailability: { isAvailable?: boolean; unavailableReason?: string } | null;
} => {
  const extractedIng = extractTaggedJsonBlock<ProductIngredient[]>(
    description,
    PRODUCT_ING_TAG_PREFIX
  );
  const extractedAvail = extractTaggedJsonBlock<{
    isAvailable?: boolean;
    unavailableReason?: string;
  }>(extractedIng.cleanText, PRODUCT_AVAIL_TAG_PREFIX);
  const nativeList = sanitizeIngredientsList(existingIngredients);
  const taggedList = sanitizeIngredientsList(extractedIng.data);
  return {
    cleanDescription: extractedAvail.cleanText,
    ingredients: nativeList.length > 0 ? nativeList : taggedList,
    taggedAvailability: extractedAvail.data,
  };
};

export const normalizeProductRecord = (product: Product): Product => {
  const { cleanDescription, ingredients } = splitProductDescriptionAndIngredients(
    product.description,
    product.ingredients
  );
  const next: Product = {
    ...product,
  };
  if (cleanDescription) {
    next.description = cleanDescription;
  } else {
    delete next.description;
  }
  if (ingredients.length > 0) {
    next.ingredients = ingredients;
  } else {
    delete next.ingredients;
  }
  return next;
};

export const normalizeIngredientKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const formatGrams = (grams: number, unit: IngredientUnit = 'g'): string => {
  const rounded = Math.round((Number(grams) || 0) * 100) / 100;
  return `${rounded.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit === 'ml' ? 'ml' : 'g'}`;
};

export const doesExpenseMatchIngredient = (expense: Expense, ingredientName: string): boolean => {
  if (expense.category !== 'Ingredients' || expense.sourceOrderId) return false;
  const target = normalizeIngredientKey(ingredientName);
  if (!target) return false;

  const candidates = [
    expense.ingredientName ? normalizeIngredientKey(expense.ingredientName) : '',
    normalizeIngredientKey(expense.title),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate === target) return true;
  }
  for (const candidate of candidates) {
    if (candidate.startsWith(`${target} `) || target.startsWith(`${candidate} `)) {
      return true;
    }
  }
  return false;
};

export interface IngredientExpensePoolSummary {
  ingredientName: string;
  unit: IngredientUnit;
  totalPurchasedGrams: number;
  totalDeductedGrams: number;
  totalRemainingGrams: number;
  weightedCostPerGram: number;
  remainingValue: number;
  batchCount: number;
}

export const getIngredientExpenseSummary = (
  expenses: Expense[],
  ingredientName: string
): IngredientExpensePoolSummary | null => {
  const matching = expenses.filter(
    (exp) => exp.grams !== undefined && exp.grams > 0 && doesExpenseMatchIngredient(exp, ingredientName)
  );
  if (matching.length === 0) return null;

  let totalPurchasedGrams = 0;
  let totalDeductedGrams = 0;
  let totalRemainingGrams = 0;
  let totalCost = 0;
  let remainingValue = 0;

  const sortedNewest = [...matching].sort((a, b) => b.createdAt - a.createdAt);
  const newestUnit = sortedNewest[0]?.unit;
  const hasAnyMl = matching.some((exp) => exp.unit === 'ml');
  const unit: IngredientUnit =
    newestUnit === 'ml' || (newestUnit === undefined && hasAnyMl) ? 'ml' : 'g';

  for (const exp of matching) {
    const purchased = Math.max(0, Number(exp.grams) || 0);
    const remaining =
      exp.remainingGrams !== undefined
        ? Math.max(0, Number(exp.remainingGrams) || 0)
        : Math.max(0, purchased - (Number(exp.deductedGrams) || 0));
    const deducted =
      exp.deductedGrams !== undefined
        ? Math.max(0, Number(exp.deductedGrams) || 0)
        : Math.max(0, purchased - remaining);

    totalPurchasedGrams += purchased;
    totalDeductedGrams += deducted;
    totalRemainingGrams += remaining;
    totalCost += Math.max(0, Number(exp.amount) || 0);

    if (purchased > 0) {
      remainingValue += (remaining / purchased) * Math.max(0, Number(exp.amount) || 0);
    }
  }

  return {
    ingredientName,
    unit,
    totalPurchasedGrams: Math.round(totalPurchasedGrams * 100) / 100,
    totalDeductedGrams: Math.round(totalDeductedGrams * 100) / 100,
    totalRemainingGrams: Math.round(totalRemainingGrams * 100) / 100,
    weightedCostPerGram: totalPurchasedGrams > 0 ? totalCost / totalPurchasedGrams : 0,
    remainingValue: Math.round(remainingValue * 100) / 100,
    batchCount: matching.length,
  };
};

export const getIngredientPreferredUnit = (
  ingredientName: string,
  expenses: Expense[],
  products: Product[] = []
): IngredientUnit => {
  const target = normalizeIngredientKey(ingredientName);
  if (!target) return 'g';

  const pool = getIngredientExpenseSummary(expenses, ingredientName);
  if (pool) return pool.unit;

  for (const prod of products) {
    for (const ing of prod.ingredients || []) {
      if (normalizeIngredientKey(ing.name) === target && ing.unit === 'ml') {
        return 'ml';
      }
    }
  }

  return 'g';
};

export const getAllTrackedIngredientPools = (expenses: Expense[]): IngredientExpensePoolSummary[] => {
  const namesByKey = new Map<string, string>();
  for (const exp of expenses) {
    if (exp.category !== 'Ingredients' || !exp.grams || exp.grams <= 0 || exp.sourceOrderId) continue;
    const label = (exp.ingredientName || exp.title || '').trim();
    const key = normalizeIngredientKey(label);
    if (key && !namesByKey.has(key)) {
      namesByKey.set(key, label);
    }
  }

  const summaries: IngredientExpensePoolSummary[] = [];
  for (const label of namesByKey.values()) {
    const summary = getIngredientExpenseSummary(expenses, label);
    if (summary) summaries.push(summary);
  }
  return summaries.sort((a, b) => a.ingredientName.localeCompare(b.ingredientName));
};

export const collectKnownIngredientNames = (
  products: Product[],
  expenses: Expense[]
): string[] => {
  const seen = new Map<string, string>();
  const addName = (raw?: string) => {
    const trimmed = (raw || '').trim();
    const key = normalizeIngredientKey(trimmed);
    if (key && !seen.has(key)) {
      seen.set(key, trimmed);
    }
  };

  for (const exp of expenses) {
    if (exp.category === 'Ingredients' && !exp.sourceOrderId) {
      addName(exp.ingredientName || exp.title);
    }
  }
  for (const prod of products) {
    for (const ing of prod.ingredients || []) {
      addName(ing.name);
    }
  }

  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
};

export interface IngredientDeltaInput {
  name: string;
  gramsDelta: number;
  unit?: IngredientUnit;
  costPerGram?: number;
}

export interface ExpenseDeductionPlan {
  updatedExpenses: Expense[];
  createdExpenses: Expense[];
  deletedExpenseIds: string[];
  totalGramsDeducted: number;
  totalGramsRestored: number;
  summaryParts: string[];
}

export const buildIngredientExpenseDeductionPlan = (params: {
  deltas: IngredientDeltaInput[];
  expenses: Expense[];
  recordedBy: string;
  sourceOrderId?: string;
  contextLabel?: string;
  dateKey?: string;
}): ExpenseDeductionPlan => {
  const {
    deltas,
    expenses,
    recordedBy,
    sourceOrderId,
    contextLabel,
    dateKey = toDateKey(new Date()),
  } = params;

  const workingExpenses = expenses.map((e) => ({ ...e }));
  const updatedIds = new Set<string>();
  const createdExpenses: Expense[] = [];
  const deletedExpenseIds: string[] = [];
  const summaryParts: string[] = [];
  let totalGramsDeducted = 0;
  let totalGramsRestored = 0;

  // Aggregate by normalized ingredient name
  const aggregated = new Map<
    string,
    { name: string; gramsDelta: number; costPerGram: number; unit: IngredientUnit }
  >();
  for (const item of deltas) {
    const cleanName = item.name.trim();
    const key = normalizeIngredientKey(cleanName);
    const gramsDelta = Math.round((Number(item.gramsDelta) || 0) * 100) / 100;
    const itemUnit: IngredientUnit = item.unit === 'ml' ? 'ml' : 'g';
    if (!key || gramsDelta === 0) continue;

    const existing = aggregated.get(key);
    if (existing) {
      existing.gramsDelta = Math.round((existing.gramsDelta + gramsDelta) * 100) / 100;
      if (itemUnit === 'ml') existing.unit = 'ml';
      if (!existing.costPerGram && item.costPerGram && item.costPerGram > 0) {
        existing.costPerGram = item.costPerGram;
      }
    } else {
      aggregated.set(key, {
        name: cleanName,
        gramsDelta,
        costPerGram: Math.max(0, Number(item.costPerGram) || 0),
        unit: itemUnit,
      });
    }
  }

  for (const entry of aggregated.values()) {
    if (entry.gramsDelta === 0) continue;

    if (entry.gramsDelta > 0) {
      let remainingToDeduct = entry.gramsDelta;

      // FIFO across matching gram/ml-tracked Ingredients expense batches
      const matchingBatches = workingExpenses
        .filter(
          (exp) =>
            exp.grams !== undefined &&
            exp.grams > 0 &&
            doesExpenseMatchIngredient(exp, entry.name)
        )
        .sort((a, b) => a.createdAt - b.createdAt);

      const resolvedUnit: IngredientUnit =
        entry.unit === 'ml' || matchingBatches.some((b) => b.unit === 'ml') ? 'ml' : 'g';

      for (const batch of matchingBatches) {
        if (remainingToDeduct <= 0) break;
        const purchased = Math.max(0, Number(batch.grams) || 0);
        const currentRemaining =
          batch.remainingGrams !== undefined
            ? Math.max(0, Number(batch.remainingGrams) || 0)
            : Math.max(0, purchased - (Number(batch.deductedGrams) || 0));
        if (currentRemaining <= 0) continue;

        const take = Math.min(currentRemaining, remainingToDeduct);
        const nextRemaining = Math.max(0, Math.round((currentRemaining - take) * 100) / 100);
        const prevDeducted =
          batch.deductedGrams !== undefined
            ? Math.max(0, Number(batch.deductedGrams) || 0)
            : Math.max(0, purchased - currentRemaining);
        const nextDeducted = Math.round((prevDeducted + take) * 100) / 100;

        batch.remainingGrams = nextRemaining;
        batch.deductedGrams = nextDeducted;
        updatedIds.add(batch.id);
        remainingToDeduct = Math.round((remainingToDeduct - take) * 100) / 100;
        totalGramsDeducted = Math.round((totalGramsDeducted + take) * 100) / 100;
      }

      // Track any uncovered quantity on the newest matching batch OR auto-create an Ingredient Expense if costPerGram > 0
      if (remainingToDeduct > 0) {
        if (entry.costPerGram > 0) {
          const autoAmount = Math.round(remainingToDeduct * entry.costPerGram * 100) / 100;
          if (autoAmount > 0) {
            createdExpenses.push({
              id: `EXP-ING-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              title: `${entry.name} (${formatGrams(remainingToDeduct, resolvedUnit)})`,
              category: 'Ingredients',
              amount: autoAmount,
              date: dateKey,
              notes: contextLabel
                ? `Auto-deducted for ${contextLabel}`
                : 'Auto-deducted ingredient usage',
              recordedBy,
              createdAt: Date.now() + createdExpenses.length,
              ingredientName: entry.name,
              ...(resolvedUnit === 'ml' ? { unit: 'ml' as const } : {}),
              grams: remainingToDeduct,
              deductedGrams: remainingToDeduct,
              remainingGrams: 0,
              ...(sourceOrderId ? { sourceOrderId } : {}),
            });
          }
          totalGramsDeducted = Math.round((totalGramsDeducted + remainingToDeduct) * 100) / 100;
        } else if (matchingBatches.length > 0) {
          const latestBatch = matchingBatches[matchingBatches.length - 1];
          const purchased = Math.max(0, Number(latestBatch.grams) || 0);
          const prevDeducted =
            latestBatch.deductedGrams !== undefined
              ? Math.max(0, Number(latestBatch.deductedGrams) || 0)
              : purchased;
          latestBatch.remainingGrams = 0;
          latestBatch.deductedGrams = Math.round((prevDeducted + remainingToDeduct) * 100) / 100;
          updatedIds.add(latestBatch.id);
          totalGramsDeducted = Math.round((totalGramsDeducted + remainingToDeduct) * 100) / 100;
        }
      }

      summaryParts.push(`-${formatGrams(entry.gramsDelta, resolvedUnit)} ${entry.name}`);
    } else {
      // Restoring quantity (e.g., cancelled order or decreased quantity)
      let remainingToRestore = Math.abs(entry.gramsDelta);

      if (sourceOrderId) {
        for (const exp of workingExpenses) {
          if (
            exp.sourceOrderId === sourceOrderId &&
            exp.ingredientName &&
            normalizeIngredientKey(exp.ingredientName) === normalizeIngredientKey(entry.name) &&
            remainingToRestore > 0
          ) {
            const expGrams = Math.max(0, Number(exp.grams) || 0);
            if (expGrams <= remainingToRestore + 0.001) {
              deletedExpenseIds.push(exp.id);
              remainingToRestore = Math.max(0, Math.round((remainingToRestore - expGrams) * 100) / 100);
              totalGramsRestored = Math.round((totalGramsRestored + expGrams) * 100) / 100;
            }
          }
        }
      }

      const matchingBatches = workingExpenses
        .filter(
          (exp) =>
            exp.grams !== undefined &&
            exp.grams > 0 &&
            doesExpenseMatchIngredient(exp, entry.name)
        )
        .sort((a, b) => b.createdAt - a.createdAt);

      const resolvedUnit: IngredientUnit =
        entry.unit === 'ml' || matchingBatches.some((b) => b.unit === 'ml') ? 'ml' : 'g';

      if (remainingToRestore > 0) {
        for (const batch of matchingBatches) {
          if (remainingToRestore <= 0) break;
          const purchased = Math.max(0, Number(batch.grams) || 0);
          const currentRemaining =
            batch.remainingGrams !== undefined
              ? Math.max(0, Number(batch.remainingGrams) || 0)
              : purchased;
          const currentDeducted =
            batch.deductedGrams !== undefined
              ? Math.max(0, Number(batch.deductedGrams) || 0)
              : Math.max(0, purchased - currentRemaining);
          if (currentDeducted <= 0) continue;

          const giveBack = Math.min(currentDeducted, remainingToRestore);
          batch.deductedGrams = Math.max(0, Math.round((currentDeducted - giveBack) * 100) / 100);
          batch.remainingGrams = Math.min(
            purchased,
            Math.round((currentRemaining + giveBack) * 100) / 100
          );
          updatedIds.add(batch.id);
          remainingToRestore = Math.round((remainingToRestore - giveBack) * 100) / 100;
          totalGramsRestored = Math.round((totalGramsRestored + giveBack) * 100) / 100;
        }
      }

      summaryParts.push(`+${formatGrams(Math.abs(entry.gramsDelta), resolvedUnit)} ${entry.name}`);
    }
  }

  return {
    updatedExpenses: workingExpenses.filter((e) => updatedIds.has(e.id)),
    createdExpenses,
    deletedExpenseIds,
    totalGramsDeducted,
    totalGramsRestored,
    summaryParts,
  };
};

export const calculateOrderIngredientsForProduct = (
  product: Product | undefined,
  qtyDelta: number
): IngredientDeltaInput[] => {
  if (!product?.ingredients || product.ingredients.length === 0 || qtyDelta === 0) return [];
  return product.ingredients
    .filter((ing) => ing.name.trim() && ing.grams > 0)
    .map((ing) => ({
      name: ing.name.trim(),
      gramsDelta: Math.round(ing.grams * qtyDelta * 100) / 100,
      ...(ing.unit === 'ml' ? { unit: 'ml' as const } : {}),
      costPerGram: ing.costPerGram,
    }));
};

export const summarizeProductIngredients = (ingredients?: ProductIngredient[]): string => {
  if (!ingredients || ingredients.length === 0) return '';
  return ingredients
    .filter((ing) => ing.name.trim() && ing.grams > 0)
    .map((ing) => `${formatGrams(ing.grams, ing.unit === 'ml' ? 'ml' : 'g')} ${ing.name.trim()}`)
    .join(' · ');
};

export type IngredientPoolAlertLevel = 'healthy' | 'low' | 'out';

export interface IngredientPoolAlertInfo {
  pool: IngredientExpensePoolSummary;
  status: IngredientPoolAlertLevel;
  remainingPct: number;
  lowThresholdGrams: number;
  minServingGrams: number;
  maxServingGrams: number;
  servingsLeft: number | null;
  affectedProducts: Array<{
    id: string;
    name: string;
    requiredGrams: number;
    cannotFulfill: boolean;
    isMarkedUnavailable: boolean;
  }>;
}

export const AUTO_OUT_REASON_PREFIX = 'Out of ingredients:';
export const AUTO_LOW_REASON_PREFIX = 'Low ingredients:';

export const evaluateIngredientPoolStatus = (
  pool: IngredientExpensePoolSummary,
  products: Product[]
): IngredientPoolAlertInfo => {
  const targetKey = normalizeIngredientKey(pool.ingredientName);
  const affectedProducts: IngredientPoolAlertInfo['affectedProducts'] = [];
  let minServingGrams = 0;
  let maxServingGrams = 0;

  for (const prod of products) {
    const matchedIng = (prod.ingredients || []).find(
      (ing) => normalizeIngredientKey(ing.name) === targetKey && ing.grams > 0
    );
    if (!matchedIng) continue;
    const req = Math.round(matchedIng.grams * 100) / 100;
    if (minServingGrams === 0 || req < minServingGrams) minServingGrams = req;
    if (req > maxServingGrams) maxServingGrams = req;

    affectedProducts.push({
      id: prod.id,
      name: prod.name,
      requiredGrams: req,
      cannotFulfill: pool.totalRemainingGrams <= 0 || pool.totalRemainingGrams < req,
      isMarkedUnavailable: prod.isAvailable === false || prod.stock <= 0,
    });
  }

  const remainingPct =
    pool.totalPurchasedGrams > 0
      ? Math.max(
          0,
          Math.min(100, Math.round((pool.totalRemainingGrams / pool.totalPurchasedGrams) * 100))
        )
      : 0;

  const pctThreshold = Math.round(pool.totalPurchasedGrams * 0.2 * 100) / 100;
  const servingThreshold =
    maxServingGrams > 0
      ? Math.min(pool.totalPurchasedGrams * 0.5, maxServingGrams * 5)
      : Math.min(pool.totalPurchasedGrams * 0.25, 50);
  const lowThresholdGrams = Math.round(Math.max(pctThreshold, servingThreshold) * 100) / 100;

  const isOut =
    pool.totalRemainingGrams <= 0 ||
    (minServingGrams > 0 && pool.totalRemainingGrams < minServingGrams);
  const isLow = !isOut && pool.totalRemainingGrams <= lowThresholdGrams;

  const status: IngredientPoolAlertLevel = isOut ? 'out' : isLow ? 'low' : 'healthy';
  const servingsLeft =
    maxServingGrams > 0 ? Math.floor(pool.totalRemainingGrams / maxServingGrams) : null;

  return {
    pool,
    status,
    remainingPct,
    lowThresholdGrams,
    minServingGrams,
    maxServingGrams,
    servingsLeft,
    affectedProducts,
  };
};

export const getAllIngredientPoolAlerts = (
  expenses: Expense[],
  products: Product[]
): IngredientPoolAlertInfo[] => {
  const pools = getAllTrackedIngredientPools(expenses);
  return pools.map((pool) => evaluateIngredientPoolStatus(pool, products));
};

export interface ProductIngredientAvailabilityStatus {
  isOutOfIngredients: boolean;
  isLowIngredients: boolean;
  depletedIngredients: Array<{
    name: string;
    remainingGrams: number;
    requiredGrams: number;
    unit: IngredientUnit;
  }>;
  lowIngredients: Array<{
    name: string;
    remainingGrams: number;
    requiredGrams: number;
    unit: IngredientUnit;
  }>;
  reason: string;
}

export const getProductIngredientStatus = (
  product: Product,
  expenses: Expense[]
): ProductIngredientAvailabilityStatus => {
  const depletedIngredients: ProductIngredientAvailabilityStatus['depletedIngredients'] = [];
  const lowIngredients: ProductIngredientAvailabilityStatus['lowIngredients'] = [];

  for (const ing of product.ingredients || []) {
    if (!ing.name.trim() || ing.grams <= 0) continue;
    const pool = getIngredientExpenseSummary(expenses, ing.name);
    if (!pool) continue;

    const unit: IngredientUnit = ing.unit === 'ml' || pool.unit === 'ml' ? 'ml' : 'g';
    const req = Math.round(ing.grams * 100) / 100;
    const rem = pool.totalRemainingGrams;
    const lowThreshold = Math.round(
      Math.max(pool.totalPurchasedGrams * 0.2, Math.min(pool.totalPurchasedGrams * 0.5, req * 5)) *
        100
    ) / 100;

    if (rem <= 0 || rem < req) {
      depletedIngredients.push({
        name: ing.name.trim(),
        remainingGrams: rem,
        requiredGrams: req,
        unit,
      });
    } else if (rem <= lowThreshold) {
      lowIngredients.push({
        name: ing.name.trim(),
        remainingGrams: rem,
        requiredGrams: req,
        unit,
      });
    }
  }

  let reason = '';
  if (depletedIngredients.length > 0) {
    reason = `${AUTO_OUT_REASON_PREFIX} ${depletedIngredients
      .map((d) => `${d.name} (${formatGrams(d.remainingGrams, d.unit)} left)`)
      .join(', ')}`;
  } else if (lowIngredients.length > 0) {
    reason = `${AUTO_LOW_REASON_PREFIX} ${lowIngredients
      .map((l) => `${l.name} (${formatGrams(l.remainingGrams, l.unit)} left)`)
      .join(', ')}`;
  }

  return {
    isOutOfIngredients: depletedIngredients.length > 0,
    isLowIngredients: lowIngredients.length > 0,
    depletedIngredients,
    lowIngredients,
    reason,
  };
};

export interface ProducibleStockSummary {
  hasRecipeIngredients: boolean;
  hasTrackedExpenseStock: boolean;
  producibleUnits: number;
  limitingIngredient: {
    name: string;
    remainingGrams: number;
    requiredGrams: number;
    possibleUnits: number;
    unit: IngredientUnit;
  } | null;
  missingExpenseIngredients: string[];
  breakdown: Array<{
    name: string;
    requiredGrams: number;
    remainingGrams: number | null;
    possibleUnits: number | null;
    unit: IngredientUnit;
  }>;
}

export const calculateProducibleUnitsFromIngredients = (
  ingredients: ProductIngredient[] | undefined,
  expenses: Expense[],
  fallbackStock = 0
): ProducibleStockSummary => {
  const validIngredients = (ingredients || []).filter(
    (ing) => ing.name.trim().length > 0 && ing.grams > 0
  );

  if (validIngredients.length === 0) {
    return {
      hasRecipeIngredients: false,
      hasTrackedExpenseStock: false,
      producibleUnits: Math.max(0, Math.floor(Number(fallbackStock) || 0)),
      limitingIngredient: null,
      missingExpenseIngredients: [],
      breakdown: [],
    };
  }

  let matchedCount = 0;
  let minUnits = Infinity;
  let limitingIngredient: ProducibleStockSummary['limitingIngredient'] = null;
  const missingExpenseIngredients: string[] = [];
  const breakdown: ProducibleStockSummary['breakdown'] = [];

  for (const ing of validIngredients) {
    const cleanName = ing.name.trim();
    const requiredGrams = Math.round(ing.grams * 100) / 100;
    const pool = getIngredientExpenseSummary(expenses, cleanName);
    const resolvedUnit: IngredientUnit = ing.unit === 'ml' || pool?.unit === 'ml' ? 'ml' : 'g';

    if (!pool) {
      missingExpenseIngredients.push(cleanName);
      breakdown.push({
        name: cleanName,
        requiredGrams,
        remainingGrams: null,
        possibleUnits: null,
        unit: resolvedUnit,
      });
      continue;
    }

    matchedCount += 1;
    const remainingGrams = Math.max(0, pool.totalRemainingGrams);
    const possibleUnits = Math.max(0, Math.floor(remainingGrams / requiredGrams));

    breakdown.push({
      name: cleanName,
      requiredGrams,
      remainingGrams,
      possibleUnits,
      unit: resolvedUnit,
    });

    if (
      possibleUnits < minUnits ||
      (possibleUnits === minUnits &&
        limitingIngredient &&
        remainingGrams < limitingIngredient.remainingGrams)
    ) {
      minUnits = possibleUnits;
      limitingIngredient = {
        name: cleanName,
        remainingGrams,
        requiredGrams,
        possibleUnits,
        unit: resolvedUnit,
      };
    }
  }

  if (matchedCount === 0) {
    return {
      hasRecipeIngredients: true,
      hasTrackedExpenseStock: false,
      producibleUnits: Math.max(0, Math.floor(Number(fallbackStock) || 0)),
      limitingIngredient: null,
      missingExpenseIngredients,
      breakdown,
    };
  }

  return {
    hasRecipeIngredients: true,
    hasTrackedExpenseStock: true,
    producibleUnits: Number.isFinite(minUnits) ? Math.max(0, minUnits) : 0,
    limitingIngredient,
    missingExpenseIngredients,
    breakdown,
  };
};

export const calculateProducibleStockFromExpenses = (
  product: Product,
  expenses: Expense[]
): ProducibleStockSummary => {
  const { ingredients } = splitProductDescriptionAndIngredients(
    product.description,
    product.ingredients
  );
  return calculateProducibleUnitsFromIngredients(ingredients, expenses, product.stock);
};


