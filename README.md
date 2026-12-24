# Krishna Uniforms — Inventory, School Stock & Retail Billing (MongoDB)

A full-stack web app for managing a school uniform shop using **Node.js + Express + MongoDB** on the backend and clean **HTML/CSS/JavaScript** on the frontend.

## Features Included

- **Schools & School-Wise Stock** — Add schools with color tags, area, contact details, dress-code notes, dedicated stock sheets, **Bulk Add Sizes** (`24, 26, 28, 30, 32`), and **Bill This School**.
- **Inventory & Stock Control** — Track School, Item Type, Name, Size, Color/House, Buy Price, Sell Price, Stock Qty, and Low-Stock Alert threshold. Includes restock/adjust modal, **Stock Movement Log**, filters, and CSV export.
- **Plain Retail Billing (No GST)** — Split-screen POS bill builder with school filter, custom line items, per-item & total bill discounts (`₹` or `%`), **Cash / UPI / Card** payment modes, partial payments, and automatic **Balance Due** tracking.
- **Invoices, Thermal Receipts & WhatsApp Share** — Live preview & print for **A4 Invoice**, **A5 Slip**, **Thermal 80mm**, and **Thermal 58mm**, plus **Share on WhatsApp** and **Copy Bill Text**.
- **Bills & Dues History** — Filter by status (`Paid`, `Partial`, `Unpaid`, `Pending Due`), mode, date range, or customer. Includes **Collect Due**, CSV export, and cancel-with-restock.
- **Shop Settings & MongoDB Backups** — Editable Shop Profile (`Krishna Uniforms`, address, phone, invoice prefix `KU-`, footer note), **JSON Backup Download & Restore**, and clear/reload sample data.

## MongoDB Collections

- `settings` — Shop profile & invoice settings
- `counters` — Auto-incrementing numeric IDs & invoice sequence
- `schools` — School accounts
- `items` — Uniform stock items & prices
- `bills` — Customer retail bills
- `bill_items` — Line items per bill
- `payments` — Payment & due-collection ledger
- `stock_movements` — Full stock audit log

## Option 1 Setup: Shop Computer + Shop Wi-Fi (Local MongoDB)

### 1. Install MongoDB & Node.js on the Shop PC
- Install **Node.js** (v18 or newer; v22 LTS recommended).
- Install **MongoDB Community Server** (during installation on Windows, keep **"Install MongoDB as a Service"** checked so it starts automatically every time the PC boots).
- *(Optional)* Keep **MongoDB Compass** checked so you can visually browse your database anytime.

### 2. Configure `.env`
The project includes a ready-to-use `.env` file pointing to local MongoDB:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/krishna_uniforms
MONGODB_DB=krishna_uniforms
PORT=3000
```

*(If you ever switch to MongoDB Atlas cloud later, just replace `MONGODB_URI` with your Atlas connection string — see `.env.example`.)*

### 3. Start the Website
Open a terminal inside the `krishna-uniforms` folder and run:

```bash
npm install
npm start
```

Open **`http://localhost:3000`** on the shop computer.

### 4. Use on Other Phones / Tablets on the Same Shop Wi-Fi
1. Find the shop PC's local IP address:
   - **Windows:** run `ipconfig` and look for **IPv4 Address** (e.g., `192.168.1.10`)
   - **Mac / Linux:** run `hostname -I` or check Wi-Fi settings
2. On any phone/tablet connected to the same Wi-Fi, open:
   `http://192.168.1.10:3000`
3. *(Windows only)* If the phone can't connect, allow **Node.js** or TCP port **3000** on your Private network in Windows Defender Firewall.

### 5. Keep It Running Automatically (Optional)
```bash
npm install -g pm2
pm2 start server.js --name krishna-uniforms
pm2 save
```

### 6. Backups
Go to **Shop Settings → Download Full JSON Backup (.json)** weekly and save a copy to a pen drive or Google Drive. You can restore anytime using **Restore From JSON Backup**.
