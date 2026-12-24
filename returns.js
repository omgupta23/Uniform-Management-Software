const { cols, getNextId, formatLocalDateTime } = require("./db");
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;

module.exports = function returns(app) {
  // Dates on which stock was added for a school
  app.get("/api/stock-history", async (req, res) => {
    try {
      const c = cols();
      const rows = await c.stock_movements
        .find(
          {
            school_id: Number(req.query.school_id),
            change_qty: { $gt: 0 },
            reason: { $in: ["initial", "restock", "adjustment"] },
          },
          { projection: { _id: 0 } },
        )
        .sort({ id: -1 })
        .limit(200)
        .toArray();
      const items = await c.items
        .find({ id: { $in: rows.map((r) => r.item_id) } })
        .toArray();
      const map = new Map(items.map((i) => [i.id, i]));
      res.json(
        rows.map((r) => {
          const i = map.get(r.item_id);
          return {
            date: r.created_at,
            qty: r.change_qty,
            item: i
              ? `${i.item_name} (${i.size}, ${i.color_house})`
              : "Deleted item",
          };
        }),
      );
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Body: { items: [{ bill_item_id, qty }], refund_mode, note }
  app.post("/api/bills/:id/return", async (req, res) => {
    const c = cols();
    const billId = Number(req.params.id);
    const reserved = [];
    let saved = false;
    try {
      const bill = await c.bills.findOne({ id: billId });
      if (!bill) return res.status(404).json({ error: "Bill not found." });

      const wanted = new Map();
      for (const l of Array.isArray(req.body.items) ? req.body.items : []) {
        const q = parseInt(l.qty, 10);
        if (q > 0)
          wanted.set(
            Number(l.bill_item_id),
            (wanted.get(Number(l.bill_item_id)) || 0) + q,
          );
      }
      if (!wanted.size)
        return res
          .status(400)
          .json({ error: "Choose at least one item to return." });

      // Share the bill discount fairly across items
      const net = money(bill.subtotal - bill.item_discount_total);
      const ratio =
        net > 0 ? (bill.grand_total + (bill.returned_total || 0)) / net : 0;
      let value = 0;
      for (const [id, qty] of wanted) {
        // Atomic check, so the same piece cannot be returned twice
        const bi = await c.bill_items.findOneAndUpdate(
          {
            id,
            bill_id: billId,
            $expr: {
              $lte: [
                { $add: [{ $ifNull: ["$returned_qty", 0] }, qty] },
                "$qty",
              ],
            },
          },
          { $inc: { returned_qty: qty } },
          { returnDocument: "after" },
        );
        if (!bi)
          throw Object.assign(
            new Error("Return quantity is more than what is left on the bill."),
            { status: 400 },
          );
        reserved.push({ bi, qty });
        value = money(value + (bi.line_total / bi.qty) * qty * ratio);
      }

      const all = await c.bill_items.find({ bill_id: billId }).toArray();
      if (all.every((i) => (i.returned_qty || 0) >= i.qty))
        value = bill.grand_total;
      value = Math.min(value, bill.grand_total);

      // Return first cancels any due amount; only extra money is refunded
      const grand = money(bill.grand_total - value);
      const refund = money(Math.max(0, bill.paid_amount - grand));
      const paid = money(bill.paid_amount - refund);
      const due = money(Math.max(0, grand - paid));
      const now = formatLocalDateTime();
      const mode = String(req.body.refund_mode || "Cash");

      await c.bills.updateOne(
        { id: billId },
        {
          $set: {
            grand_total: grand,
            paid_amount: paid,
            due_amount: due,
            returned_total: money((bill.returned_total || 0) + value),
            payment_status:
              due <= 0.009 ? "Paid" : paid > 0 ? "Partial" : "Unpaid",
          },
        },
      );
      saved = true;

      for (const { bi, qty } of reserved) {
        if (!bi.item_id) continue;
        const item = await c.items.findOneAndUpdate(
          { id: bi.item_id },
          { $inc: { stock_qty: qty }, $set: { updated_at: now } },
          { returnDocument: "after" },
        );
        if (item)
          await c.stock_movements.insertOne({
            id: await getNextId("stock_movements"),
            item_id: item.id,
            school_id: item.school_id,
            change_qty: qty,
            qty_after: item.stock_qty,
            reason: "sale_return",
            note: `Return ${bill.invoice_no}`,
            created_at: now,
          });
      }
      if (refund > 0)
        await c.payments.insertOne({
          id: await getNextId("payments"),
          bill_id: billId,
          amount: -refund,
          mode,
          note: "Refund for return",
          created_at: now,
        });
      await c.returns.insertOne({
        id: await getNextId("returns"),
        bill_id: billId,
        invoice_no: bill.invoice_no,
        items: reserved.map(({ bi, qty }) => ({
          bill_item_id: bi.id,
          label: bi.item_label,
          size: bi.size,
          qty,
        })),
        value,
        refund_amount: refund,
        refund_mode: mode,
        note: String(req.body.note || ""),
        created_at: now,
      });

      res.json({ ok: true, value, refund, due });
    } catch (err) {
      if (!saved)
        for (const { bi, qty } of reserved)
          await c.bill_items.updateOne(
            { id: bi.id },
            { $inc: { returned_qty: -qty } },
          );
      res.status(err.status || 500).json({ error: err.message });
    }
  });
};
