window.AppState = {
  settings: {},
  currentView: 'dashboard',
};

const UI = {
  setHeader(title, subtitle, actionsHtml = '') {
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;
    document.getElementById('topbar-actions').innerHTML = actionsHtml;
  },

  openModal(title, bodyHtml, footerHtml = '', options = {}) {
    const overlay = document.getElementById('modal-overlay');
    const card = document.getElementById('modal-card');
    card.classList.toggle('wide', !!options.wide);
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-footer').innerHTML = footerHtml;
    overlay.classList.remove('hidden');
  },

  closeModal() {
    document.getElementById('modal-overlay').classList.add('hidden');
  },

  confirm(title, message, onConfirm, confirmLabel = 'Confirm') {
    this.openModal(
      title,
      `<p style="margin:0;color:var(--ink-secondary);line-height:1.55;">${esc(message)}</p>`,
      `
        <button class="btn" id="confirm-cancel">Cancel</button>
        <button class="btn btn-danger" id="confirm-ok">${esc(confirmLabel)}</button>
      `
    );
    document.getElementById('confirm-cancel').addEventListener('click', () => this.closeModal());
    document.getElementById('confirm-ok').addEventListener('click', async () => {
      try {
        await onConfirm();
        this.closeModal();
      } catch (err) {
        this.toast(err.message, 'error');
      }
    });
  },

  toast(message, type = 'info') {
    const stack = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3000);
  },
};

