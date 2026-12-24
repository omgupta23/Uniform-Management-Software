const BillsView = {
  filters: { status: 'all', mode: 'all', q: '', from: '', to: '' },
  bills: [],

  async render() {
    UI.setHeader(
      'Bills & Dues',
      'View past retail bills, collect pending balances, reprint A4/A5/Thermal receipts, or share on WhatsApp',
      `
        <button class="btn" id="btn-export-bills">Export CSV</button>
        <button class="btn btn-primary" id="btn-new-bill-from-history">+ New Bill</button>
      `
    );

    const container = document.getElementById('view-container');
    container.innerHTML = `
      <div class="filter-bar">
        <input id="bills-search" class="input input-grow" placeholder="Search bill no, customer name, or mobile..." value="${esc(this.filters.q)}" />
        <select id="bills-status" class="select">
          <option value="all" ${this.filters.status === 'all' ? 'selected' : ''}>All Status</option>
          <option value="due" ${this.filters.status === 'due' ? 'selected' : ''}>Pending Due (Partial/Unpaid)</option>
          <option value="Paid" ${this.filters.status === 'Paid' ? 'selected' : ''}>Paid</option>
          <option value="Partial" ${this.filters.status === 'Partial' ? 'selected' : ''}>Partial Due</option>
          <option value="Unpaid" ${this.filters.status === 'Unpaid' ? 'selected' : ''}>Unpaid</option>
        </select>
        <select id="bills-mode" class="select">
          <option value="all" ${this.filters.mode === 'all' ? 'selected' : ''}>All Modes</option>
          <option value="Cash" ${this.filters.mode === 'Cash' ? 'selected' : ''}>Cash</option>
          <option value="UPI" ${this.filters.mode === 'UPI' ? 'selected' : ''}>UPI</option>
          <option value="Card" ${this.filters.mode === 'Card' ? 'selected' : ''}>Card</option>
          <option value="Mixed" ${this.filters.mode === 'Mixed' ? 'selected' : ''}>Mixed</option>
        </select>
        <input id="bills-from" type="date" class="input" value="${esc(this.filters.from)}" title="From date" />
        <input id="bills-to" type="date" class="input" value="${esc(this.filters.to)}" title="To date" />
      </div>

      <div id="bills-summary" class="summary-strip"></div>
      <div id="bills-table-card" class="card"></div>
    `;

    document.getElementById('btn-new-bill-from-history').addEventListener('click', () => App.navigate('billing'));
    document.getElementById('btn-export-bills').addEventListener('click', () => {
      downloadCsv(
        `krishna-uniforms-bills-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Bill No', 'Date', 'Customer', 'Phone', 'Total', 'Paid', 'Due', 'Mode', 'Status'],
        this.bills.map((b) => [b.invoice_no, b.created_at, b.customer_name, b.customer_phone, b.grand_total, b.paid_amount, b.due_amount, b.payment_mode, b.payment_status])
      );
      UI.toast('Bills CSV downloaded', 'success');
    });

    const debounce = (() => {
      let t;
      return (val) => {
        clearTimeout(t);
        t = setTimeout(() => {
          this.filters.q = val;
          this.loadTable();
        }, 180);
      };
    })();

    document.getElementById('bills-search').addEventListener('input', (e) => debounce(e.target.value));
    document.getElementById('bills-status').addEventListener('change', (e) => { this.filters.status = e.target.value; this.loadTable(); });
    document.getElementById('bills-mode').addEventListener('change', (e) => { this.filters.mode = e.target.value; this.loadTable(); });
    document.getElementById('bills-from').addEventListener('change', (e) => { this.filters.from = e.target.value; this.loadTable(); });
    document.getElementById('bills-to').addEventListener('change', (e) => { this.filters.to = e.target.value; this.loadTable(); });

    await this.loadTable();
  },

  async loadTable() {
    const res = await API.getBills(this.filters);
    this.bills = res.bills || [];
    const sum = res.summary || { total_sales: 0, total_collected: 0, total_due: 0, count: 0 };

    document.getElementById('bills-summary').innerHTML = `
      <div class="summary-tile">
        <div class="summary-tile-label">Total Sales (${sum.count} bills)</div>
        <div class="summary-tile-val" style="color:var(--navy);">${fmtMoney(sum.total_sales)}</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Amount Collected</div>
        <div class="summary-tile-val" style="color:var(--green);">${fmtMoney(sum.total_collected)}</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Pending Dues</div>
        <div class="summary-tile-val" style="color:${sum.total_due > 0.009 ? 'var(--red)' : 'var(--ink-muted)'};">${fmtMoney(sum.total_due)}</div>
      </div>
    `;

    const card = document.getElementById('bills-table-card');
    if (this.bills.length === 0) {
      card.innerHTML = `<div class="empty-state"><h3>No bills found</h3><p>Create your first customer bill or adjust your filters.</p></div>`;
      return;
    }

    card.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Bill No</th>
              <th>Date</th>
              <th>Customer</th>
              <th class="right">Total</th>
              <th class="right">Paid</th>
              <th class="right">Due</th>
              <th class="center">Mode</th>
              <th class="center">Status</th>
              <th class="right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${this.bills.map((b) => `
              <tr>
                <td class="mono"><strong>${esc(b.invoice_no)}</strong></td>
                <td style="white-space:nowrap;">${fmtDate(b.created_at)}</td>
                <td>
                  <div class="cell-main">${esc(b.customer_name)}</div>
                  <div class="cell-sub">${b.customer_phone ? esc(b.customer_phone) : `${b.item_count} item(s)`}</div>
                </td>
                <td class="right mono"><strong>${fmtMoney(b.grand_total)}</strong></td>
                <td class="right mono" style="color:var(--green);">${fmtMoney(b.paid_amount)}</td>
                <td class="right mono" style="color:${b.due_amount > 0.009 ? 'var(--red)' : 'var(--ink-muted)'};font-weight:${b.due_amount > 0.009 ? 700 : 400};">
                  ${fmtMoney(b.due_amount)}
                </td>
                <td class="center"><span class="badge badge-neutral">${esc(b.payment_mode)}</span></td>
                <td class="center">${statusBadge(b.payment_status)}</td>
                <td class="right">
                  <div class="row-actions">
                    ${b.due_amount > 0.009 ? `<button class="btn btn-xs btn-success" data-pay="${b.id}">Collect Due</button>` : ''}
                    <button class="btn btn-xs" data-view="${b.id}">View / Print</button>
                    <button class="btn btn-xs btn-danger" data-del="${b.id}" title="Cancel bill & restore stock">&times;</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    card.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => Receipts.openPreview(Number(btn.dataset.view)));
    });
    card.querySelectorAll('[data-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = this.bills.find((x) => x.id === Number(btn.dataset.pay));
        if (b) this.openCollectDueModal(b, () => this.loadTable());
      });
    });
    card.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = this.bills.find((x) => x.id === Number(btn.dataset.del));
        if (!b) return;
        UI.confirm(
          `Cancel Bill ${b.invoice_no}?`,
          `This permanently deletes the bill for ${b.customer_name} and restores all sold uniform quantities back into school stock.`,
          async () => {
            await API.deleteBill(b.id, true);
            UI.toast(`Bill ${b.invoice_no} cancelled & stock restored`, 'success');
            await App.refreshBadges();
            this.loadTable();
          },
          'Cancel Bill & Restock'
        );
      });
    });
  },

  openCollectDueModal(bill, onSaved = null) {
    const bodyHtml = `
      <div style="background:var(--surface-alt);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;margin-bottom:14px;">
        <div style="font-weight:700;">${esc(bill.invoice_no)} &mdash; ${esc(bill.customer_name)}</div>
        <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:2px;">
          Bill Total: <strong class="mono">${fmtMoney(bill.grand_total)}</strong> &middot;
          Already Paid: <strong class="mono">${fmtMoney(bill.paid_amount)}</strong> &middot;
          Balance Due: <strong class="mono" style="color:var(--red);">${fmtMoney(bill.due_amount)}</strong>
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="pay-amt">Amount Received (${esc(currencySymbol())})</label>
          <input id="pay-amt" type="number" step="0.01" min="0.01" max="${esc(bill.due_amount)}" class="input mono" value="${esc(bill.due_amount)}" />
        </div>
        <div class="field">
          <label for="pay-mode">Payment Mode</label>
          <select id="pay-mode" class="select">
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>
        </div>
        <div class="field full">
          <label for="pay-note">Note (optional)</label>
          <input id="pay-note" class="input" placeholder="e.g. Received via PhonePe" />
        </div>
      </div>
    `;

    const footerHtml = `
      <button class="btn" id="btn-cancel-pay">Cancel</button>
      <button class="btn btn-success" id="btn-save-pay">Record Payment</button>
    `;

    UI.openModal('Collect Pending Due', bodyHtml, footerHtml);
    document.getElementById('btn-cancel-pay').addEventListener('click', UI.closeModal);
    document.getElementById('btn-save-pay').addEventListener('click', async () => {
      try {
        await API.payBill(bill.id, {
          amount: Number(document.getElementById('pay-amt').value) || 0,
          mode: document.getElementById('pay-mode').value,
          note: document.getElementById('pay-note').value.trim(),
        });
        UI.toast('Due payment recorded!', 'success');
        UI.closeModal();
        if (onSaved) onSaved();
      } catch (err) {
        UI.toast(err.message, 'error');
      }
    });
  },
};
