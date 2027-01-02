/**
 * MONEY FLOW v2.0 — PWA Frontend
 * 5 Tabs: Business (Drill-down + Monthly), Personal (Pure vs Non-Personal),
 * Home (Available Balance + Circle Graph), Home Exp (Bank + Cash), Cashbook (Live Register)
 */

const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbz16jEd1ogNhdTEMi93H-TY0JhgKZUsovjg605DVDkyGhNlazHzjAhgMOQ7qtf0Z3il/exec';

const STORAGE = {
  URL: 'mf_api_url_v2',
  PIN: 'mf_api_pin',
  CACHE: 'mf_cached_data_v2',
  THEME: 'mf_theme',
  LOCK: 'mf_lock_enabled'
};

const STATE = {
  apiUrl: localStorage.getItem(STORAGE.URL) || DEFAULT_API_URL,
  pin: localStorage.getItem(STORAGE.PIN) || '',
  data: null,
  activeView: 'home',
  bizFilter: 'ALL',         // ALL | 2027 | 2026 | YYYY-MM
  personalTab: 'pure',      // pure | nonpersonal
  personalFilter: 'ALL',    // ALL | 2027 | 2026 | YYYY-MM
  personalSearch: '',
  homeExpFilter: 'ALL',     // ALL | 2027 | 2026 | YYYY-MM
  homeExpSearch: '',
  cashFilter: 'ALL',        // ALL | IN | OUT
  cashSearch: '',
  syncing: false,
  lastError: ''
};

document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  const savedTheme = localStorage.getItem(STORAGE.THEME);
  if (savedTheme === 'light') document.body.classList.remove('dark');
  else document.body.classList.add('dark');
  bindGlobalEvents();
  bootApp();
});

function bootApp() {
  const lockEnabled = localStorage.getItem(STORAGE.LOCK) === 'true';
  const savedCache = localStorage.getItem(STORAGE.CACHE);
  if (savedCache) {
    try { STATE.data = JSON.parse(savedCache); } catch (_) {}
  }
  if (!STATE.pin || lockEnabled) {
    showAuthScreen();
    return;
  }
  launchMainApp();
}

function showAuthScreen() {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('input-pin').value = '';
  document.getElementById('auth-error').classList.add('hidden');
}

function launchMainApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  updateThemeLabel();
  if (STATE.data) {
    render();
  } else {
    document.getElementById('main-content').innerHTML =
      '<div class="card"><div class="section-title">Syncing Google Sheets...</div><p class="muted" style="margin-top:6px">BOB, BOI aur Cashbook load ho raha hai...</p></div>';
  }
  syncFromSheets(false);
}

// ==========================================
// NETWORK: SYNC & POST
// ==========================================
async function syncFromSheets(showToastMsg = false) {
  if (!STATE.apiUrl || !STATE.pin || STATE.syncing) return;
  STATE.syncing = true;
  STATE.lastError = '';
  setSyncIndicator(true);
  try {
    const sep = STATE.apiUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${STATE.apiUrl}${sep}token=${encodeURIComponent(STATE.pin)}&t=${Date.now()}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Sync failed');
    STATE.data = json;
    localStorage.setItem(STORAGE.CACHE, JSON.stringify(json));
    updateBadges();
    render();
    if (showToastMsg) showToast('Sheets synced successfully');
  } catch (err) {
    console.error(err);
    STATE.lastError = err.message || 'Network / Script error';
    if (showToastMsg) showToast('Sync error: ' + STATE.lastError);
    if (!STATE.data) {
      document.getElementById('main-content').innerHTML = `
        <div class="card error-card">
          <div class="section-title">Data Sync Nahi Hua</div>
          <p style="font-size:13px;margin:8px 0">${esc(STATE.lastError)}</p>
          <button class="btn-primary full-width" onclick="syncFromSheets(true)">Retry Sync</button>
        </div>`;
    } else {
      render();
    }
  } finally {
    STATE.syncing = false;
    setSyncIndicator(false);
  }
}

async function postAction(payload) {
  if (!STATE.apiUrl || !STATE.pin) return { ok: false, error: 'Not configured' };
  const res = await fetch(STATE.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ token: STATE.pin }, payload))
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
    txt.textContent = STATE.lastError ? 'Sync Error' : 'Auto-Sync ON';
    if (STATE.data && STATE.data.syncedAt) {
      const d = new Date(STATE.data.syncedAt);
      drawerTime.textContent = 'Synced • ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }
  }
}

function updateBadges() {
  const badge = document.getElementById('badge-uncat');
  const count = (STATE.data && STATE.data.uncategorizedCount) || 0;
  badge.textContent = count;
  badge.classList.toggle('hidden', count <= 0);
}

