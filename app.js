// ======= Utilities =======
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function uid(prefix = 'id') {
  return prefix + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}
function todayStr() {
  const d = new Date();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${d.getFullYear()}-${m}-${day}`;
}
function ym(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const m = String(d.getMonth()+1).padStart(2,'0');
  return `${d.getFullYear()}-${m}`;
}
function formatCurrency(n, symbol) {
  if (isNaN(n)) return symbol + '0.00';
  const sign = n < 0 ? '-' : '';
  const v = Math.abs(n);
  return `${sign}${symbol}${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ======= Persistence =======
const STORE_KEY = 'pfm_data_v1';
function defaultState() {
  return {
    version: 1,
    currencySymbol: 'KSh',
    accounts: [
      { id: 'a1', name: 'Wallet', type: 'wallet' },
      { id: 'a2', name: 'M-Pesa', type: 'mpesa' },
      { id: 'a3', name: 'Bank', type: 'bank' },
    ],
    transactions: [],
    categories: ['Salary','Food','Transport','Bills','Shopping','Savings','Other']
  };
}
function saveState() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && s.version === 1 && Array.isArray(s.accounts) && Array.isArray(s.transactions)) return s;
  } catch {}
  const s = defaultState();
  localStorage.setItem(STORE_KEY, JSON.stringify(s));
  return s;
}

let state = loadState();

// ======= Derived =======
function computeBalances() {
  const bal = Object.fromEntries(state.accounts.map(a => [a.id, 0]));
  for (const t of state.transactions) {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') {
      if (t.accountTo && bal.hasOwnProperty(t.accountTo)) bal[t.accountTo] += amt;
    } else if (t.type === 'expense') {
      if (t.accountFrom && bal.hasOwnProperty(t.accountFrom)) bal[t.accountFrom] -= amt;
    } else if (t.type === 'transfer') {
      if (t.accountFrom && bal.hasOwnProperty(t.accountFrom)) bal[t.accountFrom] -= amt;
      if (t.accountTo && bal.hasOwnProperty(t.accountTo)) bal[t.accountTo] += amt;
    }
  }
  return bal;
}

function netWorth() {
  const bal = computeBalances();
  return Object.values(bal).reduce((a,b)=>a+b,0);
}

function ensureCategory(cat) {
  const c = (cat || '').trim();
  if (!c) return;
  if (!state.categories.includes(c)) state.categories.push(c);
}

// ======= Rendering: Dashboard =======
function renderSummary() {
  $('#currency-pill').textContent = state.currencySymbol;
  $('#net-worth').textContent = formatCurrency(netWorth(), state.currencySymbol);

  const cards = $('#account-cards');
  cards.innerHTML = '';
  const bal = computeBalances();
  for (const a of state.accounts) {
    const div = document.createElement('div');
    div.className = 'account';
    div.innerHTML = `
      <div>
        <div class="name">${escapeHtml(a.name)}</div>
        <div class="muted" style="font-size:12px; text-transform:capitalize;">${escapeHtml(a.type)}</div>
      </div>
      <div class="big" style="font-size:18px;">${formatCurrency(bal[a.id] || 0, state.currencySymbol)}</div>
    `;
    cards.appendChild(div);
  }
  $('#account-count').textContent = `${state.accounts.length} accounts`;
}

function renderRecent() {
  const recent = [...state.transactions].sort((a,b)=> new Date(b.date)-new Date(a.date)).slice(0, 10);
  const empty = $('#recent-empty');
  const table = $('#recent-table');
  const body = $('#recent-body');
  if (recent.length === 0) {
    empty.classList.remove('hidden');
    table.classList.add('hidden');
    return;
  }
  empty.classList.add('hidden');
  table.classList.remove('hidden');
  body.innerHTML = '';
  for (const t of recent) {
    const tr = document.createElement('tr');
    const from = accountName(t.accountFrom) || '';
    const to = accountName(t.accountTo) || '';
    const acc = t.type === 'income' ? to : t.type === 'expense' ? from : `${from} → ${to}`;
    tr.innerHTML = `
      <td>${escapeHtml(t.date)}</td>
      <td><span class="tag">${escapeHtml(capFirst(t.type))}</span></td>
      <td>${escapeHtml(acc)}</td>
      <td>${formatCurrency(Number(t.amount)||0, state.currencySymbol)}</td>
      <td>${escapeHtml(t.category||'')}</td>
      <td>${escapeHtml(t.note||'')}</td>
      <td><button class="btn secondary" data-act="del" data-id="${t.id}">Delete</button></td>
    `;
    body.appendChild(tr);
  }
  body.querySelectorAll('button[data-act="del"]').forEach(btn => btn.addEventListener('click', () => deleteTx(btn.dataset.id)));
}

function accountName(id) {
  const a = state.accounts.find(x=>x.id===id);
  return a ? a.name : '';
}