const DashboardView = {
  async render() {
    const d = await API.dashboard();
    UI.setHeader(
      'Overview',
      `${AppState.settings.shop_name || 'Krishna Uniforms'} · Daily sales, low-stock alerts & school summary`,
      `
        <button class="btn" id="dash-add-school">+ Add School</button>
        <button class="btn btn-primary" id="dash-new-bill">+ New Bill</button>
      `
    );

    const alertCount = (d.stock.low_stock_count || 0) + (d.stock.out_of_stock_count || 0);
    const container = document.getElementById('view-container');

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card clickable" id="stat-sales">
          <div class="stat-label">Today's Sales</div>
          <div class="stat-value navy">${fmtMoney(d.today.revenue)}</div>
          <div class="stat-foot">${d.today.bill_count} bill(s) &middot; ${fmtMoney(d.today.collected)} collected</div>
        </div>
        <div class="stat-card clickable" id="stat-dues">
          <div class="stat-label">Pending Dues</div>
          <div class="stat-value ${d.totals.total_dues > 0.009 ? 'red' : 'green'}">${fmtMoney(d.totals.total_dues)}</div>
          <div class="stat-foot">${d.totals.due_bills_count} bill(s) waiting payment</div>
        </div>
        <div class="stat-card clickable" id="stat-stock">
          <div class="stat-label">Stock On Hand</div>
          <div class="stat-value">${d.stock.total_units} <span style="font-size:14px;font-weight:600;color:var(--ink-muted);">pcs</span></div>
          <div class="stat-foot">${d.stock.total_skus} SKUs &middot; Retail ${fmtMoney(d.stock.retail_value)}</div>
        </div>
        <div class="stat-card clickable" id="stat-alerts">
          <div class="stat-label">Low / Out Alerts</div>
          <div class="stat-value ${alertCount > 0 ? 'amber' : 'green'}">${alertCount}</div>
          <div class="stat-foot">${d.stock.out_of_stock_count} out of stock &middot; ${d.stock.low_stock_count} low</div>
        </div>
      </div>

      <div class="dash-grid">
        <!-- Low Stock Watchlist -->
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Stock Attention List</h3>
              <div class="card-sub">Items at or below their low-stock threshold</div>
            </div>
            <button class="btn btn-xs" id="btn-see-alerts">View All</button>
          </div>
          ${d.lowStockItems.length === 0 ? `
            <div class="empty-state" style="padding:28px;">
              <h3>All stock looks healthy</h3>
              <p style="margin:0;">No items are currently running low or out of stock.</p>
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Item / School</th>
                    <th>Size</th>
                    <th class="center">Status</th>
                    <th class="right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${d.lowStockItems.map((it) => `
                    <tr>
                      <td>
                        <div class="cell-main">${esc(it.item_name || it.item_type)}</div>
                        <div class="cell-sub">${esc(it.school_name)} &middot; ${esc(it.color_house)}</div>
                      </td>
                      <td class="mono"><strong>${esc(it.size)}</strong></td>
                      <td class="center">${stockBadge(it.stock_qty, it.low_stock_threshold)}</td>
                      <td class="right">
                        <button class="btn btn-xs" data-restock-id="${it.id}">Restock</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </section>

        <!-- Recent Bills -->
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Recent Bills</h3>
              <div class="card-sub">Tap View to reprint or share on WhatsApp</div>
            </div>
            <button class="btn btn-xs" id="btn-see-bills">All Bills</button>
          </div>
          ${d.recentBills.length === 0 ? `
            <div class="empty-state" style="padding:28px;">
              <h3>No bills yet</h3>
              <p style="margin:0;">Create your first customer bill from New Bill.</p>
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Bill / Customer</th>
                    <th class="right">Total</th>
                    <th class="center">Status</th>
                    <th class="right">Open</th>
                  </tr>
                </thead>
                <tbody>
                  ${d.recentBills.map((b) => `
                    <tr>
                      <td>
                        <div class="cell-main">${esc(b.customer_name)}</div>
                        <div class="cell-sub"><span class="mono">${esc(b.invoice_no)}</span> &middot; ${fmtDate(b.created_at)}</div>
                      </td>
                      <td class="right mono">
                        <strong>${fmtMoney(b.grand_total)}</strong>
                        ${b.due_amount > 0.009 ? `<div class="cell-sub" style="color:var(--red);">Due ${fmtMoney(b.due_amount)}</div>` : ''}
                      </td>
                      <td class="center">${statusBadge(b.payment_status)}</td>
                      <td class="right"><button class="btn btn-xs" data-open-bill="${b.id}">View</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </section>
      </div>

      <!-- Schools Snapshot -->
      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Schools Snapshot</h3>
            <div class="card-sub">Click a school to open its stock sheet and add items</div>
          </div>
          <button class="btn btn-xs" id="btn-see-schools">Manage Schools</button>
        </div>
        <div class="card-body">
          ${d.schools.length === 0 ? `
            <div class="empty-state" style="padding:18px;">
              <p style="margin:0;">No schools added yet. Click <strong>+ Add School</strong> to begin.</p>
            </div>
          ` : `
            <div class="schools-grid">
              ${d.schools.map((s) => `
                <button type="button" class="school-card" style="text-align:left;cursor:pointer;" data-dash-school="${s.id}">
                  <div class="school-card-top" style="width:100%;">
                    <div class="school-monogram" style="background:${esc(s.color_tag || '#1B2E4B')}">
                      ${esc((s.short_code || s.name.slice(0, 2)).slice(0, 4).toUpperCase())}
                    </div>
                    <div class="school-meta">
                      <div class="school-name">${esc(s.name)}</div>
                      <div class="school-area">${s.total_units} pcs &middot; ${s.sku_count} items</div>
                    </div>
                    ${s.alert_count > 0 ? `<span class="badge badge-amber">${s.alert_count} low</span>` : `<span class="badge badge-green">OK</span>`}
                  </div>
                </button>
              `).join('')}
            </div>
          `}
        </div>
      </section>
    `;

    document.getElementById('dash-new-bill').addEventListener('click', () => App.navigate('billing'));
    document.getElementById('dash-add-school').addEventListener('click', () => SchoolsView.openSchoolModal(null, () => this.render()));
    document.getElementById('stat-sales').addEventListener('click', () => App.navigate('bills'));
    document.getElementById('stat-dues').addEventListener('click', () => {
      BillsView.filters.status = 'due';
      App.navigate('bills');
    });
    document.getElementById('stat-stock').addEventListener('click', () => {
      InventoryView.filters.status = 'all';
      App.navigate('inventory');
    });
    document.getElementById('stat-alerts').addEventListener('click', () => {
      InventoryView.filters.status = 'alert';
      App.navigate('inventory');
    });
    document.getElementById('btn-see-alerts').addEventListener('click', () => {
      InventoryView.filters.status = 'alert';
      App.navigate('inventory');
    });
    document.getElementById('btn-see-bills').addEventListener('click', () => {
      BillsView.filters.status = 'all';
      App.navigate('bills');
    });
    document.getElementById('btn-see-schools').addEventListener('click', () => {
      SchoolsView.selectedSchoolId = null;
      App.navigate('schools');
    });

    container.querySelectorAll('[data-restock-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = d.lowStockItems.find((x) => x.id === Number(btn.dataset.restockId));
        if (it) InventoryView.openAdjustModal(it, () => this.render());
      });
    });
    container.querySelectorAll('[data-open-bill]').forEach((btn) => {
      btn.addEventListener('click', () => Receipts.openPreview(Number(btn.dataset.openBill)));
    });
    container.querySelectorAll('[data-dash-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        SchoolsView.selectedSchoolId = Number(btn.dataset.dashSchool);
        App.navigate('schools');
      });
    });
  },
};

const App = {
  async init() {
    try {
      AppState.settings = await API.getSettings();
      document.getElementById('brand-shop-name').textContent = AppState.settings.shop_name || 'Krishna Uniforms';
      document.title = `${AppState.settings.shop_name || 'Krishna Uniforms'} — Inventory, Schools & Billing`;
    } catch (err) {
      UI.toast('Could not connect to server database', 'error');
    }

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.view === 'schools') SchoolsView.selectedSchoolId = null;
        this.navigate(btn.dataset.view);
        this.closeSidebar();
      });
    });

    document.getElementById('menu-toggle').addEventListener('click', () => this.openSidebar());
    document.getElementById('sidebar-backdrop').addEventListener('click', () => this.closeSidebar());

    document.getElementById('modal-close').addEventListener('click', UI.closeModal);
    document.getElementById('modal-overlay').addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay') UI.closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') UI.closeModal();
    });

    await this.refreshBadges();
    await this.navigate('dashboard');
  },

  openSidebar() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').classList.add('open');
  },

  closeSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.remove('open');
  },

  refreshCartBadge() {
    const el = document.getElementById('cart-badge');
    const count = BillingView.cart.reduce((s, c) => s + c.qty, 0);
    el.textContent = count;
    el.classList.toggle('hidden', count === 0);
  },

  async refreshBadges() {
    try {
      const d = await API.dashboard();
      const lowTotal = (d.stock.low_stock_count || 0) + (d.stock.out_of_stock_count || 0);
      const badge = document.getElementById('low-stock-badge');
      badge.textContent = lowTotal;
      badge.classList.toggle('hidden', lowTotal === 0);
    } catch (_) {
      // ignore
    }
    this.refreshCartBadge();
  },

  async navigate(view) {
    AppState.currentView = view;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });

    try {
      if (view === 'dashboard') await DashboardView.render();
      else if (view === 'schools') await SchoolsView.render();
      else if (view === 'inventory') await InventoryView.render();
      else if (view === 'billing') await BillingView.render();
      else if (view === 'bills') await BillsView.render();
      else if (view === 'settings') await SettingsView.render();
    } catch (err) {
      UI.toast(err.message, 'error');
    }
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());