// ==========================================
// GLOBAL EVENTS
// ==========================================
function bindGlobalEvents() {
  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('auth-error');
    const btn = document.getElementById('auth-submit-btn');
    errEl.classList.add('hidden');
    const pinVal = document.getElementById('input-pin').value.trim();
    if (!pinVal) return;

    if (STATE.pin && pinVal === STATE.pin && STATE.data) {
      launchMainApp();
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Verifying PIN...';
    try {
      const sep = STATE.apiUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${STATE.apiUrl}${sep}token=${encodeURIComponent(pinVal)}&t=${Date.now()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Galat PIN hai');
      STATE.pin = pinVal;
      STATE.data = json;
      localStorage.setItem(STORAGE.PIN, pinVal);
      localStorage.setItem(STORAGE.CACHE, JSON.stringify(json));
      launchMainApp();
    } catch (err) {
      errEl.textContent = 'Unlock nahi hua: ' + err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Unlock Money Flow';
    }
  });

  document.getElementById('btn-menu').addEventListener('click', openDrawer);
  document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);
  document.getElementById('btn-sync-pill').addEventListener('click', () => syncFromSheets(true));

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.activeView = btn.dataset.tab;
      render();
    });
  });

  document.querySelectorAll('.drawer-item[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.activeView = btn.dataset.page;
      closeDrawer();
      render();
    });
  });

  document.getElementById('btn-export-csv').addEventListener('click', () => { closeDrawer(); exportFullCSV(); });
  document.getElementById('btn-toggle-theme').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    localStorage.setItem(STORAGE.THEME, document.body.classList.contains('dark') ? 'dark' : 'light');
    updateThemeLabel();
  });
  document.getElementById('btn-lock-now').addEventListener('click', () => { closeDrawer(); showAuthScreen(); });
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => { if (e.target.id === 'modal-overlay') closeModal(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && STATE.pin) syncFromSheets(false);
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
// HELPERS & FILTERS (2026 & 2027)
// ==========================================
function inr(num, decimals = 2) {
  const n = Number(num) || 0;
  const str = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (n < 0 ? '-₹' : '₹') + str;
}
function esc(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
function monthLabel(ym) {
  if (!ym || !ym.includes('-')) return ym || '';
  const [y, m] = ym.split('-');
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${names[Number(m) - 1] || m} ${y}`;
}
function catMatch(cat, keywords) {
  const c = String(cat || '').toLowerCase();
  return keywords.some((k) => c.includes(k));
}
function getBankTxns() { return (STATE.data && STATE.data.transactions) || []; }
function getCashTxns() { return (STATE.data && STATE.data.cashbook) || []; }
function getMonthsList() { return ((STATE.data && STATE.data.monthly) || []).map((m) => m.month).reverse(); }

function matchPeriod(item, filterVal) {
  if (!filterVal || filterVal === 'ALL') return true;
  if (filterVal === '2027' || filterVal === '2026') return item.year === filterVal;
  return item.month === filterVal;
}

function periodSelectHtml(currentVal, onChangeFn) {
  const months = getMonthsList();
  return `
    <select class="select-pill" onchange="${onChangeFn}(this.value)">
      <option value="ALL" ${currentVal === 'ALL' ? 'selected' : ''}>All (2026 &amp; 2027)</option>
      <option value="2027" ${currentVal === '2027' ? 'selected' : ''}>2027 Full Year</option>
      <option value="2026" ${currentVal === '2026' ? 'selected' : ''}>2026 Full Year</option>
      ${months.map((m) => `<option value="${m}" ${m === currentVal ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}
    </select>`;
}

function isNonPersonal(t) {
  const sub = String(t.subTag || '').toLowerCase();
  const pur = String(t.purpose || '').toLowerCase();
  return sub.includes('non-personal') || pur.includes('pinky') || pur.includes('wedding test');
}

function getBusinessMetrics(biz, filterVal = 'ALL') {
  const key = String(biz.sheetCategory || biz.name || '').toLowerCase();
  const txns = getBankTxns().filter((t) => {
    if (!matchPeriod(t, filterVal)) return false;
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

// ==========================================
// ROUTER
// ==========================================
function render() {
  if (!STATE.data) return;
  updateBadges();
  document.querySelectorAll('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.tab === STATE.activeView));
  document.querySelectorAll('.drawer-item[data-page]').forEach((el) => el.classList.toggle('active', el.dataset.page === STATE.activeView));

  const titles = {
    home: 'Money Flow',
    business: 'Business',
    personal: 'Personal Expenses',
    homeexp: 'Home Expenses',
    cashbook: 'Physical Cashbook',
    banks: 'Bank Accounts',
    other: 'Other & Banking',
    audit: 'Master Audit',
    uncategorized: 'Uncategorized Alerts',
    settings: 'Settings'
  };
  document.getElementById('topbar-title').textContent = titles[STATE.activeView] || 'Money Flow';

  const container = document.getElementById('main-content');
  switch (STATE.activeView) {
    case 'home': renderHome(container); break;
    case 'business': renderBusiness(container); break;
    case 'personal': renderPersonal(container); break;
    case 'homeexp': renderHomeExp(container); break;
    case 'cashbook': renderCashbook(container); break;
    case 'banks': renderBanksPage(container); break;
    case 'other': renderOtherPage(container); break;
    case 'audit': renderAuditPage(container); break;
    case 'uncategorized': renderUncategorizedPage(container); break;
    case 'settings': renderSettingsPage(container); break;
    default: renderHome(container);
  }
}

// ==========================================
// 1. HOME SCREEN (CIRCLE GRAPH + BALANCES)
// ==========================================
function renderHome(el) {
  const { bob, boi, combined } = STATE.data.banks;
  const cashSum = STATE.data.cashbookSummary || { cashInHand: 0, totalIn: 0, totalOut: 0, entryCount: 0 };
  const autoFd = Number(STATE.data.autoFd) || 0;
  const liquidTotal = combined.closingBalance + cashSum.cashInHand;
  const safeFunds = liquidTotal + autoFd;

  const bizExp = (STATE.data.businesses || []).reduce((s, b) => s + getBusinessMetrics(b, 'ALL').expense, 0);
  const homeBankExp = getBankTxns()
    .filter((t) => t.debit > 0 && catMatch(t.category, ['home expense', 'home exp']))
    .reduce((s, t) => s + Math.max(0, t.debit - (t.splitAdj || 0)), 0);
  const homeCashExp = getCashTxns()
    .filter((t) => t.cashOut > 0 && catMatch(t.category, ['home expense', 'home exp']))
    .reduce((s, t) => s + t.cashOut, 0);
  const homeExpTotal = homeBankExp + homeCashExp;

  const personalBankAll = getBankTxns().filter((t) => t.debit > 0 && catMatch(t.category, ['personal']));
  const purePersonalBank = personalBankAll.filter((t) => !isNonPersonal(t)).reduce((s, t) => s + t.debit, 0);
  const nonPersonalBank = personalBankAll.filter((t) => isNonPersonal(t)).reduce((s, t) => s + t.debit, 0);
  const purePersonalCash = getCashTxns()
    .filter((t) => t.cashOut > 0 && catMatch(t.category, ['personal']))
    .reduce((s, t) => s + t.cashOut, 0);
  const purePersonalTotal = purePersonalBank + purePersonalCash;

  const segments = [
    { label: 'Business', val: bizExp, color: '#6366F1' },
    { label: 'Home Exp', val: homeExpTotal, color: '#10B981' },
    { label: 'Personal', val: purePersonalTotal, color: '#F59E0B' },
    { label: 'Non-Personal', val: nonPersonalBank, color: '#EF4444' }
  ];
  const totalSpent = segments.reduce((s, x) => s + x.val, 0) || 1;

  const r = 56, cx = 80, cy = 80, C = 2 * Math.PI * r;
  let offset = 0;
  const circles = segments.map((seg) => {
    const pct = seg.val / totalSpent;
    const dash = pct * C;
    const str = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="20" stroke-dasharray="${dash} ${C - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
    offset += dash;
    return str;
  }).join('');

  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Total Available Balance (Banks + Cash)</div>
      <div class="hero-amount">${inr(liquidTotal)}</div>
      <div class="hero-sub">
        <span>Banks: ${inr(combined.closingBalance)}</span>
        <span>Cash: ${inr(cashSum.cashInHand, 0)}</span>
      </div>
      <div class="hero-sub" style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.12)">
        <span>Auto FD: ${inr(autoFd, 0)}</span>
        <strong>Safe Fund (Liquid + FD): ${inr(safeFunds)}</strong>
      </div>
    </div>

    <div class="card">
      <div class="section-head">
        <div class="section-title">Kahan Kitna Gaya?</div>
        <span class="muted">2026 &amp; 2027</span>
      </div>
      <div class="donut-wrap">
        <svg class="donut-svg" viewBox="0 0 160 160">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="20" />
          ${circles}
          <text x="80" y="75" text-anchor="middle" fill="var(--muted)" font-size="11" font-weight="600">Total Spent</text>
          <text x="80" y="95" text-anchor="middle" fill="var(--text)" font-size="14" font-weight="800">${inr(totalSpent, 0)}</text>
        </svg>
        <div class="donut-legend">
          ${segments.map((s) => `
            <div class="donut-leg-item">
              <span class="donut-leg-left"><i class="donut-dot" style="background:${s.color}"></i>${s.label}</span>
              <span>${inr(s.val, 0)} <span class="muted">(${((s.val / totalSpent) * 100).toFixed(1)}%)</span></span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="mini-bank-card" onclick="goPage('banks')">
        <span class="bank-tag tag-bob">Bank Of Baroda</span>
        <div class="mini-bank-val">${inr(bob.closingBalance)}</div>
        <div class="mini-bank-sub">${bob.entryCount} txns</div>
      </div>
      <div class="mini-bank-card" onclick="goPage('banks')">
        <span class="bank-tag tag-boi">Bank Of India</span>
        <div class="mini-bank-val">${inr(boi.closingBalance)}</div>
        <div class="mini-bank-sub">${boi.entryCount} txns</div>
      </div>
    </div>

    <div class="card">
      <div class="section-head">
        <div>
          <div class="section-title">Physical Cashbook</div>
          <div class="muted">Cash in Hand: <strong class="text-green">${inr(cashSum.cashInHand)}</strong></div>
        </div>
        <button class="btn-sm btn-indigo-soft" onclick="goPage('cashbook')">Open</button>
      </div>
      <div class="grid-2" style="margin-bottom:0">
        <button class="btn-primary" onclick="openAddCashModal()">+ Cash Entry</button>
        <button class="btn-outline" onclick="openAddBankModal()">+ Bank Entry</button>
      </div>
    </div>
  `;
}

// ==========================================
// 2. BUSINESS TAB (DRILL-DOWN + MONTHLY)
// ==========================================
function renderBusiness(el) {
  const businesses = STATE.data.businesses || [];
  const computed = businesses.map((b) => ({ biz: b, m: getBusinessMetrics(b, STATE.bizFilter) }));
  const totRev = computed.reduce((s, x) => s + x.m.revenue, 0);
  const totExp = computed.reduce((s, x) => s + x.m.expense, 0);
  const totProf = totRev - totExp;

  el.innerHTML = `
    <div class="filter-row">
      <button class="btn-sm btn-primary" onclick="openAddBusinessModal()">+ Business</button>
      ${periodSelectHtml(STATE.bizFilter, 'setBizFilter')}
    </div>

    <div class="card">
      <div class="muted" style="margin-bottom:8px">Combined Business P&amp;L</div>
      <div class="grid-3">
        <div><div class="muted">Revenue</div><div style="font-size:16px;font-weight:800">${inr(totRev, 0)}</div></div>
        <div><div class="muted">Expense</div><div style="font-size:16px;font-weight:800" class="text-red">${inr(totExp, 0)}</div></div>
        <div><div class="muted">Net Profit</div><div style="font-size:16px;font-weight:800" class="text-green">${inr(totProf, 0)}</div></div>
      </div>
    </div>

    ${computed.map(({ biz, m }) => `
      <div class="card" style="cursor:pointer" onclick="openBusinessDetail('${biz.id}')">
        <div class="section-head">
          <div>
            <div class="section-title">${esc(biz.name)}</div>
            <div class="muted">${m.txns.length} txns &bull; Tap for monthly breakdown</div>
          </div>
          <span class="btn-sm" style="background:var(--green-soft);color:var(--green)">${m.margin.toFixed(1)}%</span>
        </div>
        <div class="grid-3" style="margin-top:8px">
          <div><div class="muted">Income</div><div style="font-weight:800">${inr(m.revenue, 0)}</div></div>
          <div><div class="muted">Expense</div><div style="font-weight:800" class="text-red">${inr(m.expense, 0)}</div></div>
          <div><div class="muted">Profit</div><div style="font-weight:800" class="text-green">${inr(m.profit, 0)}</div></div>
        </div>
      </div>
    `).join('')}

    <div class="grid-2">
      <button class="btn-green" onclick="openAddBankModal('IN', 'Marketing Agency')">+ Add Income</button>
      <button class="btn-red" onclick="openAddBankModal('OUT', 'Marketing Agency')">+ Add Expense</button>
    </div>
  `;
}

function openBusinessDetail(bizId) {
  const biz = (STATE.data.businesses || []).find((b) => b.id === bizId);
  if (!biz) return;
  const m = getBusinessMetrics(biz, 'ALL');

  const mMap = {};
  m.txns.forEach((t) => {
    const k = t.month || 'Other';
    if (!mMap[k]) mMap[k] = { month: k, rev: 0, exp: 0 };
    mMap[k].rev += t.credit;
    mMap[k].exp += t.debit;
  });
  const mList = Object.values(mMap).sort((a, b) => b.month.localeCompare(a.month));

  const html = `
    <div class="grid-3" style="margin-bottom:12px">
      <div><div class="muted">Total Income</div><div style="font-weight:800">${inr(m.revenue, 0)}</div></div>
      <div><div class="muted">Total Expense</div><div style="font-weight:800" class="text-red">${inr(m.expense, 0)}</div></div>
      <div><div class="muted">Net Profit</div><div style="font-weight:800" class="text-green">${inr(m.profit, 0)}</div></div>
    </div>
    <div class="section-title" style="margin:10px 0 6px;font-size:13px">Month-Wise Breakdown (2026 &amp; 2027)</div>
    <div style="margin-bottom:12px">
      ${mList.map((x) => `
        <div class="list-row">
          <div class="row-main"><div class="row-title">${monthLabel(x.month)}</div>
            <div class="row-sub">In: ${inr(x.rev, 0)} &bull; Out: ${inr(x.exp, 0)}</div>
          </div>
          <div class="row-amt ${(x.rev - x.exp) >= 0 ? 'text-green' : 'text-red'}">${inr(x.rev - x.exp, 0)}</div>
        </div>
      `).join('')}
    </div>
    <div class="section-title" style="margin:10px 0 6px;font-size:13px">All Entries (${m.txns.length})</div>
    <div style="max-height:36vh;overflow-y:auto">
      ${m.txns.length ? m.txns.map(renderTxnRow).join('') : '<p class="muted">Koi entry nahi mili.</p>'}
    </div>
  `;
  openModal(biz.name, html);
}

// ==========================================
// 3. PERSONAL TAB (PURE vs NON-PERSONAL)
// ==========================================
function renderPersonal(el) {
  const isPure = STATE.personalTab === 'pure';
  const q = STATE.personalSearch.toLowerCase();

  let bankTxns = getBankTxns().filter((t) =>
    t.debit > 0 && catMatch(t.category, ['personal']) && matchPeriod(t, STATE.personalFilter)
  );
  let cashTxns = getCashTxns().filter((t) =>
    t.cashOut > 0 && catMatch(t.category, ['personal']) && matchPeriod(t, STATE.personalFilter)
  );

  const pureBank = bankTxns.filter((t) => !isNonPersonal(t));
  const nonPersonalBank = bankTxns.filter((t) => isNonPersonal(t));

  let activeList = isPure ? pureBank.concat(cashTxns) : nonPersonalBank;
  activeList.sort((a, b) => b.date.localeCompare(a.date));

  if (q) {
    activeList = activeList.filter((t) =>
      (t.purpose || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)
    );
  }

  const totalSpend = activeList.reduce((s, t) => s + t.debit, 0);
  const groupMap = {};
  activeList.forEach((t) => {
    const lbl = (t.purpose || 'Other').split('-')[0].split('(')[0].trim().slice(0, 26) || 'Other';
    groupMap[lbl] = (groupMap[lbl] || 0) + t.debit;
  });
  const topGroups = Object.entries(groupMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

  el.innerHTML = `
    <div class="filter-row">
      <div class="segmented">
        <button class="seg-btn ${isPure ? 'active' : ''}" onclick="setPersonalTab('pure')">Pure Personal</button>
        <button class="seg-btn ${!isPure ? 'active' : ''}" onclick="setPersonalTab('nonpersonal')">Non-Personal</button>
      </div>
      ${periodSelectHtml(STATE.personalFilter, 'setPersonalFilter')}
    </div>

    <div class="card">
      <div class="muted">${isPure ? 'Pure Personal Spend (Bank + Cash)' : 'Non-Personal Outflows'}</div>
      <div style="font-size:26px;font-weight:800;margin:4px 0 12px" class="text-red">${inr(totalSpend)}</div>
      ${topGroups.map(([lbl, val]) => `
        <div class="prog-item">
          <div class="prog-head"><span>${esc(lbl)}</span><span>${inr(val, 0)}</span></div>
          <div class="prog-track"><div class="prog-fill" style="width:${totalSpend > 0 ? Math.max(4, (val / totalSpend) * 100) : 0}%"></div></div>
        </div>
      `).join('')}
    </div>

    <input id="p-search" class="search-input" type="search" placeholder="Search purpose..." value="${esc(STATE.personalSearch)}" oninput="setPersonalSearch(this.value)" />

    <div class="card">
      <div class="section-head"><div class="section-title">Entries (${activeList.length})</div></div>
      ${activeList.length ? activeList.map(renderTxnRow).join('') : '<p class="muted">Koi entry nahi mili.</p>'}
    </div>
  `;
}

// ==========================================
// 4. HOME EXPENSE TAB (BANK + CASH MERGED)
// ==========================================
function renderHomeExp(el) {
  const q = STATE.homeExpSearch.toLowerCase();
  const bankTxns = getBankTxns()
    .filter((t) => t.debit > 0 && catMatch(t.category, ['home expense', 'home exp']) && matchPeriod(t, STATE.homeExpFilter))
    .map((t) => Object.assign({}, t, { netDebit: Math.max(0, t.debit - (t.splitAdj || 0)) }));

  const cashTxns = getCashTxns()
    .filter((t) => t.cashOut > 0 && catMatch(t.category, ['home expense', 'home exp']) && matchPeriod(t, STATE.homeExpFilter))
    .map((t) => Object.assign({}, t, { netDebit: t.cashOut }));

  let all = bankTxns.concat(cashTxns).sort((a, b) => b.date.localeCompare(a.date));
  if (q) {
    all = all.filter((t) => (t.purpose || '').toLowerCase().includes(q) || (t.party || '').toLowerCase().includes(q));
  }

  const bankTotal = bankTxns.reduce((s, t) => s + t.netDebit, 0);
  const cashTotal = cashTxns.reduce((s, t) => s + t.netDebit, 0);
  const grandTotal = all.reduce((s, t) => s + t.netDebit, 0);

  const groupMap = {};
  all.forEach((t) => {
    const lbl = (t.subTag || t.purpose || 'Other').split('-')[0].trim().slice(0, 26) || 'Other';
    groupMap[lbl] = (groupMap[lbl] || 0) + t.netDebit;
  });
  const topGroups = Object.entries(groupMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

  el.innerHTML = `
    <div class="filter-row">
      <div class="muted">Bank + Cash Home Expense</div>
      ${periodSelectHtml(STATE.homeExpFilter, 'setHomeExpFilter')}
    </div>

    <div class="card">
      <div class="muted">Total Home Spend (Bank ${inr(bankTotal, 0)} + Cash ${inr(cashTotal, 0)})</div>
      <div style="font-size:26px;font-weight:800;margin:4px 0 12px" class="text-red">${inr(grandTotal)}</div>
      ${topGroups.map(([lbl, val]) => `
        <div class="prog-item">
          <div class="prog-head"><span>${esc(lbl)}</span><span>${inr(val, 0)}</span></div>
          <div class="prog-track"><div class="prog-fill" style="width:${grandTotal > 0 ? Math.max(4, (val / grandTotal) * 100) : 0}%"></div></div>
        </div>
      `).join('')}
    </div>

    <input id="h-search" class="search-input" type="search" placeholder="Search ration, fruits, bijli..." value="${esc(STATE.homeExpSearch)}" oninput="setHomeExpSearch(this.value)" />

    <div class="card">
      <div class="section-head"><div class="section-title">Entries (${all.length})</div></div>
      ${all.length ? all.map(renderTxnRow).join('') : '<p class="muted">Koi entry nahi mili.</p>'}
    </div>
  `;
}

// ==========================================
// 5. CASHBOOK TAB (PHYSICAL CASH REGISTER)
// ==========================================
function renderCashbook(el) {
  const sum = STATE.data.cashbookSummary || { totalIn: 0, totalOut: 0, cashInHand: 0, entryCount: 0 };
  const q = STATE.cashSearch.toLowerCase();
  let list = getCashTxns().slice();
  if (STATE.cashFilter === 'IN') list = list.filter((t) => t.cashIn > 0);
  if (STATE.cashFilter === 'OUT') list = list.filter((t) => t.cashOut > 0);
  if (q) {
    list = list.filter((t) =>
      (t.party || '').toLowerCase().includes(q) || (t.purpose || '').toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q)
    );
  }

  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Physical Cash in Hand (Auto-Synced)</div>
      <div class="hero-amount">${inr(sum.cashInHand)}</div>
      <div class="hero-sub">
        <span>Cash In: ${inr(sum.totalIn)}</span>
        <span>Cash Out: ${inr(sum.totalOut)}</span>
      </div>
    </div>

    <button class="btn-primary full-width" style="margin-bottom:12px" onclick="openAddCashModal()">+ Add Cash In / Out Entry</button>

    <div class="filter-row">
      <div class="segmented">
        <button class="seg-btn ${STATE.cashFilter === 'ALL' ? 'active' : ''}" onclick="setCashFilter('ALL')">All</button>
        <button class="seg-btn ${STATE.cashFilter === 'IN' ? 'active' : ''}" onclick="setCashFilter('IN')">Cash In</button>
        <button class="seg-btn ${STATE.cashFilter === 'OUT' ? 'active' : ''}" onclick="setCashFilter('OUT')">Cash Out</button>
      </div>
    </div>

    <input id="c-search" class="search-input" type="search" placeholder="Search person, ration, ATM..." value="${esc(STATE.cashSearch)}" oninput="setCashSearch(this.value)" />

    <div class="card">
      <div class="section-head"><div class="section-title">Cash Register (${list.length})</div></div>
      ${list.length ? list.map((t) => {
        const isIn = t.cashIn > 0;
        const amt = isIn ? t.cashIn : t.cashOut;
        return `
          <div class="list-row">
            <div class="row-main">
              <div class="row-title">${esc(t.party || t.purpose || 'Cash Entry')}
                ${t.updateUdhar === 'Yes' ? '<span class="pill-tag">Udhar</span>' : ''}
              </div>
              <div class="row-sub">${esc(t.date)} &bull; ${esc(t.category)} ${t.purpose ? '&bull; ' + esc(t.purpose) : ''}</div>
            </div>
            <div class="row-amt ${isIn ? 'text-green' : 'text-red'}">${isIn ? '+' : '-'}${inr(amt)}</div>
          </div>`;
      }).join('') : '<p class="muted">Koi cash entry nahi mili.</p>'}
    </div>
  `;
}

// ==========================================
// DRAWER PAGES
// ==========================================
function renderBanksPage(el) {
  const { bob, boi, combined } = STATE.data.banks;
  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Combined Bank Closing Balance</div>
      <div class="hero-amount">${inr(combined.closingBalance)}</div>
      <div class="hero-sub"><span>In: ${inr(combined.totalIn)}</span><span>Out: ${inr(combined.totalOut)}</span></div>
    </div>
    ${[bob, boi].map((b) => `
      <div class="card">
        <div class="section-title" style="margin-bottom:8px">${b.name === 'BOB' ? 'Bank Of Baroda (BOB)' : 'Bank Of India (BOI)'}</div>
        <div class="list-row"><span class="muted">Opening Balance</span><strong>${inr(b.openingBalance)}</strong></div>
        <div class="list-row"><span class="muted">Total Cash In</span><strong class="text-green">${inr(b.totalIn)}</strong></div>
        <div class="list-row"><span class="muted">Total Cash Out</span><strong class="text-red">${inr(b.totalOut)}</strong></div>
        <div class="list-row"><strong>Closing Balance (${b.entryCount} txns)</strong><strong>${inr(b.closingBalance)}</strong></div>
      </div>
    `).join('')}
  `;
}

function renderOtherPage(el) {
  const txns = getBankTxns().filter((t) => catMatch(t.category, ['other income', 'bank charge', 'transfer', 'auto fd', 'family', 'udhar']));
  el.innerHTML = `
    <div class="card">
      <div class="section-title" style="margin-bottom:8px">Other, Banking &amp; Transfers (${txns.length})</div>
      ${txns.length ? txns.slice(0, 100).map(renderTxnRow).join('') : '<p class="muted">Koi entry nahi mili.</p>'}
    </div>
  `;
}

function renderAuditPage(el) {
  const { combined } = STATE.data.banks;
  const cashSum = STATE.data.cashbookSummary || { cashInHand: 0 };
  const autoFd = Number(STATE.data.autoFd) || 0;
  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-label">Audited Liquid + Auto FD Position</div>
      <div class="hero-amount">${inr(combined.closingBalance + cashSum.cashInHand + autoFd)}</div>
      <div class="hero-sub"><span>Banks: ${inr(combined.closingBalance)}</span><span>Cash: ${inr(cashSum.cashInHand, 0)}</span><span>FD: ${inr(autoFd, 0)}</span></div>
    </div>
    <div class="card">
      <div class="section-title" style="margin-bottom:8px">Sheet Category Breakdown</div>
      ${(STATE.data.categories || []).map((c) => `
        <div class="list-row">
          <div class="row-main"><div class="row-title">${esc(c.category)}</div><div class="row-sub">${c.count} txns &bull; In ${inr(c.credit,0)} / Out ${inr(c.debit,0)}</div></div>
          <div class="row-amt ${c.net >= 0 ? 'text-green' : 'text-red'}">${inr(c.net, 0)}</div>
        </div>
      `).join('')}
    </div>
    <button class="btn-outline full-width" onclick="exportFullCSV()">Export Full CSV Backup</button>
  `;
}

function renderUncategorizedPage(el) {
  const txns = getBankTxns().filter((t) => !t.category);
  el.innerHTML = `
    <div class="card">
      <div class="section-title">Uncategorized Entries (${txns.length})</div>
      ${txns.length ? txns.map(renderTxnRow).join('') : '<p class="text-green" style="font-weight:700;margin-top:8px">Sabhi entries categorized hain ✓</p>'}
    </div>
  `;
}

function renderSettingsPage(el) {
  const lockOn = localStorage.getItem(STORAGE.LOCK) === 'true';
  el.innerHTML = `
    <div class="card">
      <div class="section-title" style="margin-bottom:12px">Settings &amp; Sync</div>
      <div class="list-row">
        <div><div class="row-title">App PIN Lock on Open</div><div class="row-sub">Har baar app kholne par PIN maangega</div></div>
        <button class="btn-sm ${lockOn ? 'btn-green' : 'btn-outline'}" onclick="toggleAppLock()">${lockOn ? 'ON' : 'OFF'}</button>
      </div>
      <div class="list-row">
        <div><div class="row-title">Force Sync Now</div><div class="row-sub">Google Sheets se fresh data pull karein</div></div>
        <button class="btn-sm btn-indigo-soft" onclick="syncFromSheets(true)">Sync</button>
      </div>
      <div class="list-row">
        <div><div class="row-title">Change Apps Script URL</div><div class="row-sub">Naya Web App URL set karein</div></div>
        <button class="btn-sm btn-outline" onclick="openUrlModal()">Edit URL</button>
      </div>
    </div>
  `;
}

function renderTxnRow(t) {
  const isCredit = t.credit > 0;
  const amt = isCredit ? t.credit : (t.netDebit !== undefined ? t.netDebit : t.debit);
  const isCash = t.source === 'CASH';
  return `
    <div class="list-row">
      <div class="row-main">
        <div class="row-title">${esc(t.purpose || t.party || t.description || 'Transaction')}
          ${isCash ? '<span class="pill-tag pill-cash">CASH</span>' : ''}
        </div>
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
function closeModal() { document.getElementById('modal-overlay').classList.add('hidden'); }

function openAddCashModal() {
  openModal('Add Cashbook Entry', `
    <form onsubmit="submitAddCash(event)">
      <div class="form-group"><label>Flow</label>
        <select id="c-flow"><option value="OUT">Cash Out (Kharch / Diya)</option><option value="IN">Cash In (Aaya / ATM)</option></select>
      </div>
      <div class="form-group"><label>Date</label><input type="date" id="c-date" value="${new Date().toISOString().slice(0,10)}" required /></div>
      <div class="form-group"><label>Person / Party</label><input id="c-party" placeholder="e.g. Mummy / Babulal / Home Fruits" required /></div>
      <div class="form-group"><label>Amount (₹)</label><input type="number" step="0.01" id="c-amt" required /></div>
      <div class="form-group"><label>Category / Mode</label>
        <select id="c-cat">
          <option>Home Expense</option><option>Personal Expense</option><option>Udhar Cash Settlement</option>
          <option>Other Income</option><option>ATM Withdrawal</option><option>Cash Exchange</option>
        </select>
      </div>
      <div class="form-group"><label>Update Udhar Ledger?</label>
        <select id="c-udhar"><option value="No">No</option><option value="Yes">Yes</option></select>
      </div>
      <div class="form-group"><label>Purpose / Notes</label><input id="c-pur" placeholder="Short note" /></div>
      <button type="submit" class="btn-primary full-width">Save to Cashbook Sheet</button>
    </form>
  `);
}

async function submitAddCash(e) {
  e.preventDefault();
  const payload = {
    action: 'add_cash',
    flow: document.getElementById('c-flow').value,
    date: document.getElementById('c-date').value,
    party: document.getElementById('c-party').value.trim(),
    amount: parseFloat(document.getElementById('c-amt').value) || 0,
    category: document.getElementById('c-cat').value,
    updateUdhar: document.getElementById('c-udhar').value,
    purpose: document.getElementById('c-pur').value.trim()
  };
  closeModal();
  showToast('Saving to Cashbook...');
  const res = await postAction(payload);
  if (res.ok) { await syncFromSheets(false); showToast('Cashbook entry saved!'); }
  else showToast('Error: ' + res.error);
}

function openAddBankModal(defaultFlow = 'OUT', defaultCat = 'Home Expense') {
  openModal('Add Bank Entry', `
    <form onsubmit="submitAddBank(event)">
      <div class="form-group"><label>Bank</label>
        <select id="b-bank"><option value="BOB">Bank Of Baroda (BOB)</option><option value="BOI">Bank Of India (BOI)</option></select>
      </div>
      <div class="form-group"><label>Type</label>
        <select id="b-flow">
          <option value="IN" ${defaultFlow === 'IN' ? 'selected' : ''}>Credit (Money In)</option>
          <option value="OUT" ${defaultFlow === 'OUT' ? 'selected' : ''}>Debit (Money Out)</option>
        </select>
      </div>
      <div class="form-group"><label>Date</label><input type="date" id="b-date" value="${new Date().toISOString().slice(0,10)}" required /></div>
      <div class="form-group"><label>Amount (₹)</label><input type="number" step="0.01" id="b-amt" required /></div>
      <div class="form-group"><label>Category</label>
        <select id="b-cat">
          <option ${defaultCat === 'Marketing Agency' ? 'selected' : ''}>Marketing Agency</option>
          <option ${defaultCat === 'Prime Access' ? 'selected' : ''}>Prime Access</option>
          <option ${defaultCat === 'Home Expense' ? 'selected' : ''}>Home Expense</option>
          <option ${defaultCat === 'Personal Expense' ? 'selected' : ''}>Personal Expense</option>
          <option>Third-Party / Udhar</option><option>Self Transfer</option><option>Other Income</option>
        </select>
      </div>
      <div class="form-group"><label>Purpose / Notes</label><input id="b-pur" placeholder="Client name / expense note" required /></div>
      <button type="submit" class="btn-primary full-width">Save to Bank Sheet</button>
    </form>
  `);
}

async function submitAddBank(e) {
  e.preventDefault();
  const payload = {
    action: 'add_bank_txn',
    bank: document.getElementById('b-bank').value,
    flow: document.getElementById('b-flow').value,
    date: document.getElementById('b-date').value,
    amount: parseFloat(document.getElementById('b-amt').value) || 0,
    category: document.getElementById('b-cat').value,
    purpose: document.getElementById('b-pur').value.trim()
  };
  closeModal();
  showToast('Saving bank entry...');
  const res = await postAction(payload);
  if (res.ok) { await syncFromSheets(false); showToast('Bank entry saved!'); }
  else showToast('Error: ' + res.error);
}

function openAddBusinessModal() {
  openModal('Add New Business', `
    <form onsubmit="submitAddBusiness(event)">
      <div class="form-group"><label>Business Name</label><input id="m-biz-name" placeholder="e.g. WeddingsInvites" required /></div>
      <div class="form-group"><label>Sheet Category Name</label><input id="m-biz-cat" placeholder="e.g. Wedding Invites" required /></div>
      <button type="submit" class="btn-primary full-width">Add Business</button>
    </form>
  `);
}

async function submitAddBusiness(e) {
  e.preventDefault();
  const name = document.getElementById('m-biz-name').value.trim();
  const sheetCategory = document.getElementById('m-biz-cat').value.trim();
  closeModal();
  const res = await postAction({ action: 'add_business', name, sheetCategory });
  if (res.ok) { await syncFromSheets(false); showToast('Business added'); }
  else showToast('Error: ' + res.error);
}

function openUrlModal() {
  openModal('Apps Script Web App URL', `
    <form onsubmit="saveCustomUrl(event)">
      <div class="form-group"><label>Web App URL</label><input type="url" id="u-url" value="${esc(STATE.apiUrl)}" required /></div>
      <button type="submit" class="btn-primary full-width">Save &amp; Sync</button>
    </form>
  `);
}
function saveCustomUrl(e) {
  e.preventDefault();
  STATE.apiUrl = document.getElementById('u-url').value.trim();
  localStorage.setItem(STORAGE.URL, STATE.apiUrl);
  closeModal();
  syncFromSheets(true);
}

// ==========================================
// UTILITY SETTERS
// ==========================================
function goPage(p) { STATE.activeView = p; render(); }
function setBizFilter(v) { STATE.bizFilter = v; render(); }
function setPersonalTab(t) { STATE.personalTab = t; render(); }
function setPersonalFilter(v) { STATE.personalFilter = v; render(); }
function setPersonalSearch(v) {
  STATE.personalSearch = v; render();
  const i = document.getElementById('p-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); }
}
function setHomeExpFilter(v) { STATE.homeExpFilter = v; render(); }
function setHomeExpSearch(v) {
  STATE.homeExpSearch = v; render();
  const i = document.getElementById('h-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); }
}
function setCashFilter(v) { STATE.cashFilter = v; render(); }
function setCashSearch(v) {
  STATE.cashSearch = v; render();
  const i = document.getElementById('c-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); }
}
function toggleAppLock() {
  const next = localStorage.getItem(STORAGE.LOCK) !== 'true';
  localStorage.setItem(STORAGE.LOCK, String(next));
  showToast(next ? 'PIN Lock ON' : 'PIN Lock OFF');
  render();
}
function exportFullCSV() {
  const txns = getBankTxns();
  if (!txns.length) return showToast('No data to export');
  const headers = ['Date', 'Bank', 'Debit', 'Credit', 'Purpose', 'Category', 'Description'];
  const rows = txns.map((t) => [t.date, t.bank, t.debit, t.credit, t.purpose, t.category, t.description]
    .map((v) => '"' + String(v || '').replace(/"/g, '""') + '"').join(','));
  const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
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
