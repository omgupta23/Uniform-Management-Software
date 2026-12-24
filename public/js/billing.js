const BillingView = {
  preselectSchoolId: null,
  selectedSchoolId: 'all',
  searchQuery: '',
  catalog: [],
  schools: [],
  cart: [], // { item_id, school_name, item_label, size, color_house, unit_price, max_stock, qty, discount_type, discount_value }
  billDiscountType: 'flat',
  billDiscountValue: 0,
  paymentMode: 'Cash',
  paidTouched: false,
  paidAmount: 0,
  customerName: '',
  customerPhone: '',
  note: '',

  async render() {
    this.schools = await API.getSchools();
    if (this.preselectSchoolId !== null) {
      this.selectedSchoolId = String(this.preselectSchoolId);
      this.preselectSchoolId = null;
    }

    UI.setHeader(
      'New Customer Bill',
      'Create plain retail bills (no GST), apply discounts, track Cash / UPI / Card & dues',
      `<button class="btn" id="btn-add-custom-line">+ Custom Item</button>`
    );

    const container = document.getElementById('view-container');
    container.innerHTML = `
      <div class="pos-layout">
        <!-- Left: School Uniform Picker -->
        <section class="card">
          <div class="card-body">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="pos-search" class="input input-grow" placeholder="Search shirt, pant, size, color..." value="${esc(this.searchQuery)}" />
              <select id="pos-school" class="select">
                <option value="all">All Schools</option>
                ${this.schools.map((s) => `<option value="${s.id}" ${String(this.selectedSchoolId) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div id="pos-catalog-grid" class="pos-catalog-grid"></div>
          </div>
        </section>

        <!-- Right: Live Bill Cart -->
        <section class="card pos-cart-card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Current Bill</h3>
              <div class="card-sub">No GST &middot; Plain retail invoice</div>
            </div>
            <button class="btn btn-xs btn-ghost" id="btn-clear-cart">Clear</button>
          </div>
          <div class="card-body">
            <div class="form-grid" style="gap:10px;">
              <div class="field">
                <label for="bill-cust-name">Customer Name</label>
                <input id="bill-cust-name" class="input" placeholder="Walk-in Customer" value="${esc(this.customerName)}" />
              </div>
              <div class="field">
                <label for="bill-cust-phone">Mobile (WhatsApp)</label>
                <input id="bill-cust-phone" class="input mono" placeholder="10-digit mobile" value="${esc(this.customerPhone)}" />
              </div>
            </div>

            <div id="cart-lines" class="cart-lines"></div>

            <div class="totals-box">
              <div class="total-row">
                <span>Subtotal</span>
                <span id="tot-subtotal" class="mono">₹0</span>
              </div>
              <div class="total-row">
                <span>Item Discounts</span>
                <span id="tot-item-disc" class="mono">₹0</span>
              </div>
              <div class="total-row">
                <span>Bill Discount</span>
                <span class="mini-disc">
                  <input id="bill-disc-val" type="number" min="0" step="0.01" value="${this.billDiscountValue || ''}" placeholder="0" />
                  <select id="bill-disc-type">
                    <option value="flat" ${this.billDiscountType === 'flat' ? 'selected' : ''}>${esc(currencySymbol())}</option>
                    <option value="percent" ${this.billDiscountType === 'percent' ? 'selected' : ''}>%</option>
                  </select>
                </span>
              </div>
              <div class="total-row grand">
                <span>Grand Total</span>
                <span id="tot-grand" class="mono">₹0</span>
              </div>
              <div class="total-row" id="tot-balance-row">
                <span>Balance Due</span>
                <span id="tot-due" class="mono">₹0</span>
              </div>
            </div>

            <div class="field" style="margin-bottom:10px;">
              <label>Payment Mode</label>
              <div class="mode-pills">
                ${['Cash', 'UPI', 'Card'].map((m) => `
                  <button type="button" class="mode-pill ${this.paymentMode === m ? 'active' : ''}" data-mode="${m}">${m}</button>
                `).join('')}
              </div>
            </div>

            <div class="form-grid" style="gap:10px;margin-bottom:12px;">
              <div class="field">
                <label for="bill-paid-amt">Amount Paid Now (${esc(currencySymbol())})</label>
                <input id="bill-paid-amt" type="number" min="0" step="0.01" class="input mono" />
              </div>
              <div class="field">
                <label for="bill-note">Bill Note (optional)</label>
                <input id="bill-note" class="input" placeholder="e.g. Balance Friday" value="${esc(this.note)}" />
              </div>
            </div>

            <button class="btn btn-primary btn-block" style="height:42px;font-size:14px;" id="btn-save-bill">
              Save Bill &amp; Print / Share
            </button>
          </div>
        </section>
      </div>
    `;

    this.bindEvents();
    await this.loadCatalog();
    this.renderCart();
  },

  bindEvents() {
    document.getElementById('pos-school').addEventListener('change', (e) => {
      this.selectedSchoolId = e.target.value;
      this.loadCatalog();
    });

    const debounce = (() => {
      let t;
      return (val) => {
        clearTimeout(t);
        t = setTimeout(() => {
          this.searchQuery = val;
          this.loadCatalog();
        }, 150);
      };
    })();
    document.getElementById('pos-search').addEventListener('input', (e) => debounce(e.target.value));

    document.getElementById('bill-cust-name').addEventListener('input', (e) => { this.customerName = e.target.value; });
    document.getElementById('bill-cust-phone').addEventListener('input', (e) => { this.customerPhone = e.target.value; });
    document.getElementById('bill-note').addEventListener('input', (e) => { this.note = e.target.value; });

    document.getElementById('bill-disc-val').addEventListener('input', (e) => {
      this.billDiscountValue = Math.max(0, Number(e.target.value) || 0);
      this.updateTotals();
    });
    document.getElementById('bill-disc-type').addEventListener('change', (e) => {
      this.billDiscountType = e.target.value;
      this.updateTotals();
    });

    document.querySelectorAll('.mode-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.paymentMode = btn.dataset.mode;
        document.querySelectorAll('.mode-pill').forEach((el) => el.classList.toggle('active', el === btn));
      });
    });

    document.getElementById('bill-paid-amt').addEventListener('input', (e) => {
      this.paidTouched = true;
      this.paidAmount = Math.max(0, Number(e.target.value) || 0);
      this.updateTotals();
    });

    document.getElementById('btn-clear-cart').addEventListener('click', () => {
      this.cart = [];
      this.billDiscountValue = 0;
      this.paidTouched = false;
      this.customerName = '';
      this.customerPhone = '';
      this.note = '';
      document.getElementById('bill-cust-name').value = '';
      document.getElementById('bill-cust-phone').value = '';
      document.getElementById('bill-note').value = '';
      document.getElementById('bill-disc-val').value = '';
      this.renderCart();
      this.renderCatalogCards();
      App.refreshCartBadge();
    });

    document.getElementById('btn-add-custom-line').addEventListener('click', () => this.openCustomLineModal());
    document.getElementById('btn-save-bill').addEventListener('click', () => this.submitBill());
  },

  async loadCatalog() {
    this.catalog = await API.getItems({
      school_id: this.selectedSchoolId,
      q: this.searchQuery,
    });
    this.renderCatalogCards();
  },

  renderCatalogCards() {
    const grid = document.getElementById('pos-catalog-grid');
    if (!grid) return;

    if (this.catalog.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No uniform items match this filter.</p></div>`;
      return;
    }

    const inCartMap = new Map(this.cart.filter((c) => c.item_id).map((c) => [c.item_id, c.qty]));

    grid.innerHTML = this.catalog.map((it) => {
      const qtyInCart = inCartMap.get(it.id) || 0;
      const out = it.stock_qty <= 0;
      return `
        <button class="pos-item ${qtyInCart > 0 ? 'in-cart' : ''}" data-add-id="${it.id}" ${out ? 'disabled' : ''}>
          <div class="pos-item-school">
            <span class="school-dot" style="background:${esc(it.color_tag || '#1B2E4B')};margin-right:2px;"></span>
            <span>${esc(it.short_code || it.school_name)}</span>
          </div>
          <div class="pos-item-title">${esc(it.item_name || it.item_type)}</div>
          <div class="pos-item-meta">Size <strong>${esc(it.size)}</strong> &middot; ${esc(it.color_house)}</div>
          <div class="pos-item-foot">
            <span class="pos-item-price">${fmtMoney(it.sell_price)}</span>
            <span class="badge ${out ? 'badge-red' : (it.stock_qty <= it.low_stock_threshold ? 'badge-amber' : 'badge-green')}">
              ${qtyInCart > 0 ? `${qtyInCart} in bill` : (out ? 'Out' : `${it.stock_qty} left`)}
            </span>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-add-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = this.catalog.find((x) => x.id === Number(btn.dataset.addId));
        if (it) this.addToCart(it);
      });
    });
  },

  addToCart(item) {
    const existing = this.cart.find((c) => c.item_id === item.id);
    if (existing) {
      if (existing.qty >= item.stock_qty) {
        UI.toast(`Only ${item.stock_qty} pcs available in stock`, 'error');
        return;
      }
      existing.qty += 1;
    } else {
      this.cart.push({
        item_id: item.id,
        school_name: item.school_name,
        item_label: item.item_name || item.item_type,
        size: item.size,
        color_house: item.color_house,
        unit_price: Number(item.sell_price) || 0,
        max_stock: item.stock_qty,
        qty: 1,
        discount_type: 'flat',
        discount_value: 0,
      });
    }
    this.renderCart();
    this.renderCatalogCards();
    App.refreshCartBadge();
  },

  openCustomLineModal() {
    const bodyHtml = `
      <div class="form-grid">
        <div class="field full">
          <label for="cl-label">Item Name *</label>
          <input id="cl-label" class="input" placeholder="e.g. Custom Alteration / Name Badge" />
        </div>
        <div class="field">
          <label for="cl-school">School / Label</label>
          <input id="cl-school" class="input" value="General" />
        </div>
        <div class="field">
          <label for="cl-size">Size</label>
          <input id="cl-size" class="input" value="-" />
        </div>
        <div class="field">
          <label for="cl-price">Rate (${esc(currencySymbol())}) *</label>
          <input id="cl-price" type="number" min="0" step="0.01" class="input mono" placeholder="0" />
        </div>
        <div class="field">
          <label for="cl-qty">Qty</label>
          <input id="cl-qty" type="number" min="1" class="input mono" value="1" />
        </div>
      </div>
    `;
    const footerHtml = `
      <button class="btn" id="btn-cancel-cl">Cancel</button>
      <button class="btn btn-primary" id="btn-add-cl">Add to Bill</button>
    `;
    UI.openModal('Add Custom / Non-Stock Line', bodyHtml, footerHtml);
    document.getElementById('btn-cancel-cl').addEventListener('click', UI.closeModal);
    document.getElementById('btn-add-cl').addEventListener('click', () => {
      const label = document.getElementById('cl-label').value.trim();
      const price = Number(document.getElementById('cl-price').value) || 0;
      if (!label) return UI.toast('Item name is required', 'error');
      this.cart.push({
        item_id: null,
        school_name: document.getElementById('cl-school').value.trim() || 'General',
        item_label: label,
        size: document.getElementById('cl-size').value.trim() || '-',
        color_house: '',
        unit_price: price,
        max_stock: 9999,
        qty: Math.max(1, parseInt(document.getElementById('cl-qty').value, 10) || 1),
        discount_type: 'flat',
        discount_value: 0,
      });
      UI.closeModal();
      this.renderCart();
      App.refreshCartBadge();
    });
  },

  computeLine(line) {
    const gross = Math.round(line.unit_price * line.qty * 100) / 100;
    const val = Math.max(0, Number(line.discount_value) || 0);
    const disc = line.discount_type === 'percent'
      ? Math.round((gross * Math.min(100, val)) / 100 * 100) / 100
      : Math.round(Math.min(gross, val) * 100) / 100;
    return { gross, disc, total: Math.round((gross - disc) * 100) / 100 };
  },

  computeTotals() {
    let subtotal = 0;
    let itemDisc = 0;
    for (const c of this.cart) {
      const l = this.computeLine(c);
      subtotal += l.gross;
      itemDisc += l.disc;
    }
    subtotal = Math.round(subtotal * 100) / 100;
    itemDisc = Math.round(itemDisc * 100) / 100;
    const afterItem = Math.max(0, subtotal - itemDisc);
    const billDiscVal = Math.max(0, Number(this.billDiscountValue) || 0);
    const billDisc = this.billDiscountType === 'percent'
      ? Math.round((afterItem * Math.min(100, billDiscVal)) / 100 * 100) / 100
      : Math.round(Math.min(afterItem, billDiscVal) * 100) / 100;
    const grand = Math.max(0, Math.round((afterItem - billDisc) * 100) / 100);
    return { subtotal, itemDisc, billDisc, grand };
  },

  renderCart() {
    const wrap = document.getElementById('cart-lines');
    if (!wrap) return;

    if (this.cart.length === 0) {
      wrap.innerHTML = `
        <div class="empty-state" style="padding:22px 10px;">
          <p style="margin:0;">Tap any school uniform item on the left to add it to this bill.</p>
        </div>
      `;
      this.updateTotals();
      return;
    }

    wrap.innerHTML = this.cart.map((c, idx) => {
      const l = this.computeLine(c);
      return `
        <div class="cart-line" data-idx="${idx}">
          <div class="cart-line-top">
            <div style="min-width:0;">
              <div class="cart-line-title">${esc(c.item_label)} (${esc(c.size)})</div>
              <div class="cart-line-sub">${esc(c.school_name)}${c.color_house ? ` &middot; ${esc(c.color_house)}` : ''} &middot; ${fmtMoney(c.unit_price)} ea</div>
            </div>
            <button class="btn btn-xs btn-ghost" data-remove="${idx}" title="Remove">&times;</button>
          </div>
          <div class="cart-line-bottom">
            <div class="qty-control">
              <button class="qty-btn" data-dec="${idx}">&minus;</button>
              <span class="qty-val">${c.qty}</span>
              <button class="qty-btn" data-inc="${idx}">+</button>
            </div>
            <div class="mini-disc" title="Item discount">
              <span style="font-size:11px;color:var(--ink-muted);">Disc</span>
              <input data-disc-val="${idx}" type="number" min="0" step="0.01" value="${c.discount_value || ''}" placeholder="0" />
              <select data-disc-type="${idx}">
                <option value="flat" ${c.discount_type === 'flat' ? 'selected' : ''}>${esc(currencySymbol())}</option>
                <option value="percent" ${c.discount_type === 'percent' ? 'selected' : ''}>%</option>
              </select>
            </div>
            <div class="mono" style="font-weight:700;color:var(--navy);" data-line-total="${idx}">${fmtMoney(l.total)}</div>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cart.splice(Number(btn.dataset.remove), 1);
        this.renderCart();
        this.renderCatalogCards();
        App.refreshCartBadge();
      });
    });
    wrap.querySelectorAll('[data-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.dec);
        if (this.cart[idx].qty > 1) this.cart[idx].qty -= 1;
        else this.cart.splice(idx, 1);
        this.renderCart();
        this.renderCatalogCards();
        App.refreshCartBadge();
      });
    });
    wrap.querySelectorAll('[data-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.inc);
        const item = this.cart[idx];
        if (item.qty >= item.max_stock) {
          UI.toast(`Only ${item.max_stock} pcs available`, 'error');
          return;
        }
        item.qty += 1;
        this.renderCart();
        this.renderCatalogCards();
        App.refreshCartBadge();
      });
    });
    wrap.querySelectorAll('[data-disc-val]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.discVal);
        this.cart[idx].discount_value = Math.max(0, Number(inp.value) || 0);
        const lt = wrap.querySelector(`[data-line-total="${idx}"]`);
        if (lt) lt.textContent = fmtMoney(this.computeLine(this.cart[idx]).total);
        this.updateTotals();
      });
    });
    wrap.querySelectorAll('[data-disc-type]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.discType);
        this.cart[idx].discount_type = sel.value;
        const lt = wrap.querySelector(`[data-line-total="${idx}"]`);
        if (lt) lt.textContent = fmtMoney(this.computeLine(this.cart[idx]).total);
        this.updateTotals();
      });
    });

    this.updateTotals();
  },

  updateTotals() {
    const t = this.computeTotals();
    document.getElementById('tot-subtotal').textContent = fmtMoney(t.subtotal);
    document.getElementById('tot-item-disc').textContent = t.itemDisc > 0 ? `-${fmtMoney(t.itemDisc)}` : fmtMoney(0);
    document.getElementById('tot-grand').textContent = fmtMoney(t.grand);

    const paidInput = document.getElementById('bill-paid-amt');
    if (!this.paidTouched) {
      this.paidAmount = t.grand;
      if (paidInput) paidInput.value = t.grand;
    }

    const paidClamped = Math.min(t.grand, Math.max(0, this.paidAmount));
    const due = Math.max(0, Math.round((t.grand - paidClamped) * 100) / 100);
    const balRow = document.getElementById('tot-balance-row');
    const dueEl = document.getElementById('tot-due');
    if (balRow && dueEl) {
      balRow.className = `total-row ${due > 0.009 ? 'due' : 'settled'}`;
      dueEl.textContent = due > 0.009 ? `${fmtMoney(due)} due` : 'Paid in full';
    }
  },

  async submitBill() {
    if (this.cart.length === 0) {
      UI.toast('Please add at least one uniform item to create a bill', 'error');
      return;
    }
    const t = this.computeTotals();
    const saveBtn = document.getElementById('btn-save-bill');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving bill...';

    try {
      const payload = {
        customer_name: this.customerName.trim() || 'Walk-in Customer',
        customer_phone: this.customerPhone.trim(),
        items: this.cart.map((c) => ({
          item_id: c.item_id,
          school_name: c.school_name,
          item_label: c.item_label,
          size: c.size,
          color_house: c.color_house,
          qty: c.qty,
          unit_price: c.unit_price,
          discount_type: c.discount_type,
          discount_value: c.discount_value,
        })),
        bill_discount_type: this.billDiscountType,
        bill_discount_value: this.billDiscountValue,
        payment_mode: this.paymentMode,
        paid_amount: Math.min(t.grand, Math.max(0, this.paidAmount)),
        note: this.note.trim(),
      };

      const bill = await API.createBill(payload);
      UI.toast(`Bill ${bill.invoice_no} saved & stock updated!`, 'success');

      // Reset cart for next customer
      this.cart = [];
      this.billDiscountValue = 0;
      this.paidTouched = false;
      this.customerName = '';
      this.customerPhone = '';
      this.note = '';
      await App.refreshBadges();
      await this.render();

      // Open receipt preview immediately (A4 / A5 / Thermal / WhatsApp)
      Receipts.openPreview(bill);
    } catch (err) {
      UI.toast(err.message, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Bill & Print / Share';
    }
  },
};
