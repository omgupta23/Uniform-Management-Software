// Run once inside your project folder:  node apply.js
const fs = require("fs");
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const files = { s: read("server.js"), d: read("db.js") };
if (files.s.includes('require("./auth")')) throw new Error("Already applied.");
const edits = [
  [
    "s",
    "const app = express();",
    'const auth = require("./auth");\nconst returns = require("./returns");\n\nprocess.env.TZ = process.env.TZ || "Asia/Kolkata";\nconst app = express();',
  ],
  [
    "s",
    'app.use(express.json({ limit: "10mb" }));',
    'auth(app);\napp.use(express.json({ limit: "10mb" }));',
  ],
  [
    "s",
    "// Fallback to SPA shell",
    "returns(app);\n\n// Fallback to SPA shell",
  ],
  [
    "s",
    "if (!bi.item_id) continue;",
    "const back = bi.qty - (bi.returned_qty || 0);\n        if (!bi.item_id || back <= 0) continue;",
  ],
  ["s", "$inc: { stock_qty: bi.qty }", "$inc: { stock_qty: back }"],
  ["s", "change_qty: bi.qty,", "change_qty: back,"],
  [
    "s",
    "c.bills.deleteOne({ id }),",
    "c.bills.deleteOne({ id }),\n      c.returns.deleteMany({ bill_id: id }),",
  ],
  [
    "s",
    "      counters,\n    ] = await",
    "      counters,\n      returnRows,\n    ] = await",
  ],
  [
    "s",
    "c.counters.find({}).toArray(),",
    "c.counters.find({}).toArray(),\n      c.returns.find({}, { projection: { _id: 0 } }).toArray(),",
  ],
  [
    "s",
    "      stock_movements,\n    };",
    "      stock_movements,\n      returns: returnRows,\n    };",
  ],
  [
    "s",
    "c.counters.deleteMany({}),",
    "c.counters.deleteMany({}),\n      c.returns.deleteMany({}),",
  ],
  [
    "s",
    "    if (Array.isArray(data.counters)",
    "    if (Array.isArray(data.returns) && data.returns.length)\n      await c.returns.insertMany(data.returns);\n\n    if (Array.isArray(data.counters)",
  ],
  [
    "s",
    "c.schools.deleteMany({}),\n    ]);\n    await setCounterExact",
    "c.schools.deleteMany({}),\n      c.returns.deleteMany({}),\n    ]);\n    await setCounterExact",
  ],
  [
    "d",
    'stock_movements: db.collection("stock_movements"),',
    'stock_movements: db.collection("stock_movements"),\n    returns: db.collection("returns"),',
  ],
];
for (const [f, from, to] of edits) {
  if (!files[f].includes(from))
    throw new Error("Could not find this line, nothing was changed: " + from);
  files[f] = files[f].replace(from, () => to);
}
const a = files.d.indexOf("const DEFAULT_URI"),
  b = files.d.indexOf("function inferDbName");
if (a < 0 || b < 0)
  throw new Error("db.js looks different, nothing was changed.");
files.d =
  files.d.slice(0, a) +
  'const MONGODB_URI = process.env.MONGODB_URI;\nif (!MONGODB_URI) throw new Error("MONGODB_URI is missing. Add it to your .env file.");\n\n' +
  files.d.slice(b);
for (const [f, name] of [
  ["s", "server.js"],
  ["d", "db.js"],
]) {
  fs.copyFileSync(name, name + ".backup");
  fs.writeFileSync(name, files[f]);
}
console.log("Done. Old files saved as server.js.backup and db.js.backup");
