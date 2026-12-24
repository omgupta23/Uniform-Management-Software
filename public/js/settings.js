const SettingsView = {
  async render() {
    const s = await API.getSettings();
    AppState.settings = s;

    UI.setHeader(
      'Shop Settings',
      'Update shop details printed on invoices & receipts, invoice prefix, and database backups',
      ''
    );

    const container = document.getElementById('view-container');
    container.innerHTML = `
      <div class="dash-grid">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Shop Profile &amp; Bill Details</h3>
              <div class="card-sub">Printed automatically on A4, A5, Thermal receipts, and WhatsApp bills</div>
            </div>
          </div>
          <div class="card-body">
            <form id="settings-form" class="form-grid">
              <div class="field full">
                <label for="st-name">Shop Name *</label>
                <input id="st-name" class="input" required value="${esc(s.shop_name)}" />
              </div>
              <div class="field full">
                <label for="st-tagline">Tagline / Subtitle</label>
                <input id="st-tagline" class="input" value="${esc(s.tagline)}" />
              </div>
              <div class="field full">
                <label for="st-address">Shop Address</label>
                <textarea id="st-address" class="textarea" rows="2">${esc(s.address)}</textarea>
              </div>
              <div class="field">
                <label for="st-phone">Phone / WhatsApp</label>
                <input id="st-phone" class="input mono" value="${esc(s.phone)}" />
              </div>
              <div class="field">
                <label for="st-email">Email (optional)</label>
                <input id="st-email" type="email" class="input" value="${esc(s.email)}" />
              </div>
              <div class="field">
                <label for="st-prefix">Bill Number Prefix</label>
                <input id="st-prefix" class="input mono" value="${esc(s.invoice_prefix)}" placeholder="KU-" />
                <span class="field-hint">Next bills look like ${esc(s.invoice_prefix || 'KU-')}0004</span>
              </div>
              <div class="field">
                <label for="st-low">Default Low-Stock Alert Qty</label>
                <input id="st-low" type="number" min="0" class="input mono" value="${esc(s.default_low_stock)}" />
              </div>
              <div class="field full">
                <label for="st-footer">Bill Footer / Exchange Note</label>
                <textarea id="st-footer" class="textarea" rows="2">${esc(s.footer_note)}</textarea>
              </div>
              <div class="field full" style="display:flex;justify-content:flex-end;">
                <button type="submit" class="btn btn-primary" id="btn-save-settings">Save Shop Settings</button>
              </div>
            </form>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px;">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Backup &amp; Restore (MongoDB)</h3>
                <div class="card-sub">Keep a safe JSON copy of all schools, stock, customers, and bills</div>
              </div>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
              <a class="btn btn-primary" href="/api/backup/json" download>Download Full JSON Backup (.json)</a>
              <label class="btn" style="cursor:pointer;">
                Restore From JSON Backup
                <input id="input-restore-json" type="file" accept="application/json,.json" style="display:none;" />
              </label>
              <p class="field-hint" style="margin:4px 0 0;">All data is stored in MongoDB database <code>krishna_uniforms</code>. You can also inspect it anytime in <strong>MongoDB Compass</strong>.</p>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Sample Data Management</h3>
                <div class="card-sub">Ready to enter your real shop stock?</div>
              </div>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
              <button class="btn btn-danger" id="btn-clear-all-data">Clear All Schools, Stock &amp; Bills</button>
              <button class="btn" id="btn-load-sample">Load Sample Demo Data</button>
              <p class="field-hint" style="margin:4px 0 0;">Clearing removes sample schools/stock/bills while keeping your shop profile intact.</p>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const updated = await API.saveSettings({
          shop_name: document.getElementById('st-name').value.trim(),
          tagline: document.getElementById('st-tagline').value.trim(),
          address: document.getElementById('st-address').value.trim(),
          phone: document.getElementById('st-phone').value.trim(),
          email: document.getElementById('st-email').value.trim(),
          invoice_prefix: document.getElementById('st-prefix').value.trim() || 'KU-',
          default_low_stock: document.getElementById('st-low').value.trim() || '5',
          footer_note: document.getElementById('st-footer').value.trim(),
        });
        AppState.settings = updated;
        document.getElementById('brand-shop-name').textContent = updated.shop_name || 'Krishna Uniforms';
        document.title = `${updated.shop_name || 'Krishna Uniforms'} — Inventory, Schools & Billing`;
        UI.toast('Shop settings saved!', 'success');
      } catch (err) {
        UI.toast(err.message, 'error');
      }
    });

    document.getElementById('btn-clear-all-data').addEventListener('click', () => {
      UI.confirm(
        'Clear all schools, stock, and bills?',
        'Please download a backup first if you have real records. This resets bill counter to 0 while keeping your shop profile.',
        async () => {
          await API.clearAllData();
          UI.toast('All records cleared. Ready for your real shop data!', 'success');
          await App.refreshBadges();
          this.render();
        },
        'Clear Everything'
      );
    });

    document.getElementById('btn-load-sample').addEventListener('click', async () => {
      try {
        await API.seedSampleData();
        UI.toast('Sample schools, stock & bills loaded', 'success');
        await App.refreshBadges();
      } catch (err) {
        UI.toast(err.message, 'error');
      }
    });

    document.getElementById('input-restore-json').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        UI.confirm(
          'Restore from JSON backup?',
          `This replaces current MongoDB records with the backup from "${file.name}" (${(parsed.schools || []).length} schools, ${(parsed.items || []).length} items, ${(parsed.bills || []).length} bills).`,
          async () => {
            const res = await API.restoreBackup(parsed);
            UI.toast(res.message || 'Backup restored!', 'success');
            AppState.settings = await API.getSettings();
            document.getElementById('brand-shop-name').textContent = AppState.settings.shop_name || 'Krishna Uniforms';
            await App.refreshBadges();
            this.render();
          },
          'Restore Backup'
        );
      } catch (err) {
        UI.toast('Could not read backup JSON file: ' + err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });
  },
};
