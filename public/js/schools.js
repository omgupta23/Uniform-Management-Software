const SchoolsView = {
  selectedSchoolId: null,
  schools: [],

  async render() {
    this.schools = await API.getSchools();
    if (this.selectedSchoolId) {
      const stillExists = this.schools.find((s) => s.id === this.selectedSchoolId);
      if (stillExists) {
        return this.renderSchoolDetail(stillExists);
      }
      this.selectedSchoolId = null;
    }
    return this.renderSchoolList();
  },

  renderSchoolList() {
    UI.setHeader(
      'Schools & Stock',
      'Add schools and manage uniform items & sizes specifically for each school',
      `<button class="btn btn-primary" id="btn-add-school">+ Add School</button>`
    );

    const container = document.getElementById('view-container');
    if (this.schools.length === 0) {
      container.innerHTML = `
        <div class="card">
          <div class="empty-state">
            <h3>No schools added yet</h3>
            <p>Start by adding a school (for example, St. Xavier High School or DPS), then add its uniform items and sizes.</p>
            <button class="btn btn-primary" id="btn-empty-add-school">+ Add Your First School</button>
          </div>
        </div>
      `;
      document.getElementById('btn-add-school')?.addEventListener('click', () => this.openSchoolModal());
      document.getElementById('btn-empty-add-school')?.addEventListener('click', () => this.openSchoolModal());
      return;
    }

    container.innerHTML = `
      <div class="schools-grid">
        ${this.schools.map((s) => `
          <article class="school-card">
            <div class="school-card-top">
              <div class="school-monogram" style="background:${esc(s.color_tag || '#1B2E4B')}">
                ${esc((s.short_code || s.name.slice(0, 2)).slice(0, 4).toUpperCase())}
              </div>
              <div class="school-meta">
                <h3 class="school-name">${esc(s.name)}</h3>
                <div class="school-area">
                  ${s.area ? esc(s.area) : 'School Uniform Account'}
                  ${s.contact_name ? ` &middot; ${esc(s.contact_name)}` : ''}
                </div>
              </div>
              <button class="icon-btn" data-edit-school="${s.id}" title="Edit school">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            </div>

            ${s.uniform_note ? `<div class="school-note">${esc(s.uniform_note)}</div>` : ''}

            <div class="school-metrics">
              <div>
                <div class="school-metric-val">${s.sku_count}</div>
                <div class="school-metric-lbl">Items / Sizes</div>
              </div>
              <div>
                <div class="school-metric-val">${s.total_units}</div>
                <div class="school-metric-lbl">Total Pcs</div>
              </div>
              <div>
                <div class="school-metric-val" style="color:${s.low_count > 0 ? 'var(--red)' : 'var(--green)'}">
                  ${s.low_count > 0 ? `${s.low_count} low` : 'OK'}
                </div>
                <div class="school-metric-lbl">Stock Health</div>
              </div>
            </div>

            <div class="school-card-actions">
              <button class="btn btn-primary btn-sm" style="flex:1;" data-open-school="${s.id}">Manage Stock</button>
              <button class="btn btn-sm" data-bill-school="${s.id}">Bill</button>
            </div>
          </article>
        `).join('')}
      </div>
    `;

    document.getElementById('btn-add-school')?.addEventListener('click', () => this.openSchoolModal());
    container.querySelectorAll('[data-open-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSchoolId = Number(btn.dataset.openSchool);
        this.render();
      });
    });
    container.querySelectorAll('[data-edit-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const school = this.schools.find((s) => s.id === Number(btn.dataset.editSchool));
        if (school) this.openSchoolModal(school);
      });
    });
    container.querySelectorAll('[data-bill-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        BillingView.preselectSchoolId = Number(btn.dataset.billSchool);
        App.navigate('billing');
      });
    });
  },

  async renderSchoolDetail(school) {
    UI.setHeader(
      school.name,
      `${school.area || 'School catalog'} · ${school.total_units} total pieces in stock`,
      `
        <button class="btn" id="btn-bill-this-school">Bill This School</button>
        <button class="btn" id="btn-bulk-school-item">+ Bulk Add Sizes</button>
        <button class="btn btn-primary" id="btn-add-school-item">+ Add Uniform Item</button>
      `
    );

    const items = await API.getItems({ school_id: school.id });
    const container = document.getElementById('view-container');

    const totalCost = items.reduce((sum, i) => sum + i.stock_qty * i.buy_price, 0);
    const totalRetail = items.reduce((sum, i) => sum + i.stock_qty * i.sell_price, 0);
    const lowCount = items.filter((i) => i.stock_qty <= i.low_stock_threshold).length;

    container.innerHTML = `
      <button class="back-link" id="btn-back-schools">&larr; All Schools</button>

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;">
          <div style="display:flex;align-items:center;gap:14px;">
            <div class="school-monogram" style="width:48px;height:48px;background:${esc(school.color_tag || '#1B2E4B')}">
              ${esc((school.short_code || school.name.slice(0, 2)).slice(0, 4).toUpperCase())}
            </div>
            <div>
              <div style="font-size:16px;font-weight:800;color:var(--ink);">${esc(school.name)}</div>
              <div style="font-size:12.5px;color:var(--ink-secondary);">
                ${school.area ? esc(school.area) : 'No area specified'}
                ${school.contact_name ? ` &middot; Contact: ${esc(school.contact_name)}` : ''}
                ${school.contact_phone ? ` (${esc(school.contact_phone)})` : ''}
              </div>
              ${school.uniform_note ? `<div style="font-size:12px;color:var(--ink-muted);margin-top:2px;">${esc(school.uniform_note)}</div>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-sm" id="btn-edit-detail-school">Edit School</button>
            <button class="btn btn-danger btn-sm" id="btn-delete-detail-school">Delete School</button>
          </div>
        </div>
      </div>

      <div class="summary-strip">
        <div class="summary-tile">
          <div class="summary-tile-label">Stock Value (Cost / Retail)</div>
          <div class="summary-tile-val" style="font-size:17px;">${fmtMoney(totalCost)} <span style="color:var(--ink-muted);font-weight:500;">/</span> ${fmtMoney(totalRetail)}</div>
        </div>
        <div class="summary-tile">
          <div class="summary-tile-label">Total Uniform Pieces</div>
          <div class="summary-tile-val">${items.reduce((s, i) => s + i.stock_qty, 0)}</div>
        </div>
        <div class="summary-tile">
          <div class="summary-tile-label">Low / Out Alerts</div>
          <div class="summary-tile-val" style="color:${lowCount > 0 ? 'var(--red)' : 'var(--green)'}">${lowCount}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Uniform Stock Sheet (${items.length} items)</h3>
            <div class="card-sub">Use Restock to add newly arrived pieces or click Edit to change prices and sizes</div>
          </div>
        </div>
        ${items.length === 0 ? `
          <div class="empty-state">
            <h3>No uniform items for ${esc(school.name)} yet</h3>
            <p>Add a single uniform item or add multiple sizes (like Shirt 24, 26, 28, 30, 32) all at once.</p>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <button class="btn" id="btn-empty-bulk">+ Bulk Add Sizes</button>
              <button class="btn btn-primary" id="btn-empty-item">+ Add Uniform Item</button>
            </div>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Uniform Item</th>
                  <th>Size</th>
                  <th>Color / House</th>
                  <th class="right">Buy Price</th>
                  <th class="right">Sell Price</th>
                  <th class="center">Stock Status</th>
                  <th class="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${items.map((it) => `
                  <tr>
                    <td>
                      <div class="cell-main">${esc(it.item_name || it.item_type)}</div>
                      <div class="cell-sub">${esc(it.item_type)}</div>
                    </td>
                    <td class="mono"><strong>${esc(it.size)}</strong></td>
                    <td>${esc(it.color_house)}</td>
                    <td class="right mono">${fmtMoney(it.buy_price)}</td>
                    <td class="right mono"><strong>${fmtMoney(it.sell_price)}</strong></td>
                    <td class="center">${stockBadge(it.stock_qty, it.low_stock_threshold)}</td>
                    <td class="right">
                      <div class="row-actions">
                        <button class="btn btn-xs" data-adjust="${it.id}">Restock</button>
                        <button class="btn btn-xs" data-edit-item="${it.id}">Edit</button>
                        <button class="btn btn-xs btn-ghost" data-history="${it.id}">Log</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    document.getElementById('btn-back-schools').addEventListener('click', () => {
      this.selectedSchoolId = null;
      this.render();
    });
    document.getElementById('btn-bill-this-school').addEventListener('click', () => {
      BillingView.preselectSchoolId = school.id;
      App.navigate('billing');
    });
    document.getElementById('btn-add-school-item').addEventListener('click', () => {
      InventoryView.openItemModal(null, school.id, () => this.render());
    });
    document.getElementById('btn-bulk-school-item').addEventListener('click', () => {
      InventoryView.openBulkModal(school.id, () => this.render());
    });
    document.getElementById('btn-empty-item')?.addEventListener('click', () => {
      InventoryView.openItemModal(null, school.id, () => this.render());
    });
    document.getElementById('btn-empty-bulk')?.addEventListener('click', () => {
      InventoryView.openBulkModal(school.id, () => this.render());
    });
    document.getElementById('btn-edit-detail-school').addEventListener('click', () => {
      this.openSchoolModal(school);
    });
    document.getElementById('btn-delete-detail-school').addEventListener('click', () => {
      UI.confirm(
        `Delete ${school.name}?`,
        `This will also delete all ${items.length} uniform stock items linked to this school. Past bills will keep their printed item names safely.`,
        async () => {
          await API.deleteSchool(school.id);
          UI.toast('School deleted', 'success');
          this.selectedSchoolId = null;
          await App.refreshBadges();
          this.render();
        },
        'Delete School'
      );
    });

    container.querySelectorAll('[data-adjust]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = items.find((i) => i.id === Number(btn.dataset.adjust));
        if (item) InventoryView.openAdjustModal(item, () => this.render());
      });
    });
    container.querySelectorAll('[data-edit-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = items.find((i) => i.id === Number(btn.dataset.editItem));
        if (item) InventoryView.openItemModal(item, school.id, () => this.render());
      });
    });
    container.querySelectorAll('[data-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = items.find((i) => i.id === Number(btn.dataset.history));
        if (item) InventoryView.openHistoryModal(item);
      });
    });
  },

  openSchoolModal(school = null, onSaved = null) {
    const isEdit = !!school;
    let selectedColor = (school && school.color_tag) || SCHOOL_COLORS[0];

    const bodyHtml = `
      <form id="school-form" class="form-grid">
        <div class="field full">
          <label for="sc-name">School Name *</label>
          <input id="sc-name" class="input" required placeholder="e.g. St. Xavier High School" value="${esc(school ? school.name : '')}" />
        </div>
        <div class="field">
          <label for="sc-code">Short Code</label>
          <input id="sc-code" class="input mono" maxlength="6" placeholder="Auto (e.g. SXHS)" value="${esc(school ? school.short_code : '')}" />
        </div>
        <div class="field">
          <label for="sc-area">Area / Location</label>
          <input id="sc-area" class="input" placeholder="e.g. Civil Lines" value="${esc(school ? school.area : '')}" />
        </div>
        <div class="field">
          <label for="sc-contact">Contact Person</label>
          <input id="sc-contact" class="input" placeholder="Optional" value="${esc(school ? school.contact_name : '')}" />
        </div>
        <div class="field">
          <label for="sc-phone">School Phone</label>
          <input id="sc-phone" class="input" placeholder="Optional" value="${esc(school ? school.contact_phone : '')}" />
        </div>
        <div class="field full">
          <label for="sc-note">Uniform Dress Code Note</label>
          <textarea id="sc-note" class="textarea" placeholder="e.g. White shirt, Navy pant/skirt, Red house T-shirt on Wed/Sat">${esc(school ? school.uniform_note : '')}</textarea>
        </div>
        <div class="field full">
          <label>Color Tag</label>
          <div class="color-picker-row">
            ${SCHOOL_COLORS.map((c) => `
              <button type="button" class="swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c}" title="${c}"></button>
            `).join('')}
          </div>
        </div>
      </form>
    `;

    const footerHtml = `
      <button class="btn" id="btn-cancel-school">Cancel</button>
      <button class="btn btn-primary" id="btn-save-school">${isEdit ? 'Save Changes' : 'Add School'}</button>
    `;

    UI.openModal(isEdit ? 'Edit School' : 'Add New School', bodyHtml, footerHtml);

    document.querySelectorAll('.swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        selectedColor = sw.dataset.color;
        document.querySelectorAll('.swatch').forEach((el) => el.classList.toggle('selected', el === sw));
      });
    });

    document.getElementById('btn-cancel-school').addEventListener('click', UI.closeModal);
    document.getElementById('btn-save-school').addEventListener('click', async () => {
      const payload = {
        name: document.getElementById('sc-name').value.trim(),
        short_code: document.getElementById('sc-code').value.trim(),
        area: document.getElementById('sc-area').value.trim(),
        contact_name: document.getElementById('sc-contact').value.trim(),
        contact_phone: document.getElementById('sc-phone').value.trim(),
        uniform_note: document.getElementById('sc-note').value.trim(),
        color_tag: selectedColor,
      };
      if (!payload.name) {
        UI.toast('Please enter a school name', 'error');
        return;
      }
      try {
        if (isEdit) {
          await API.updateSchool(school.id, payload);
          UI.toast('School updated', 'success');
        } else {
          const created = await API.createSchool(payload);
          UI.toast(`Added ${created.name}`, 'success');
        }
        UI.closeModal();
        await App.refreshBadges();
        if (onSaved) onSaved();
        else this.render();
      } catch (err) {
        UI.toast(err.message, 'error');
      }
    });
  },
};
