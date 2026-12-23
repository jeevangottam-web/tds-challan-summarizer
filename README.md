# TDS Challan Summarizer — Offline Web App

A **100% client-side browser app** for **ITNS 281N** digital PDFs (Income-tax Act, 2025).

- **Zero uploads:** Every PDF is parsed inside your browser memory (Chrome / Edge / Firefox).
- **Zero installs:** No Python, no `.exe`, no admin rights, no antivirus/SmartScreen warnings. Works on **locked-down corporate PCs** and on both **Windows and Mac**.
- **Exact same 6-sheet Excel output** with Indian number formatting, peach-header **TDS Compliance Summary**, merged multi-date rows, formulas, and **Needs Review** checks.

> **Scanned PDFs / Photos:** Digital PDFs (downloaded from e-Pay Tax) work instantly. Scanned PDFs or photos are never silently skipped — they are flagged in *Needs Review* with a reminder to run them through the offline Python desktop tool (which includes local Tesseract OCR).

---

## How to Use (Offline Folder — Easiest)

1. Double-click **`index.html`** (opens in Chrome or Edge — works even with Wi-Fi turned off!).
2. Drag & drop your ITNS 281N PDFs (or click **Select PDF Files** / **Select Folder**).
3. Review the KPI cards, **TDS Compliance Summary**, and **Needs Review** tab.
4. *(Optional)* Open **Challans & Month Override** to change any assumed Deduction Month.
5. Click **Download Excel (.xlsx)** to save `challan_register.xlsx`.

---

## How to Share With Others

### Option 1 — Zip This Folder (100% Offline)
Zip **only** the `web_app\` folder (~2.4 MB) and send it via email, WhatsApp, Teams, or USB. Recipients simply unzip and double-click `index.html`. No real client PDFs are ever stored in `web_app\`.

### Option 2 — Host as a Private/Team Link (Still 100% Private!)
Upload the contents of `web_app\` to any static hosting service:
- **GitHub Pages**
- **Netlify Drop** (`app.netlify.com/drop` — literally drag the `web_app` folder in!)
- **Cloudflare Pages**
- **Your firm's internal intranet / SharePoint static folder**

Even when opened from a website link, the server **only sends the webpage files** (`index.html`, `js/`, `vendor/`). All PDF reading and Excel building still happens strictly on the user's own computer — no challans are ever uploaded.

---

## Updating TDS Nature & Rates
Edit `js/tds_sections.js` to add more section descriptions or rates. Unknown sections keep their parsed description and leave the rate blank (never guessed).
