const InventoryView = {
  filters: { school_id: "all", item_type: "all", status: "all", q: "" },
  schools: [],
  items: [],

  async render() {
    this.schools = await API.getSchools();
    UI.setHeader(
      "All Inventory",
      "Track every school uniform, size, house color, buy/sell price, and low-stock alert",
      `
        <button class="btn" id="btn-export-inv">Export CSV</button>
        <button class="btn" id="btn-bulk-add">+ Bulk Add Sizes</button>
        <button class="btn btn-primary" id="btn-add-item">+ Add Item</button>
      `,
    );

    const container = document.getElementById("view-container");
    container.innerHTML = `
      <div class="filter-bar">
        <input id="inv-search" class="input input-grow" placeholder="Search school, shirt, size, color/house..." value="${esc(this.filters.q)}" />
        <select id="inv-school" class="select">
          <option value="all">All Schools</option>
          ${this.schools.map((s) => `<option value="${s.id}" ${String(this.filters.school_id) === String(s.id) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
        </select>
        <select id="inv-type" class="select">
          <option value="all">All Types</option>
          ${ITEM_TYPES.map((t) => `<option value="${t}" ${this.filters.item_type === t ? "selected" : ""}>${t}</option>`).join("")}
        </select>
        <select id="inv-status" class="select">
          <option value="all" ${this.filters.status === "all" ? "selected" : ""}>All Stock Status</option>
          <option value="alert" ${this.filters.status === "alert" ? "selected" : ""}>Low &amp; Out of Stock</option>
          <option value="low" ${this.filters.status === "low" ? "selected" : ""}>Low Stock Only</option>
          <option value="out" ${this.filters.status === "out" ? "selected" : ""}>Out of Stock Only</option>
          <option value="in" ${this.filters.status === "in" ? "selected" : ""}>Healthy Stock</option>
        </select>
      </div>

      <div id="inv-summary" class="summary-strip"></div>
      <div id="inv-table-card" class="card"></div>
    `;

    document.getElementById("btn-add-item").addEventListener("click", () => {
      if (this.schools.length === 0) {
        UI.toast(
          "Please add a school first before adding uniform items",
          "error",
        );
        App.navigate("schools");
        return;
      }
      this.openItemModal(null, null, () => this.loadTable());
    });

    document.getElementById("btn-bulk-add").addEventListener("click", () => {
      if (this.schools.length === 0) {
        UI.toast("Please add a school first", "error");
        App.navigate("schools");
        return;
      }
      this.openBulkModal(null, () => this.loadTable());
    });

    document.getElementById("btn-export-inv").addEventListener("click", () => {
      downloadCsv(
        `krishna-uniforms-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          "School",
          "Item Type",
          "Item Name",
          "Size",
          "Color/House",
          "Buy Price",
          "Sell Price",
          "Stock Qty",
          "Low Alert",
        ],
        this.items.map((i) => [
          i.school_name,
          i.item_type,
          i.item_name,
          i.size,
          i.color_house,
          i.buy_price,
          i.sell_price,
          i.stock_qty,
          i.low_stock_threshold,
        ]),
      );
      UI.toast("Inventory CSV downloaded", "success");
    });

    const debounceSearch = (() => {
      let t;
      return (val) => {
        clearTimeout(t);
        t = setTimeout(() => {
          this.filters.q = val;
          this.loadTable();
        }, 180);
      };
    })();

    document
      .getElementById("inv-search")
      .addEventListener("input", (e) => debounceSearch(e.target.value));
    document.getElementById("inv-school").addEventListener("change", (e) => {
      this.filters.school_id = e.target.value;
      this.loadTable();
    });
    document.getElementById("inv-type").addEventListener("change", (e) => {
      this.filters.item_type = e.target.value;
      this.loadTable();
    });
    document.getElementById("inv-status").addEventListener("change", (e) => {
      this.filters.status = e.target.value;
      this.loadTable();
    });

    await this.loadTable();
  },

  async loadTable() {
    this.items = await API.getItems(this.filters);
    const totalUnits = this.items.reduce((s, i) => s + i.stock_qty, 0);
    const costVal = this.items.reduce(
      (s, i) => s + i.stock_qty * i.buy_price,
      0,
    );
    const retailVal = this.items.reduce(
      (s, i) => s + i.stock_qty * i.sell_price,
      0,
    );

    document.getElementById("inv-summary").innerHTML = `
      <div class="summary-tile">
        <div class="summary-tile-label">Showing Items / Total Pcs</div>
        <div class="summary-tile-val">${this.items.length} <span style="color:var(--ink-muted);font-weight:500;">/</span> ${totalUnits}</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Cost Stock Value</div>
        <div class="summary-tile-val">${fmtMoney(costVal)}</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Expected Retail Value</div>
        <div class="summary-tile-val" style="color:var(--navy);">${fmtMoney(retailVal)}</div>
      </div>
    `;

    const card = document.getElementById("inv-table-card");
    if (this.items.length === 0) {
      card.innerHTML = `
        <div class="empty-state">
          <h3>No matching uniform items</h3>
          <p>Try clearing filters or add a new uniform item for a school.</p>
        </div>
      `;
      return;
    }

    card.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>School</th>
              <th>Item</th>
              <th>Size</th>
              <th>Color / House</th>
              <th class="right">Buy</th>
              <th class="right">Sell</th>
              <th class="center">Stock</th>
              <th>Stock Added On</th>
              <th class="right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${this.items
              .map(
                (it) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;">
                    <span class="school-dot" style="background:${esc(it.color_tag || "#1B2E4B")}"></span>
                    <span class="cell-main">${esc(it.school_name)}</span>
                  </div>
                </td>
                <td>
                  <div class="cell-main">${esc(it.item_name || it.item_type)}</div>
                  <div class="cell-sub">${esc(it.item_type)}</div>
                </td>
                <td class="mono"><strong>${esc(it.size)}</strong></td>
                <td>${esc(it.color_house)}</td>
                <td class="right mono">${fmtMoney(it.buy_price)}</td>
                <td class="right mono">
                  <strong>${fmtMoney(it.sell_price)}</strong>
                  <div class="cell-sub">+${fmtMoney(it.sell_price - it.buy_price)}</div>
                </td>
                <td class="center">${stockBadge(it.stock_qty, it.low_stock_threshold)}</td>
                <td style="white-space:nowrap;">${it.last_added_at ? fmtDateTime(it.last_added_at) : "-"}</td>
                <td class="right">
                  <div class="row-actions">
                    <button class="btn btn-xs" data-adjust="${it.id}">Restock</button>
                    <button class="btn btn-xs" data-edit="${it.id}">Edit</button>
                    <button class="btn btn-xs btn-ghost" data-history="${it.id}">Log</button>
                  </div>
                </td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    card.querySelectorAll("[data-adjust]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = this.items.find((x) => x.id === Number(btn.dataset.adjust));
        if (it) this.openAdjustModal(it, () => this.loadTable());
      });
    });
    card.querySelectorAll("[data-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = this.items.find((x) => x.id === Number(btn.dataset.edit));
        if (it) this.openItemModal(it, it.school_id, () => this.loadTable());
      });
    });
    card.querySelectorAll("[data-history]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = this.items.find((x) => x.id === Number(btn.dataset.history));
        if (it) this.openHistoryModal(it);
      });
    });
  },

  async openItemModal(item = null, presetSchoolId = null, onSaved = null) {
    const schools = await API.getSchools();
    const isEdit = !!item;
    const defaultLow =
      (AppState.settings && AppState.settings.default_low_stock) || 5;
    const selectedSchoolId = item
      ? item.school_id
      : presetSchoolId || (schools[0] && schools[0].id);

    const bodyHtml = `
      <form id="item-form" class="form-grid">
        <div class="field full">
          <label for="it-school">School *</label>
          <select id="it-school" class="select" required>
            ${schools.map((s) => `<option value="${s.id}" ${Number(selectedSchoolId) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="it-type">Item Type *</label>
          <select id="it-type" class="select">
            ${ITEM_TYPES.map((t) => `<option value="${t}" ${item && item.item_type === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="it-name">Item Name / Description</label>
          <input id="it-name" class="input" placeholder="e.g. Half Sleeve Shirt" value="${esc(item ? item.item_name : "")}" />
        </div>
        <div class="field">
          <label for="it-size">Size *</label>
          <input id="it-size" class="input mono" required placeholder="e.g. 28, 32, M, Free Size" value="${esc(item ? item.size : "")}" />
        </div>
        <div class="field">
          <label for="it-color">Color / House *</label>
          <input id="it-color" class="input" placeholder="e.g. White, Navy Blue, Red House" value="${esc(item ? item.color_house : "")}" />
        </div>
        <div class="field">
          <label for="it-buy">Buy / Cost Price (${esc(currencySymbol())})</label>
          <input id="it-buy" type="number" step="0.01" min="0" class="input mono" value="${esc(item ? item.buy_price : "")}" placeholder="0" />
        </div>
        <div class="field">
          <label for="it-sell">Sell Price (${esc(currencySymbol())}) *</label>
          <input id="it-sell" type="number" step="0.01" min="0" class="input mono" required value="${esc(item ? item.sell_price : "")}" placeholder="0" />
        </div>
        <div class="field">
          <label for="it-qty">Current Stock Qty</label>
          <input id="it-qty" type="number" min="0" class="input mono" value="${esc(item ? item.stock_qty : 0)}" />
        </div>
        <div class="field">
          <label for="it-low">Low-Stock Alert At</label>
          <input id="it-low" type="number" min="0" class="input mono" value="${esc(item ? item.low_stock_threshold : defaultLow)}" />
        </div>
      </form>
    `;

    const footerHtml = `
      ${isEdit ? `<button class="btn btn-danger" style="margin-right:auto;" id="btn-delete-item">Delete</button>` : ""}
      <button class="btn" id="btn-cancel-item">Cancel</button>
      <button class="btn btn-primary" id="btn-save-item">${isEdit ? "Save Item" : "Add to Stock"}</button>
    `;

    UI.openModal(
      isEdit ? "Edit Uniform Item" : "Add Uniform Item",
      bodyHtml,
      footerHtml,
    );

    document
      .getElementById("btn-cancel-item")
      .addEventListener("click", UI.closeModal);
    document
      .getElementById("btn-delete-item")
      ?.addEventListener("click", async () => {
        UI.confirm(
          `Delete ${item.item_name || item.item_type} (Size ${item.size})?`,
          "This removes the item and its stock log from inventory.",
          async () => {
            await API.deleteItem(item.id);
            UI.toast("Item deleted", "success");
            await App.refreshBadges();
            if (onSaved) onSaved();
          },
          "Delete Item",
        );
      });

    document
      .getElementById("btn-save-item")
      .addEventListener("click", async () => {
        const payload = {
          school_id: Number(document.getElementById("it-school").value),
          item_type: document.getElementById("it-type").value,
          item_name:
            document.getElementById("it-name").value.trim() ||
            document.getElementById("it-type").value,
          size: document.getElementById("it-size").value.trim(),
          color_house:
            document.getElementById("it-color").value.trim() || "Standard",
          buy_price: Number(document.getElementById("it-buy").value) || 0,
          sell_price: Number(document.getElementById("it-sell").value) || 0,
          stock_qty: parseInt(document.getElementById("it-qty").value, 10) || 0,
          low_stock_threshold:
            parseInt(document.getElementById("it-low").value, 10) || 0,
        };
        if (!payload.size) {
          UI.toast("Size is required", "error");
          return;
        }
        try {
          if (isEdit) {
            await API.updateItem(item.id, payload);
            UI.toast("Uniform item updated", "success");
          } else {
            await API.createItem(payload);
            UI.toast("Added to school stock", "success");
          }
          UI.closeModal();
          await App.refreshBadges();
          if (onSaved) onSaved();
        } catch (err) {
          UI.toast(err.message, "error");
        }
      });
  },

  async openBulkModal(presetSchoolId = null, onSaved = null) {
    const schools = await API.getSchools();
    const defaultLow =
      (AppState.settings && AppState.settings.default_low_stock) || 5;
    const activeSizes = new Set(["24", "26", "28", "30", "32"]);

    const renderRows = () => {
      const tbody = document.getElementById("bulk-tbody");
      if (!tbody) return;
      const baseBuy = document.getElementById("bk-buy")?.value || "200";
      const baseSell = document.getElementById("bk-sell")?.value || "320";
      const baseQty = document.getElementById("bk-qty")?.value || "10";
      const list = Array.from(activeSizes);
      tbody.innerHTML = list
        .map(
          (sz) => `
        <tr data-sz="${esc(sz)}">
          <td><input class="bk-r-size" value="${esc(sz)}" /></td>
          <td><input class="bk-r-buy" type="number" step="0.01" min="0" value="${esc(baseBuy)}" /></td>
          <td><input class="bk-r-sell" type="number" step="0.01" min="0" value="${esc(baseSell)}" /></td>
          <td><input class="bk-r-qty" type="number" min="0" value="${esc(baseQty)}" /></td>
        </tr>
      `,
        )
        .join("");
    };

    const bodyHtml = `
      <div class="form-grid" style="margin-bottom:14px;">
        <div class="field full">
          <label for="bk-school">School *</label>
          <select id="bk-school" class="select">
            ${schools.map((s) => `<option value="${s.id}" ${Number(presetSchoolId) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="bk-type">Item Type *</label>
          <select id="bk-type" class="select">${ITEM_TYPES.map((t) => `<option value="${t}">${t}</option>`).join("")}</select>
        </div>
        <div class="field">
          <label for="bk-name">Item Name</label>
          <input id="bk-name" class="input" placeholder="e.g. Half Sleeve Shirt" />
        </div>
        <div class="field">
          <label for="bk-color">Color / House</label>
          <input id="bk-color" class="input" placeholder="e.g. White / Red House" value="White" />
        </div>
        <div class="field">
          <label for="bk-low">Low-Stock Alert At</label>
          <input id="bk-low" type="number" min="0" class="input mono" value="${esc(defaultLow)}" />
        </div>
      </div>

      <div class="form-grid-3" style="margin-bottom:12px;">
        <div class="field">
          <label for="bk-buy">Default Buy (${esc(currencySymbol())})</label>
          <input id="bk-buy" type="number" step="0.01" class="input mono" value="200" />
        </div>
        <div class="field">
          <label for="bk-sell">Default Sell (${esc(currencySymbol())})</label>
          <input id="bk-sell" type="number" step="0.01" class="input mono" value="320" />
        </div>
        <div class="field">
          <label for="bk-qty">Default Qty</label>
          <input id="bk-qty" type="number" min="0" class="input mono" value="10" />
        </div>
      </div>

      <div class="field" style="margin-bottom:10px;">
        <label>Tap sizes to include</label>
        <div class="size-chips">
          ${SIZE_PRESETS.map((sz) => `<button type="button" class="size-chip ${activeSizes.has(sz) ? "active" : ""}" data-chip="${sz}">${sz}</button>`).join("")}
        </div>
      </div>

      <table class="bulk-rows-table">
        <thead>
          <tr><th>Size</th><th>Buy Price</th><th>Sell Price</th><th>Opening Qty</th></tr>
        </thead>
        <tbody id="bulk-tbody"></tbody>
      </table>
    `;

    const footerHtml = `
      <button class="btn" id="btn-cancel-bulk">Cancel</button>
      <button class="btn btn-primary" id="btn-save-bulk">Add All Selected Sizes</button>
    `;

    UI.openModal("Bulk Add Sizes for School", bodyHtml, footerHtml, {
      wide: true,
    });
    renderRows();

    document.querySelectorAll(".size-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const sz = chip.dataset.chip;
        if (activeSizes.has(sz)) activeSizes.delete(sz);
        else activeSizes.add(sz);
        chip.classList.toggle("active", activeSizes.has(sz));
        renderRows();
      });
    });

    ["bk-buy", "bk-sell", "bk-qty"].forEach((id) => {
      document.getElementById(id).addEventListener("input", renderRows);
    });

    document
      .getElementById("btn-cancel-bulk")
      .addEventListener("click", UI.closeModal);
    document
      .getElementById("btn-save-bulk")
      .addEventListener("click", async () => {
        const sizes = Array.from(document.querySelectorAll("#bulk-tbody tr"))
          .map((tr) => ({
            size: tr.querySelector(".bk-r-size").value.trim(),
            buy_price: Number(tr.querySelector(".bk-r-buy").value) || 0,
            sell_price: Number(tr.querySelector(".bk-r-sell").value) || 0,
            stock_qty: parseInt(tr.querySelector(".bk-r-qty").value, 10) || 0,
          }))
          .filter((r) => r.size);

        if (sizes.length === 0) {
          UI.toast("Please select at least one size", "error");
          return;
        }
        try {
          const res = await API.bulkCreateItems({
            school_id: Number(document.getElementById("bk-school").value),
            item_type: document.getElementById("bk-type").value,
            item_name:
              document.getElementById("bk-name").value.trim() ||
              document.getElementById("bk-type").value,
            color_house:
              document.getElementById("bk-color").value.trim() || "Standard",
            low_stock_threshold:
              parseInt(document.getElementById("bk-low").value, 10) || 5,
            sizes,
          });
          UI.toast(`Added ${res.count} sizes to stock`, "success");
          UI.closeModal();
          await App.refreshBadges();
          if (onSaved) onSaved();
        } catch (err) {
          UI.toast(err.message, "error");
        }
      });
  },

  openAdjustModal(item, onSaved = null) {
    const bodyHtml = `
      <div style="background:var(--surface-alt);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;margin-bottom:14px;">
        <div style="font-weight:700;">${esc(item.school_name)} &mdash; ${esc(item.item_name || item.item_type)}</div>
        <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:2px;">
          Size <strong class="mono">${esc(item.size)}</strong> &middot; ${esc(item.color_house)} &middot; Current stock: <strong class="mono">${item.stock_qty} pcs</strong>
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="adj-mode">Action</label>
          <select id="adj-mode" class="select">
            <option value="add">Add New Stock (+)</option>
            <option value="remove">Remove / Damaged (−)</option>
            <option value="set">Set Exact Count (=)</option>
          </select>
        </div>
        <div class="field">
          <label for="adj-qty">Quantity</label>
          <input id="adj-qty" type="number" min="1" class="input mono" value="10" />
        </div>
        <div class="field">
          <label for="adj-buy">Update Buy Price (optional)</label>
          <input id="adj-buy" type="number" step="0.01" min="0" class="input mono" placeholder="${esc(item.buy_price)}" />
        </div>
        <div class="field">
          <label for="adj-note">Note / Supplier</label>
          <input id="adj-note" class="input" placeholder="e.g. New lot from wholesaler" />
        </div>
      </div>
    `;

    const footerHtml = `
      <button class="btn" id="btn-cancel-adj">Cancel</button>
      <button class="btn btn-primary" id="btn-save-adj">Update Stock</button>
    `;

    UI.openModal("Restock / Adjust Stock", bodyHtml, footerHtml);
    document
      .getElementById("btn-cancel-adj")
      .addEventListener("click", UI.closeModal);
    document
      .getElementById("btn-save-adj")
      .addEventListener("click", async () => {
        try {
          const buyRaw = document.getElementById("adj-buy").value.trim();
          await API.adjustItem(item.id, {
            mode: document.getElementById("adj-mode").value,
            qty: parseInt(document.getElementById("adj-qty").value, 10) || 0,
            note: document.getElementById("adj-note").value.trim(),
            buy_price: buyRaw === "" ? undefined : Number(buyRaw),
          });
          UI.toast("Stock updated", "success");
          UI.closeModal();
          await App.refreshBadges();
          if (onSaved) onSaved();
        } catch (err) {
          UI.toast(err.message, "error");
        }
      });
  },

  async openHistoryModal(item) {
    const logs = await API.getMovements(item.id);
    const bodyHtml = `
      <div style="margin-bottom:12px;">
        <strong>${esc(item.school_name)} &mdash; ${esc(item.item_name || item.item_type)}</strong>
        <div class="cell-sub">Size ${esc(item.size)} &middot; ${esc(item.color_house)} &middot; Current: ${item.stock_qty} pcs</div>
      </div>
      ${
        logs.length === 0
          ? '<div class="empty-state"><p>No stock movement recorded yet.</p></div>'
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th class="right">Change</th>
                <th class="right">Balance</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              ${logs
                .map(
                  (l) => `
                <tr>
                  <td style="white-space:nowrap;">${fmtDateTime(l.created_at)}</td>
                  <td><span class="badge ${l.change_qty > 0 ? "badge-green" : "badge-neutral"}">${esc(l.reason)}</span></td>
                  <td class="right mono" style="font-weight:700;color:${l.change_qty > 0 ? "var(--green)" : "var(--red)"}">
                    ${l.change_qty > 0 ? `+${l.change_qty}` : l.change_qty}
                  </td>
                  <td class="right mono">${l.qty_after}</td>
                  <td>${esc(l.note)}</td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
      }
    `;
    UI.openModal(
      "Stock Movement Log",
      bodyHtml,
      `<button class="btn" id="btn-close-log">Close</button>`,
      { wide: true },
    );
    document
      .getElementById("btn-close-log")
      .addEventListener("click", UI.closeModal);
  },
};
