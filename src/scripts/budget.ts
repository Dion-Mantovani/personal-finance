import { getAllCategories } from '../lib/db/categories';
import { getAllTransactions } from '../lib/db/transactions';
import {
  copyBudgetsFromPeriod,
  deleteBudget,
  getBudgetsByPeriod,
  saveBudget,
} from '../lib/db/budgets';
import type { Budget, Category, Transaction } from '../types/finance';
import { closeDialog, initDialog, openDialog } from '../lib/ui/dialog';
import { toast } from '../lib/ui/toast';
import { confirmAction } from '../lib/ui/confirm';
import {
  bindCurrencyInput,
  formatNumberInput,
  parseNumberInput,
} from '../lib/ui/currency-input';
import { formatRupiah } from '../lib/ui/amount-visibility';
import {
  formatBudgetPeriodLabel,
  getBudgetPeriod,
  getPeriodPosition,
  readBudgetCycle,
  shiftBudgetPeriod,
  toDateKey,
  writeBudgetCycle,
  type BudgetPeriod,
} from '../lib/ui/budget-period';
import {
  readOrderForType,
  sortCategoriesByStoredOrder,
} from '../lib/ui/category-order';
import { emptyStateHtml } from '../lib/ui/empty-state';
import { escapeHtml } from '../lib/ui/html';
import {
  clearAllErrors,
  clearOnInput,
  setFieldError,
} from '../lib/ui/validation';

