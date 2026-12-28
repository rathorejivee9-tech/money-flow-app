/**
 * MONEY FLOW — PWA Frontend
 * Connected to Google Apps Script (Single Sheet: Bank Of Baroda + Bank Of India)
 */

const STORAGE = {
  URL: 'mf_api_url',
  PIN: 'mf_api_pin',
  CACHE: 'mf_cached_data',
  THEME: 'mf_theme',
  LOCK: 'mf_lock_enabled'
};

const STATE = {
  apiUrl: localStorage.getItem(STORAGE.URL) || '',
  pin: localStorage.getItem(STORAGE.PIN) || '',
  data: null,
  activeView: 'home', // tabs: business, personal, home, homeexp, receivable | pages: banks, family, transfers, other, audit, uncategorized, settings
  personalMode: 'monthly',
  personalMonth: '',
  personalSearch: '',
  homeExpMode: 'monthly',
  homeExpMonth: '',
  homeExpSearch: '',
  udharSearch: '',
  syncing: false
};

// ==========================================
// INIT & SERVICE WORKER
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  if (localStorage.getItem(STORAGE.THEME) === 'dark') {
    document.body.classList.add('dark');
  }
  bindGlobalEvents();
  bootApp();
});

function bootApp() {
  const lockEnabled = localStorage.getItem(STORAGE.LOCK) === 'true';
  const savedCache = localStorage.getItem(STORAGE.CACHE);
  if (savedCache) {
    try { STATE.data = JSON.parse(savedCache); } catch (_) {}
  }

  if (!STATE.apiUrl || !STATE.pin) {
    showAuthScreen(false);
    return;
  }
  if (lockEnabled) {
    showAuthScreen(true);
    return;
  }
  launchMainApp();
}

function showAuthScreen(isUnlockOnly) {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  const urlWrap = document.getElementById('url-field-wrap');
  const urlInput = document.getElementById('input-api-url');
  const pinInput = document.getElementById('input-pin');
  const resetBtn = document.getElementById('auth-reset-url');
  const sub = document.getElementById('auth-subtitle');
  const btn = document.getElementById('auth-submit-btn');

  urlInput.value = STATE.apiUrl;
  pinInput.value = '';
  document.getElementById('auth-error').classList.add('hidden');

  if (isUnlockOnly && STATE.apiUrl) {
    urlWrap.classList.add('hidden');
    urlInput.required = false;
    resetBtn.classList.remove('hidden');
    sub.textContent = 'Apna PIN enter karke Money Flow unlock karein';
    btn.textContent = 'Unlock App';
  } else {
    urlWrap.classList.remove('hidden');
    urlInput.required = true;
    resetBtn.classList.add('hidden');
    sub.textContent = 'Apna Google Apps Script Web App URL aur PIN enter karein';
    btn.textContent = 'Connect & Sync';
  }
}

function launchMainApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  updateThemeLabel();

  if (STATE.data) {
    initDefaultMonths();
    render();
  } else {
    document.getElementById('main-content').innerHTML = '<div class="card"><div class="section-title">Syncing Google Sheets...</div><p class="muted" style="margin-top:6px">BOB aur BOI entries load ho rahi hain...</p></div>';
  }
  // Auto-sync always ON in background
  syncFromSheets(false);
}

// ==========================================
// NETWORK: AUTO-SYNC & POST ACTIONS
// ==========================================
async function syncFromSheets(showToastMsg = false) {
  if (!STATE.apiUrl || !STATE.pin || STATE.syncing) return;
  STATE.syncing = true;
  setSyncIndicator(true);

  try {
    const sep = STATE.apiUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${STATE.apiUrl}${sep}token=${encodeURIComponent(STATE.pin)}&t=${Date.now()}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Sync failed');

    STATE.data = json;
    localStorage.setItem(STORAGE.CACHE, JSON.stringify(json));
    initDefaultMonths();
    updateBadges();
    render();
    if (showToastMsg) showToast('Sheets synced successfully');
  } catch (err) {
    console.error(err);
    if (showToastMsg) showToast('Sync error: ' + err.message);
  } finally {
    STATE.syncing = false;
    setSyncIndicator(false);
  }
}

