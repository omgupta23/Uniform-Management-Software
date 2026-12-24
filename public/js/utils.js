const ITEM_TYPES = [
  'Shirt',
  'Pant',
  'Skirt',
  'Tunic',
  'T-Shirt',
  'Blazer',
  'Sweater',
  'Tracksuit',
  'Tie',
  'Belt',
  'Socks',
  'Shoes',
  'Cap',
  'Badge',
  'Bag',
  'Other',
];

const SCHOOL_COLORS = [
  '#1B2E4B',
  '#1D6F42',
  '#7C2D36',
  '#2B5B84',
  '#8C5A1E',
  '#4A4E69',
  '#285E61',
  '#5A3E66',
];

const SIZE_PRESETS = ['20', '22', '24', '26', '28', '30', '32', '34', '36', '38', '40', 'S', 'M', 'L', 'XL', 'Free Size'];

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function currencySymbol() {
  return (window.AppState && window.AppState.settings && window.AppState.settings.currency_symbol) || '₹';
}

function fmtMoney(n) {
  const num = Number(n) || 0;
  const formatted = num.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${currencySymbol()}${formatted}`;
}

function fmtMoneyExact(n) {
  const num = Number(n) || 0;
  return `${currencySymbol()}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(dt) {
  if (!dt) return '-';
  const d = new Date(String(dt).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(dt);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(dt) {
  if (!dt) return '-';
  const d = new Date(String(dt).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(dt);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function stockBadge(qty, threshold) {
  const q = Number(qty) || 0;
  const t = Number(threshold) || 0;
  if (q <= 0) return '<span class="badge badge-red">Out of stock</span>';
  if (q <= t) return `<span class="badge badge-amber">Low (${q})</span>`;
  return `<span class="badge badge-green">${q} in stock</span>`;
}

function statusBadge(status) {
  if (status === 'Paid') return '<span class="badge badge-green">Paid</span>';
  if (status === 'Partial') return '<span class="badge badge-amber">Partial Due</span>';
  return '<span class="badge badge-red">Unpaid</span>';
}

function buildWhatsAppText(bill, settings) {
  const s = settings || {};
  const shopName = s.shop_name || 'Krishna Uniforms';
  const lines = [
    `*${shopName}*`,
  ];
  if (s.address) lines.push(s.address);
  if (s.phone) lines.push(`Ph: ${s.phone}`);
  lines.push('------------------------');
  lines.push(`Bill No: *${bill.invoice_no}*`);
  lines.push(`Date: ${fmtDateTime(bill.created_at)}`);
  lines.push(`Customer: ${bill.customer_name}`);
  lines.push('------------------------');

  (bill.items || []).forEach((it, idx) => {
    const discTxt = it.discount_amount > 0 ? ` (Disc -${fmtMoney(it.discount_amount)})` : '';
    lines.push(`${idx + 1}. ${it.school_name} - ${it.item_label} [${it.size}]`);
    lines.push(`   ${it.qty} x ${fmtMoney(it.unit_price)} = ${fmtMoney(it.line_total)}${discTxt}`);
  });

  lines.push('------------------------');
  lines.push(`Subtotal: ${fmtMoney(bill.subtotal)}`);
  if (bill.item_discount_total > 0) {
    lines.push(`Item Discount: -${fmtMoney(bill.item_discount_total)}`);
  }
  if (bill.bill_discount_amount > 0) {
    const lbl = bill.bill_discount_type === 'percent' ? `${bill.bill_discount_value}%` : fmtMoney(bill.bill_discount_value);
    lines.push(`Bill Discount (${lbl}): -${fmtMoney(bill.bill_discount_amount)}`);
  }
  lines.push(`*Total: ${fmtMoney(bill.grand_total)}*`);
  lines.push(`Paid (${bill.payment_mode}): ${fmtMoney(bill.paid_amount)}`);
  if (bill.due_amount > 0.009) {
    lines.push(`*Balance Due: ${fmtMoney(bill.due_amount)}*`);
  } else {
    lines.push('Status: PAID');
  }
  lines.push('------------------------');
  lines.push(s.footer_note || 'Thank you for shopping with us!');
  return lines.join('\n');
}

function whatsAppUrl(bill, settings) {
  const digits = String(bill.customer_phone || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const text = encodeURIComponent(buildWhatsAppText(bill, settings));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
    return s;
  };
  const csv = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
