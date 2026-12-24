// Hold a bill, serve the next customer, then resume it. Load after billing.js.
(() => {
  const KEY = "ku_held_bills";
  const FIELDS = [
    "cart",
    "billDiscountType",
    "billDiscountValue",
    "paymentMode",
    "paidTouched",
    "paidAmount",
    "customerName",
    "customerPhone",
    "note",
  ];
  const EMPTY = JSON.stringify({
    cart: [],
    billDiscountType: "flat",
    billDiscountValue: 0,
    paymentMode: "Cash",
    paidTouched: false,
    paidAmount: 0,
    customerName: "",
    customerPhone: "",
    note: "",
  });

  let held = [];
  try {
    held = JSON.parse(localStorage.getItem(KEY)) || [];
  } catch (_) {
    held = [];
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(held));
    } catch (_) {
      UI.toast(
        "Held bills could not be saved. Do not refresh the page.",
        "error",
      );
    }
  };

  // Put the bill on screen into the held list
  const holdCurrent = () => {
    if (!BillingView.cart.length) return false;
    const data = Object.fromEntries(FIELDS.map((f) => [f, BillingView[f]]));
    held.push({
      ...data,
      heldAt: new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    });
    save();
    return true;
  };

  const show = async (data) => {
    Object.assign(BillingView, data);
    await BillingView.render();
    App.refreshCartBadge();
  };

  const resume = async (index) => {
    const bill = held[index];
    holdCurrent(); // never lose the bill that is open now
    held.splice(index, 1);
    save();
    const { heldAt, ...data } = bill;
    try {
      // Stock may have changed while the bill was waiting
      const stock = new Map(
        (await API.getItems({})).map((i) => [i.id, i.stock_qty]),
      );
      let short = false;
      for (const line of data.cart) {
        if (!line.item_id) continue;
        line.max_stock = stock.get(line.item_id) || 0;
        if (line.qty > line.max_stock) short = true;
      }
      if (short)
        UI.toast(
          "Some items in this bill no longer have enough stock. Check quantities.",
          "error",
        );
    } catch (_) {
      /* the server checks stock again when saving */
    }
    await show(data);
  };

  const drawBar = () => {
    const layout = document.querySelector("#view-container .pos-layout");
    if (!layout) return;
    document.getElementById("held-bar")?.remove();

    const bar = document.createElement("div");
    bar.id = "held-bar";
    bar.className = "filter-bar";
    const button = (text, onClick, cls = "btn btn-sm") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = text;
      b.onclick = onClick;
      bar.append(b);
    };

    button(
      "Hold bill and start new",
      async () => {
        if (!holdCurrent())
          return UI.toast("Add an item before holding the bill", "error");
        await show(JSON.parse(EMPTY));
      },
      "btn btn-primary btn-sm",
    );

    held.forEach((h, i) => {
      const pieces = h.cart.reduce((n, l) => n + l.qty, 0);
      button(
        `Resume: ${h.customerName || "Walk-in"} (${pieces} pcs, ${h.heldAt})`,
        () => resume(i),
      );
      button(
        "×",
        () => {
          if (!confirm("Delete this held bill?")) return;
          held.splice(i, 1);
          save();
          drawBar();
        },
        "btn btn-sm btn-danger",
      );
    });
    layout.before(bar);
  };

  const originalRender = BillingView.render;
  BillingView.render = async function () {
    await originalRender.call(this);
    const paid = document.getElementById("bill-paid-amt");
    if (paid && this.paidTouched) paid.value = this.paidAmount;
    drawBar();
  };
})();
