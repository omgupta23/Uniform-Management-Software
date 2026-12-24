const Receipts = {
  currentBill: null,
  currentFormat: 'a4', // a4 | a5 | 80mm | 58mm

  renderFormalInvoice(bill, settings, isA5 = false) {
    const totalDisc = (Number(bill.item_discount_total) || 0) + (Number(bill.bill_discount_amount) || 0);
    const itemsRows = (bill.items || []).map((it, i) => `
      <tr>
        <td class="center mono">${i + 1}</td>
        <td>
          <strong>${esc(it.item_label)}</strong>
          <div style="font-size:0.9em;color:#4B5563;">${esc(it.school_name)}${it.color_house ? ` &middot; ${esc(it.color_house)}` : ''}</div>
        </td>
        <td class="center mono">${esc(it.size)}</td>
        <td class="center mono">${it.qty}</td>
        <td class="right mono">${fmtMoneyExact(it.unit_price)}</td>
        ${totalDisc > 0 ? `<td class="right mono">${it.discount_amount > 0 ? '-' + fmtMoneyExact(it.discount_amount) : '-'}</td>` : ''}
        <td class="right mono"><strong>${fmtMoneyExact(it.line_total)}</strong></td>
      </tr>
    `).join('');

    const paymentsBlock = (bill.payments || []).length > 0
      ? `
        <div style="margin-top:8px;">
          <div style="font-weight:700;color:#1B2E4B;margin-bottom:3px;">Payment History</div>
          ${(bill.payments || []).map((p) => `
            <div>${fmtDate(p.created_at)} &middot; ${esc(p.mode)}: <strong>${fmtMoneyExact(p.amount)}</strong>${p.note ? ` (${esc(p.note)})` : ''}</div>
          `).join('')}
        </div>
      `
      : '';

    return `
      <div class="invoice-paper ${isA5 ? 'format-a5' : 'format-a4'}">
        <div class="inv-header">
          <div>
            <h2 class="inv-shop-name">${esc(settings.shop_name || 'Krishna Uniforms')}</h2>
            <div class="inv-shop-meta">
              ${settings.tagline ? `<div>${esc(settings.tagline)}</div>` : ''}
              ${settings.address ? `<div>${esc(settings.address)}</div>` : ''}
              <div>
                ${settings.phone ? `Phone: <strong>${esc(settings.phone)}</strong>` : ''}
                ${settings.email ? ` &middot; ${esc(settings.email)}` : ''}
              </div>
            </div>
          </div>
          <div class="inv-badge-box">
            <div class="inv-title-label">Retail Cash Memo / Bill</div>
            <div class="inv-no">${esc(bill.invoice_no)}</div>
            <div class="inv-shop-meta">Date: ${fmtDateTime(bill.created_at)}</div>
            <div style="margin-top:4px;">${statusBadge(bill.payment_status)}</div>
          </div>
        </div>

        <div class="inv-parties">
          <div>
            <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;font-weight:700;">Billed To</div>
            <div style="font-size:13.5px;font-weight:700;color:#111827;">${esc(bill.customer_name)}</div>
            ${bill.customer_phone ? `<div style="color:#4B5563;">Phone: <span class="mono">${esc(bill.customer_phone)}</span></div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;font-weight:700;">Payment Mode</div>
            <div style="font-weight:700;color:#111827;">${esc(bill.payment_mode)}</div>
            <div style="color:#4B5563;">Non-GST Retail Bill</div>
          </div>
        </div>

        <table class="inv-table">
          <thead>
            <tr>
              <th class="center" style="width:36px;">#</th>
              <th>Uniform Item &amp; School</th>
              <th class="center" style="width:72px;">Size</th>
              <th class="center" style="width:48px;">Qty</th>
              <th class="right" style="width:88px;">Rate</th>
              ${totalDisc > 0 ? '<th class="right" style="width:76px;">Disc</th>' : ''}
              <th class="right" style="width:94px;">Amount</th>
            </tr>
          </thead>
          <tbody>${itemsRows}</tbody>
        </table>

        <div class="inv-bottom">
          <div class="inv-notes">
            ${bill.note ? `<div style="margin-bottom:6px;"><strong>Note:</strong> ${esc(bill.note)}</div>` : ''}
            ${paymentsBlock}
          </div>
          <div class="inv-totals">
            <div class="inv-total-row">
              <span>Subtotal</span>
              <span class="mono">${fmtMoneyExact(bill.subtotal)}</span>
            </div>
            ${bill.item_discount_total > 0 ? `
              <div class="inv-total-row">
                <span>Item Discount</span>
                <span class="mono">-${fmtMoneyExact(bill.item_discount_total)}</span>
              </div>
            ` : ''}
            ${bill.bill_discount_amount > 0 ? `
              <div class="inv-total-row">
                <span>Bill Discount ${bill.bill_discount_type === 'percent' ? `(${bill.bill_discount_value}%)` : ''}</span>
                <span class="mono">-${fmtMoneyExact(bill.bill_discount_amount)}</span>
              </div>
            ` : ''}
            <div class="inv-total-row grand">
              <span>Grand Total</span>
              <span class="mono">${fmtMoneyExact(bill.grand_total)}</span>
            </div>
            <div class="inv-total-row">
              <span>Amount Paid</span>
              <span class="mono">${fmtMoneyExact(bill.paid_amount)}</span>
            </div>
            <div class="inv-total-row" style="font-weight:700;color:${bill.due_amount > 0.009 ? '#B42318' : '#1D6F42'};">
              <span>Balance Due</span>
              <span class="mono">${fmtMoneyExact(bill.due_amount)}</span>
            </div>
          </div>
        </div>

        <div class="inv-sign-row">
          <div style="max-width:66%;">${esc(settings.footer_note || 'Thank you for shopping with us!')}</div>
          <div style="text-align:right;white-space:nowrap;">
            <div style="margin-bottom:18px;">For <strong>${esc(settings.shop_name || 'Krishna Uniforms')}</strong></div>
            <div>Authorized Signatory</div>
          </div>
        </div>
      </div>
    `;
  },

  renderThermalReceipt(bill, settings, is58mm = false) {
    const itemsHtml = (bill.items || []).map((it) => `
      <div class="th-item">
        <div class="th-item-name">${esc(it.item_label)} (${esc(it.size)})</div>
        <div style="font-size:0.9em;color:#333;">${esc(it.school_name)}${it.color_house ? ` / ${esc(it.color_house)}` : ''}</div>
        <div class="th-item-sub">
          <span>${it.qty} x ${fmtMoney(it.unit_price)}${it.discount_amount > 0 ? ` -${fmtMoney(it.discount_amount)}` : ''}</span>
          <span class="th-bold">${fmtMoney(it.line_total)}</span>
        </div>
      </div>
    `).join('');

    return `
      <div class="thermal-paper ${is58mm ? 'format-58mm' : 'format-80mm'}">
        <div class="th-center">
          <div class="th-title">${esc(settings.shop_name || 'Krishna Uniforms')}</div>
          ${settings.address ? `<div>${esc(settings.address)}</div>` : ''}
          ${settings.phone ? `<div>Ph: ${esc(settings.phone)}</div>` : ''}
          <div style="margin-top:2px;font-weight:600;">RETAIL BILL (NO GST)</div>
        </div>
        <div class="th-rule"></div>
        <div class="th-row"><span>Bill:</span><span class="th-bold">${esc(bill.invoice_no)}</span></div>
        <div class="th-row"><span>Date:</span><span>${fmtDateTime(bill.created_at)}</span></div>
        <div class="th-row"><span>Cust:</span><span>${esc(bill.customer_name)}</span></div>
        ${bill.customer_phone ? `<div class="th-row"><span>Mob:</span><span>${esc(bill.customer_phone)}</span></div>` : ''}
        <div class="th-rule"></div>
        ${itemsHtml}
        <div class="th-rule"></div>
        <div class="th-row"><span>Subtotal</span><span>${fmtMoneyExact(bill.subtotal)}</span></div>
        ${bill.item_discount_total > 0 ? `<div class="th-row"><span>Item Disc</span><span>-${fmtMoneyExact(bill.item_discount_total)}</span></div>` : ''}
        ${bill.bill_discount_amount > 0 ? `<div class="th-row"><span>Bill Disc</span><span>-${fmtMoneyExact(bill.bill_discount_amount)}</span></div>` : ''}
        <div class="th-rule"></div>
        <div class="th-row th-bold" style="font-size:1.18em;"><span>TOTAL</span><span>${fmtMoneyExact(bill.grand_total)}</span></div>
        <div class="th-row"><span>Paid (${esc(bill.payment_mode)})</span><span>${fmtMoneyExact(bill.paid_amount)}</span></div>
        ${bill.due_amount > 0.009
          ? `<div class="th-row th-bold"><span>BALANCE DUE</span><span>${fmtMoneyExact(bill.due_amount)}</span></div>`
          : `<div class="th-center th-bold" style="margin-top:4px;">*** PAID IN FULL ***</div>`
        }
        <div class="th-rule"></div>
        <div class="th-center" style="font-size:0.9em;">
          ${esc(settings.footer_note || 'Thank you! Visit again.')}
        </div>
      </div>
    `;
  },

  renderHtml(bill, settings, format) {
    if (format === 'a5') return this.renderFormalInvoice(bill, settings, true);
    if (format === '80mm') return this.renderThermalReceipt(bill, settings, false);
    if (format === '58mm') return this.renderThermalReceipt(bill, settings, true);
    return this.renderFormalInvoice(bill, settings, false);
  },

  print(format) {
    if (!this.currentBill) return;
    const settings = AppState.settings || {};
    const printRoot = document.getElementById('print-root');
    const styleEl = document.getElementById('dynamic-print-page');

    let pageCss = '@page { size: A4 portrait; margin: 12mm; }';
    if (format === 'a5') pageCss = '@page { size: A5 portrait; margin: 8mm; }';
    if (format === '80mm') pageCss = '@page { size: 80mm auto; margin: 2mm; }';
    if (format === '58mm') pageCss = '@page { size: 58mm auto; margin: 2mm; }';

    styleEl.textContent = pageCss;
    printRoot.innerHTML = this.renderHtml(this.currentBill, settings, format);
    window.print();
  },

  async openPreview(billOrId) {
    try {
      const bill = typeof billOrId === 'object' ? billOrId : await API.getBill(billOrId);
      this.currentBill = bill;
      const settings = AppState.settings || {};
      const waHref = whatsAppUrl(bill, settings);

      const renderPreview = () => {
        const stage = document.getElementById('receipt-paper-stage');
        if (stage) stage.innerHTML = this.renderHtml(this.currentBill, settings, this.currentFormat);
        document.querySelectorAll('.preview-tab').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.fmt === this.currentFormat);
        });
      };

      const bodyHtml = `
        <div class="preview-tabs" role="tablist">
          <button class="preview-tab ${this.currentFormat === 'a4' ? 'active' : ''}" data-fmt="a4">A4 Invoice</button>
          <button class="preview-tab ${this.currentFormat === 'a5' ? 'active' : ''}" data-fmt="a5">A5 Slip</button>
          <button class="preview-tab ${this.currentFormat === '80mm' ? 'active' : ''}" data-fmt="80mm">Thermal 80mm</button>
          <button class="preview-tab ${this.currentFormat === '58mm' ? 'active' : ''}" data-fmt="58mm">Thermal 58mm</button>
        </div>
        <div id="receipt-paper-stage" class="paper-stage"></div>
      `;

      const footerHtml = `
        <button class="btn" id="btn-copy-bill-text">Copy Bill Text</button>
        <a class="btn btn-whatsapp" href="${esc(waHref)}" target="_blank" rel="noopener">Share on WhatsApp</a>
        <button class="btn btn-primary" id="btn-print-bill">Print</button>
      `;

      UI.openModal(`Bill ${bill.invoice_no}`, bodyHtml, footerHtml, { wide: true });
      renderPreview();

      document.querySelectorAll('.preview-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.currentFormat = btn.dataset.fmt;
          renderPreview();
        });
      });

      document.getElementById('btn-print-bill').addEventListener('click', () => {
        this.print(this.currentFormat);
      });

      document.getElementById('btn-copy-bill-text').addEventListener('click', async () => {
        const text = buildWhatsAppText(this.currentBill, settings);
        try {
          await navigator.clipboard.writeText(text);
          UI.toast('Bill summary copied for WhatsApp / SMS', 'success');
        } catch (_) {
          UI.toast('Copy failed — use Share on WhatsApp button', 'error');
        }
      });
    } catch (err) {
      UI.toast(err.message, 'error');
    }
  },
};