async function postAction(payload) {
  if (!STATE.apiUrl || !STATE.pin) return { ok: false, error: 'Not configured' };
  const body = Object.assign({ token: STATE.pin }, payload);
  const res = await fetch(STATE.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  return res.json();
}

function setSyncIndicator(loading) {
  const pill = document.getElementById('btn-sync-pill');
  const txt = document.getElementById('sync-status-text');
  const drawerTime = document.getElementById('drawer-sync-time');
  if (loading) {
    pill.classList.add('syncing');
    txt.textContent = 'Syncing...';
  } else {
    pill.classList.remove('syncing');
    txt.textContent = 'Auto-Sync ON';
    if (STATE.data && STATE.data.syncedAt) {
      const d = new Date(STATE.data.syncedAt);
      drawerTime.textContent = 'Auto-Sync ON • ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }
  }
}

function initDefaultMonths() {
  if (!STATE.data || !STATE.data.monthly || !STATE.data.monthly.length) return;
  const latest = STATE.data.monthly[STATE.data.monthly.length - 1].month;
  if (!STATE.personalMonth) STATE.personalMonth = latest;
  if (!STATE.homeExpMonth) STATE.homeExpMonth = latest;
}

function updateBadges() {
  const badge = document.getElementById('badge-uncat');
  const count = (STATE.data && STATE.data.uncategorizedCount) || 0;
  if (count > 0) {
    badge.textContent = count;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

// ==========================================
// EVENTS
// ==========================================
function bindGlobalEvents() {
  // Auth form
  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('auth-error');
    const btn = document.getElementById('auth-submit-btn');
    errEl.classList.add('hidden');

    const urlHidden = document.getElementById('url-field-wrap').classList.contains('hidden');
    const urlVal = urlHidden ? STATE.apiUrl : document.getElementById('input-api-url').value.trim();
    const pinVal = document.getElementById('input-pin').value.trim();

    if (urlHidden && STATE.pin) {
      if (pinVal !== STATE.pin) {
        errEl.textContent = 'Galat PIN. Dobara try karein.';
        errEl.classList.remove('hidden');
        return;
      }
      launchMainApp();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Verifying...';
    try {
      const sep = urlVal.includes('?') ? '&' : '?';
      const res = await fetch(`${urlVal}${sep}token=${encodeURIComponent(pinVal)}&t=${Date.now()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Invalid PIN or URL');

      STATE.apiUrl = urlVal;
      STATE.pin = pinVal;
      STATE.data = json;
      localStorage.setItem(STORAGE.URL, urlVal);
      localStorage.setItem(STORAGE.PIN, pinVal);
      localStorage.setItem(STORAGE.CACHE, JSON.stringify(json));
      launchMainApp();
    } catch (err) {
      errEl.textContent = 'Connect nahi hua: ' + err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Connect & Sync';
    }
  });

  document.getElementById('auth-reset-url').addEventListener('click', () => {
    showAuthScreen(false);
  });

  // Topbar menu & sync
  document.getElementById('btn-menu').addEventListener('click', openDrawer);
  document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);
  document.getElementById('btn-sync-pill').addEventListener('click', () => syncFromSheets(true));

  // Bottom nav tabs
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.activeView = btn.dataset.tab;
      render();
    });
  });

  // Side drawer pages
  document.querySelectorAll('.drawer-item[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.activeView = btn.dataset.page;
      closeDrawer();
      render();
    });
  });

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    closeDrawer();
    exportFullCSV();
  });

  document.getElementById('btn-toggle-theme').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    localStorage.setItem(STORAGE.THEME, document.body.classList.contains('dark') ? 'dark' : 'light');
    updateThemeLabel();
  });

  document.getElementById('btn-lock-now').addEventListener('click', () => {
    closeDrawer();
    showAuthScreen(true);
  });

  // Modal close
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  // Auto-sync when returning to app
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && STATE.apiUrl && STATE.pin) {
      syncFromSheets(false);
    }
  });
}

function openDrawer() {
  document.getElementById('side-drawer').classList.add('open');
  document.getElementById('drawer-backdrop').classList.remove('hidden');
}
function closeDrawer() {
  document.getElementById('side-drawer').classList.remove('open');
  document.getElementById('drawer-backdrop').classList.add('hidden');
}
function updateThemeLabel() {
  const isDark = document.body.classList.contains('dark');
  document.getElementById('theme-label').textContent = isDark ? 'Light Mode' : 'Dark Mode';
}

// ==========================================
// HELPERS & CATEGORY CLASSIFICATION
// ==========================================
function inr(num, decimals = 2) {
  const n = Number(num) || 0;
  const abs = Math.abs(n);
  const str = abs.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  return (n < 0 ? '-₹' : '₹') + str;
}

function monthLabel(ym) {
  if (!ym || !ym.includes('-')) return ym || '';
  const [y, m] = ym.split('-');
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${names[Number(m) - 1] || m} ${y}`;
}

function esc(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

function catMatch(cat, keywords) {
  const c = String(cat || '').toLowerCase();
  return keywords.some((k) => c.includes(k));
}

function getTxns() { return (STATE.data && STATE.data.transactions) || []; }
function getMonthsList() { return ((STATE.data && STATE.data.monthly) || []).map((m) => m.month).reverse(); }

function getBusinessMetrics(biz) {
  const key = String(biz.sheetCategory || biz.name || '').toLowerCase();
  const txns = getTxns().filter((t) => {
    const c = (t.category || '').toLowerCase();
    if (!c) return false;
    if (c === key || c.includes(key)) return true;
    if (key.includes('prime') && c.includes('prime')) return true;
    if (key.includes('marketing') && (c.includes('marketing') || c.includes('nextgen'))) return true;
    return false;
  });
  const revenue = txns.reduce((s, t) => s + t.credit, 0);
  const expense = txns.reduce((s, t) => s + t.debit, 0);
  const profit = revenue - expense;
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
  return { txns, revenue, expense, profit, margin };
}

function getUdharSummary() {
  const list = (STATE.data && STATE.data.manualUdhar) || [];
  const partyMap = {};
  list.forEach((u) => {
    const p = (u.party || 'Unknown').trim();
    if (!partyMap[p]) partyMap[p] = { party: p, net: 0, entries: [] };
    partyMap[p].net += (u.type === 'GAVE' ? u.amount : -u.amount);
    partyMap[p].entries.push(u);
  });
  const parties = Object.values(partyMap).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  let totalGet = 0, totalGive = 0;
  parties.forEach((p) => {
    if (p.net > 0) totalGet += p.net;
    else if (p.net < 0) totalGive += Math.abs(p.net);
  });
  return { parties, totalGet, totalGive };
}

// ==========================================
// MAIN RENDER ROUTER
// ==========================================
function render() {
  if (!STATE.data) return;
  updateBadges();

  // Highlight active bottom tab & drawer item
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.tab === STATE.activeView);
  });
  document.querySelectorAll('.drawer-item[data-page]').forEach((el) => {
    el.classList.toggle('active', el.dataset.page === STATE.activeView);
  });

  const titles = {
    home: 'Money Flow',
    business: 'Business',
    personal: 'Personal Expenses',
    homeexp: 'Home Expenses',
    receivable: 'Receivable (Khata)',
    banks: 'Bank Accounts',
    family: 'Family Funds',
    transfers: 'Transfers & Settlements',
    other: 'Other Income & Charges',
    audit: 'Master Audit & CA Report',
    uncategorized: 'Uncategorized Alerts',
    settings: 'Settings & PIN Lock'
  };
  document.getElementById('topbar-title').textContent = titles[STATE.activeView] || 'Money Flow';

  const container = document.getElementById('main-content');
  switch (STATE.activeView) {
    case 'home': renderHome(container); break;
    case 'business': renderBusiness(container); break;
    case 'personal': renderExpenseView(container, 'personal'); break;
    case 'homeexp': renderExpenseView(container, 'homeexp'); break;
    case 'receivable': renderReceivable(container); break;
    case 'banks': renderBanksPage(container); break;
    case 'family': renderFamilyPage(container); break;
    case 'transfers': renderTransfersPage(container); break;
    case 'other': renderOtherPage(container); break;
    case 'audit': renderAuditPage(container); break;
    case 'uncategorized': renderUncategorizedPage(container); break;
    case 'settings': renderSettingsPage(container); break;
    default: renderHome(container);
  }
}

// ==========================================
// 1. HOME SCREEN (CENTER TAB)
// ==========================================
function renderHome(el) {
  const { bob, boi, combined } = STATE.data.banks;
  const investments = STATE.data.investments || [];
  const totalInv = investments.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const monthly = (STATE.data.monthly || []).slice(-7);
  const maxVal = Math.max(1, ...monthly.map((m) => Math.max(m.credit, m.debit)));

  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Available Bank Balance (BOB + BOI)</div>
      <div class="hero-amount">${inr(combined.closingBalance)}</div>
      <div class="hero-sub">
        <span>In: ${inr(combined.totalIn, 0)} &bull; Out: ${inr(combined.totalOut, 0)}</span>
        <span>${combined.entryCount} entries</span>
      </div>
    </div>

    <div class="grid-2">
      <div class="mini-bank-card" onclick="goPage('banks')">
        <span class="bank-tag tag-bob">Bank Of Baroda</span>
        <div class="mini-bank-val">${inr(bob.closingBalance)}</div>
        <div class="mini-bank-sub">${bob.entryCount} txns &bull; Open ${inr(bob.openingBalance, 0)}</div>
      </div>
      <div class="mini-bank-card" onclick="goPage('banks')">
        <span class="bank-tag tag-boi">Bank Of India</span>
        <div class="mini-bank-val">${inr(boi.closingBalance)}</div>
        <div class="mini-bank-sub">${boi.entryCount} txns &bull; Open ${inr(boi.openingBalance, 0)}</div>
      </div>
    </div>

    <div class="card">
      <div class="section-head">
        <div>
          <div class="section-title">Investments</div>
          <div class="muted">${investments.length ? `${investments.length} active holdings` : 'No active investments yet'}</div>
        </div>
        <button class="btn-sm btn-indigo-soft" onclick="openAddInvestmentModal()">+ Add</button>
      </div>
      <div style="font-size:22px;font-weight:800;margin-bottom:${investments.length ? '10px' : '0'}">${inr(totalInv, 0)}</div>
      ${investments.map((inv) => `
        <div class="list-row">
          <div class="row-main">
            <div class="row-title">${esc(inv.name)}</div>
            <div class="row-sub">${esc(inv.type)} &bull; ${esc(inv.date)}</div>
          </div>
          <div class="row-amt">
            <div>${inr(inv.amount, 0)}</div>
            <button class="btn-text-sm" style="font-size:11px" onclick="deleteInvestment('${inv.id}')">Remove</button>
          </div>
        </div>
      `).join('')}
    </div>

    <div class="card">
      <div class="section-head">
        <div class="section-title">Monthly Cashflow</div>
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:var(--indigo)"></i>In</span>
          <span><i class="legend-dot" style="background:var(--green)"></i>Out</span>
        </div>
      </div>
      <div class="bar-chart">
        ${monthly.map((m) => `
          <div class="bar-col" title="${monthLabel(m.month)}: In ${inr(m.credit,0)} / Out ${inr(m.debit,0)}">
            <div class="bar-pair">
              <div class="bar bar-in" style="height:${Math.max(4, (m.credit / maxVal) * 100)}%"></div>
              <div class="bar bar-out" style="height:${Math.max(4, (m.debit / maxVal) * 100)}%"></div>
            </div>
            <div class="bar-lbl">${monthLabel(m.month).split(' ')[0]}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// ==========================================
// 2. BUSINESS TAB
// ==========================================
function renderBusiness(el) {
  const businesses = STATE.data.businesses || [];
  const computed = businesses.map((b) => ({ biz: b, m: getBusinessMetrics(b) }));
  const totRev = computed.reduce((s, x) => s + x.m.revenue, 0);
  const totExp = computed.reduce((s, x) => s + x.m.expense, 0);
  const totProf = totRev - totExp;

  el.innerHTML = `
    <div class="section-head">
      <div class="muted">Combined Business P&amp;L</div>
      <button class="btn-sm btn-primary" onclick="openAddBusinessModal()">+ Add Business</button>
    </div>

    <div class="card">
      <div class="grid-3">
        <div>
          <div class="muted">Revenue</div>
          <div style="font-size:16px;font-weight:800;margin-top:2px">${inr(totRev, 0)}</div>
        </div>
        <div>
          <div class="muted">Expense</div>
          <div style="font-size:16px;font-weight:800;margin-top:2px" class="text-red">${inr(totExp, 0)}</div>
        </div>
        <div>
          <div class="muted">Net Profit</div>
          <div style="font-size:16px;font-weight:800;margin-top:2px" class="text-green">${inr(totProf, 0)}</div>
        </div>
      </div>
    </div>

    ${computed.map(({ biz, m }) => `
      <div class="card" style="cursor:pointer" onclick="openBusinessDetail('${biz.id}')">
        <div class="section-head">
          <div>
            <div class="section-title">${esc(biz.name)}</div>
            <div class="muted">Category: ${esc(biz.sheetCategory)} &bull; ${m.txns.length} txns</div>
          </div>
          <span class="btn-sm" style="background:var(--green-soft);color:var(--green)">${m.margin.toFixed(1)}% Margin</span>
        </div>
        <div class="grid-3" style="margin-top:8px">
          <div><div class="muted">Revenue</div><div style="font-weight:800">${inr(m.revenue, 0)}</div></div>
          <div><div class="muted">Expense</div><div style="font-weight:800" class="text-red">${inr(m.expense, 0)}</div></div>
          <div><div class="muted">Profit</div><div style="font-weight:800" class="text-green">${inr(m.profit, 0)}</div></div>
        </div>
      </div>
    `).join('')}
  `;
}

function openBusinessDetail(bizId) {
  const biz = (STATE.data.businesses || []).find((b) => b.id === bizId);
  if (!biz) return;
  const m = getBusinessMetrics(biz);
  const html = `
    <div class="grid-3" style="margin-bottom:14px">
      <div><div class="muted">Revenue</div><div style="font-weight:800">${inr(m.revenue)}</div></div>
      <div><div class="muted">Expense</div><div style="font-weight:800" class="text-red">${inr(m.expense)}</div></div>
      <div><div class="muted">Net Profit</div><div style="font-weight:800" class="text-green">${inr(m.profit)}</div></div>
    </div>
    ${biz.id !== 'biz_1' && biz.id !== 'biz_2' ? `<button class="btn-text-sm" style="margin-bottom:10px" onclick="deleteBusiness('${biz.id}')">Delete this Business</button>` : ''}
    <div style="max-height:50vh;overflow-y:auto">
      ${m.txns.length ? m.txns.map(renderTxnRow).join('') : '<p class="muted">Is category mein abhi koi entry nahi hai.</p>'}
    </div>
  `;
  openModal(biz.name, html);
}

// ==========================================
// 3 & 4. PERSONAL & HOME EXPENSE TABS
// ==========================================
function renderExpenseView(el, type) {
  const isPersonal = type === 'personal';
  const mode = isPersonal ? STATE.personalMode : STATE.homeExpMode;
  const selectedMonth = isPersonal ? STATE.personalMonth : STATE.homeExpMonth;
  const search = (isPersonal ? STATE.personalSearch : STATE.homeExpSearch).toLowerCase();
  const months = getMonthsList();

  // Only Debit expenses (Home Exp excludes income as requested)
  let txns = getTxns().filter((t) => {
    if (t.debit <= 0) return false;
    return isPersonal
      ? catMatch(t.category, ['personal'])
      : catMatch(t.category, ['home expense', 'home exp', 'ghar', 'household']);
  });

  if (mode === 'monthly' && selectedMonth) {
    txns = txns.filter((t) => t.month === selectedMonth);
  }
  if (search) {
    txns = txns.filter((t) =>
      (t.purpose || '').toLowerCase().includes(search) ||
      (t.description || '').toLowerCase().includes(search)
    );
  }

  const totalSpend = txns.reduce((s, t) => s + t.debit, 0);

  // Group top purposes for visual bars
  const groupMap = {};
  txns.forEach((t) => {
    const label = (t.purpose || 'Other').split('-')[0].split('(')[0].trim().slice(0, 26) || 'Other';
    groupMap[label] = (groupMap[label] || 0) + t.debit;
  });
  const topGroups = Object.entries(groupMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

  el.innerHTML = `
    <div class="filter-row">
      <div class="segmented">
        <button class="seg-btn ${mode === 'monthly' ? 'active' : ''}" onclick="setExpMode('${type}','monthly')">Monthly</button>
        <button class="seg-btn ${mode === 'lifetime' ? 'active' : ''}" onclick="setExpMode('${type}','lifetime')">Lifetime</button>
      </div>
      ${mode === 'monthly' ? `
        <select class="select-pill" onchange="setExpMonth('${type}', this.value)">
          ${months.map((m) => `<option value="${m}" ${m === selectedMonth ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}
        </select>
      ` : ''}
    </div>

    <div class="card">
      <div class="muted">${isPersonal ? 'Personal Spend' : 'Home Expense'} (${mode === 'monthly' ? monthLabel(selectedMonth) : 'Lifetime'})</div>
      <div style="font-size:26px;font-weight:800;margin:4px 0 12px" class="text-red">${inr(totalSpend)}</div>
      ${topGroups.map(([lbl, val]) => `
        <div class="prog-item">
          <div class="prog-head"><span>${esc(lbl)}</span><span>${inr(val, 0)}</span></div>
          <div class="prog-track"><div class="prog-fill" style="width:${totalSpend > 0 ? Math.max(4, (val / totalSpend) * 100) : 0}%"></div></div>
        </div>
      `).join('')}
    </div>

    <input id="exp-search-input" class="search-input" type="search" placeholder="Search purpose ya description..." value="${esc(isPersonal ? STATE.personalSearch : STATE.homeExpSearch)}" oninput="setExpSearch('${type}', this.value)" />

    <div class="card">
      <div class="section-head">
        <div class="section-title">Entries (${txns.length})</div>
      </div>
      ${txns.length ? txns.map(renderTxnRow).join('') : '<p class="muted">Is filter mein koi expense entry nahi mili.</p>'}
    </div>
  `;
}

// ==========================================
// 5. RECEIVABLE TAB (KHATABOOK STYLE)
// ==========================================
function renderReceivable(el) {
  const { parties, totalGet, totalGive } = getUdharSummary();
  const q = STATE.udharSearch.toLowerCase();
  const filtered = parties.filter((p) => p.party.toLowerCase().includes(q));

  el.innerHTML = `
    <div class="khata-banner">
      <div class="khata-box khata-get">
        <div class="khata-lbl">You Will Get</div>
        <div class="khata-val text-green">${inr(totalGet, 0)}</div>
      </div>
      <div class="khata-box khata-give">
        <div class="khata-lbl">You Will Give</div>
        <div class="khata-val text-red">${inr(totalGive, 0)}</div>
      </div>
    </div>

    <input id="udhar-search-input" class="search-input" type="search" placeholder="Search party name..." value="${esc(STATE.udharSearch)}" oninput="setUdharSearch(this.value)" />

    <div class="card">
      <div class="section-head">
        <div class="section-title">Parties (${filtered.length})</div>
        <span class="muted">Tap party for ledger</span>
      </div>
      ${filtered.length ? filtered.map((p) => {
        const statusCls = p.net > 0 ? 'text-green' : p.net < 0 ? 'text-red' : 'muted';
        const statusTxt = p.net > 0 ? 'You will get' : p.net < 0 ? 'You will give' : 'Settled';
        return `
          <div class="list-row" style="cursor:pointer" onclick="openPartyDetail('${esc(p.party).replace(/'/g, "\\'")}')">
            <div class="party-avatar">${esc(p.party.charAt(0).toUpperCase())}</div>
            <div class="row-main">
              <div class="row-title">${esc(p.party)}</div>
              <div class="row-sub">${p.entries.length} entries &bull; ${statusTxt}</div>
            </div>
            <div class="row-amt ${statusCls}">${inr(Math.abs(p.net), 0)}</div>
          </div>
        `;
      }).join('') : '<p class="muted">Koi party nahi mili.</p>'}
    </div>

    <div class="khata-actions">
      <button class="btn-red" onclick="openUdharModal('GAVE')">You Gave ₹</button>
      <button class="btn-green" onclick="openUdharModal('GOT')">You Got ₹</button>
    </div>
  `;
}

function openPartyDetail(partyName) {
  const { parties } = getUdharSummary();
  const p = parties.find((x) => x.party === partyName);
  if (!p) return;
  const waMsg = encodeURIComponent(`Namaste ${p.party} ji, Money Flow hisab ke anusaar ₹${Math.abs(p.net)} ka balance pending hai. Please check.`);
  const html = `
    <div class="card" style="margin-bottom:12px">
      <div class="muted">${p.net >= 0 ? 'You Will Get' : 'You Will Give'}</div>
      <div style="font-size:24px;font-weight:800" class="${p.net >= 0 ? 'text-green' : 'text-red'}">${inr(Math.abs(p.net))}</div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <button class="btn-sm btn-red" onclick="closeModal();openUdharModal('GAVE','${esc(p.party).replace(/'/g,"\\'")}')">+ Gave ₹</button>
        <button class="btn-sm btn-green" onclick="closeModal();openUdharModal('GOT','${esc(p.party).replace(/'/g,"\\'")}')">+ Got ₹</button>
        ${p.net > 0 ? `<a href="https://wa.me/?text=${waMsg}" target="_blank" class="btn-sm btn-indigo-soft" style="text-decoration:none">WhatsApp Reminder</a>` : ''}
      </div>
    </div>
    <div style="max-height:46vh;overflow-y:auto">
      ${p.entries.slice().reverse().map((e) => `
        <div class="list-row">
          <div class="row-main">
            <div class="row-title">${e.type === 'GAVE' ? 'You Gave' : 'You Got'} &bull; ${esc(e.date)}</div>
            <div class="row-sub">${esc(e.notes || 'Manual entry')}</div>
          </div>
          <div class="row-amt">
            <div class="${e.type === 'GAVE' ? 'text-red' : 'text-green'}">${inr(e.amount, 0)}</div>
            <button class="btn-text-sm" style="font-size:11px" onclick="deleteUdharEntry('${e.id}')">Delete</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
  openModal(p.party, html);
}

// ==========================================
// SIDE DRAWER PAGES
// ==========================================
function renderBanksPage(el) {
  const { bob, boi, combined } = STATE.data.banks;
  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Combined Auto-Calculated Summary (Read-Only)</div>
      <div class="hero-amount">${inr(combined.closingBalance)}</div>
      <div class="grid-2" style="margin:12px 0 0">
        <div><div class="hero-label">Total In (Auto)</div><div style="font-size:16px;font-weight:800;color:#34D399">${inr(combined.totalIn)}</div></div>
        <div><div class="hero-label">Total Out (Auto)</div><div style="font-size:16px;font-weight:800;color:#F87171">${inr(combined.totalOut)}</div></div>
      </div>
      <div class="muted" style="color:#94A3B8;margin-top:8px">Opening: ${inr(combined.openingBalance)} &bull; ${combined.entryCount} sheet entries</div>
    </div>

    ${[bob, boi].map((b) => `
      <div class="card">
        <div class="section-head">
          <div>
            <div class="section-title">${b.name === 'BOB' ? 'Bank Of Baroda (BOB)' : 'Bank Of India (BOI)'}</div>
            <div class="muted">${b.entryCount} transactions synced</div>
          </div>
          <button class="btn-sm btn-indigo-soft" onclick="openEditOpeningModal('${b.name}', ${b.openingBalance})">✎ Edit Opening</button>
        </div>
        <div class="list-row"><span class="muted">Opening Balance (Editable)</span><strong>${inr(b.openingBalance)}</strong></div>
        <div class="list-row"><span class="muted">Total Cash In (Auto 🔒)</span><strong class="text-green">${inr(b.totalIn)}</strong></div>
        <div class="list-row"><span class="muted">Total Cash Out (Auto 🔒)</span><strong class="text-red">${inr(b.totalOut)}</strong></div>
        <div class="list-row"><strong>Closing Balance</strong><strong style="font-size:16px">${inr(b.closingBalance)}</strong></div>
      </div>
    `).join('')}
  `;
}

function renderFamilyPage(el) {
  const txns = getTxns().filter((t) => catMatch(t.category, ['family']));
  renderCategorySheetPage(el, 'Family Funds', txns);
}

function renderTransfersPage(el) {
  const txns = getTxns().filter((t) => catMatch(t.category, ['transfer', 'merchant', 'wallet', 'cash', 'refund', 'reversal']));
  renderCategorySheetPage(el, 'Transfers & Settlements', txns);
}

function renderOtherPage(el) {
  const txns = getTxns().filter((t) => catMatch(t.category, ['other income', 'bank charge', 'interest', 'cashback', 'asset']));
  renderCategorySheetPage(el, 'Other Income & Bank Charges', txns);
}

function renderCategorySheetPage(el, title, txns) {
  const totIn = txns.reduce((s, t) => s + t.credit, 0);
  const totOut = txns.reduce((s, t) => s + t.debit, 0);
  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">${esc(title)}</div>
      <div class="hero-amount">${inr(totIn - totOut)}</div>
      <div class="hero-sub"><span>In: ${inr(totIn)}</span><span>Out: ${inr(totOut)}</span><span>${txns.length} txns</span></div>
    </div>
    <div class="card">
      <div class="section-title" style="margin-bottom:8px">Transactions</div>
      ${txns.length ? txns.map(renderTxnRow).join('') : '<p class="muted">Koi entry nahi mili.</p>'}
    </div>
  `;
}

function renderAuditPage(el) {
  const { combined } = STATE.data.banks;
  const businesses = STATE.data.businesses || [];
  let bizRev = 0, bizExp = 0;
  businesses.forEach((b) => {
    const m = getBusinessMetrics(b);
    bizRev += m.revenue;
    bizExp += m.expense;
  });
  const bizProfit = bizRev - bizExp;
  const otherInc = getTxns().filter((t) => catMatch(t.category, ['other income'])).reduce((s, t) => s + t.credit, 0);
  const drawings = getTxns().filter((t) => catMatch(t.category, ['personal', 'home expense', 'home exp'])).reduce((s, t) => s + t.debit, 0);
  const { totalGet, totalGive } = getUdharSummary();
  const totalInv = (STATE.data.investments || []).reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const netOwnFunds = combined.closingBalance + totalInv + totalGet - totalGive;

  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Core Own Funds (Banks + Investments + Net Udhar)</div>
      <div class="hero-amount">${inr(netOwnFunds)}</div>
      <div class="hero-sub"><span>Banks: ${inr(combined.closingBalance)}</span><span>Udhar: ${inr(totalGet - totalGive, 0)}</span></div>
    </div>

    <div class="card">
      <div class="section-title" style="margin-bottom:8px">CA Profit &amp; Loss Summary</div>
      <div class="list-row"><span class="muted">Total Business Revenue</span><strong>${inr(bizRev)}</strong></div>
      <div class="list-row"><span class="muted">Less: Direct Business Expenses</span><strong class="text-red">-${inr(bizExp)}</strong></div>
      <div class="list-row"><strong>Net Business Profit</strong><strong class="text-green">${inr(bizProfit)}</strong></div>
      <div class="list-row"><span class="muted">Add: Other Income</span><strong class="text-green">+${inr(otherInc)}</strong></div>
      <div class="list-row"><span class="muted">Less: Personal &amp; Home Drawings</span><strong class="text-red">-${inr(drawings)}</strong></div>
      <div class="list-row"><strong>Net Surplus</strong><strong class="text-indigo">${inr(bizProfit + otherInc - drawings)}</strong></div>
    </div>

    <div class="card">
      <div class="section-title" style="margin-bottom:8px">Sheet Category Breakdown</div>
      ${(STATE.data.categories || []).map((c) => `
        <div class="list-row">
          <div class="row-main">
            <div class="row-title">${esc(c.category)}</div>
            <div class="row-sub">${c.count} txns &bull; In ${inr(c.credit, 0)} / Out ${inr(c.debit, 0)}</div>
          </div>
          <div class="row-amt ${c.net >= 0 ? 'text-green' : 'text-red'}">${inr(c.net, 0)}</div>
        </div>
      `).join('')}
    </div>

    <div class="grid-2 no-print">
      <button class="btn-primary" onclick="window.print()">Export CA PDF</button>
      <button class="btn-outline" onclick="exportFullCSV()">Export CSV</button>
    </div>
  `;
}

function renderUncategorizedPage(el) {
  const txns = getTxns().filter((t) => !t.category);
  el.innerHTML = `
    <div class="card">
      <div class="section-title">Uncategorized Entries (${txns.length})</div>
      <p class="muted" style="margin:4px 0 12px">In entries mein Google Sheet ke Category column mein value missing hai. Sheet mein update karte hi ye alert hat jayega.</p>
      ${txns.length ? txns.map(renderTxnRow).join('') : '<p class="text-green" style="font-weight:700">Sabhi entries properly categorized hain ✓</p>'}
    </div>
  `;
}

function renderSettingsPage(el) {
  const lockOn = localStorage.getItem(STORAGE.LOCK) === 'true';
  el.innerHTML = `
    <div class="card">
      <div class="section-title" style="margin-bottom:12px">App Security &amp; Sync</div>
      <div class="list-row">
        <div>
          <div class="row-title">App PIN Lock on Open</div>
          <div class="row-sub">Har baar app kholne par PIN maangega</div>
        </div>
        <button class="btn-sm ${lockOn ? 'btn-green' : 'btn-outline'}" onclick="toggleAppLock()">${lockOn ? 'ON' : 'OFF'}</button>
      </div>
      <div class="list-row">
        <div>
          <div class="row-title">Force Sync Now</div>
          <div class="row-sub">Google Sheets se latest data pull karein</div>
        </div>
        <button class="btn-sm btn-indigo-soft" onclick="syncFromSheets(true)">Sync</button>
      </div>
      <div class="list-row">
        <div>
          <div class="row-title">Change Web App URL / PIN</div>
          <div class="row-sub">Naya deployment URL ya PIN update karein</div>
        </div>
        <button class="btn-sm btn-outline" onclick="showAuthScreen(false)">Update</button>
      </div>
    </div>
  `;
}

function renderTxnRow(t) {
  const isCredit = t.credit > 0;
  const amt = isCredit ? t.credit : t.debit;
  return `
    <div class="list-row">
      <div class="row-main">
        <div class="row-title">${esc(t.purpose || t.description || 'Transaction')}</div>
        <div class="row-sub">${esc(t.date)} &bull; ${esc(t.bank)} ${t.category ? '&bull; ' + esc(t.category) : ''}</div>
      </div>
      <div class="row-amt ${isCredit ? 'text-green' : 'text-red'}">${isCredit ? '+' : '-'}${inr(amt)}</div>
    </div>
  `;
}

// ==========================================
// MODALS & WRITE ACTIONS
// ==========================================
function openModal(title, bodyHtml) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-overlay').classList.remove('hidden');
}
function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

function openEditOpeningModal(bank, currentVal) {
  openModal(`Edit ${bank} Opening Balance`, `
    <form onsubmit="submitEditOpening(event, '${bank}')">
      <div class="form-group">
        <label>${bank} Opening Balance (₹)</label>
        <input type="number" step="0.01" id="m-open-amt" value="${currentVal}" required />
      </div>
      <button type="submit" class="btn-primary full-width">Save Opening Balance</button>
    </form>
  `);
}

async function submitEditOpening(e, bank) {
  e.preventDefault();
  const amount = parseFloat(document.getElementById('m-open-amt').value) || 0;
  closeModal();
  showToast('Updating opening balance...');
  const res = await postAction({ action: 'update_opening', bank, amount });
  if (res.ok) { await syncFromSheets(false); showToast(`${bank} opening balance updated`); }
  else showToast('Error: ' + res.error);
}

function openAddBusinessModal() {
  openModal('Add New Business', `
    <form onsubmit="submitAddBusiness(event)">
      <div class="form-group"><label>Business Name</label><input id="m-biz-name" placeholder="e.g. WeddingsInvites" required /></div>
      <div class="form-group"><label>Exact Category Name in Google Sheet</label><input id="m-biz-cat" placeholder="e.g. Wedding Invites" required /></div>
      <button type="submit" class="btn-primary full-width">Add Business</button>
    </form>
  `);
}

async function submitAddBusiness(e) {
  e.preventDefault();
  const name = document.getElementById('m-biz-name').value.trim();
  const sheetCategory = document.getElementById('m-biz-cat').value.trim();
  closeModal();
  showToast('Saving business...');
  const res = await postAction({ action: 'add_business', name, sheetCategory });
  if (res.ok) { await syncFromSheets(false); showToast('Business added'); }
  else showToast('Error: ' + res.error);
}

async function deleteBusiness(id) {
  if (!confirm('Is business ko list se hatayein?')) return;
  closeModal();
  const res = await postAction({ action: 'delete_business', id });
  if (res.ok) { await syncFromSheets(false); showToast('Business removed'); }
}

function openAddInvestmentModal() {
  openModal('Add Investment', `
    <form onsubmit="submitAddInvestment(event)">
      <div class="form-group"><label>Name</label><input id="m-inv-name" placeholder="e.g. Nifty 50 SIP / Gold" required /></div>
      <div class="form-group"><label>Type</label>
        <select id="m-inv-type"><option>Mutual Fund / SIP</option><option>Stocks</option><option>Gold</option><option>FD / RD</option><option>Other</option></select>
      </div>
      <div class="form-group"><label>Amount (₹)</label><input type="number" step="0.01" id="m-inv-amt" required /></div>
      <div class="form-group"><label>Date</label><input type="date" id="m-inv-date" value="${new Date().toISOString().slice(0,10)}" required /></div>
      <button type="submit" class="btn-primary full-width">Save Investment</button>
    </form>
  `);
}

async function submitAddInvestment(e) {
  e.preventDefault();
  const payload = {
    action: 'add_investment',
    name: document.getElementById('m-inv-name').value.trim(),
    type: document.getElementById('m-inv-type').value,
    amount: parseFloat(document.getElementById('m-inv-amt').value) || 0,
    date: document.getElementById('m-inv-date').value
  };
  closeModal();
  showToast('Saving investment...');
  const res = await postAction(payload);
  if (res.ok) { await syncFromSheets(false); showToast('Investment added'); }
  else showToast('Error: ' + res.error);
}

async function deleteInvestment(id) {
  if (!confirm('Is investment ko delete karein?')) return;
  const res = await postAction({ action: 'delete_investment', id });
  if (res.ok) { await syncFromSheets(false); showToast('Investment removed'); }
}

function openUdharModal(type, prefillParty = '') {
  const isGave = type === 'GAVE';
  openModal(isGave ? 'You Gave ₹ (Udhar Diya)' : 'You Got ₹ (Wapas Mila)', `
    <form onsubmit="submitAddUdhar(event, '${type}')">
      <div class="form-group"><label>Party Name</label><input id="m-u-party" value="${esc(prefillParty)}" placeholder="e.g. Babulal Prajapat" required /></div>
      <div class="form-group"><label>Amount (₹)</label><input type="number" step="0.01" id="m-u-amt" required /></div>
      <div class="form-group"><label>Date</label><input type="date" id="m-u-date" value="${new Date().toISOString().slice(0,10)}" required /></div>
      <div class="form-group"><label>Notes</label><input id="m-u-notes" placeholder="Cash / UPI note" /></div>
      <button type="submit" class="${isGave ? 'btn-red' : 'btn-green'} full-width">Save Entry</button>
    </form>
  `);
}

async function submitAddUdhar(e, type) {
  e.preventDefault();
  const payload = {
    action: 'add_udhar',
    type,
    party: document.getElementById('m-u-party').value.trim(),
    amount: parseFloat(document.getElementById('m-u-amt').value) || 0,
    date: document.getElementById('m-u-date').value,
    notes: document.getElementById('m-u-notes').value.trim()
  };
  closeModal();
  showToast('Saving Khata entry...');
  const res = await postAction(payload);
  if (res.ok) { await syncFromSheets(false); showToast('Khata entry saved'); }
  else showToast('Error: ' + res.error);
}

async function deleteUdharEntry(id) {
  if (!confirm('Is Khata entry ko delete karein?')) return;
  closeModal();
  const res = await postAction({ action: 'delete_udhar', id });
  if (res.ok) { await syncFromSheets(false); showToast('Entry deleted'); }
}

// ==========================================
// UTILITY ACTIONS
// ==========================================
function goPage(p) { STATE.activeView = p; render(); }
function setExpMode(t, m) { if (t === 'personal') STATE.personalMode = m; else STATE.homeExpMode = m; render(); }
function setExpMonth(t, v) { if (t === 'personal') STATE.personalMonth = v; else STATE.homeExpMonth = v; render(); }
function setExpSearch(t, v) {
  if (t === 'personal') STATE.personalSearch = v; else STATE.homeExpSearch = v;
  render();
  const inp = document.getElementById('exp-search-input');
  if (inp) { inp.focus(); inp.setSelectionRange(v.length, v.length); }
}
function setUdharSearch(v) {
  STATE.udharSearch = v;
  render();
  const inp = document.getElementById('udhar-search-input');
  if (inp) { inp.focus(); inp.setSelectionRange(v.length, v.length); }
}
function toggleAppLock() {
  const next = localStorage.getItem(STORAGE.LOCK) !== 'true';
  localStorage.setItem(STORAGE.LOCK, String(next));
  showToast(next ? 'PIN Lock ON' : 'PIN Lock OFF');
  render();
}

function exportFullCSV() {
  const txns = getTxns();
  if (!txns.length) return showToast('No data to export');
  const headers = ['Date', 'Bank', 'Debit', 'Credit', 'Purpose', 'Category', 'Description'];
  const rows = txns.map((t) => [t.date, t.bank, t.debit, t.credit, t.purpose, t.category, t.description]
    .map((v) => '"' + String(v || '').replace(/"/g, '""') + '"').join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `MoneyFlow_Backup_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  showToast('CSV downloaded');
}

let toastTimer;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}
