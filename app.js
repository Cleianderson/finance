import { createClient } from "@supabase/supabase-js";

const LEGACY_STORAGE_KEY = "nexo-finance-data-v1";
const creditCardCategory = "Cartão de crédito";
const categoryIcons = {
  Moradia: "⌂",
  Alimentação: "◒",
  Transporte: "↗",
  Saúde: "✚",
  Lazer: "♡",
  Educação: "▣",
  Assinaturas: "▤",
  Salário: "↗",
  Freelance: "✦",
  Outros: "◈",
};
const defaultBudgets = {
  Moradia: 1800,
  Alimentação: 900,
  Transporte: 450,
  Saúde: 300,
  Lazer: 350,
  Educação: 250,
  Assinaturas: 120,
  Outros: 200,
};

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
const today = new Date();
const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const todayString = () => `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
const byId = (id) => document.getElementById(id);

let supabase;
let currentUser;
let selectedMonth = monthKey(today);
let transactionType = "expense";
let editingTransactionId = null;
let passwordRecoveryMode = false;
let state = { transactions: [], budgets: { ...defaultBudgets } };
let monthLoadId = 0;
let transactionKindFilter = "all";

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const monthTransactions = () => state.transactions
  .filter((transaction) => transaction.date.slice(0, 7) === selectedMonth)
  .sort((a, b) => b.date.localeCompare(a.date));
const sum = (transactions, type) => transactions
  .filter((transaction) => transaction.type === type)
  .reduce((total, transaction) => total + Number(transaction.amount), 0);

function showAuthStatus(message, type = "") {
  const status = byId("auth-status");
  status.textContent = message;
  status.className = `auth-status ${type}`.trim();
}

function showAppNotice(message, isError = false, canRetry = false) {
  const notice = byId("app-notice");
  byId("app-notice-text").textContent = message;
  byId("retry-data").classList.toggle("hidden", !canRetry);
  notice.classList.toggle("error", isError);
  notice.classList.remove("hidden");
}

function hideAppNotice() {
  byId("app-notice").classList.add("hidden");
}

function dateLabel(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  return dateFormat.format(date).replace(".", "");
}

function categoryIcon(category) {
  return categoryIcons[category] || "◈";
}

function installmentDate(dateString, monthOffset) {
  const date = new Date(`${dateString}T12:00:00`);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + monthOffset);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getInstallmentAmounts(amount, count, mode) {
  const cents = Math.round(amount * 100);
  if (mode === "per_installment") return Array(count).fill(cents);
  if (cents < count) return null;
  const installmentCents = Math.floor(cents / count);
  const remainder = cents % count;
  return Array.from({ length: count }, (_, index) => installmentCents + (index < remainder ? 1 : 0));
}

function updateInstallmentFields() {
  const form = byId("transaction-form");
  const fields = byId("installment-fields");
  const isRecurring = form.elements.is_recurring?.checked && !editingTransactionId;
  const isInstallmentEligible = transactionType === "expense" && !editingTransactionId && !isRecurring;
  fields.classList.toggle("hidden", !isInstallmentEligible);
  form.elements.installment_mode.disabled = !isInstallmentEligible;
  form.elements.installment_count.disabled = !isInstallmentEligible;
  byId("recurrence-count-field").classList.toggle("hidden", !isRecurring);
  form.elements.recurrence_count.disabled = !isRecurring;
  byId("transaction-amount-label").textContent = isRecurring
    ? "Valor (R$)"
    : form.elements.installment_mode.value === "per_installment"
    ? "Valor de cada parcela (R$)"
    : isInstallmentEligible ? "Valor total (R$)" : "Valor (R$)";

  const amount = Number(form.elements.amount.value);
  const count = Number(form.elements.installment_count.value);
  const help = byId("installment-help");
  if (!isInstallmentEligible || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(count) || count < 1) {
    help.textContent = "O total será dividido entre as parcelas.";
    return;
  }
  const total = form.elements.installment_mode.value === "per_installment" ? amount * count : amount;
  help.textContent = form.elements.installment_mode.value === "per_installment"
    ? `${count} ${count === 1 ? "parcela" : "parcelas"} de ${money.format(amount)} (total: ${money.format(total)}).`
    : `${money.format(amount)} dividido em ${count} ${count === 1 ? "parcela" : "parcelas"}.`;
}

function renderOverview() {
  const transactions = monthTransactions();
  const income = sum(transactions, "income");
  const expenses = sum(transactions, "expense");
  const budgetTotal = Object.values(state.budgets).reduce((total, value) => total + Number(value || 0), 0);
  const usage = budgetTotal ? Math.round((expenses / budgetTotal) * 100) : 0;
  byId("balance-total").textContent = money.format(income - expenses);
  byId("income-total").textContent = money.format(income);
  byId("expense-total").textContent = money.format(expenses);
  byId("savings-rate").textContent = `${income ? Math.max(0, Math.round(((income - expenses) / income) * 100)) : 0}%`;
  byId("budget-used").textContent = `${usage}%`;
  byId("budget-caption").textContent = budgetTotal ? `de ${money.format(budgetTotal)} planejados` : "do seu limite mensal";
  byId("budget-progress").style.width = `${Math.min(usage, 100)}%`;
  byId("budget-spent").textContent = money.format(expenses);

  renderLedgerGroup(
    transactions.filter((transaction) => transaction.type === "expense" && transaction.category !== creditCardCategory),
    "monthly-expenses",
    "monthly-expenses-total",
    "monthly-expenses-empty",
  );
  renderLedgerGroup(
    transactions.filter((transaction) => transaction.type === "expense" && transaction.category === creditCardCategory),
    "monthly-card",
    "monthly-card-total",
    "monthly-card-empty",
  );
  renderLedgerGroup(
    transactions.filter((transaction) => transaction.type === "income"),
    "monthly-income",
    "monthly-income-total",
    "monthly-income-empty",
  );
}

function renderLedgerGroup(transactions, listId, totalId, emptyId) {
  const total = transactions.reduce((amount, transaction) => amount + Number(transaction.amount), 0);
  byId(totalId).textContent = money.format(total);
  byId(listId).innerHTML = transactions.map((transaction) => `
    <div class="ledger-row">
      <div class="ledger-description"><strong>${escapeHTML(transaction.description)}</strong><span>${escapeHTML(transaction.category)} · ${dateLabel(transaction.date)} · ${transaction.is_completed ? "Realizada" : "Pendente"}</span></div>
      <strong class="ledger-amount">${money.format(transaction.amount)}</strong>
    </div>`).join("");
  byId(emptyId).classList.toggle("hidden", transactions.length !== 0);
}

function renderBarChart(targetId, items, formatValue, emptyMessage) {
  const chart = byId(targetId);
  if (!items.length) {
    chart.innerHTML = `<div class="chart-empty">${escapeHTML(emptyMessage)}</div>`;
    return;
  }
  const maximum = Math.max(...items.map((item) => item.value), 1);
  chart.innerHTML = items.map((item) => `
    <div class="report-bar-row">
      <div class="report-bar-heading"><span>${escapeHTML(item.label)}</span><strong>${formatValue(item.value)}</strong></div>
      <div class="report-bar-track"><span class="report-bar-fill ${escapeHTML(item.kind || "")}" style="width:${(item.value / maximum) * 100}%"></span></div>
    </div>`).join("");
}

function renderReports() {
  const transactions = monthTransactions();
  const income = sum(transactions, "income");
  const expenses = sum(transactions, "expense");
  const balance = income - expenses;
  const pending = transactions.filter((transaction) => !transaction.is_completed);
  const pendingAmount = pending.reduce((total, transaction) => total + Number(transaction.amount), 0);
  const pendingCount = pending.length;

  byId("report-income").textContent = money.format(income);
  byId("report-expenses").textContent = money.format(expenses);
  byId("report-balance").textContent = money.format(balance);
  byId("report-balance").classList.toggle("negative", balance < 0);
  byId("report-pending").textContent = money.format(pendingAmount);
  byId("report-pending-count").textContent = `${pendingCount} ${pendingCount === 1 ? "movimentação pendente" : "movimentações pendentes"}`;

  renderBarChart("report-flow-chart", transactions.length
    ? [{ label: "Receitas", value: income, kind: "income" }, { label: "Despesas", value: expenses, kind: "expense" }]
    : [], money.format, "Sem movimentações neste mês.");

  const expensesByCategory = transactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((totals, transaction) => {
      totals[transaction.category] = (totals[transaction.category] || 0) + Number(transaction.amount);
      return totals;
    }, {});
  const categoryItems = Object.entries(expensesByCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value }));
  renderBarChart("report-category-chart", categoryItems, money.format, "Sem despesas neste mês.");

  const completedCount = transactions.filter((transaction) => transaction.is_completed).length;
  renderBarChart("report-status-chart", transactions.length
    ? [
      { label: "Realizadas", value: completedCount, kind: "completed" },
      { label: "Pendentes", value: pendingCount, kind: "pending" },
    ]
    : [], (value) => `${value} ${value === 1 ? "movimentação" : "movimentações"}`, "Sem movimentações neste mês.");
}

function renderTransactions() {
  const query = byId("transaction-search").value.trim().toLocaleLowerCase("pt-BR");
  const categoryFilter = byId("transaction-category-filter").value;
  const transactions = monthTransactions().filter((transaction) => {
    const matchesQuery = `${transaction.description} ${transaction.category} ${transaction.is_completed ? "realizada" : "pendente"}`
      .toLocaleLowerCase("pt-BR")
      .includes(query);
    const matchesKind = transactionKindFilter === "all" || transaction.type === transactionKindFilter;
    const matchesCategory = !categoryFilter || transaction.category === categoryFilter;
    return matchesQuery && matchesKind && matchesCategory;
  });
  byId("transaction-count").textContent = `${transactions.length} ${transactions.length === 1 ? "lançamento" : "lançamentos"}`;
  byId("transaction-table").innerHTML = transactions.map((transaction) => `
    <tr>
      <td><button class="edit-transaction" type="button" data-edit="${escapeHTML(transaction.id)}" aria-label="Editar ${escapeHTML(transaction.description)}"><span class="transaction-icon ${transaction.type}">${categoryIcon(escapeHTML(transaction.category))}</span><span>${escapeHTML(transaction.description)}</span></button></td>
      <td><span class="table-category">${escapeHTML(transaction.category)}</span></td>
      <td>${dateLabel(transaction.date)}</td>
      <td><button class="status-button ${transaction.is_completed ? "completed" : "pending"}" type="button" data-toggle-status="${escapeHTML(transaction.id)}" aria-pressed="${transaction.is_completed}" aria-label="Marcar ${escapeHTML(transaction.description)} como ${transaction.is_completed ? "pendente" : "realizada"}">${transaction.is_completed ? "Realizada" : "Pendente"}</button></td>
      <td class="table-value ${transaction.type}">${transaction.type === "income" ? "+" : "−"} ${money.format(transaction.amount)}</td>
      <td><button class="delete-button" data-delete="${escapeHTML(transaction.id)}" aria-label="Excluir ${escapeHTML(transaction.description)}">×</button></td>
    </tr>`).join("");
  byId("transactions-empty").classList.toggle("hidden", transactions.length !== 0);
  byId("transaction-table").closest("table").classList.toggle("hidden", transactions.length === 0);
}

function renderPlanning() {
  const expenses = monthTransactions().filter((item) => item.type === "expense");
  const totalSpent = sum(expenses, "expense");
  const limit = Object.values(state.budgets).reduce((total, value) => total + Number(value || 0), 0);
  byId("plan-limit").textContent = money.format(limit);
  byId("plan-spent").textContent = money.format(totalSpent);
  byId("plan-remaining").textContent = money.format(limit - totalSpent);
  byId("side-plan-total").textContent = money.format(limit);
  byId("side-plan-spent").textContent = money.format(totalSpent);
  byId("plan-insight-title").textContent = totalSpent > limit
    ? "Você passou do limite planejado."
    : totalSpent > limit * 0.75 && limit > 0
      ? "Você está chegando ao seu limite."
      : "Tudo começa com um plano.";
  byId("plan-insight-copy").textContent = limit
    ? `${money.format(Math.max(0, limit - totalSpent))} disponíveis no orçamento deste mês.`
    : "Defina limites para suas categorias e acompanhe seu progresso aqui.";
  const categories = Object.keys(state.budgets).sort((a, b) => a.localeCompare(b, "pt-BR"));
  byId("plan-list").innerHTML = categories.map((category) => {
    const spent = expenses.filter((item) => item.category === category).reduce((total, item) => total + Number(item.amount), 0);
    const budget = Number(state.budgets[category] || 0);
    const percent = budget ? Math.round((spent / budget) * 100) : 0;
    return `<div class="plan-row">
      <div class="plan-category"><span class="plan-dot"></span>${escapeHTML(category)}</div>
      <div class="plan-progress"><div class="category-track"><span style="width:${Math.min(percent, 100)}%;${percent > 100 ? "background:#e57882" : ""}"></span></div><small>${money.format(spent)} gastos · ${percent}%</small></div>
      <input class="plan-budget" type="number" min="0" step="10" value="${budget}" data-budget="${escapeHTML(category)}" aria-label="Limite mensal para ${escapeHTML(category)}" />
    </div>`;
  }).join("");
}

function renderAll() {
  document.querySelectorAll('input[type="month"]').forEach((input) => { input.value = selectedMonth; });
  byId("today-label").textContent = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long", day: "numeric", month: "long",
  }).format(today).toLocaleUpperCase("pt-BR");
  document.querySelectorAll(".month-picker").forEach((picker) => {
    picker.setAttribute("title", `Exibindo ${monthFormat.format(new Date(`${selectedMonth}-15T12:00:00`))}`);
  });
  renderOverview();
  renderReports();
  renderTransactions();
  renderPlanning();
}

function selectMonth(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === selectedMonth) return;
  selectedMonth = month;
  state.transactions = [];
  state.budgets = { ...defaultBudgets };
  renderAll();
  showAppNotice("Carregando dados do mês…");
  void loadMonthData();
}

function shiftSelectedMonth(offset) {
  const [year, month] = selectedMonth.split("-").map(Number);
  const date = new Date(year, month - 1 + offset, 1);
  selectMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
}

function showView(viewName) {
  document.querySelectorAll(".view").forEach((view) => view.classList.toggle("active", view.id === `${viewName}-view`));
  document.querySelectorAll("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === viewName));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateCategories(extraCategory) {
  const select = byId("transaction-category");
  const incomeCategories = ["Salário", "Freelance", "Outros"];
  const categories = transactionType === "income"
    ? [...new Set([...incomeCategories, ...(extraCategory ? [extraCategory] : [])])]
    : [...new Set([...Object.keys(state.budgets), creditCardCategory, "Outros", ...(extraCategory ? [extraCategory] : [])])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  select.innerHTML = categories.map((category) => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join("");
}

function updateTransactionCategoryFilter() {
  const select = byId("transaction-category-filter");
  const selectedCategory = select.value;
  const categories = [...new Set(state.transactions.map((transaction) => transaction.category))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  select.innerHTML = '<option value="">Todas categorias</option>' + categories
    .map((category) => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`)
    .join("");
  if (categories.includes(selectedCategory)) select.value = selectedCategory;
}

