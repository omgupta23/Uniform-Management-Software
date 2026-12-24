require("dotenv").config();
const dns = require("dns");
dns.setServers(["1.1.1.1", "8.8.8.8"]);
require("dotenv").config();
const express = require("express");
const path = require("node:path");
const {
  MONGODB_URI,
  DB_NAME,
  connectDb,
  closeDb,
  cols,
  getNextId,
  setCounterAtLeast,
  setCounterExact,
  formatLocalDateTime,
  formatLocalDate,
  getSettings,
  updateSettings,
  nextInvoiceNumber,
  seedSampleData,
} = require("./db");

const auth = require("./auth");
const returns = require("./returns");

process.env.TZ = process.env.TZ || "Asia/Kolkata";
const app = express();
const PORT = process.env.PORT || 3000;

auth(app);
app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

const money = (n) => Math.round((Number(n) || 0) * 100) / 100;

function parseDiscount(baseAmount, type, value) {
  const val = Math.max(0, Number(value) || 0);
  if (type === "percent") {
    const pct = Math.min(100, val);
    return money((baseAmount * pct) / 100);
  }
  return money(Math.min(baseAmount, val));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function getFullBill(billId) {
  const c = cols();
  const bill = await c.bills.findOne(
    { id: billId },
    { projection: { _id: 0 } },
  );
  if (!bill) return null;
  bill.items = await c.bill_items
    .find({ bill_id: billId }, { projection: { _id: 0 } })
    .sort({ id: 1 })
    .toArray();
  bill.payments = await c.payments
    .find({ bill_id: billId }, { projection: { _id: 0 } })
    .sort({ id: 1 })
    .toArray();
  return bill;
}

// Health check
app.get("/api/health", async (req, res) => {
  try {
    await cols().settings.findOne({ _id: "shop" }, { projection: { _id: 1 } });
    res.json({ ok: true, database: "mongodb", db_name: DB_NAME });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ==========================================
// DASHBOARD
// ==========================================
app.get("/api/dashboard", async (req, res) => {
  try {
    const c = cols();
    const todayKey = formatLocalDate();

    const [schools, items, bills, billItemCounts] = await Promise.all([
      c.schools
        .find({}, { projection: { _id: 0 } })
        .sort({ name: 1 })
        .toArray(),
      c.items.find({}, { projection: { _id: 0 } }).toArray(),
      c.bills
        .find({}, { projection: { _id: 0 } })
        .sort({ id: -1 })
        .toArray(),
      c.bill_items
        .aggregate([{ $group: { _id: "$bill_id", count: { $sum: 1 } } }])
        .toArray(),
    ]);

    const schoolMap = new Map(schools.map((s) => [s.id, s]));
    const countMap = new Map(billItemCounts.map((r) => [r._id, r.count]));

    const today = { revenue: 0, collected: 0, bill_count: 0 };
    const totals = {
      total_dues: 0,
      due_bills_count: 0,
      total_bills: bills.length,
    };
    for (const b of bills) {
      if (String(b.created_at || "").startsWith(todayKey)) {
        today.revenue = money(today.revenue + b.grand_total);
        today.collected = money(today.collected + b.paid_amount);
        today.bill_count += 1;
      }
      totals.total_dues = money(totals.total_dues + b.due_amount);
      if (b.due_amount > 0.009) totals.due_bills_count += 1;
    }

    const stock = {
      total_skus: items.length,
      total_units: 0,
      cost_value: 0,
      retail_value: 0,
      out_of_stock_count: 0,
      low_stock_count: 0,
    };

    const schoolAgg = new Map(
      schools.map((s) => [
        s.id,
        { sku_count: 0, total_units: 0, alert_count: 0 },
      ]),
    );
    const lowStockItems = [];

    for (const it of items) {
      stock.total_units += it.stock_qty;
      stock.cost_value = money(stock.cost_value + it.stock_qty * it.buy_price);
      stock.retail_value = money(
        stock.retail_value + it.stock_qty * it.sell_price,
      );
      const isAlert = it.stock_qty <= it.low_stock_threshold;
      if (it.stock_qty <= 0) stock.out_of_stock_count += 1;
      else if (it.stock_qty <= it.low_stock_threshold)
        stock.low_stock_count += 1;

      const sAgg = schoolAgg.get(it.school_id);
      if (sAgg) {
        sAgg.sku_count += 1;
        sAgg.total_units += it.stock_qty;
        if (isAlert) sAgg.alert_count += 1;
      }

      if (isAlert) {
        const sc = schoolMap.get(it.school_id);
        lowStockItems.push({
          ...it,
          school_name: sc ? sc.name : "Unknown",
          short_code: sc ? sc.short_code : "",
          color_tag: sc ? sc.color_tag : "#1B2E4B",
        });
      }
    }

    lowStockItems.sort(
      (a, b) =>
        a.stock_qty - b.stock_qty ||
        a.school_name.localeCompare(b.school_name) ||
        a.item_type.localeCompare(b.item_type),
    );

    const recentBills = bills.slice(0, 8).map((b) => ({
      ...b,
      item_count: countMap.get(b.id) || 0,
    }));

    const schoolSummary = schools.map((s) => ({
      id: s.id,
      name: s.name,
      short_code: s.short_code,
      area: s.area,
      color_tag: s.color_tag,
      ...(schoolAgg.get(s.id) || {
        sku_count: 0,
        total_units: 0,
        alert_count: 0,
      }),
    }));

    res.json({
      today,
      totals,
      stock,
      lowStockItems: lowStockItems.slice(0, 12),
      recentBills,
      schools: schoolSummary,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// SETTINGS & BACKUP
// ==========================================
app.get("/api/settings", async (req, res) => {
  try {
    res.json(await getSettings());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/settings", async (req, res) => {
  try {
    res.json(await updateSettings(req.body || {}));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/backup/json", async (req, res) => {
  try {
    const c = cols();
    const [
      settings,
      schools,
      items,
      bills,
      bill_items,
      payments,
      stock_movements,
      counters,
      returnRows,
    ] = await Promise.all([
      getSettings(),
      c.schools
        .find({}, { projection: { _id: 0 } })
        .sort({ id: 1 })
        .toArray(),
      c.items
        .find({}, { projection: { _id: 0 } })
        .sort({ id: 1 })
        .toArray(),
      c.bills
        .find({}, { projection: { _id: 0 } })
        .sort({ id: 1 })
        .toArray(),
      c.bill_items
        .find({}, { projection: { _id: 0 } })
        .sort({ id: 1 })
        .toArray(),
      c.payments
        .find({}, { projection: { _id: 0 } })
        .sort({ id: 1 })
        .toArray(),
      c.stock_movements
        .find({}, { projection: { _id: 0 } })
        .sort({ id: 1 })
        .toArray(),
      c.counters.find({}).toArray(),
      c.returns.find({}, { projection: { _id: 0 } }).toArray(),
    ]);

    const data = {
      exported_at: new Date().toISOString(),
      database: "mongodb",
      db_name: DB_NAME,
      settings,
      counters,
      schools,
      items,
      bills,
      bill_items,
      payments,
      stock_movements,
      returns: returnRows,
    };
    const stamp = formatLocalDate();
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="krishna-uniforms-mongodb-backup-${stamp}.json"`,
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/backup/restore", async (req, res) => {
  try {
    const data = req.body || {};
    if (
      !Array.isArray(data.schools) ||
      !Array.isArray(data.items) ||
      !Array.isArray(data.bills)
    ) {
      return res.status(400).json({ error: "Invalid backup JSON file." });
    }
    const c = cols();
    await Promise.all([
      c.schools.deleteMany({}),
      c.items.deleteMany({}),
      c.bills.deleteMany({}),
      c.bill_items.deleteMany({}),
      c.payments.deleteMany({}),
      c.stock_movements.deleteMany({}),
      c.counters.deleteMany({}),
      c.returns.deleteMany({}),
    ]);

    if (data.settings) await updateSettings(data.settings);
    if (data.schools.length) await c.schools.insertMany(data.schools);
    if (data.items.length) await c.items.insertMany(data.items);
    if (data.bills.length) await c.bills.insertMany(data.bills);
    if (Array.isArray(data.bill_items) && data.bill_items.length)
      await c.bill_items.insertMany(data.bill_items);
    if (Array.isArray(data.payments) && data.payments.length)
      await c.payments.insertMany(data.payments);
    if (Array.isArray(data.stock_movements) && data.stock_movements.length)
      await c.stock_movements.insertMany(data.stock_movements);

    if (Array.isArray(data.returns) && data.returns.length)
      await c.returns.insertMany(data.returns);

    if (Array.isArray(data.counters) && data.counters.length) {
      await c.counters.insertMany(data.counters);
    } else {
      const maxId = (arr) =>
        arr.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
      await setCounterAtLeast("schools", maxId(data.schools));
      await setCounterAtLeast("items", maxId(data.items));
      await setCounterAtLeast("bills", maxId(data.bills));
      await setCounterAtLeast("bill_items", maxId(data.bill_items || []));
      await setCounterAtLeast("payments", maxId(data.payments || []));
      await setCounterAtLeast(
        "stock_movements",
        maxId(data.stock_movements || []),
      );
      await setCounterAtLeast("invoice_no", maxId(data.bills));
    }

    res.json({
      ok: true,
      message: `Restored ${data.schools.length} schools, ${data.items.length} items, and ${data.bills.length} bills.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/data/clear", async (req, res) => {
  try {
    const c = cols();
    await Promise.all([
      c.payments.deleteMany({}),
      c.bill_items.deleteMany({}),
      c.bills.deleteMany({}),
      c.stock_movements.deleteMany({}),
      c.items.deleteMany({}),
      c.schools.deleteMany({}),
      c.returns.deleteMany({}),
    ]);
    await setCounterExact("invoice_no", 0);
    res.json({ ok: true, message: "All schools, stock, and bills cleared." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/data/seed", async (req, res) => {
  try {
    const seeded = await seedSampleData();
    if (!seeded) {
      return res.status(400).json({
        error:
          "Database already has data. Clear data first to load sample records.",
      });
    }
    res.json({ ok: true, message: "Sample schools, stock, and bills loaded." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// SCHOOLS
// ==========================================
app.get("/api/schools", async (req, res) => {
  try {
    const c = cols();
    const [schools, items] = await Promise.all([
      c.schools
        .find({}, { projection: { _id: 0 } })
        .sort({ name: 1 })
        .toArray(),
      c.items
        .find(
          {},
          {
            projection: {
              _id: 0,
              school_id: 1,
              stock_qty: 1,
              sell_price: 1,
              low_stock_threshold: 1,
            },
          },
        )
        .toArray(),
    ]);

    const agg = new Map(
      schools.map((s) => [
        s.id,
        {
          sku_count: 0,
          total_units: 0,
          retail_value: 0,
          low_count: 0,
          out_count: 0,
        },
      ]),
    );
    for (const it of items) {
      const a = agg.get(it.school_id);
      if (!a) continue;
      a.sku_count += 1;
      a.total_units += it.stock_qty;
      a.retail_value = money(a.retail_value + it.stock_qty * it.sell_price);
      if (it.stock_qty <= it.low_stock_threshold) a.low_count += 1;
      if (it.stock_qty <= 0) a.out_count += 1;
    }

    res.json(schools.map((s) => ({ ...s, ...(agg.get(s.id) || {}) })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/schools", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name)
      return res.status(400).json({ error: "School name is required." });

    const autoCode = name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase())
      .join("")
      .slice(0, 5);

    const doc = {
      id: await getNextId("schools"),
      name,
      short_code: String(req.body.short_code || autoCode)
        .trim()
        .toUpperCase(),
      area: String(req.body.area || "").trim(),
      contact_name: String(req.body.contact_name || "").trim(),
      contact_phone: String(req.body.contact_phone || "").trim(),
      uniform_note: String(req.body.uniform_note || "").trim(),
      color_tag: String(req.body.color_tag || "#1B2E4B").trim(),
      created_at: formatLocalDateTime(),
    };

    await cols().schools.insertOne(doc);
    delete doc._id;
    res.status(201).json(doc);
  } catch (err) {
    if (err.code === 11000) {
      return res
        .status(409)
        .json({ error: "A school with this name already exists." });
    }
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/schools/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { schools } = cols();
    const existing = await schools.findOne({ id }, { projection: { _id: 0 } });
    if (!existing) return res.status(404).json({ error: "School not found." });

    const name = String(req.body.name ?? existing.name).trim();
    if (!name)
      return res.status(400).json({ error: "School name is required." });

    const patch = {
      name,
      short_code: String(req.body.short_code ?? existing.short_code)
        .trim()
        .toUpperCase(),
      area: String(req.body.area ?? existing.area).trim(),
      contact_name: String(
        req.body.contact_name ?? existing.contact_name,
      ).trim(),
      contact_phone: String(
        req.body.contact_phone ?? existing.contact_phone,
      ).trim(),
      uniform_note: String(
        req.body.uniform_note ?? existing.uniform_note,
      ).trim(),
      color_tag: String(req.body.color_tag ?? existing.color_tag).trim(),
    };

    await schools.updateOne({ id }, { $set: patch });
    res.json({ ...existing, ...patch });
  } catch (err) {
    if (err.code === 11000) {
      return res
        .status(409)
        .json({ error: "Another school with this name already exists." });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/schools/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const c = cols();
    const del = await c.schools.deleteOne({ id });
    if (!del.deletedCount)
      return res.status(404).json({ error: "School not found." });

    const schoolItems = await c.items
      .find({ school_id: id }, { projection: { id: 1 } })
      .toArray();
    const itemIds = schoolItems.map((i) => i.id);
    await c.items.deleteMany({ school_id: id });
    if (itemIds.length > 0) {
      await c.stock_movements.deleteMany({ item_id: { $in: itemIds } });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// INVENTORY ITEMS
// ==========================================
app.get("/api/items", async (req, res) => {
  try {
    const c = cols();
    const { school_id, item_type, status, q } = req.query;
    const filter = {};
    if (school_id && school_id !== "all") filter.school_id = Number(school_id);
    if (item_type && item_type !== "all") filter.item_type = String(item_type);

    const [schools, rawItems, added] = await Promise.all([
      c.schools.find({}, { projection: { _id: 0 } }).toArray(),
      c.items.find(filter, { projection: { _id: 0 } }).toArray(),
      c.stock_movements
        .aggregate([
          {
            $match: {
              change_qty: { $gt: 0 },
              reason: { $in: ["initial", "restock", "adjustment"] },
            },
          },
          { $group: { _id: "$item_id", date: { $max: "$created_at" } } },
        ])
        .toArray(),
    ]);
    const schoolMap = new Map(schools.map((s) => [s.id, s]));
    const dates = new Map(added.map((r) => [r._id, r.date]));

    const term = q && String(q).trim() ? String(q).trim().toLowerCase() : "";
    const enriched = [];

    for (const it of rawItems) {
      if (status === "out" && it.stock_qty > 0) continue;
      if (
        status === "low" &&
        !(it.stock_qty > 0 && it.stock_qty <= it.low_stock_threshold)
      )
        continue;
      if (status === "alert" && !(it.stock_qty <= it.low_stock_threshold))
        continue;
      if (status === "in" && !(it.stock_qty > it.low_stock_threshold)) continue;

      const sc = schoolMap.get(it.school_id);
      const row = {
        ...it,
        school_name: sc ? sc.name : "Unknown",
        short_code: sc ? sc.short_code : "",
        color_tag: sc ? sc.color_tag : "#1B2E4B",
        last_added_at: dates.get(it.id) || null,
      };

      if (term) {
        const hay =
          `${row.school_name} ${row.short_code} ${row.item_type} ${row.item_name} ${row.size} ${row.color_house}`.toLowerCase();
        if (!hay.includes(term)) continue;
      }
      enriched.push(row);
    }

    enriched.sort(
      (a, b) =>
        a.school_name.localeCompare(b.school_name) ||
        a.item_type.localeCompare(b.item_type) ||
        a.color_house.localeCompare(b.color_house) ||
        String(a.size).localeCompare(String(b.size)),
    );

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/items", async (req, res) => {
  try {
    const c = cols();
    const schoolId = Number(req.body.school_id);
    const school = await c.schools.findOne(
      { id: schoolId },
      { projection: { _id: 0 } },
    );
    if (!school)
      return res.status(400).json({ error: "Please select a valid school." });

    const itemType = String(req.body.item_type || "").trim();
    const itemName = String(req.body.item_name || itemType).trim();
    const size = String(req.body.size || "").trim();
    const colorHouse = String(req.body.color_house || "Standard").trim();
    const buyPrice = money(req.body.buy_price);
    const sellPrice = money(req.body.sell_price);
    const stockQty = Math.max(0, parseInt(req.body.stock_qty, 10) || 0);
    const lowStock = Math.max(
      0,
      parseInt(req.body.low_stock_threshold, 10) || 5,
    );

    if (!itemType || !size) {
      return res
        .status(400)
        .json({ error: "Item type and size are required." });
    }
    if (sellPrice < 0 || buyPrice < 0) {
      return res.status(400).json({ error: "Prices cannot be negative." });
    }

    const nowStr = formatLocalDateTime();
    const id = await getNextId("items");
    const doc = {
      id,
      school_id: schoolId,
      item_type: itemType,
      item_name: itemName,
      size,
      color_house: colorHouse,
      buy_price: buyPrice,
      sell_price: sellPrice,
      stock_qty: stockQty,
      low_stock_threshold: lowStock,
      created_at: nowStr,
      updated_at: nowStr,
    };

    await c.items.insertOne(doc);
    if (stockQty > 0) {
      await c.stock_movements.insertOne({
        id: await getNextId("stock_movements"),
        item_id: id,
        school_id: schoolId,
        change_qty: stockQty,
        qty_after: stockQty,
        reason: "initial",
        note: "Opening stock added",
        created_at: nowStr,
      });
    }

    delete doc._id;
    res.status(201).json({
      ...doc,
      school_name: school.name,
      short_code: school.short_code,
      color_tag: school.color_tag,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/items/bulk", async (req, res) => {
  try {
    const c = cols();
    const schoolId = Number(req.body.school_id);
    const school = await c.schools.findOne(
      { id: schoolId },
      { projection: { _id: 0 } },
    );
    if (!school)
      return res.status(400).json({ error: "Please select a valid school." });

    const itemType = String(req.body.item_type || "").trim();
    const itemName = String(req.body.item_name || itemType).trim();
    const colorHouse = String(req.body.color_house || "Standard").trim();
    const lowStock = Math.max(
      0,
      parseInt(req.body.low_stock_threshold, 10) || 5,
    );
    const rows = Array.isArray(req.body.sizes) ? req.body.sizes : [];

    if (!itemType || rows.length === 0) {
      return res
        .status(400)
        .json({ error: "Item type and at least one size row are required." });
    }

    const nowStr = formatLocalDateTime();
    const ids = [];
    for (const row of rows) {
      const size = String(row.size || "").trim();
      if (!size) continue;
      const buyPrice = money(row.buy_price);
      const sellPrice = money(row.sell_price);
      const stockQty = Math.max(0, parseInt(row.stock_qty, 10) || 0);
      const id = await getNextId("items");

      await c.items.insertOne({
        id,
        school_id: schoolId,
        item_type: itemType,
        item_name: itemName,
        size,
        color_house: colorHouse,
        buy_price: buyPrice,
        sell_price: sellPrice,
        stock_qty: stockQty,
        low_stock_threshold: lowStock,
        created_at: nowStr,
        updated_at: nowStr,
      });

      if (stockQty > 0) {
        await c.stock_movements.insertOne({
          id: await getNextId("stock_movements"),
          item_id: id,
          school_id: schoolId,
          change_qty: stockQty,
          qty_after: stockQty,
          reason: "initial",
          note: "Bulk size entry",
          created_at: nowStr,
        });
      }
      ids.push(id);
    }

    res.status(201).json({ ok: true, count: ids.length, ids });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/items/:id", async (req, res) => {
  try {
    const c = cols();
    const id = Number(req.params.id);
    const existing = await c.items.findOne({ id }, { projection: { _id: 0 } });
    if (!existing) return res.status(404).json({ error: "Item not found." });

    const schoolId = Number(req.body.school_id ?? existing.school_id);
    const itemType = String(req.body.item_type ?? existing.item_type).trim();
    const itemName = String(req.body.item_name ?? existing.item_name).trim();
    const size = String(req.body.size ?? existing.size).trim();
    const colorHouse = String(
      req.body.color_house ?? existing.color_house,
    ).trim();
    const buyPrice = money(req.body.buy_price ?? existing.buy_price);
    const sellPrice = money(req.body.sell_price ?? existing.sell_price);
    const newQty = Math.max(
      0,
      parseInt(req.body.stock_qty ?? existing.stock_qty, 10) || 0,
    );
    const lowStock = Math.max(
      0,
      parseInt(
        req.body.low_stock_threshold ?? existing.low_stock_threshold,
        10,
      ) || 0,
    );

    if (!itemType || !size) {
      return res
        .status(400)
        .json({ error: "Item type and size are required." });
    }

    const nowStr = formatLocalDateTime();
    const patch = {
      school_id: schoolId,
      item_type: itemType,
      item_name: itemName,
      size,
      color_house: colorHouse,
      buy_price: buyPrice,
      sell_price: sellPrice,
      stock_qty: newQty,
      low_stock_threshold: lowStock,
      updated_at: nowStr,
    };

    await c.items.updateOne({ id }, { $set: patch });

    const diff = newQty - existing.stock_qty;
    if (diff !== 0) {
      await c.stock_movements.insertOne({
        id: await getNextId("stock_movements"),
        item_id: id,
        school_id: schoolId,
        change_qty: diff,
        qty_after: newQty,
        reason: "adjustment",
        note: "Edited via item details",
        created_at: nowStr,
      });
    }

    const school = await c.schools.findOne(
      { id: schoolId },
      { projection: { _id: 0 } },
    );
    res.json({
      ...existing,
      ...patch,
      school_name: school ? school.name : "Unknown",
      short_code: school ? school.short_code : "",
      color_tag: school ? school.color_tag : "#1B2E4B",
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/items/:id/adjust", async (req, res) => {
  try {
    const c = cols();
    const id = Number(req.params.id);
    const mode = String(req.body.mode || "add"); // add | remove | set
    const qty = Math.max(0, parseInt(req.body.qty, 10) || 0);
    const note = String(req.body.note || "").trim();
    const buyPriceUpdate =
      req.body.buy_price !== undefined && req.body.buy_price !== ""
        ? money(req.body.buy_price)
        : null;

    const item = await c.items.findOne({ id }, { projection: { _id: 0 } });
    if (!item) return res.status(404).json({ error: "Item not found." });

    let nextQty = item.stock_qty;
    let reason = "adjustment";
    if (mode === "add") {
      nextQty = item.stock_qty + qty;
      reason = "restock";
    } else if (mode === "remove") {
      nextQty = Math.max(0, item.stock_qty - qty);
      reason = "adjustment";
    } else if (mode === "set") {
      nextQty = qty;
      reason = "adjustment";
    }

    const nowStr = formatLocalDateTime();
    const diff = nextQty - item.stock_qty;
    const patch = { stock_qty: nextQty, updated_at: nowStr };
    if (buyPriceUpdate !== null && buyPriceUpdate >= 0)
      patch.buy_price = buyPriceUpdate;

    await c.items.updateOne({ id }, { $set: patch });

    if (diff !== 0) {
      await c.stock_movements.insertOne({
        id: await getNextId("stock_movements"),
        item_id: id,
        school_id: item.school_id,
        change_qty: diff,
        qty_after: nextQty,
        reason,
        note: note || (mode === "add" ? "Stock received" : "Manual adjustment"),
        created_at: nowStr,
      });
    }

    const school = await c.schools.findOne(
      { id: item.school_id },
      { projection: { _id: 0 } },
    );
    res.json({
      ...item,
      ...patch,
      school_name: school ? school.name : "Unknown",
      short_code: school ? school.short_code : "",
      color_tag: school ? school.color_tag : "#1B2E4B",
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/items/:id/movements", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const rows = await cols()
      .stock_movements.find({ item_id: id }, { projection: { _id: 0 } })
      .sort({ id: -1 })
      .limit(50)
      .toArray();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/items/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const c = cols();
    const del = await c.items.deleteOne({ id });
    if (!del.deletedCount)
      return res.status(404).json({ error: "Item not found." });
    await c.stock_movements.deleteMany({ item_id: id });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// BILLS / INVOICES (NO GST - PLAIN RETAIL)
// ==========================================
app.get("/api/bills", async (req, res) => {
  try {
    const c = cols();
    const { status, mode, q, from, to } = req.query;
    const filter = {};

    if (status === "due") filter.due_amount = { $gt: 0.009 };
    else if (status && status !== "all") filter.payment_status = status;

    if (mode && mode !== "all") filter.payment_mode = mode;

    if (q && String(q).trim()) {
      const rx = new RegExp(escapeRegex(String(q).trim()), "i");
      filter.$or = [
        { invoice_no: rx },
        { customer_name: rx },
        { customer_phone: rx },
      ];
    }

    const [rawBills, counts] = await Promise.all([
      c.bills
        .find(filter, { projection: { _id: 0 } })
        .sort({ id: -1 })
        .toArray(),
      c.bill_items
        .aggregate([{ $group: { _id: "$bill_id", count: { $sum: 1 } } }])
        .toArray(),
    ]);
    const countMap = new Map(counts.map((r) => [r._id, r.count]));

    const bills = [];
    for (const b of rawBills) {
      const datePart = String(b.created_at || "").slice(0, 10);
      if (from && datePart < from) continue;
      if (to && datePart > to) continue;
      bills.push({ ...b, item_count: countMap.get(b.id) || 0 });
    }

    const summary = bills.reduce(
      (acc, b) => {
        acc.total_sales = money(acc.total_sales + b.grand_total);
        acc.total_collected = money(acc.total_collected + b.paid_amount);
        acc.total_due = money(acc.total_due + b.due_amount);
        return acc;
      },
      { total_sales: 0, total_collected: 0, total_due: 0, count: bills.length },
    );

    res.json({ bills, summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/bills/:id", async (req, res) => {
  try {
    const bill = await getFullBill(Number(req.params.id));
    if (!bill) return res.status(404).json({ error: "Bill not found." });
    res.json(bill);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/bills", async (req, res) => {
  const deductedItems = []; // rollback tracker for standalone MongoDB compatibility
  try {
    const c = cols();
    const customerName =
      String(req.body.customer_name || "Walk-in Customer").trim() ||
      "Walk-in Customer";
    const customerPhone = String(req.body.customer_phone || "").trim();
    const lines = Array.isArray(req.body.items) ? req.body.items : [];
    const billDiscountType =
      req.body.bill_discount_type === "percent" ? "percent" : "flat";
    const billDiscountValue = Math.max(
      0,
      Number(req.body.bill_discount_value) || 0,
    );
    const paymentMode = String(req.body.payment_mode || "Cash");
    const note = String(req.body.note || "").trim();

    if (lines.length === 0) {
      return res
        .status(400)
        .json({ error: "Please add at least one item to the bill." });
    }

    const nowStr = formatLocalDateTime();
    let subtotal = 0;
    let itemDiscountTotal = 0;
    const preparedLines = [];

    for (const line of lines) {
      const qty = Math.max(1, parseInt(line.qty, 10) || 1);
      let itemRecord = null;
      let schoolName = String(line.school_name || "General").trim();
      let qtyAfter = null;

      if (line.item_id) {
        const itemId = Number(line.item_id);
        // Atomic stock guard & decrement (works on standalone local MongoDB!)
        const updated = await c.items.findOneAndUpdate(
          { id: itemId, stock_qty: { $gte: qty } },
          { $inc: { stock_qty: -qty }, $set: { updated_at: nowStr } },
          { returnDocument: "after" },
        );
        if (!updated) {
          const exists = await c.items.findOne({ id: itemId });
          if (!exists) {
            throw Object.assign(
              new Error("One of the selected items no longer exists."),
              { status: 400 },
            );
          }
          const sc = await c.schools.findOne({ id: exists.school_id });
          throw Object.assign(
            new Error(
              `Insufficient stock for ${sc ? sc.name : ""} - ${exists.item_name || exists.item_type} (Size ${exists.size}). Available: ${exists.stock_qty}.`,
            ),
            { status: 400 },
          );
        }
        deductedItems.push({ id: itemId, qty });
        itemRecord = updated;
        qtyAfter = updated.stock_qty;
        const sc = await c.schools.findOne({ id: itemRecord.school_id });
        schoolName = sc ? sc.name : "Unknown";
      }

      const unitPrice = itemRecord
        ? money(line.unit_price ?? itemRecord.sell_price)
        : money(line.unit_price);
      const gross = money(unitPrice * qty);
      const discType = line.discount_type === "percent" ? "percent" : "flat";
      const discVal = Math.max(0, Number(line.discount_value) || 0);
      const discAmt = parseDiscount(gross, discType, discVal);
      const lineTotal = money(gross - discAmt);

      subtotal = money(subtotal + gross);
      itemDiscountTotal = money(itemDiscountTotal + discAmt);

      preparedLines.push({
        item_id: itemRecord ? itemRecord.id : null,
        school_id: itemRecord ? itemRecord.school_id : null,
        school_name: schoolName,
        item_label: itemRecord
          ? itemRecord.item_name || itemRecord.item_type
          : String(line.item_label || "Custom Item").trim(),
        size: itemRecord ? itemRecord.size : String(line.size || "-").trim(),
        color_house: itemRecord
          ? itemRecord.color_house
          : String(line.color_house || "").trim(),
        qty,
        unit_price: unitPrice,
        buy_price: itemRecord ? money(itemRecord.buy_price) : 0,
        discount_type: discType,
        discount_value: discVal,
        discount_amount: discAmt,
        line_total: lineTotal,
        qty_after: qtyAfter,
      });
    }

    const afterItemDiscount = money(subtotal - itemDiscountTotal);
    const billDiscountAmount = parseDiscount(
      afterItemDiscount,
      billDiscountType,
      billDiscountValue,
    );
    const grandTotal = money(
      Math.max(0, afterItemDiscount - billDiscountAmount),
    );

    const rawPaid =
      req.body.paid_amount !== undefined && req.body.paid_amount !== ""
        ? Number(req.body.paid_amount)
        : grandTotal;
    const paidAmount = money(Math.min(grandTotal, Math.max(0, rawPaid)));
    const dueAmount = money(Math.max(0, grandTotal - paidAmount));

    let paymentStatus = "Paid";
    if (paidAmount <= 0 && grandTotal > 0) paymentStatus = "Unpaid";
    else if (dueAmount > 0.009) paymentStatus = "Partial";

    const finalMode =
      paidAmount <= 0 && grandTotal > 0 ? "Unpaid" : paymentMode;
    const invoiceNo = await nextInvoiceNumber();
    const billId = await getNextId("bills");

    await c.bills.insertOne({
      id: billId,
      invoice_no: invoiceNo,
      customer_name: customerName,
      customer_phone: customerPhone,
      subtotal,
      item_discount_total: itemDiscountTotal,
      bill_discount_type: billDiscountType,
      bill_discount_value: billDiscountValue,
      bill_discount_amount: billDiscountAmount,
      grand_total: grandTotal,
      paid_amount: paidAmount,
      due_amount: dueAmount,
      payment_mode: finalMode,
      payment_status: paymentStatus,
      note,
      created_at: nowStr,
    });

    for (const pl of preparedLines) {
      await c.bill_items.insertOne({
        id: await getNextId("bill_items"),
        bill_id: billId,
        item_id: pl.item_id,
        school_name: pl.school_name,
        item_label: pl.item_label,
        size: pl.size,
        color_house: pl.color_house,
        qty: pl.qty,
        unit_price: pl.unit_price,
        buy_price: pl.buy_price,
        discount_type: pl.discount_type,
        discount_value: pl.discount_value,
        discount_amount: pl.discount_amount,
        line_total: pl.line_total,
      });

      if (pl.item_id) {
        await c.stock_movements.insertOne({
          id: await getNextId("stock_movements"),
          item_id: pl.item_id,
          school_id: pl.school_id,
          change_qty: -pl.qty,
          qty_after: pl.qty_after,
          reason: "sale",
          note: `Bill ${invoiceNo}`,
          created_at: nowStr,
        });
      }
    }

    if (paidAmount > 0) {
      await c.payments.insertOne({
        id: await getNextId("payments"),
        bill_id: billId,
        amount: paidAmount,
        mode: finalMode,
        note: "Payment at billing",
        created_at: nowStr,
      });
    }

    res.status(201).json(await getFullBill(billId));
  } catch (err) {
    // Compensate any deducted stock if bill creation failed
    if (deductedItems.length > 0) {
      const c = cols();
      for (const d of deductedItems) {
        try {
          await c.items.updateOne({ id: d.id }, { $inc: { stock_qty: d.qty } });
        } catch (_) {
          // ignore rollback error
        }
      }
    }
    res.status(err.status || 500).json({ error: err.message });
  }
});

app.post("/api/bills/:id/pay", async (req, res) => {
  try {
    const c = cols();
    const id = Number(req.params.id);
    const amount = money(req.body.amount);
    const mode = String(req.body.mode || "Cash");
    const note = String(req.body.note || "").trim();

    if (amount <= 0)
      return res
        .status(400)
        .json({ error: "Payment amount must be greater than 0." });

    const bill = await c.bills.findOne({ id }, { projection: { _id: 0 } });
    if (!bill) return res.status(404).json({ error: "Bill not found." });
    if (bill.due_amount <= 0.009)
      return res
        .status(400)
        .json({ error: "This bill is already fully paid." });

    const applied = money(Math.min(bill.due_amount, amount));
    const newPaid = money(bill.paid_amount + applied);
    const newDue = money(Math.max(0, bill.grand_total - newPaid));
    const newStatus = newDue <= 0.009 ? "Paid" : "Partial";
    const newMode =
      bill.payment_mode === "Unpaid"
        ? mode
        : bill.payment_mode === mode
          ? mode
          : "Mixed";

    await c.payments.insertOne({
      id: await getNextId("payments"),
      bill_id: id,
      amount: applied,
      mode,
      note: note || "Due balance payment",
      created_at: formatLocalDateTime(),
    });

    await c.bills.updateOne(
      { id },
      {
        $set: {
          paid_amount: newPaid,
          due_amount: newDue,
          payment_status: newStatus,
          payment_mode: newMode,
        },
      },
    );

    res.json(await getFullBill(id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/bills/:id", async (req, res) => {
  try {
    const c = cols();
    const id = Number(req.params.id);
    const restock = req.query.restock !== "false";

    const bill = await c.bills.findOne({ id }, { projection: { _id: 0 } });
    if (!bill) return res.status(404).json({ error: "Bill not found." });

    if (restock) {
      const nowStr = formatLocalDateTime();
      const billItems = await c.bill_items.find({ bill_id: id }).toArray();
      for (const bi of billItems) {
        const back = bi.qty - (bi.returned_qty || 0);
        if (!bi.item_id || back <= 0) continue;
        const updated = await c.items.findOneAndUpdate(
          { id: bi.item_id },
          { $inc: { stock_qty: back }, $set: { updated_at: nowStr } },
          { returnDocument: "after" },
        );
        if (updated) {
          await c.stock_movements.insertOne({
            id: await getNextId("stock_movements"),
            item_id: bi.item_id,
            school_id: updated.school_id,
            change_qty: back,
            qty_after: updated.stock_qty,
            reason: "sale_cancel",
            note: `Cancelled ${bill.invoice_no}`,
            created_at: nowStr,
          });
        }
      }
    }

    await Promise.all([
      c.bill_items.deleteMany({ bill_id: id }),
      c.payments.deleteMany({ bill_id: id }),
      c.bills.deleteOne({ id }),
      c.returns.deleteMany({ bill_id: id }),
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

returns(app);

// Fallback to SPA shell
app.get("/{*splat}", (req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API route not found" });
  }
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

async function start() {
  try {
    await connectDb();
    console.log(`Connected to MongoDB database: ${DB_NAME}`);
    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(
        `Krishna Uniforms server running at http://localhost:${PORT}`,
      );
    });
    const shutdown = async () => {
      server.close();
      await closeDb();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (err) {
    console.error("\nFailed to connect to MongoDB at:", MONGODB_URI);
    console.error(
      "Make sure MongoDB is installed and running on this computer.",
    );
    console.error("Details:", err.message, "\n");
    process.exit(1);
  }
}

start();
