const { MongoClient } = require("mongodb");

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) throw new Error("MONGODB_URI is missing. Add it to your .env file.");

function inferDbName(uri) {
  if (process.env.MONGODB_DB) return process.env.MONGODB_DB;
  try {
    const u = new URL(
      uri
        .replace(/^mongodb\+srv:\/\//, "https://")
        .replace(/^mongodb:\/\//, "http://"),
    );
    const pathName = (u.pathname || "").replace(/^\//, "").trim();
    return pathName || "krishna_uniforms";
  } catch (_) {
    return "krishna_uniforms";
  }
}

const DB_NAME = inferDbName(MONGODB_URI);

let client = null;
let dbInstance = null;

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatLocalDateTime(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function formatLocalDate(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

const DEFAULT_SETTINGS = {
  shop_name: "Krishna Uniforms",
  tagline: "School Uniforms, House Wear & Accessories",
  address: "Main Market Road, Near Bus Stand (Edit in Settings)",
  phone: "+91 98765 43210",
  email: "",
  invoice_prefix: "KU-",
  footer_note:
    "Thank you for shopping at Krishna Uniforms! Exchange within 7 days with original bill & tags.",
  default_low_stock: "5",
  currency_symbol: "₹",
};

function getDb() {
  if (!dbInstance) {
    throw new Error("MongoDB is not connected yet. Call connectDb() first.");
  }
  return dbInstance;
}

function cols() {
  const db = getDb();
  return {
    counters: db.collection("counters"),
    settings: db.collection("settings"),
    schools: db.collection("schools"),
    items: db.collection("items"),
    bills: db.collection("bills"),
    bill_items: db.collection("bill_items"),
    payments: db.collection("payments"),
    stock_movements: db.collection("stock_movements"),
    returns: db.collection("returns"),
  };
}

async function getNextId(name) {
  const { counters } = cols();
  const doc = await counters.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return doc.seq;
}

async function setCounterAtLeast(name, value) {
  const { counters } = cols();
  await counters.updateOne(
    { _id: name },
    { $max: { seq: Number(value) || 0 } },
    { upsert: true },
  );
}

async function setCounterExact(name, value) {
  const { counters } = cols();
  await counters.updateOne(
    { _id: name },
    { $set: { seq: Number(value) || 0 } },
    { upsert: true },
  );
}

async function initIndexes() {
  const c = cols();
  await Promise.all([
    c.schools.createIndex({ id: 1 }, { unique: true }),
    c.schools.createIndex({ name: 1 }, { unique: true }),
    c.items.createIndex({ id: 1 }, { unique: true }),
    c.items.createIndex({ school_id: 1 }),
    c.bills.createIndex({ id: 1 }, { unique: true }),
    c.bills.createIndex({ invoice_no: 1 }, { unique: true }),
    c.bills.createIndex({ created_at: -1 }),
    c.bill_items.createIndex({ id: 1 }, { unique: true }),
    c.bill_items.createIndex({ bill_id: 1 }),
    c.payments.createIndex({ id: 1 }, { unique: true }),
    c.payments.createIndex({ bill_id: 1 }),
    c.stock_movements.createIndex({ id: 1 }, { unique: true }),
    c.stock_movements.createIndex({ item_id: 1 }),
  ]);
}

async function ensureDefaultSettings() {
  const { settings } = cols();
  await settings.updateOne(
    { _id: "shop" },
    { $setOnInsert: DEFAULT_SETTINGS },
    { upsert: true },
  );
}

async function getSettings() {
  const { settings } = cols();
  const doc = await settings.findOne(
    { _id: "shop" },
    { projection: { _id: 0 } },
  );
  return { ...DEFAULT_SETTINGS, ...(doc || {}) };
}

async function updateSettings(updates) {
  const { settings } = cols();
  const allowed = [
    "shop_name",
    "tagline",
    "address",
    "phone",
    "email",
    "invoice_prefix",
    "footer_note",
    "default_low_stock",
    "currency_symbol",
  ];
  const patch = {};
  for (const key of allowed) {
    if (updates[key] !== undefined) {
      patch[key] = String(updates[key]).trim();
    }
  }
  if (Object.keys(patch).length > 0) {
    await settings.updateOne(
      { _id: "shop" },
      { $set: patch, $setOnInsert: DEFAULT_SETTINGS },
      { upsert: true },
    );
  }
  return getSettings();
}

async function nextInvoiceNumber() {
  const { bills } = cols();
  const settings = await getSettings();
  const prefix = settings.invoice_prefix || "KU-";

  let candidate;
  for (let tries = 0; tries < 50; tries++) {
    const seq = await getNextId("invoice_no");
    candidate = `${prefix}${String(seq).padStart(4, "0")}`;
    const exists = await bills.findOne(
      { invoice_no: candidate },
      { projection: { _id: 1 } },
    );
    if (!exists) return candidate;
  }
  return `${prefix}${Date.now()}`;
}

async function seedSampleData() {
  const c = cols();
  const existingSchools = await c.schools.countDocuments();
  const existingBills = await c.bills.countDocuments();
  if (existingSchools > 0 || existingBills > 0) return false;

  const now = new Date();
  const nowStr = formatLocalDateTime(now);
  const yesterdayStr = formatLocalDateTime(
    new Date(now.getTime() - 24 * 60 * 60 * 1000),
  );
  const twoDaysAgoStr = formatLocalDateTime(
    new Date(now.getTime() - 48 * 60 * 60 * 1000),
  );

  const schoolsData = [
    [
      "St. Xavier High School",
      "SXHS",
      "Civil Lines",
      "Mr. Sharma",
      "9820112233",
      "White shirt, Navy trouser/skirt, Red tie & belt",
      "#1B2E4B",
    ],
    [
      "Delhi Public School",
      "DPS",
      "Sector 12",
      "Mrs. Verma",
      "9811445566",
      "Cream shirt, Bottle green pant/skirt, House T-shirts",
      "#1D6F42",
    ],
    [
      "Kendriya Vidyalaya",
      "KV",
      "Station Road",
      "Mr. Kulkarni",
      "9890778899",
      "Sky blue check shirt, Steel grey pant/skirt",
      "#2B5B84",
    ],
    [
      "Saraswati Vidya Mandir",
      "SVM",
      "Gandhi Nagar",
      "Mr. Joshi",
      "9765334455",
      "Cream half shirt, Maroon pant/tunic, Maroon sweater",
      "#7C2D36",
    ],
  ];

  const schoolIds = {};
  for (const [
    name,
    short_code,
    area,
    contact_name,
    contact_phone,
    uniform_note,
    color_tag,
  ] of schoolsData) {
    const id = await getNextId("schools");
    await c.schools.insertOne({
      id,
      name,
      short_code,
      area,
      contact_name,
      contact_phone,
      uniform_note,
      color_tag,
      created_at: nowStr,
    });
    schoolIds[short_code] = id;
  }

  const sampleItems = [
    // St. Xavier
    ["SXHS", "Shirt", "Half Sleeve Shirt", "26", "White", 210, 320, 22, 6],
    ["SXHS", "Shirt", "Half Sleeve Shirt", "28", "White", 220, 340, 18, 6],
    ["SXHS", "Shirt", "Half Sleeve Shirt", "30", "White", 235, 360, 4, 6],
    ["SXHS", "Pant", "Regular Trouser", "28", "Navy Blue", 310, 480, 14, 5],
    ["SXHS", "Pant", "Regular Trouser", "30", "Navy Blue", 330, 510, 3, 5],
    ["SXHS", "Skirt", "Pleated Skirt", "26", "Navy Blue", 260, 410, 12, 5],
    [
      "SXHS",
      "Tie",
      "Striped School Tie",
      "Free Size",
      "Navy / Red",
      45,
      95,
      38,
      10,
    ],
    [
      "SXHS",
      "Belt",
      "Monogram Elastic Belt",
      "Standard",
      "Navy / Red",
      65,
      130,
      28,
      8,
    ],
    [
      "SXHS",
      "Blazer",
      "Winter Coat Blazer",
      "32",
      "Navy Blue",
      920,
      1450,
      0,
      4,
    ],

    // DPS
    ["DPS", "Shirt", "Full Sleeve Shirt", "28", "Cream", 240, 380, 15, 5],
    ["DPS", "Shirt", "Full Sleeve Shirt", "32", "Cream", 260, 410, 11, 5],
    ["DPS", "Pant", "Formal Trouser", "30", "Bottle Green", 320, 495, 9, 5],
    [
      "DPS",
      "T-Shirt",
      "Sports House T-Shirt",
      "30",
      "Red House",
      190,
      310,
      16,
      6,
    ],
    [
      "DPS",
      "T-Shirt",
      "Sports House T-Shirt",
      "30",
      "Green House",
      190,
      310,
      3,
      6,
    ],
    [
      "DPS",
      "Tracksuit",
      "Winter Tracksuit Set",
      "32",
      "Green / White",
      540,
      860,
      7,
      4,
    ],
    [
      "DPS",
      "Socks",
      "Ankle Length Socks (Pair)",
      "Free Size",
      "White / Green",
      30,
      65,
      45,
      12,
    ],

    // KV
    ["KV", "Shirt", "Checkered Shirt", "26", "Sky Blue Check", 225, 355, 20, 6],
    ["KV", "Shirt", "Checkered Shirt", "30", "Sky Blue Check", 245, 385, 14, 6],
    ["KV", "Pant", "School Trouser", "28", "Steel Grey", 295, 460, 13, 5],
    ["KV", "Skirt", "Box Pleat Skirt", "24", "Steel Grey", 240, 390, 4, 5],
    ["KV", "Shoes", "Canvas PT Shoes", "Size 5", "White", 260, 420, 10, 4],

    // SVM
    ["SVM", "Shirt", "Half Sleeve Shirt", "24", "Cream", 195, 305, 19, 6],
    ["SVM", "Tunic", "Pinafore Tunic", "26", "Maroon", 300, 470, 8, 5],
    ["SVM", "Sweater", "V-Neck Wool Sweater", "30", "Maroon", 360, 580, 2, 4],
    ["SVM", "Belt", "Logo School Belt", "Standard", "Maroon", 60, 120, 24, 8],
  ];

  const createdItems = [];
  for (const [
    code,
    item_type,
    item_name,
    size,
    color_house,
    buy_price,
    sell_price,
    stock_qty,
    low_stock_threshold,
  ] of sampleItems) {
    const id = await getNextId("items");
    const school_id = schoolIds[code];
    await c.items.insertOne({
      id,
      school_id,
      item_type,
      item_name,
      size,
      color_house,
      buy_price,
      sell_price,
      stock_qty,
      low_stock_threshold,
      created_at: nowStr,
      updated_at: nowStr,
    });
    if (stock_qty > 0) {
      await c.stock_movements.insertOne({
        id: await getNextId("stock_movements"),
        item_id: id,
        school_id,
        change_qty: stock_qty,
        qty_after: stock_qty,
        reason: "initial",
        note: "Opening sample stock",
        created_at: nowStr,
      });
    }
    createdItems.push({
      id,
      code,
      item_type,
      item_name,
      size,
      color_house,
      buy_price,
      sell_price,
    });
  }

  // Bill 1 - Paid (Today)
  const b1 = await getNextId("bills");
  await c.bills.insertOne({
    id: b1,
    invoice_no: "KU-0001",
    customer_name: "Ramesh Patil",
    customer_phone: "9823456789",
    subtotal: 1255,
    item_discount_total: 0,
    bill_discount_type: "flat",
    bill_discount_value: 55,
    bill_discount_amount: 55,
    grand_total: 1200,
    paid_amount: 1200,
    due_amount: 0,
    payment_mode: "UPI",
    payment_status: "Paid",
    note: "Class 6 student full summer set",
    created_at: nowStr,
  });
  await c.bill_items.insertMany([
    {
      id: await getNextId("bill_items"),
      bill_id: b1,
      item_id: createdItems[1].id,
      school_name: "St. Xavier High School",
      item_label: "Half Sleeve Shirt",
      size: "28",
      color_house: "White",
      qty: 2,
      unit_price: 340,
      buy_price: 220,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 680,
    },
    {
      id: await getNextId("bill_items"),
      bill_id: b1,
      item_id: createdItems[3].id,
      school_name: "St. Xavier High School",
      item_label: "Regular Trouser",
      size: "28",
      color_house: "Navy Blue",
      qty: 1,
      unit_price: 480,
      buy_price: 310,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 480,
    },
    {
      id: await getNextId("bill_items"),
      bill_id: b1,
      item_id: createdItems[6].id,
      school_name: "St. Xavier High School",
      item_label: "Striped School Tie",
      size: "Free Size",
      color_house: "Navy / Red",
      qty: 1,
      unit_price: 95,
      buy_price: 45,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 95,
    },
  ]);
  await c.payments.insertOne({
    id: await getNextId("payments"),
    bill_id: b1,
    amount: 1200,
    mode: "UPI",
    note: "Initial payment (GPay)",
    created_at: nowStr,
  });

  // Bill 2 - Partial Due (Yesterday)
  const b2 = await getNextId("bills");
  await c.bills.insertOne({
    id: b2,
    invoice_no: "KU-0002",
    customer_name: "Sunita Deshmukh",
    customer_phone: "9765123400",
    subtotal: 1480,
    item_discount_total: 0,
    bill_discount_type: "flat",
    bill_discount_value: 0,
    bill_discount_amount: 0,
    grand_total: 1480,
    paid_amount: 1000,
    due_amount: 480,
    payment_mode: "Cash",
    payment_status: "Partial",
    note: "Balance ₹480 promised on Friday",
    created_at: yesterdayStr,
  });
  await c.bill_items.insertMany([
    {
      id: await getNextId("bill_items"),
      bill_id: b2,
      item_id: createdItems[12].id,
      school_name: "Delhi Public School",
      item_label: "Sports House T-Shirt",
      size: "30",
      color_house: "Red House",
      qty: 2,
      unit_price: 310,
      buy_price: 190,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 620,
    },
    {
      id: await getNextId("bill_items"),
      bill_id: b2,
      item_id: createdItems[14].id,
      school_name: "Delhi Public School",
      item_label: "Winter Tracksuit Set",
      size: "32",
      color_house: "Green / White",
      qty: 1,
      unit_price: 860,
      buy_price: 540,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 860,
    },
  ]);
  await c.payments.insertOne({
    id: await getNextId("payments"),
    bill_id: b2,
    amount: 1000,
    mode: "Cash",
    note: "Advance cash paid",
    created_at: yesterdayStr,
  });

  // Bill 3 - Paid (2 days ago)
  const b3 = await getNextId("bills");
  await c.bills.insertOne({
    id: b3,
    invoice_no: "KU-0003",
    customer_name: "Mahesh Nair",
    customer_phone: "9819001122",
    subtotal: 845,
    item_discount_total: 0,
    bill_discount_type: "flat",
    bill_discount_value: 0,
    bill_discount_amount: 0,
    grand_total: 845,
    paid_amount: 845,
    due_amount: 0,
    payment_mode: "Card",
    payment_status: "Paid",
    note: "",
    created_at: twoDaysAgoStr,
  });
  await c.bill_items.insertMany([
    {
      id: await getNextId("bill_items"),
      bill_id: b3,
      item_id: createdItems[17].id,
      school_name: "Kendriya Vidyalaya",
      item_label: "Checkered Shirt",
      size: "30",
      color_house: "Sky Blue Check",
      qty: 1,
      unit_price: 385,
      buy_price: 245,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 385,
    },
    {
      id: await getNextId("bill_items"),
      bill_id: b3,
      item_id: createdItems[18].id,
      school_name: "Kendriya Vidyalaya",
      item_label: "School Trouser",
      size: "28",
      color_house: "Steel Grey",
      qty: 1,
      unit_price: 460,
      buy_price: 295,
      discount_type: "flat",
      discount_value: 0,
      discount_amount: 0,
      line_total: 460,
    },
  ]);
  await c.payments.insertOne({
    id: await getNextId("payments"),
    bill_id: b3,
    amount: 845,
    mode: "Card",
    note: "Debit card swipe",
    created_at: twoDaysAgoStr,
  });

  await setCounterAtLeast("invoice_no", 3);
  return true;
}

async function connectDb() {
  if (dbInstance) return dbInstance;
  client = new MongoClient(MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
  });
  await client.connect();
  dbInstance = client.db(DB_NAME);
  await initIndexes();
  await ensureDefaultSettings();
  await seedSampleData();
  return dbInstance;
}

async function closeDb() {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}

module.exports = {
  MONGODB_URI,
  DB_NAME,
  connectDb,
  closeDb,
  getDb,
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
};