function capFirst(s) { return (s||'').charAt(0).toUpperCase() + (s||'').slice(1); }
function escapeHtml(str) {
  return ('' + (str ?? '')).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
}

// ======= Transaction Form =======
function populateAccountSelects() {
  const from = $('#account-from');
  const to = $('#account-to');
  const filter = $('#filter-account');
  from.innerHTML = '';
  to.innerHTML = '';
  filter.innerHTML = '<option value="">All</option>';
  for (const a of state.accounts) {
    const o1 = document.createElement('option'); o1.value = a.id; o1.textContent = a.name; from.appendChild(o1);
    const o2 = document.createElement('option'); o2.value = a.id; o2.textContent = a.name; to.appendChild(o2);
    const o3 = document.createElement('option'); o3.value = a.id; o3.textContent = a.name; filter.appendChild(o3);
  }
}

function populateCategoriesDatalist() {
  const dl = $('#category-list');
  dl.innerHTML = '';
  for (const c of state.categories) {
    const o = document.createElement('option'); o.value = c; dl.appendChild(o);
  }
}

function updateTxFormVisibility() {
  const type = getSelectedType();
  const fromField = $('#from-field');
  const toField = $('#to-field');
  if (type === 'income') {
    fromField.classList.add('hidden');
    toField.classList.remove('hidden');
  } else if (type === 'expense') {
    fromField.classList.remove('hidden');
    toField.classList.add('hidden');
  } else {
    fromField.classList.remove('hidden');
    toField.classList.remove('hidden');
  }
}

function getSelectedType() {
  const r = document.querySelector('input[name="type"]:checked');
  return r ? r.value : 'income';
}

function initTxForm() {
  $('#date').value = todayStr();
  document.querySelectorAll('input[name="type"]').forEach(r => r.addEventListener('change', updateTxFormVisibility));
  $('#tx-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const type = getSelectedType();
    const amount = Number($('#amount').value);
    const date = $('#date').value;
    const accountFrom = $('#account-from').value || null;
    const accountTo = $('#account-to').value || null;
    const category = ($('#category').value || '').trim();
    const note = ($('#note').value || '').trim();

    if (!amount || amount <= 0 || !isFinite(amount)) { alert('Enter a valid amount > 0'); return; }
    if (!date) { alert('Select a date'); return; }
    if (type === 'income' && !accountTo) { alert('Select destination account'); return; }
    if (type === 'expense' && !accountFrom) { alert('Select source account'); return; }
    if (type === 'transfer') {
      if (!accountFrom || !accountTo) { alert('Select both accounts'); return; }
      if (accountFrom === accountTo) { alert('Choose different accounts for a transfer'); return; }
    }

    const tx = {
      id: uid('t'), type, amount: +amount.toFixed(2), date, accountFrom, accountTo, category, note,
      createdAt: new Date().toISOString()
    };
    ensureCategory(category);
    state.transactions.push(tx);
    saveState();
    renderAll();
    $('#tx-form').reset();
    $('#date').value = todayStr();
    updateTxFormVisibility();
  });
}

function deleteTx(id) {
  if (!confirm('Delete this transaction?')) return;
  const before = state.transactions.length;
  state.transactions = state.transactions.filter(t => t.id !== id);
  if (state.transactions.length !== before) {
    saveState();
    renderAll();
  }
}

// ======= Transactions list & filters =======
function currentFilters() {
  return {
    account: $('#filter-account').value || '',
    type: $('#filter-type').value || '',
    month: $('#filter-month').value || '',
    category: ($('#filter-category').value || '').trim().toLowerCase(),
    q: ($('#filter-q').value || '').trim().toLowerCase(),
  };
}

function applyFilters(list) {
  const f = currentFilters();
  return list.filter(t => {
    if (f.type && t.type !== f.type) return false;
    if (f.month && ym(t.date) !== f.month) return false;
    if (f.category && (t.category||'').toLowerCase() !== f.category) return false;
    if (f.account) {
      if (t.type === 'transfer') {
        if (t.accountFrom !== f.account && t.accountTo !== f.account) return false;
      } else if (t.type === 'income') {
        if (t.accountTo !== f.account) return false;
      } else if (t.type === 'expense') {
        if (t.accountFrom !== f.account) return false;
      }
    }
    if (f.q) {
      const hay = [t.note||'', t.category||'', accountName(t.accountFrom)||'', accountName(t.accountTo)||''].join(' ').toLowerCase();
      if (!hay.includes(f.q)) return false;
    }
    return true;
  });
}