export function initBudgetPage(): void {
  let cycle = readBudgetCycle();
  let selectedPeriod: BudgetPeriod = getBudgetPeriod(new Date(), cycle.startDay);
  let categories: Category[] = [];
  let transactions: Transaction[] = [];
  let budgets: Budget[] = [];
  let editingBudget: Budget | null = null;
  let editingCategory: Category | null = null;

  const periodLabel = document.getElementById('budget-period-label')!;
  const periodStatus = document.getElementById('period-status')!;
  const prevPeriodBtn = document.getElementById('prev-period') as HTMLButtonElement;
  const nextPeriodBtn = document.getElementById('next-period') as HTMLButtonElement;
  const budgetTotalEl = document.getElementById('budget-total')!;
  const budgetSpentEl = document.getElementById('budget-spent')!;
  const budgetRemainingEl = document.getElementById('budget-remaining')!;
  const budgetProgressEl = document.getElementById('budget-total-progress')!;
  const budgetCountEl = document.getElementById('budget-count')!;
  const budgetList = document.getElementById('budget-list')!;
  const unbudgetedCard = document.getElementById('unbudgeted-card')!;
  const unbudgetedAmount = document.getElementById('unbudgeted-amount')!;
  const copyPreviousBtn = document.getElementById('copy-previous-budget') as HTMLButtonElement;
  const openBudgetBtn = document.getElementById('open-budget-modal') as HTMLButtonElement;

  const budgetModal = document.getElementById('budget-modal') as HTMLDialogElement;
  const budgetModalTitle = document.getElementById('budget-modal-title')!;
  const closeBudgetModalBtn = document.getElementById('close-budget-modal')!;
  const budgetForm = document.getElementById('budget-form') as HTMLFormElement;
  const budgetCategorySelect = document.getElementById('budget-category') as HTMLSelectElement;
  const budgetAmountInput = document.getElementById('budget-amount') as HTMLInputElement;
  const saveBudgetBtn = document.getElementById('save-budget-btn') as HTMLButtonElement;
  const deleteBudgetBtn = document.getElementById('delete-budget-btn') as HTMLButtonElement;

  const cycleModal = document.getElementById('budget-cycle-modal') as HTMLDialogElement;
  const openCycleBtn = document.getElementById('open-cycle-modal') as HTMLButtonElement;
  const closeCycleModalBtn = document.getElementById('close-cycle-modal')!;
  const cycleForm = document.getElementById('cycle-form') as HTMLFormElement;
  const startDayInput = document.getElementById('budget-start-day') as HTMLInputElement;
  const cyclePreview = document.getElementById('cycle-preview')!;

  bindCurrencyInput(budgetAmountInput);

  function getLucideIconHtml(iconName: string): string {
    const template = document.querySelector(
      `#icon-templates template[data-icon-name="${iconName}"]`
    ) as HTMLTemplateElement | null;
    if (template) return template.innerHTML;

    const fallback = document.querySelector(
      `#icon-templates template[data-icon-name="Tag"]`
    ) as HTMLTemplateElement | null;
    return fallback ? fallback.innerHTML : '';
  }

  function getExpenseCategories(): Category[] {
    return sortCategoriesByStoredOrder(
      categories.filter(
        (category) =>
          category.type === 'expense' &&
          category.name.toLowerCase() !== 'koreksi saldo'
      ),
      readOrderForType('expense')
    );
  }

  function getPeriodSpent(): Map<string, number> {
    const startKey = toDateKey(selectedPeriod.start);
    const endKey = toDateKey(selectedPeriod.end);
    const spent = new Map<string, number>();

    transactions.forEach((transaction) => {
      if (transaction.type !== 'expense') return;
      if (transaction.date < startKey || transaction.date > endKey) return;

      spent.set(
        transaction.categoryId,
        (spent.get(transaction.categoryId) ?? 0) + transaction.amount
      );
    });

    return spent;
  }

  function progressClasses(ratio: number): { bar: string; text: string } {
    if (ratio >= 100) {
      return { bar: 'bg-rose-500', text: 'text-rose-600' };
    }
    if (ratio >= 80) {
      return { bar: 'bg-amber-400', text: 'text-amber-600' };
    }
    return { bar: 'bg-emerald-500', text: 'text-emerald-600' };
  }

  function updatePeriodStatus(): void {
    const position = getPeriodPosition(selectedPeriod, cycle.startDay);
    periodStatus.textContent =
      position === 'current'
        ? 'Periode berjalan'
        : position === 'past'
          ? 'Periode lalu'
          : 'Periode depan';

    periodStatus.className =
      position === 'current'
        ? 'rounded-full bg-blue-soft px-3 py-1 text-[10px] font-bold text-blue-main'
        : position === 'past'
          ? 'rounded-full bg-muted px-3 py-1 text-[10px] font-bold text-muted-foreground'
          : 'rounded-full bg-emerald-500/10 px-3 py-1 text-[10px] font-bold text-emerald-600';
  }

  function renderSummary(
    expenseCategories: Category[],
    spentByCategory: Map<string, number>
  ): void {
    const validBudgetCategoryIds = new Set(expenseCategories.map((cat) => cat.id));
    const validBudgets = budgets.filter((budget) =>
      validBudgetCategoryIds.has(budget.categoryId)
    );

    const totalBudget = validBudgets.reduce((sum, budget) => sum + budget.amount, 0);
    const totalSpent = validBudgets.reduce(
      (sum, budget) => sum + (spentByCategory.get(budget.categoryId) ?? 0),
      0
    );
    const remaining = totalBudget - totalSpent;
    const ratio = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;
    const colors = progressClasses(ratio);

    budgetTotalEl.textContent = formatRupiah(totalBudget);
    budgetSpentEl.textContent = formatRupiah(totalSpent);
    budgetRemainingEl.textContent = formatRupiah(remaining);
    budgetRemainingEl.className = `mt-0.5 truncate text-[11px] font-extrabold tabular-nums ${
      remaining < 0 ? 'text-rose-300' : 'text-blue-200'
    }`;

    budgetProgressEl.style.width = `${Math.min(100, ratio)}%`;
    budgetProgressEl.className = `h-full rounded-full transition-all ${colors.bar}`;

    const budgetCategoryIds = new Set(validBudgets.map((budget) => budget.categoryId));
    const unbudgetedTotal = expenseCategories
      .filter((category) => !budgetCategoryIds.has(category.id))
      .reduce(
        (sum, category) => sum + (spentByCategory.get(category.id) ?? 0),
        0
      );

    if (unbudgetedTotal > 0) {
      unbudgetedCard.classList.remove('hidden');
      unbudgetedAmount.textContent = formatRupiah(unbudgetedTotal);
    } else {
      unbudgetedCard.classList.add('hidden');
    }
  }

  function renderBudgetList(
    expenseCategories: Category[],
    spentByCategory: Map<string, number>
  ): void {
    const categoryById = new Map(
      expenseCategories.map((category) => [category.id, category])
    );
    const order = new Map(
      expenseCategories.map((category, index) => [category.id, index])
    );
    const validBudgets = budgets
      .filter((budget) => categoryById.has(budget.categoryId))
      .sort(
        (a, b) =>
          (order.get(a.categoryId) ?? 999) - (order.get(b.categoryId) ?? 999)
      );

    budgetCountEl.textContent = `${validBudgets.length} Budget`;

    if (expenseCategories.length === 0) {
      budgetList.innerHTML = emptyStateHtml({
        iconHtml: getLucideIconHtml('Tag'),
        title: 'Belum ada kategori pengeluaran',
        description: 'Tambahkan kategori pengeluaran dulu untuk mulai menyusun budget.',
        actionHtml: `
          <a href="/categories" class="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[11px] font-bold text-white shadow-xs transition hover:opacity-90 active:scale-95">
            Buka Kategori
          </a>
        `,
      });
      return;
    }

    if (validBudgets.length === 0) {
      budgetList.innerHTML = emptyStateHtml({
        iconHtml: getLucideIconHtml('Tag'),
        title: 'Belum ada budget periode ini',
        description: 'Tambahkan budget per kategori agar pengeluaran lebih terkendali.',
        actionHtml: `
          <button
            type="button"
            data-empty-action="add-budget"
            class="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[11px] font-bold text-white shadow-xs transition hover:opacity-90 active:scale-95"
          >
            Tambah Budget
          </button>
        `,
      });
      return;
    }

    budgetList.innerHTML = validBudgets
      .map((budget) => {
        const category = categoryById.get(budget.categoryId)!;
        const spent = spentByCategory.get(budget.categoryId) ?? 0;
        const ratio = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
        const colors = progressClasses(ratio);
        const remaining = budget.amount - spent;
        const categoryColor = category.color || 'text-blue-700 bg-blue-50';
        const [textColor, bgColor] = categoryColor.split(' ');
        const iconName = category.icon || 'Tag';

        return `
          <button
            type="button"
            data-budget-category="${escapeHtml(category.id)}"
            class="w-full rounded-[24px] border border-border bg-card p-4 text-left shadow-soft transition-colors hover:bg-muted/30 active:scale-[0.99]"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex min-w-0 items-center gap-3">
                <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${bgColor || 'bg-blue-50'} ${textColor || 'text-primary'}">
                  ${getLucideIconHtml(iconName)}
                </div>
                <div class="min-w-0">
                  <p class="truncate text-xs font-bold text-foreground">${escapeHtml(category.name)}</p>
                  <p class="mt-0.5 text-[10px] font-medium text-muted-foreground">
                    ${formatRupiah(spent)} dari ${formatRupiah(budget.amount)}
                  </p>
                </div>
              </div>
              <span class="shrink-0 text-[10px] font-extrabold ${colors.text}">
                ${remaining < 0 ? `Lebih ${formatRupiah(Math.abs(remaining))}` : `Sisa ${formatRupiah(remaining)}`}
              </span>
            </div>

            <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full ${colors.bar} transition-all" style="width: ${Math.min(100, ratio)}%"></div>
            </div>
          </button>
        `;
      })
      .join('');

    budgetList.querySelectorAll<HTMLButtonElement>('[data-budget-category]').forEach((button) => {
      button.addEventListener('click', () => {
        const categoryId = button.dataset.budgetCategory || '';
        const category = categoryById.get(categoryId);
        const budget = validBudgets.find((item) => item.categoryId === categoryId);
        if (category && budget) openEditBudget(budget, category);
      });
    });
  }

  async function renderPage(): Promise<void> {
    budgets = await getBudgetsByPeriod(selectedPeriod.key);
    const expenseCategories = getExpenseCategories();
    const spentByCategory = getPeriodSpent();

    periodLabel.textContent = formatBudgetPeriodLabel(selectedPeriod);
    updatePeriodStatus();
    renderSummary(expenseCategories, spentByCategory);
    renderBudgetList(expenseCategories, spentByCategory);

    const budgetCategoryIds = new Set(budgets.map((budget) => budget.categoryId));
    const remainingCategories = expenseCategories.filter(
      (category) => !budgetCategoryIds.has(category.id)
    );
    const hasValidBudgets = budgets.some((budget) =>
      expenseCategories.some((category) => category.id === budget.categoryId)
    );
    const showAddBudget = hasValidBudgets && remainingCategories.length > 0;

    openBudgetBtn.classList.toggle('hidden', !showAddBudget);
    openBudgetBtn.classList.toggle('flex', showAddBudget);

    let showCopy = false;
    if (budgets.length === 0 && expenseCategories.length > 0) {
      const previousPeriod = shiftBudgetPeriod(selectedPeriod, -1, cycle.startDay);
      const previousBudgets = await getBudgetsByPeriod(previousPeriod.key);
      const validCategoryIds = new Set(expenseCategories.map((category) => category.id));
      showCopy = previousBudgets.some((budget) =>
        validCategoryIds.has(budget.categoryId)
      );
    }
    copyPreviousBtn.classList.toggle('hidden', !showCopy);
    copyPreviousBtn.classList.toggle('flex', showCopy);
  }

  function populateBudgetCategoryOptions(): void {
    const budgetCategoryIds = new Set(budgets.map((budget) => budget.categoryId));
    const options = getExpenseCategories().filter(
      (category) => !budgetCategoryIds.has(category.id)
    );

    budgetCategorySelect.innerHTML = '<option value="">Pilih kategori</option>';
    options.forEach((category) => {
      const option = document.createElement('option');
      option.value = category.id;
      option.textContent = category.name;
      budgetCategorySelect.appendChild(option);
    });
  }

  function openAddBudget(): void {
    const available = getExpenseCategories().filter(
      (category) => !budgets.some((budget) => budget.categoryId === category.id)
    );

    if (available.length === 0) {
      toast.info('Semua kategori pengeluaran sudah punya budget di periode ini.');
      return;
    }

    editingBudget = null;
    editingCategory = null;
    budgetModalTitle.textContent = 'Tambah Budget';
    saveBudgetBtn.querySelector('span')!.textContent = 'Simpan Budget';
    budgetCategorySelect.disabled = false;
    budgetCategorySelect.classList.remove('opacity-60');
    budgetAmountInput.value = '';
    populateBudgetCategoryOptions();
    deleteBudgetBtn.classList.add('hidden');
    deleteBudgetBtn.classList.remove('flex');
    clearAllErrors(budgetForm);
    openDialog(budgetModal, '#budget-category');
  }

  function openEditBudget(budget: Budget, category: Category): void {
    editingBudget = budget;
    editingCategory = category;
    budgetModalTitle.textContent = 'Edit Budget';
    saveBudgetBtn.querySelector('span')!.textContent = 'Perbarui Budget';
    budgetCategorySelect.innerHTML = `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`;
    budgetCategorySelect.value = category.id;
    budgetCategorySelect.disabled = true;
    budgetCategorySelect.classList.add('opacity-60');
    budgetAmountInput.value = formatNumberInput(String(budget.amount));
    deleteBudgetBtn.classList.remove('hidden');
    deleteBudgetBtn.classList.add('flex');
    clearAllErrors(budgetForm);
    openDialog(budgetModal, '#budget-amount');
  }

  function updateCyclePreview(): void {
    const startDay = Number(startDayInput.value);
    if (!Number.isFinite(startDay) || startDay < 1 || startDay > 31) {
      cyclePreview.textContent = '—';
      return;
    }
    cyclePreview.textContent = formatBudgetPeriodLabel(
      getBudgetPeriod(new Date(), startDay)
    );
  }

  function openCycleSettings(): void {
    startDayInput.value = String(cycle.startDay);
    updateCyclePreview();
    clearAllErrors(cycleForm);
    openDialog(cycleModal, '#budget-start-day');
  }

  const tabHandlers = {
    onPrevPeriod: () => {
      selectedPeriod = shiftBudgetPeriod(selectedPeriod, -1, cycle.startDay);
      void renderPage();
    },
    onNextPeriod: () => {
      selectedPeriod = shiftBudgetPeriod(selectedPeriod, 1, cycle.startDay);
      void renderPage();
    },
  };

  prevPeriodBtn.addEventListener('click', tabHandlers.onPrevPeriod);
  nextPeriodBtn.addEventListener('click', tabHandlers.onNextPeriod);
  openBudgetBtn.addEventListener('click', openAddBudget);
  openCycleBtn.addEventListener('click', openCycleSettings);

  budgetList.addEventListener('click', (event) => {
    const trigger = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-empty-action="add-budget"]'
    );
    if (trigger) openAddBudget();
  });

  copyPreviousBtn.addEventListener('click', async () => {
    const previousPeriod = shiftBudgetPeriod(selectedPeriod, -1, cycle.startDay);
    const allowedCategoryIds = getExpenseCategories().map((category) => category.id);

    try {
      const copied = await copyBudgetsFromPeriod(
        previousPeriod.key,
        selectedPeriod.key,
        allowedCategoryIds
      );

      if (copied > 0) {
        toast.success(`${copied} budget disalin dari periode sebelumnya.`);
        await renderPage();
      } else {
        toast.info('Tidak ada budget yang bisa disalin.');
      }
    } catch {
      toast.error('Gagal menyalin budget. Coba lagi.');
    }
  });

  budgetForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAllErrors(budgetForm);

    const categoryId = editingCategory?.id ?? budgetCategorySelect.value;
    const amount = parseNumberInput(budgetAmountInput.value);

    if (!categoryId) {
      setFieldError(budgetCategorySelect, 'Pilih kategori dulu.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFieldError(budgetAmountInput, 'Nominal budget harus lebih dari 0.');
      return;
    }

    saveBudgetBtn.disabled = true;
    try {
      await saveBudget({
        periodKey: selectedPeriod.key,
        categoryId,
        amount,
      });
      closeDialog(budgetModal);
      toast.success(editingBudget ? 'Budget diperbarui.' : 'Budget ditambahkan.');
      await renderPage();
    } catch {
      toast.error('Gagal menyimpan budget. Coba lagi.');
    } finally {
      saveBudgetBtn.disabled = false;
    }
  });

  deleteBudgetBtn.addEventListener('click', async () => {
    if (!editingBudget || !editingCategory) return;

    const confirmed = await confirmAction({
      title: 'Hapus budget?',
      message: `Budget "${editingCategory.name}" untuk periode ini akan dihapus.`,
      confirmLabel: 'Hapus Budget',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      await deleteBudget(selectedPeriod.key, editingBudget.categoryId);
      closeDialog(budgetModal);
      toast.success('Budget dihapus.');
      await renderPage();
    } catch {
      toast.error('Gagal menghapus budget. Coba lagi.');
    }
  });

  startDayInput.addEventListener('input', updateCyclePreview);

  cycleForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAllErrors(cycleForm);

    const rawDay = Number(startDayInput.value);
    if (!Number.isInteger(rawDay) || rawDay < 1 || rawDay > 31) {
      setFieldError(startDayInput, 'Tanggal harus antara 1 sampai 31.');
      return;
    }

    try {
      const oldCurrent = getBudgetPeriod(new Date(), cycle.startDay);
      const newCurrent = getBudgetPeriod(new Date(), rawDay);
      const allowedCategoryIds = getExpenseCategories().map((category) => category.id);

      if (oldCurrent.key !== newCurrent.key) {
        const newBudgets = await getBudgetsByPeriod(newCurrent.key);
        if (newBudgets.length === 0) {
          const copied = await copyBudgetsFromPeriod(
            oldCurrent.key,
            newCurrent.key,
            allowedCategoryIds
          );
          if (copied > 0) {
            toast.info(`${copied} budget disalin ke periode baru.`);
          }
        }
      }

      cycle = { startDay: rawDay };
      writeBudgetCycle(cycle);
      selectedPeriod = newCurrent;
      closeDialog(cycleModal);
      await renderPage();
      toast.success('Periode budget diperbarui.');
    } catch {
      toast.error('Gagal memperbarui periode. Coba lagi.');
    }
  });

  initDialog(budgetModal);
  initDialog(cycleModal);
  closeBudgetModalBtn.addEventListener('click', () => closeDialog(budgetModal));
  closeCycleModalBtn.addEventListener('click', () => closeDialog(cycleModal));

  clearOnInput([budgetAmountInput, startDayInput]);

  async function loadData(): Promise<void> {
    const [nextCategories, nextTransactions] = await Promise.all([
      getAllCategories(),
      getAllTransactions(),
    ]);
    categories = nextCategories;
    transactions = nextTransactions;
    await renderPage();
  }

  void loadData();
}
