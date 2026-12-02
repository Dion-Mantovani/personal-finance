import { getDB } from './index';
import type { Budget } from '../../types/finance';

function budgetId(periodKey: string, categoryId: string): string {
  return `${periodKey}::${categoryId}`;
}

export async function getBudgetsByPeriod(periodKey: string): Promise<Budget[]> {
  const db = await getDB();
  if (!db) return [];
  return await db.getAllFromIndex('budgets', 'by-period', periodKey);
}

export async function getBudget(
  periodKey: string,
  categoryId: string
): Promise<Budget | undefined> {
  const db = await getDB();
  if (!db) return undefined;
  return await db.get('budgets', budgetId(periodKey, categoryId));
}

export async function saveBudget(input: {
  periodKey: string;
  categoryId: string;
  amount: number;
}): Promise<Budget | null> {
  const db = await getDB();
  if (!db) return null;

  const id = budgetId(input.periodKey, input.categoryId);
  const existing = await db.get('budgets', id);
  const now = Date.now();
  const budget: Budget = {
    id,
    periodKey: input.periodKey,
    categoryId: input.categoryId,
    amount: input.amount,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await db.put('budgets', budget);
  return budget;
}

export async function deleteBudget(
  periodKey: string,
  categoryId: string
): Promise<boolean> {
  const db = await getDB();
  if (!db) return false;

  await db.delete('budgets', budgetId(periodKey, categoryId));
  return true;
}

export async function deleteBudgetsByCategory(categoryId: string): Promise<void> {
  const db = await getDB();
  if (!db) return;

  const budgets = await db.getAllFromIndex('budgets', 'by-category', categoryId);
  const tx = db.transaction('budgets', 'readwrite');
  budgets.forEach((budget) => tx.store.delete(budget.id));
  await tx.done;
}

export async function copyBudgetsFromPeriod(
  fromPeriodKey: string,
  toPeriodKey: string,
  allowedCategoryIds?: string[]
): Promise<number> {
  const db = await getDB();
  if (!db) return 0;

  const [sourceBudgets, targetBudgets] = await Promise.all([
    getBudgetsByPeriod(fromPeriodKey),
    getBudgetsByPeriod(toPeriodKey),
  ]);

  const allowed = allowedCategoryIds
    ? new Set(allowedCategoryIds)
    : null;
  const existingCategories = new Set(
    targetBudgets.map((budget) => budget.categoryId)
  );
  const now = Date.now();

  const copied = sourceBudgets.filter(
    (budget) =>
      (!allowed || allowed.has(budget.categoryId)) &&
      !existingCategories.has(budget.categoryId)
  );

  if (copied.length === 0) return 0;

  const tx = db.transaction('budgets', 'readwrite');
  copied.forEach((budget) => {
    tx.store.put({
      ...budget,
      id: budgetId(toPeriodKey, budget.categoryId),
      periodKey: toPeriodKey,
      createdAt: now,
      updatedAt: now,
    });
  });
  await tx.done;

  return copied.length;
}