function renderTransactions() {
  const all = [...state.transactions].sort((a,b)=> new Date(b.date)-new Date(a.date));
  const filtered = applyFilters(all);
  const empty = $('#tx-empty');
  const table = $('#tx-table');
  const body = $('#tx-body');
  if (filtered.length === 0) {
    empty.classList.remove('hidden');
    table.classList.add('hidden');
    body.innerHTML = '';
    return;
  }
  empty.classList.add('hidden');
  table.classList.remove('hidden');
  body.innerHTML = '';
  for (const t of filtered) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(t.date)}</td>
      <td><span class="tag">${escapeHtml(capFirst(t.type))}</span></td>
      <td>${escapeHtml(accountName(t.accountFrom) || '')}</td>
      <td>${escapeHtml(accountName(t.accountTo) || '')}</td>
      <td>${formatCurrency(Number(t.amount)||0, state.currencySymbol)}</td>
      <td>${escapeHtml(t.category||'')}</td>
      <td>${escapeHtml(t.note||'')}</td>
      <td><button class="btn secondary" data-act="del" data-id="${t.id}">Delete</button></td>
    `;
    body.appendChild(tr);
  }
  body.querySelectorAll('button[data-act="del"]').forEach(btn => btn.addEventListener('click', () => deleteTx(btn.dataset.id)));
}

function initFilters() {
  ['#filter-account','#filter-type','#filter-month','#filter-category','#filter-q'].forEach(id => {
    $(id).addEventListener('input', renderTransactions);
  });
  $('#btn-clear-filters').addEventListener('click', () => {
    $('#filter-account').value = '';
    $('#filter-type').value = '';
    $('#filter-month').value = '';
    $('#filter-category').value = '';
    $('#filter-q').value = '';
    renderTransactions();
  });
  $('#btn-export-csv').addEventListener('click', exportCSV);
}

function exportCSV() {
  const headers = ['id','date','type','amount','account_from','account_to','category','note'];
  const rows = [headers.join(',')];
  for (const t of state.transactions) {
    const r = [
      t.id,
      t.date,
      t.type,
      (Number(t.amount)||0).toFixed(2),
      escapeCsv(accountName(t.accountFrom)||''),
      escapeCsv(accountName(t.accountTo)||''),
      escapeCsv(t.category||''),
      escapeCsv(t.note||''),
    ];
    rows.push(r.join(','));
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const d = new Date();
  const ts = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  a.download = `transactions_${ts}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function escapeCsv(v) {
  v = '' + v;
  if (v.includes('"')) v = v.replace(/"/g, '""');
  if (/[",\n]/.test(v)) v = '"' + v + '"';
  return v;
}

// ======= Reports =======
function initReports() {
  const years = new Set();
  for (const t of state.transactions) years.add(new Date(t.date).getFullYear());
  if (years.size === 0) years.add(new Date().getFullYear());
  const arr = Array.from(years).sort();
  const sel = $('#report-year'); sel.innerHTML = '';
  for (const y of arr) { const o=document.createElement('option'); o.value=y; o.textContent=y; sel.appendChild(o); }
  sel.value = arr[arr.length-1];
  sel.addEventListener('change', renderReports);
  $('#report-month').value = ym(new Date().toISOString());
  $('#report-month').addEventListener('input', renderCategoryReport);
  renderReports();
  renderCategoryReport();
}

function renderReports() {
  const year = Number($('#report-year').value);
  const months = Array.from({length:12}, (_,i)=> i);
  const data = months.map(m => ({ income:0, expense:0 }));
  for (const t of state.transactions) {
    const d = new Date(t.date);
    if (d.getFullYear() !== year) continue;
    const mi = d.getMonth();
    const amt = Number(t.amount)||0;
    if (t.type === 'income') data[mi].income += amt;
    else if (t.type === 'expense') data[mi].expense += amt;
    else if (t.type === 'transfer') {/* ignore for net in/out */}
  }
  const tbody = $('#report-monthly'); tbody.innerHTML = '';
  const maxVal = Math.max(1, ...data.map(x=>Math.max(x.income, x.expense)));
  months.forEach((m,i) => {
    const row = document.createElement('tr');
    const inc = data[i].income; const exp = data[i].expense; const net = inc - exp;
    row.innerHTML = `
      <td>${monthName(i)} ${year}</td>
      <td><div class="bar"><span style="width:${(inc/maxVal*100).toFixed(0)}%"></span></div><div class="muted">${formatCurrency(inc, state.currencySymbol)}</div></td>
      <td><div class="bar"><span style="width:${(exp/maxVal*100).toFixed(0)}%; background: linear-gradient(90deg,#f59e0b,#ef4444);"></span></div><div class="muted">${formatCurrency(exp, state.currencySymbol)}</div></td>
      <td>${formatCurrency(net, state.currencySymbol)}</td>
    `;
    tbody.appendChild(row);
  });
}

function renderCategoryReport() {
  const month = $('#report-month').value;
  const map = new Map();
  let total = 0;
  for (const t of state.transactions) {
    if (t.type !== 'expense') continue;
    if (ym(t.date) !== month) continue;
    const k = (t.category || 'Uncategorized');
    const v = map.get(k) || 0; const amt = Number(t.amount)||0;
    map.set(k, v + amt); total += amt;
  }
  const tbody = $('#report-categories'); tbody.innerHTML = '';
  const entries = Array.from(map.entries()).sort((a,b)=> b[1]-a[1]);
  const maxVal = Math.max(1, ...entries.map(x=>x[1]));
  for (const [cat, val] of entries) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(cat)}</td>
      <td><div class="bar"><span style="width:${(val/maxVal*100).toFixed(0)}%"></span></div></td>
      <td>${formatCurrency(val, state.currencySymbol)}</td>
    `;
    tbody.appendChild(tr);
  }
  if (entries.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="3" class="muted">No expenses recorded for this month.</td>`;
    tbody.appendChild(tr);
  }
}

function monthName(i) {
  return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i] || '';
}