function showLegacyImport() {
  const importedKey = `${LEGACY_STORAGE_KEY}-imported-${currentUser.id}`;
  try {
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    byId("legacy-import").classList.toggle("hidden", !legacy || localStorage.getItem(importedKey) === "true");
  } catch (error) {
    console.error("Não foi possível verificar os dados locais antigos.", error);
    byId("legacy-import").classList.add("hidden");
  }
}

async function loadMonthData() {
  if (!supabase || !currentUser) return;
  const requestId = ++monthLoadId;
  const start = `${selectedMonth}-01`;
  const nextMonth = new Date(`${selectedMonth}-01T12:00:00`);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const end = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}-01`;
  try {
    const [transactionsResult, budgetsResult] = await Promise.all([
      supabase.from("transactions")
        .select("id,description,category,amount,type,is_completed,transaction_date")
        .gte("transaction_date", start)
        .lt("transaction_date", end)
        .order("transaction_date", { ascending: false }),
      supabase.from("budgets").select("category,amount").eq("month_start", start),
    ]);
    if (transactionsResult.error) throw transactionsResult.error;
    if (budgetsResult.error) throw budgetsResult.error;
    if (requestId !== monthLoadId || !currentUser) return;
    state.transactions = transactionsResult.data.map((transaction) => ({
      id: transaction.id,
      description: transaction.description,
      category: transaction.category,
      amount: Number(transaction.amount),
      type: transaction.type,
      is_completed: transaction.is_completed,
      date: transaction.transaction_date,
    }));
    state.budgets = {
      ...defaultBudgets,
      ...Object.fromEntries(budgetsResult.data.map((budget) => [budget.category, Number(budget.amount)])),
    };
    updateTransactionCategoryFilter();
    renderAll();
    hideAppNotice();
  } catch (error) {
    if (requestId !== monthLoadId) return;
    console.error("Falha ao carregar os dados financeiros.", error);
    showAppNotice(`Não foi possível carregar os dados do banco: ${error.message || "erro desconhecido"}.`, true, true);
  }
}

async function startSession(user) {
  if (currentUser?.id === user.id && !byId("app-shell").hidden) return;
  currentUser = user;
  byId("auth-screen").hidden = true;
  byId("app-shell").hidden = false;
  showLegacyImport();
  showAppNotice("Carregando seus dados…");
  await loadMonthData();
}

function endSession() {
  currentUser = undefined;
  monthLoadId += 1;
  passwordRecoveryMode = false;
  state = { transactions: [], budgets: { ...defaultBudgets } };
  byId("auth-password").value = "";
  byId("new-password").value = "";
  byId("confirm-password").value = "";
  byId("app-shell").hidden = true;
  byId("auth-screen").hidden = false;
  byId("auth-form").classList.remove("hidden");
  byId("password-update-form").classList.add("hidden");
  byId("legacy-import").classList.add("hidden");
  hideAppNotice();
  showAuthStatus("");
}

function showPasswordRecoveryForm() {
  passwordRecoveryMode = true;
  byId("password-update-form").reset();
  byId("auth-form").classList.add("hidden");
  byId("password-update-form").classList.remove("hidden");
  showAuthStatus("Defina uma senha nova para continuar.");
}

function openTransactionModal(transaction = null) {
  const form = byId("transaction-form");
  form.reset();
  editingTransactionId = transaction?.id || null;
  transactionType = transaction?.type || "expense";
  form.elements.type.value = transactionType;
  form.elements.description.value = transaction?.description || "";
  form.elements.amount.value = transaction?.amount ?? "";
  form.elements.date.value = transaction?.date || todayString();
  form.elements.is_completed.checked = transaction?.is_completed ?? true;
  form.elements.installment_mode.value = "total";
  form.elements.installment_count.value = 1;
  form.elements.is_recurring.checked = false;
  form.elements.recurrence_count.value = 12;
  document.querySelectorAll(".type-option").forEach((button) => button.classList.toggle("active", button.dataset.type === transactionType));
  updateCategories(transaction?.category);
  updateInstallmentFields();
  if (transaction) form.elements.category.value = transaction.category;
  byId("transaction-modal-eyebrow").textContent = transaction ? "EDITE OS DADOS DA MOVIMENTAÇÃO" : "REGISTRE UMA MOVIMENTAÇÃO";
  byId("transaction-modal-title").textContent = transaction ? "Editar lançamento" : "Novo lançamento";
  byId("transaction-submit").textContent = transaction ? "Salvar alterações" : "Salvar lançamento";
  byId("transaction-modal").showModal();
  form.elements.description.focus();
}

async function signInWithPassword(event) {
  event.preventDefault();
  if (!supabase) return;
  const button = byId("auth-form").querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = "Entrando…";
  showAuthStatus("");
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: byId("auth-email").value.trim(),
      password: byId("auth-password").value,
    });
    if (error) throw error;
    if (data.user) await startSession(data.user);
  } catch (error) {
    console.error("Não foi possível entrar com e-mail e senha.", error);
    showAuthStatus("Não foi possível entrar. Confira o e-mail e a senha; se ainda não definiu uma senha, use “Esqueci minha senha”.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "Entrar";
  }
}

async function sendPasswordRecovery(event) {
  event.preventDefault();
  if (!supabase) return;
  const emailInput = byId("auth-email");
  if (!emailInput.reportValidity()) return;
  const button = byId("forgot-password");
  button.disabled = true;
  showAuthStatus("");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(emailInput.value.trim(), {
      redirectTo: window.location.origin,
    });
    if (error) throw error;
    showAuthStatus("Se o e-mail estiver cadastrado, você receberá as instruções para criar uma senha.", "success");
  } catch (error) {
    console.error("Não foi possível solicitar a redefinição de senha.", error);
    showAuthStatus(`Não foi possível solicitar a redefinição: ${error.message || "erro desconhecido"}.`, "error");
  } finally {
    button.disabled = false;
  }
}

async function updatePassword(event) {
  event.preventDefault();
  const password = byId("new-password").value;
  if (password.length < 8) {
    showAuthStatus("A senha precisa ter pelo menos 8 caracteres.", "error");
    return;
  }
  if (password !== byId("confirm-password").value) {
    showAuthStatus("As senhas não coincidem.", "error");
    return;
  }
  const button = byId("password-update-form").querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    passwordRecoveryMode = false;
    byId("auth-password").value = "";
    byId("password-update-form").reset();
    window.history.replaceState(null, "", window.location.pathname);
    showAuthStatus("Senha atualizada. Entrando…", "success");
    if (data.user) await startSession(data.user);
  } catch (error) {
    console.error("Não foi possível atualizar a senha.", error);
    showAuthStatus(`Não foi possível atualizar a senha: ${error.message || "erro desconhecido"}.`, "error");
  } finally {
    button.disabled = false;
  }
}

async function saveBudget(category, amount) {
  const { error } = await supabase.from("budgets").upsert({
    user_id: currentUser.id,
    month_start: `${selectedMonth}-01`,
    category,
    amount,
  }, { onConflict: "user_id,month_start,category" });
  if (error) throw error;
}

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
document.querySelectorAll("[data-navigate]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.navigate)));
document.querySelectorAll("[data-open-transaction]").forEach((button) => button.addEventListener("click", () => openTransactionModal()));
document.querySelectorAll("[data-close-modal]").forEach((button) => button.addEventListener("click", () => byId("transaction-modal").close()));
byId("transaction-modal").addEventListener("close", () => { editingTransactionId = null; });
document.querySelectorAll(".type-option").forEach((button) => button.addEventListener("click", () => {
  transactionType = button.dataset.type;
  byId("transaction-form").elements.type.value = transactionType;
  document.querySelectorAll(".type-option").forEach((option) => option.classList.toggle("active", option === button));
  updateCategories();
  updateInstallmentFields();
}));
byId("installment-mode").addEventListener("change", updateInstallmentFields);
byId("transaction-form").elements.amount.addEventListener("input", updateInstallmentFields);
byId("transaction-form").elements.installment_count.addEventListener("input", updateInstallmentFields);
byId("transaction-form").elements.is_recurring.addEventListener("change", updateInstallmentFields);
byId("transaction-kind-filter").addEventListener("click", (event) => {
  const button = event.target.closest("[data-kind]");
  if (!button) return;
  transactionKindFilter = button.dataset.kind;
  byId("transaction-kind-filter").querySelectorAll("[data-kind]").forEach((option) =>
    option.classList.toggle("active", option === button));
  renderTransactions();
});
byId("transaction-category-filter").addEventListener("change", renderTransactions);
document.querySelectorAll("[data-month-shift]").forEach((button) => button.addEventListener("click", () => {
  shiftSelectedMonth(Number(button.dataset.monthShift));
}));

document.querySelectorAll('input[type="month"]').forEach((input) => input.addEventListener("change", () => {
  selectMonth(input.value);
}));
byId("transaction-search").addEventListener("input", renderTransactions);
byId("auth-form").addEventListener("submit", signInWithPassword);
byId("forgot-password").addEventListener("click", sendPasswordRecovery);
byId("password-update-form").addEventListener("submit", updatePassword);

byId("transaction-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const transactionId = editingTransactionId;
  const amount = Number(formData.get("amount"));
  const isRecurring = formData.get("is_recurring") === "on" && !transactionId;
  const recurrenceCount = isRecurring ? Number(formData.get("recurrence_count")) : 1;
  if (isRecurring && (!Number.isInteger(recurrenceCount) || recurrenceCount < 2 || recurrenceCount > 60)) {
    window.alert("A recorrência deve ter entre 2 e 60 meses.");
    return;
  }
  const installmentCount = transactionType === "expense" && !transactionId && !isRecurring
    ? Number(formData.get("installment_count"))
    : 1;
  const installmentMode = String(formData.get("installment_mode") || "total");
  if (!Number.isFinite(amount) || amount <= 0) {
    window.alert("Informe um valor maior que zero.");
    return;
  }
  if (!Number.isInteger(installmentCount) || installmentCount < 1 || installmentCount > 120) {
    window.alert("A quantidade de parcelas deve ser um número inteiro entre 1 e 120.");
    return;
  }
  const amountsInCents = getInstallmentAmounts(amount, installmentCount, installmentMode);
  if (!amountsInCents || amountsInCents.some((installmentAmount) => installmentAmount < 1)) {
    window.alert("O valor total precisa ser suficiente para gerar parcelas de pelo menos R$ 0,01.");
    return;
  }
  const saveButton = form.querySelector('button[type="submit"]');
  saveButton.disabled = true;
  try {
    const description = String(formData.get("description")).trim();
    const baseTransaction = {
      description,
      category: String(formData.get("category")),
      type: String(formData.get("type")),
      is_completed: formData.get("is_completed") === "on",
    };
    const transactionDate = String(formData.get("date"));
    const transactions = isRecurring
      ? Array.from({ length: recurrenceCount }, (_, index) => ({
        ...baseTransaction,
        amount,
        transaction_date: installmentDate(transactionDate, index),
      }))
      : amountsInCents.map((installmentAmount, index) => ({
        ...baseTransaction,
        description: installmentCount > 1
          ? `${description.slice(0, 70 - ` (${index + 1}/${installmentCount})`.length)} (${index + 1}/${installmentCount})`
          : description,
        amount: installmentAmount / 100,
        transaction_date: installmentDate(transactionDate, index),
      }));
    const { error } = transactionId
      ? await supabase.from("transactions").update({ ...transactions[0], description }).eq("id", transactionId)
      : await supabase.from("transactions").insert(transactions.map((transaction) => ({ user_id: currentUser.id, ...transaction })));
    if (error) throw error;
    const dateMonth = String(formData.get("date")).slice(0, 7);
    if (dateMonth !== selectedMonth) selectedMonth = dateMonth;
    byId("transaction-modal").close();
    await loadMonthData();
  } catch (error) {
    console.error("Não foi possível salvar o lançamento.", error);
    showAppNotice(`Não foi possível salvar o lançamento: ${error.message || "erro desconhecido"}.`, true);
  } finally {
    saveButton.disabled = false;
  }
});

byId("transaction-table").addEventListener("click", async (event) => {
  const editButton = event.target.closest("[data-edit]");
  if (editButton) {
    const transaction = state.transactions.find((item) => item.id === editButton.dataset.edit);
    if (transaction) openTransactionModal(transaction);
    return;
  }
  const statusButton = event.target.closest("[data-toggle-status]");
  if (statusButton) {
    const transaction = state.transactions.find((item) => item.id === statusButton.dataset.toggleStatus);
    if (!transaction) return;
    const isCompleted = !transaction.is_completed;
    statusButton.disabled = true;
    try {
      const { error } = await supabase.from("transactions")
        .update({ is_completed: isCompleted })
        .eq("id", transaction.id);
      if (error) throw error;
      transaction.is_completed = isCompleted;
      renderAll();
      hideAppNotice();
    } catch (error) {
      console.error("Não foi possível atualizar o status da movimentação.", error);
      showAppNotice(`Não foi possível atualizar o status: ${error.message || "erro desconhecido"}.`, true);
    } finally {
      statusButton.disabled = false;
    }
    return;
  }
  const deleteButton = event.target.closest("[data-delete]");
  if (!deleteButton) return;
  const transaction = state.transactions.find((item) => item.id === deleteButton.dataset.delete);
  if (!transaction || !window.confirm(`Excluir o lançamento "${transaction.description}"?`)) return;
  try {
    const { error } = await supabase.from("transactions").delete().eq("id", transaction.id);
    if (error) throw error;
    state.transactions = state.transactions.filter((item) => item.id !== transaction.id);
    renderAll();
  } catch (error) {
    console.error("Não foi possível excluir o lançamento.", error);
    showAppNotice(`Não foi possível excluir o lançamento: ${error.message || "erro desconhecido"}.`, true);
  }
});

byId("plan-list").addEventListener("change", async (event) => {
  const input = event.target.closest("[data-budget]");
  if (!input) return;
  const value = Number(input.value);
  if (!Number.isFinite(value) || value < 0) {
    window.alert("O limite precisa ser um valor igual ou maior que zero.");
    input.value = state.budgets[input.dataset.budget] || 0;
    return;
  }
  try {
    await saveBudget(input.dataset.budget, value);
    state.budgets[input.dataset.budget] = value;
    renderAll();
    hideAppNotice();
  } catch (error) {
    console.error("Não foi possível salvar o limite mensal.", error);
    showAppNotice(`Não foi possível salvar o limite: ${error.message || "erro desconhecido"}.`, true);
    input.value = state.budgets[input.dataset.budget] || 0;
  }
});

byId("add-category").addEventListener("click", async () => {
  const category = window.prompt("Qual categoria você quer planejar?");
  if (category === null) return;
  const name = category.trim();
  if (!name) {
    window.alert("Digite um nome para a categoria.");
    return;
  }
  if (Object.keys(state.budgets).some((item) => item.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) {
    window.alert("Essa categoria já existe.");
    return;
  }
  const amount = window.prompt(`Qual o limite mensal para ${name}?`, "0");
  if (amount === null) return;
  const budget = Number(amount.replace(",", "."));
  if (!Number.isFinite(budget) || budget < 0) {
    window.alert("Informe um limite válido igual ou maior que zero.");
    return;
  }
  try {
    await saveBudget(name, budget);
    state.budgets[name] = budget;
    renderAll();
    hideAppNotice();
  } catch (error) {
    console.error("Não foi possível salvar a nova categoria.", error);
    showAppNotice(`Não foi possível salvar a categoria: ${error.message || "erro desconhecido"}.`, true);
  }
});

byId("sign-out").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("Não foi possível sair da conta.", error);
    showAppNotice(`Não foi possível encerrar a sessão: ${error.message || "erro desconhecido"}.`, true);
    return;
  }
  endSession();
});

byId("retry-data").addEventListener("click", () => {
  showAppNotice("Carregando seus dados…");
  void loadMonthData();
});

byId("dismiss-import").addEventListener("click", () => byId("legacy-import").classList.add("hidden"));
byId("import-local-data").addEventListener("click", async () => {
  let legacy;
  try {
    legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "null");
  } catch (error) {
    console.error("Os dados antigos deste navegador não puderam ser lidos.", error);
    showAppNotice("Os dados antigos deste navegador estão inválidos e não foram importados.", true);
    return;
  }
  if (!legacy || !Array.isArray(legacy.transactions) || !legacy.budgets) {
    byId("legacy-import").classList.add("hidden");
    showAppNotice("Não encontramos dados antigos válidos para importar.", true);
    return;
  }
  const transactions = legacy.transactions.filter((item) =>
    item.description && item.category && Number(item.amount) > 0 && ["income", "expense"].includes(item.type) && /^\d{4}-\d{2}-\d{2}$/.test(item.date))
    .map((item) => ({
      id: item.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)
        ? item.id
        : crypto.randomUUID(),
      user_id: currentUser.id,
      description: String(item.description).slice(0, 70),
      category: String(item.category),
      amount: Number(item.amount),
      type: item.type,
      transaction_date: item.date,
    }));
  const budgets = Object.entries(legacy.budgets)
    .filter(([category, amount]) => category.trim() && Number.isFinite(Number(amount)) && Number(amount) >= 0)
    .map(([category, amount]) => ({
      user_id: currentUser.id,
      month_start: `${selectedMonth}-01`,
      category: category.trim().slice(0, 70),
      amount: Number(amount),
    }));
  try {
    if (transactions.length) {
      const { error } = await supabase.from("transactions").upsert(transactions, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw error;
    }
    if (budgets.length) {
      const { error } = await supabase.from("budgets").upsert(budgets, { onConflict: "user_id,month_start,category", ignoreDuplicates: true });
      if (error) throw error;
    }
    localStorage.setItem(`${LEGACY_STORAGE_KEY}-imported-${currentUser.id}`, "true");
    byId("legacy-import").classList.add("hidden");
    showAppNotice("Os dados deste navegador foram importados.");
    await loadMonthData();
  } catch (error) {
    console.error("Não foi possível importar os dados antigos.", error);
    showAppNotice(`Não foi possível concluir a importação: ${error.message || "erro desconhecido"}.`, true);
  }
});

async function initialize() {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env;
  if (!url || !key) {
    showAuthStatus("A conexão com o banco não está configurada. Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no ambiente.", "error");
    byId("auth-form").querySelector('button[type="submit"]').disabled = true;
    byId("forgot-password").disabled = true;
    return;
  }
  try {
    supabase = createClient(url, key);
  } catch (error) {
    console.error("A configuração do banco está inválida.", error);
    showAuthStatus(`A configuração do banco está inválida: ${error.message || "verifique a URL e a chave pública"}.`, "error");
    byId("auth-form").querySelector('button[type="submit"]').disabled = true;
    byId("forgot-password").disabled = true;
    return;
  }
  const recoveryParams = new URLSearchParams(window.location.hash.slice(1));
  passwordRecoveryMode = recoveryParams.get("type") === "recovery";
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      endSession();
      return;
    }
    if (event === "PASSWORD_RECOVERY") {
      showPasswordRecoveryForm();
      return;
    }
    if (event === "SIGNED_IN" && session?.user) {
      if (passwordRecoveryMode) return;
      window.setTimeout(() => { void startSession(session.user); }, 0);
    }
  });
  let data;
  let error;
  try {
    ({ data, error } = await supabase.auth.getSession());
  } catch (sessionError) {
    console.error("Não foi possível verificar sua sessão.", sessionError);
    showAuthStatus(`Não foi possível verificar o acesso: ${sessionError.message || "erro desconhecido"}.`, "error");
    return;
  }
  if (error) {
    console.error("Não foi possível verificar sua sessão.", error);
    showAuthStatus(`Não foi possível verificar o acesso: ${error.message}.`, "error");
    return;
  }
  if (data.session?.user && passwordRecoveryMode) {
    showPasswordRecoveryForm();
  } else if (data.session?.user) {
    await startSession(data.session.user);
  } else if (passwordRecoveryMode) {
    passwordRecoveryMode = false;
    showAuthStatus("Este link de recuperação expirou. Solicite outro em “Esqueci minha senha”.", "error");
  }
}

updateCategories();
void initialize();
