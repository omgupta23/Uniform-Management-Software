(() => {
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };
  const api = async (url, opts) => {
    const r = await fetch(url, opts);
    if (r.status === 401) location.href = "/login";
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    return d;
  };
  const btn = (text, onclick, cls = "btn btn-sm") =>
    el("button", {
      type: "button",
      className: cls,
      textContent: text,
      onclick,
    });
  const dialog = (title) => {
    const body = el("div", { className: "modal-body" });
    const d = el("dialog", { className: "modal-card" });
    d.append(
      el(
        "div",
        { className: "modal-header" },
        el("h3", { className: "modal-title", textContent: title }),
        btn("Close", () => d.close()),
      ),
      body,
    );
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
    return body;
  };

  function openReturn() {
    const body = dialog("Return items");
    const input = el("input", {
      className: "input",
      placeholder: "Invoice number, e.g. KU-0001",
    });
    const out = el("div");
    const find = async () => {
      try {
        const no = input.value.trim().toLowerCase();
        const { bills } = await api("/api/bills?q=" + encodeURIComponent(no));
        const match = bills.find((b) => b.invoice_no.toLowerCase() === no);
        if (!match) return out.replaceChildren("No bill with that number.");
        const bill = await api("/api/bills/" + match.id);
        const boxes = [];
        out.replaceChildren(
          el("p", {
            textContent: `${bill.customer_name}, total ₹${bill.grand_total}. Enter how many came back.`,
          }),
        );
        for (const i of bill.items) {
          const left = i.qty - (i.returned_qty || 0);
          const box = el("input", {
            type: "number",
            className: "input",
            min: 0,
            max: left,
            value: 0,
            disabled: !left,
          });
          boxes.push({ id: i.id, box });
          out.append(
            el(
              "p",
              {},
              `${i.item_label}, size ${i.size} (${left} can be returned) `,
              box,
            ),
          );
        }
        const mode = el(
          "select",
          { className: "select" },
          ...["Cash", "UPI", "Card"].map((m) =>
            el("option", { textContent: m }),
          ),
        );
        const save = btn(
          "Save return",
          async () => {
            save.disabled = true;
            try {
              const r = await api(`/api/bills/${bill.id}/return`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  refund_mode: mode.value,
                  items: boxes.map((b) => ({
                    bill_item_id: b.id,
                    qty: b.box.value,
                  })),
                }),
              });
              alert(
                `Return saved. Refund to customer: ₹${r.refund}. Balance due: ₹${r.due}`,
              );
              location.reload();
            } catch (e) {
              alert(e.message);
              save.disabled = false;
            }
          },
          "btn btn-primary",
        );
        out.append(el("p", {}, "Refund by ", mode, " ", save));
      } catch (e) {
        out.replaceChildren(e.message);
      }
    };
    body.append(input, " ", btn("Find bill", find), out);
  }

  async function openStock() {
    const body = dialog("Stock added dates");
    try {
      const schools = await api("/api/schools");
      const out = el("div", { className: "table-wrap" });
      const sel = el(
        "select",
        { className: "select" },
        ...schools.map((s) =>
          el("option", { value: s.id, textContent: s.name }),
        ),
      );
      sel.onchange = async () => {
        const rows = await api("/api/stock-history?school_id=" + sel.value);
        const table = el("table", { className: "data-table" });
        for (const r of rows)
          table.append(
            el(
              "tr",
              {},
              ...[r.date, r.item, "+" + r.qty].map((t) =>
                el("td", { textContent: t }),
              ),
            ),
          );
        out.replaceChildren(
          rows.length ? table : "No stock added for this school yet.",
        );
      };
      body.append(sel, out);
      sel.onchange();
    } catch (e) {
      body.append(e.message);
    }
  }

  const clock = el("strong", { className: "num" });
  const tick = () =>
    (clock.textContent = new Date().toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "medium",
      timeZone: "Asia/Kolkata",
    }));
  tick();
  setInterval(tick, 1000);
  const bar = el(
    "div",
    { className: "topbar-actions" },
    clock,
    btn("Return items", openReturn),
    btn("Stock dates", openStock),
    btn("Log out", () => (location.href = "/logout")),
  );
  (document.querySelector(".topbar") || document.body).append(bar);
})();