// ======= Settings & Accounts =======
function initSettings() {
  $('#currency-symbol').value = state.currencySymbol;
  $('#settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const sym = ($('#currency-symbol').value || 'KSh').trim();
    state.currencySymbol = sym || 'KSh';
    saveState();
    renderAll();
    alert('Settings saved');
  });

  $('#btn-backup-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pfm_backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('#restore-json').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(reader.result);
        if (!obj || !Array.isArray(obj.accounts) || !Array.isArray(obj.transactions)) throw new Error('Invalid file');
        state = { ...defaultState(), ...obj };
        saveState();
        renderAll();
        alert('Data restored');
      } catch(err) { alert('Failed to restore: ' + err.message); }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('This will delete all your data. Continue?')) return;
    state = defaultState();
    saveState();
    renderAll();
    alert('All data reset');
  });

  renderAccountsManage();
  $('#account-add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = ($('#new-account-name').value || '').trim();
    const type = $('#new-account-type').value || 'other';
    if (!name) { alert('Enter account name'); return; }
    state.accounts.push({ id: uid('a'), name, type });
    saveState();
    $('#new-account-name').value = '';
    renderAll();
  });
}

function renderAccountsManage() {
  const wrap = $('#accounts-manage');
  wrap.innerHTML = '';
  const bal = computeBalances();
  for (const a of state.accounts) {
    const row = document.createElement('div');
    row.className = 'account';
    row.innerHTML = `
      <div style="display:flex; gap:12px; align-items:center;">
        <input type="text" value="${escapeHtml(a.name)}" data-id="${a.id}" style="max-width:220px" />
        <span class="pill">${escapeHtml(a.type)}</span>
      </div>
      <div style="display:flex; gap:8px; align-items:center;">
        <span class="muted">${formatCurrency(bal[a.id]||0, state.currencySymbol)}</span>
        <button class="btn secondary" data-act="save" data-id="${a.id}">Rename</button>
        <button class="btn danger" data-act="del" data-id="${a.id}">Delete</button>
      </div>
    `;
    wrap.appendChild(row);
  }
  wrap.querySelectorAll('button[data-act="save"]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id;
    const input = wrap.querySelector(`input[data-id="${CSS.escape(id)}"]`);
    const name = (input.value||'').trim();
    if (!name) return;
    const acc = state.accounts.find(x=>x.id===id); if (!acc) return;
    acc.name = name; saveState(); renderAll();
  }));
  wrap.querySelectorAll('button[data-act="del"]').forEach(b => b.addEventListener('click', () => deleteAccount(b.dataset.id)));
}

function deleteAccount(id) {
  const hasTx = state.transactions.some(t => t.accountFrom === id || t.accountTo === id);
  if (hasTx) { alert('Cannot delete account with existing transactions. Delete those transactions first.'); return; }
  const acc = state.accounts.find(a=>a.id===id);
  if (!acc) return;
  if (!confirm(`Delete account "${acc.name}"?`)) return;
  state.accounts = state.accounts.filter(a => a.id !== id);
  saveState();
  renderAll();
}

// ======= Tabs =======
function initTabs() {
  $$('.tab-btn').forEach(btn => btn.addEventListener('click', () => {
    $$('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    ['dashboard','transactions','reports','settings'].forEach(id => $('#tab-' + id).classList.add('hidden'));
    $('#tab-' + tab).classList.remove('hidden');
    if (tab === 'reports') initReports();
  }));
}

// ======= Bootstrap =======
function renderAll() {
  populateAccountSelects();
  populateCategoriesDatalist();
  renderSummary();
  renderRecent();
  renderTransactions();
  renderAccountsManage();
}

function start() {
  initTabs();
  initTxForm();
  initFilters();
  initSettings();
  renderAll();
  updateTxFormVisibility();
}

document.addEventListener('DOMContentLoaded', start);
