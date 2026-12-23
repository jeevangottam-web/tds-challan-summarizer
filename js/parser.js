/* Offline ITNS 281N Challan Parser, PDF Coordinate Table Extractor & Validator */
(function (global) {
  "use strict";

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const MONTH_SHORT = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5,
    jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
    oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
  };

  function normWS(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
  }

  function cleanSectionRef(s) {
    return normWS(s).replace(/\s+\]/g, "]").replace(/\[\s+/g, "[");
  }

  function parseIndianAmount(raw) {
    if (raw === null || raw === undefined) return null;
    let s = String(raw).trim();
    if (!s) return null;
    s = s.replace(/^(?:Rs\.?|INR|₹|Re\.?)\s*/i, "").replace(/\s*\/-\s*$/, "").trim();
    if (/^(?:NIL|N\/A|NA|-|—|–)$/i.test(s)) return 0;
    const cleaned = s.replace(/,/g, "").replace(/\s+/g, "");
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
  }

  function parseChallanDate(raw) {
    if (!raw) return null;
    let s = normWS(String(raw)).replace(/,/g, "").replace(/\s*-\s*/g, "-").replace(/\s*\/\s*/g, "/");
    let m;

    // DD-MMM-YYYY or DD MMM YYYY or DD/MMM/YYYY
    m = s.match(/^(\d{1,2})[-\/\s.]([A-Za-z]{3,9})[-\/\s.](\d{4})$/);
    if (m) {
      const day = Number(m[1]);
      const mon = MONTH_SHORT[m[2].toLowerCase()];
      const year = Number(m[3]);
      if (mon !== undefined && day >= 1 && day <= 31) {
        return makeDateObj(year, mon + 1, day);
      }
    }

    // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
    if (m) {
      const day = Number(m[1]);
      const mon = Number(m[2]);
      const year = Number(m[3]);
      if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
        return makeDateObj(year, mon, day);
      }
    }

    // YYYY-MM-DD
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) {
      return makeDateObj(Number(m[1]), Number(m[2]), Number(m[3]));
    }

    return null;
  }

  function makeDateObj(year, month1Based, day) {
    const dt = new Date(Date.UTC(year, month1Based - 1, day));
    if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month1Based - 1 || dt.getUTCDate() !== day) {
      return null;
    }
    return { year, month: month1Based, day, utc: dt };
  }

  function formatDateDisplay(d) {
    if (!d) return "";
    const dd = String(d.day).padStart(2, "0");
    const mon = MONTH_NAMES[d.month - 1].slice(0, 3);
    return `${dd}-${mon}-${d.year}`;
  }

  function formatINR(val, decimals) {
    if (val === null || val === undefined || Number.isNaN(val)) return "";
    return Number(val).toLocaleString("en-IN", {
      minimumFractionDigits: decimals ? 2 : 0,
      maximumFractionDigits: decimals ? 2 : 0,
    });
  }

  function deriveMonths(depositDate) {
    if (!depositDate) {
      return { paymentMonth: "", assumedDeductionMonth: "", isAprilPayment: false };
    }
    const paymentMonth = `${MONTH_NAMES[depositDate.month - 1]} ${depositDate.year}`;
    let prevMonth = depositDate.month - 1;
    let prevYear = depositDate.year;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear -= 1;
    }
    const assumedDeductionMonth = `${MONTH_NAMES[prevMonth - 1]} ${prevYear}`;
    return {
      paymentMonth,
      assumedDeductionMonth,
      isAprilPayment: depositDate.month === 4,
    };
  }

  function parseMonthStringToParts(monthStr) {
    if (!monthStr) return null;
    const m = normWS(monthStr).match(/^([A-Za-z]+)\s+(\d{4})$/);
    if (!m) return null;
    const mon = MONTH_SHORT[m[1].toLowerCase()];
    if (mon === undefined) return null;
    return { year: Number(m[2]), month: mon + 1 };
  }

  function monthSortKey(monthStr) {
    const p = parseMonthStringToParts(monthStr);
    if (!p) return 999999;
    return p.year * 100 + p.month;
  }

  const CODE_MAP_281 = {
    "92A": ["192A", "TDS on Salary (Govt. Employees)"],
    "92B": ["192B", "TDS on Salary (Other than Govt. Employees)"],
    "92C": ["192", "TDS on Salary"],
    "93": ["193", "Interest on Securities"],
    "94": ["194", "Dividend"],
    "94A": ["194A", "Interest other than Interest on Securities"],
    "94B": ["194B", "Winnings from Lottery / Crossword Puzzle"],
    "94BB": ["194BB", "Winnings from Horse Race"],
    "94C": ["194C", "Payment to Contractors / Sub-Contractors"],
    "94D": ["194D", "Insurance Commission"],
    "94DA": ["194DA", "Payment in respect of Life Insurance Policy"],
    "94E": ["194E", "Payment to Non-Resident Sportsmen / Associations"],
    "94EE": ["194EE", "Payments in respect of NSS Deposits"],
    "94G": ["194G", "Commission on Sale of Lottery Tickets"],
    "94H": ["194H", "Commission or Brokerage"],
    "94I": ["194I", "Rent"],
    "94IA": ["194-IA", "Payment on Transfer of Certain Immovable Property"],
    "94IB": ["194-IB", "Rent by Certain Individuals / HUF"],
    "94IC": ["194-IC", "Payment under Specified Agreement"],
    "94J": ["194J", "Fees for Professional or Technical Services"],
    "94K": ["194K", "Income in respect of Units"],
    "94LA": ["194LA", "Compensation on Acquisition of Immovable Property"],
    "94M": ["194M", "Payment by Certain Individuals / HUF"],
    "94N": ["194N", "Cash Withdrawal"],
    "94O": ["194O", "Payment by E-Commerce Operator"],
    "94P": ["194P", "Deduction for Specified Senior Citizen"],
    "94Q": ["194Q", "Purchase of Goods"],
    "94R": ["194R", "Benefit or Perquisite in Business or Profession"],
    "94S": ["194S", "Payment on Transfer of Virtual Digital Asset"],
    "95": ["195", "Other Sums Payable to Non-Resident"],
    "96B": ["196B", "Income from Units"],
    "96C": ["196C", "Income from Foreign Currency Bonds / Shares"],
    "96D": ["196D", "Income of Foreign Institutional Investors"],
  };

  function map281Code(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase().replace(/\s+/g, "");
    if (CODE_MAP_281[code]) return CODE_MAP_281[code];
    return [code, code ? `Nature of Payment ${code}` : ""];
  }

  function identifyForm(fullText) {
    if (!fullText) return { form: "Unknown", supported: false };
    if (/\bITNS\s*(?:No\.?|Number)?\s*[:\-]?\s*281\s*N\b/i.test(fullText)) {
      return { form: "ITNS 281N", supported: true };
    }
    if (/\b(?:Challan\s+No\.?\s*\/?\s*)?ITNS\s*(?:No\.?|Number)?\s*[:\-]?\s*281(?![A-Za-z0-9])/i.test(fullText)) {
      return { form: "ITNS 281", supported: true };
    }
    return { form: "Unknown", supported: false };
  }

  function extractSectionFromDescription(description) {
    const d = normWS(description);
    if (!d) return "";
    const m = d.match(/(?:[-–—]\s*)?(\d{3}(?:\([^)]*\))*\s*\[Table:[^\]]+\])\s*$/i);
    if (m) return cleanSectionRef(m[1]);
    const m2 = d.match(/[-–—]\s*(\d{3}(?:\(\d+\))?)\s*$/);
    if (m2) return cleanSectionRef(m2[1]);
    return "";
  }

  // ------------------------------------------------------------------
  // PDF.js coordinate-aware line & column extraction
  // ------------------------------------------------------------------
  function groupItemsIntoLines(items, yTolerance) {
    const tol = yTolerance || 3.5;
    const cleaned = items
      .filter((it) => it && typeof it.str === "string" && it.str.length > 0 && Array.isArray(it.transform))
      .map((it) => ({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: it.width || 0,
      }))
      .filter((it) => it.str.trim().length > 0);

    // Sort top-to-bottom (higher PDF y first), then left-to-right
    cleaned.sort((a, b) => (Math.abs(b.y - a.y) > tol ? b.y - a.y : a.x - b.x));

    const lines = [];
    for (const item of cleaned) {
      const last = lines[lines.length - 1];
      if (!last || Math.abs(last.y - item.y) > tol) {
        lines.push({ y: item.y, items: [item] });
      } else {
        last.items.push(item);
      }
    }

    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      ln.text = joinLineItems(ln.items);
    }
    return lines;
  }

  function joinLineItems(items) {
    let out = "";
    let prevEnd = null;
    for (const it of items) {
      const s = it.str.trim();
      if (!s) continue;
      if (prevEnd !== null) {
        const gap = it.x - prevEnd;
        if (gap > 14) out += "   ";
        else if (gap > 1.2) out += " ";
      }
      out += s;
      prevEnd = it.x + it.w;
    }
    return out.trim();
  }

  function findSectionColumnLayout(pageLines) {
    for (let i = 0; i < pageLines.length; i++) {
      const ln = pageLines[i];
      const low = ln.text.toLowerCase();
      if (
        (low.includes("description") || low.includes("nature of payment")) &&
        (low.includes("code") || low.includes("section") || low.includes("tax"))
      ) {
        // Locate x-positions of each header token
        const pos = {};
        for (const it of ln.items) {
          const t = it.str.trim().toLowerCase();
          if (!t) continue;
          if ((t === "s." || t === "s.no" || t === "sl." || t === "sl.no" || t === "sno") && pos.s_no === undefined) {
            pos.s_no = it.x;
          } else if (t.includes("description") && pos.description === undefined) {
            pos.description = it.x;
          } else if (t.includes("section") && pos.section === undefined) {
            pos.section = it.x;
          } else if (t === "code" && pos.code === undefined) {
            pos.code = it.x;
          } else if (t.startsWith("tax") && pos.tax === undefined) {
            pos.tax = it.x;
          } else if (t.includes("surcharge") && pos.surcharge === undefined) {
            pos.surcharge = it.x;
          } else if ((t.includes("edu") || t.includes("cess")) && pos.cess === undefined) {
            pos.cess = it.x;
          } else if (t.startsWith("total") && pos.total === undefined) {
            pos.total = it.x;
          }
        }
        if (pos.description !== undefined && pos.tax !== undefined) {
          // Compute left edge of each column using small margin before header x
          const ordered = [
            ["s_no", pos.s_no !== undefined ? pos.s_no : 0],
            ["description", pos.description],
            ["section", pos.section],
            ["code", pos.code],
            ["tax", pos.tax],
            ["surcharge", pos.surcharge],
            ["cess", pos.cess],
            ["total", pos.total],
          ].filter(([, x]) => x !== undefined);
          ordered.sort((a, b) => a[1] - b[1]);
          return { headerIndex: i, cols: ordered };
        }
      }
    }
    return null;
  }

  function assignItemToColumn(x, cols) {
    // Use mid-gap bias slightly to the left of each header label so right-aligned/left-aligned values land accurately
    for (let i = cols.length - 1; i >= 0; i--) {
      const colStart = cols[i][1];
      const pad = i === 0 ? -999 : (cols[i][0] === "tax" || cols[i][0] === "surcharge" || cols[i][0] === "cess" || cols[i][0] === "total" ? 12 : 10);
      if (x >= colStart - pad) {
        return cols[i][0];
      }
    }
    return cols[0][0];
  }

  function extractSectionsFromPages(pagesLines) {
    const rows = [];
    let activeCols = null;
    let currentRow = null;
    let ended = false;

    for (let pIdx = 0; pIdx < pagesLines.length && !ended; pIdx++) {
      const lines = pagesLines[pIdx];
      const layout = findSectionColumnLayout(lines);
      let startLine = 0;

      if (layout) {
        activeCols = layout.cols;
        startLine = layout.headerIndex + 1;
      } else if (!activeCols) {
        continue;
      }

      for (let i = startLine; i < lines.length; i++) {
        const ln = lines[i];
        const raw = ln.text.trim();
        if (!raw) continue;

        // Ignore wrapped "No" sub-header line directly under "S. No"
        if (/^no\.?$/i.test(raw) || /^(?:\(a\)|\(b\)|\(c\)|\(a\+b\+c\))$/i.test(raw)) continue;
        if (/^page\s+\d+\s*(?:of\s*\d+)?$/i.test(raw)) continue;
        if (/^thanks?\s+for\s+being/i.test(raw)) continue;

        // Stop at Tax Breakup Details / Total (In Words)
        if (/^(?:tax\s+break\s*up|break\s*up\s+of|amount\s*\(\s*in\s+words|total\s*\(\s*in\s+words|please\s+print|congrats!)/i.test(raw)) {
          ended = true;
          break;
        }

        // Map items on this visual line into column buckets
        const bucket = {
          s_no: "", description: "", section: "", code: "",
          tax: "", surcharge: "", cess: "", total: "",
        };
        for (const it of ln.items) {
          const t = it.str.trim();
          if (!t) continue;
          const colName = assignItemToColumn(it.x, activeCols);
          bucket[colName] = bucket[colName] ? `${bucket[colName]} ${t}` : t;
        }

        const descLow = bucket.description.toLowerCase().trim();
        const rawLow = raw.toLowerCase();
        // Subtotal row
        if (
          descLow === "total" ||
          bucket.s_no.toLowerCase().trim() === "total" ||
          (rawLow.startsWith("total") && !bucket.code && !/^\d+$/.test(bucket.s_no.trim()))
        ) {
          continue;
        }

        // Ignore lone "(a)", "(b)", "(c)" column header continuations
        if (/^\(a\+b\+c\)$|^\(a\)$|^\(b\)$|^\(c\)$/i.test(bucket.tax.trim())) continue;

        // Check if this line starts a NEW numbered row
        const isSno = /^\d{1,3}\.?$/.test(bucket.s_no.trim());
        const taxAmt = parseIndianAmount(bucket.tax);
        const surAmt = parseIndianAmount(bucket.surcharge);
        const cessAmt = parseIndianAmount(bucket.cess);
        const totAmt = parseIndianAmount(bucket.total);
        const hasAmounts = taxAmt !== null || surAmt !== null || cessAmt !== null || totAmt !== null;

        if (isSno && (hasAmounts || bucket.description || bucket.code)) {
          if (currentRow) rows.push(currentRow);
          currentRow = {
            s_no: Number(bucket.s_no.trim().replace(/\.$/, "")),
            description: normWS(bucket.description),
            section_ref: normWS(bucket.section),
            section_code: normWS(bucket.code),
            tax: taxAmt,
            surcharge: surAmt,
            edu_cess: cessAmt,
            total: totAmt,
          };
        } else if (currentRow) {
          // Continuation line (either wrapped text OR split row across page 1 -> page 2!)
          if (bucket.description) {
            currentRow.description = normWS(`${currentRow.description} ${bucket.description}`);
          }
          if (bucket.section) {
            currentRow.section_ref = normWS(`${currentRow.section_ref} ${bucket.section}`);
          }
          if (!currentRow.section_code && bucket.code && /^\d{3,5}$/.test(bucket.code.trim())) {
            currentRow.section_code = bucket.code.trim();
          }
          if (currentRow.tax === null && taxAmt !== null) currentRow.tax = taxAmt;
          if (currentRow.surcharge === null && surAmt !== null) currentRow.surcharge = surAmt;
          if (currentRow.edu_cess === null && cessAmt !== null) currentRow.edu_cess = cessAmt;
          if (currentRow.total === null && totAmt !== null) currentRow.total = totAmt;
        }
      }
    }

    if (currentRow) rows.push(currentRow);

    // Finalize: clean trailing space before ']' and backfill '-' from description
    for (const r of rows) {
      let sec = cleanSectionRef(r.section_ref);
      if (!sec || sec === "-" || sec === "–" || sec === "—" || /^n\/?a$/i.test(sec)) {
        const rec = extractSectionFromDescription(r.description);
        if (rec) sec = rec;
      }
      r.section_ref = sec;
      r.description = normWS(r.description);
    }

    return rows;
  }

  // ------------------------------------------------------------------
  // Header & Tax Breakup Parsing (matching parsers/itns_281n.py)
  // ------------------------------------------------------------------
  const AMT_RE = "(?:(?:Rs\\.?|INR|₹|Re\\.?)\\s*)?(?:\\d{1,3}(?:,\\d{2,3})+|\\d+)(?:\\.\\d{1,2})?(?:\\s*\\/-)?";
  const AMT_OR_NIL = `(?:${AMT_RE}|NIL|N\\/A|NA|[-–—])`;
  const DATE_RE = "(?:\\d{1,2}\\s*[-\\/.]\\s*[A-Za-z]{3,9}\\s*[-\\/.]\\s*\\d{4}|\\d{1,2}\\s+[A-Za-z]{3,9},?\\s+\\d{4}|\\d{1,2}\\s*[-\\/.]\\s*\\d{1,2}\\s*[-\\/.]\\s*\\d{4}|\\d{4}-\\d{2}-\\d{2})";

  function findBreakupSpan(text) {
    const startRe = /(?:^|\n)\s*(?:Tax\s+Break\s*up(?:\s+Details?)?|Break\s*up\s+of\s+(?:Tax|Amount|Payment)|Payment\s+Break\s*up|Amount\s+Break\s*up|Details?\s+of\s+Amount\s+Paid)\b/i;
    const sm = startRe.exec(text);
    if (!sm) return null;
    const start = sm.index;
    const rest = text.slice(sm.index + sm[0].length);
    const endRe = /\n\s*(?:Total\s*\(\s*In\s+Words\s*\)|Amount\s*\(in\s+words\)|Bank\s+Details?|Payment\s+Details?|Declaration|Note\s*:|Disclaimer|This\s+is\s+a\s+system|Thanks?\s+for\s+(?:paying|being))/i;
    const em = endRe.exec(rest);
    const end = em ? sm.index + sm[0].length + em.index : text.length;
    return [start, end];
  }

  function matchFirst(patterns, text) {
    for (const re of patterns) {
      const m = re.exec(text);
      if (m && m[1] && m[1].trim()) return m[1].trim();
    }
    return null;
  }

  function parseHeader(text) {
    const span = findBreakupSpan(text);
    const textNoBreakup = span ? `${text.slice(0, span[0])}\n${text.slice(span[1])}` : text;

    const get = (patterns, src) => matchFirst(patterns, src || text);
    const itnsRaw = get([
      /\bITNS\s*(?:No\.?|Number)?\s*[:\-]?\s*(281\s*N)\b/i,
      /\b(ITNS\s*281\s*N)\b/i,
    ]);
    const tanRaw = get([
      /\bTAN\s*(?:No\.?|Number)?\s*[:\-]?\s*([A-Z]{4}\d{5}[A-Z])\b/i,
      /\bTAN\s*[:\-]\s*([A-Z0-9]{10})\b/i,
    ]);
    const nameRaw = get([
      /(?:Name\s+of\s+(?:the\s+)?(?:Deductor|Taxpayer|Assessee|Entity)|(?:Taxpayer|Deductor)\s+Name|Name)\s*[:\-]\s*([^\n\r]+)/im,
    ]);
    const taxYearRaw = get([
      /\bTax\s+Year\s*[:\-]?\s*(\d{4}\s*[-–\/]\s*\d{2,4}|\d{4})\b/i,
    ]);
    const majorRaw = get([/\bMajor\s+Head(?:\s*\(Code\))?\s*[:\-]?\s*([^\n\r]+)/im]);
    const minorRaw = get([/\bMinor\s+Head(?:\s*\(Code\))?\s*[:\-]?\s*([^\n\r]+)/im]);
    const amountRaw = get([
      new RegExp(`(?:Total\\s+)?Amount\\s*(?:\\(\\s*in\\s*(?:Rs\\.?|INR|₹)\\s*\\)|\\(\\s*(?:Rs\\.?|INR|₹)\\s*\\))?\\s*[:\\-]\\s*(${AMT_RE})`, "i"),
      new RegExp(`\\bHeader\\s+Amount\\s*[:\\-]?\\s*(${AMT_RE})`, "i"),
    ], textNoBreakup);
    const cinRaw = get([
      /\bCIN(?:\s*\([^\)]*\))?\s*[:\-]?\s*([A-Z0-9]{10,25})\b/i,
      /\bChallan\s+Identification\s+Number(?:\s*\(CIN\))?\s*[:\-]?\s*([A-Z0-9]{10,25})\b/i,
    ]);
    const modeRaw = get([/\b(?:Mode\s+of\s+Payment|Payment\s+Mode)\s*[:\-]?\s*([^\n\r]+)/im]);
    const bankRaw = get([/\b(?:Bank\s+Name|Name\s+of\s+(?:the\s+)?Bank)\s*[:\-]?\s*([^\n\r]+)/im]);
    const brnRaw = get([
      /\b(?:Bank\s+Reference\s+(?:Number|No\.?)|Bank\s+Ref\.?\s*(?:Number|No\.?)?|BRN|Transaction\s+Ref(?:erence)?\s*(?:No\.?|Number)?)\s*[:\-]?\s*([A-Za-z0-9\-\/]{4,40})\b/i,
    ]);
    const depRaw = get([new RegExp(`\\b(?:Date\\s+of\\s+Deposit|Deposit\\s+Date)\\s*[:\\-]?\\s*(${DATE_RE})`, "i")]);
    const bsrRaw = get([/\bBSR\s*(?:Code)?\s*[:\-]?\s*(\d{5,9})\b/i]);
    const chnRaw = get([/\bChallan\s*(?:Serial\s*)?(?:Number|No\.?)\s*[:\-]?\s*([A-Za-z0-9\-\/]{1,20})\b/i]);
    const tenRaw = get([new RegExp(`\\bTender\\s+Date\\s*[:\\-]?\\s*(${DATE_RE})`, "i")]);

    const cleanVal = (v) => (v ? normWS(v).replace(/[:\-]+$/, "").trim() : "");

    return {
      itns_no: itnsRaw ? "ITNS 281N" : "",
      tan: cleanVal(tanRaw).toUpperCase(),
      name: cleanVal(nameRaw).split(/\s{2,}(?:TAN|PAN|Tax\s+Year|Major\s+Head|CIN)/i)[0].trim(),
      tax_year: cleanVal(taxYearRaw).replace(/\s*[-–\/]\s*/g, "-"),
      major_head: cleanVal(majorRaw),
      minor_head: cleanVal(minorRaw),
      amount: amountRaw ? parseIndianAmount(amountRaw) : null,
      cin: cleanVal(cinRaw).toUpperCase(),
      mode_of_payment: cleanVal(modeRaw),
      bank_name: cleanVal(bankRaw),
      bank_ref_number: cleanVal(brnRaw),
      date_of_deposit: parseChallanDate(depRaw),
      bsr_code: cleanVal(bsrRaw),
      challan_no: cleanVal(chnRaw),
      tender_date: parseChallanDate(tenRaw),
    };
  }

  function parseTaxBreakup(text) {
    const span = findBreakupSpan(text);
    const block = span ? text.slice(span[0], span[1]) : text;

    const pick = (patterns, useLast) => {
      for (const re of patterns) {
        const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
        const matches = [...block.matchAll(g)];
        if (matches.length > 0) {
          const m = useLast ? matches[matches.length - 1] : matches[0];
          const val = parseIndianAmount(m[1]);
          if (val !== null) return val;
        }
      }
      return null;
    };

    return {
      tax: pick([
        new RegExp(`(?:^|\\n)\\s*A\\s+(?:Income\\s+)?Tax\\b(?!\\s*(?:Year|Payer|Break|Deducted|Act))\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`(?:^|\\n)\\s*(?:Income\\s+)?Tax(?!\\s*(?:Year|Payer|Break|Deducted|Act))\\s*(?:\\(\\s*A\\s*\\))?\\s*[:\\-]\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`\\b(?:Income\\s+)?Tax\\s*\\(\\s*A\\s*\\)\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`(?:^|\\n)\\s*(?:Income\\s+)?Tax(?!\\s*(?:Year|Payer|Break|Deducted|Act))\\s+(${AMT_RE})`, "i"),
      ]),
      surcharge: pick([
        new RegExp(`(?:^|\\n)\\s*(?:[A-G]\\s+)?Surcharge(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`\\bSurcharge(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ]),
      edu_cess: pick([
        new RegExp(`(?:^|\\n)\\s*(?:[A-G]\\s+)?(?:Health\\s*(?:&|and)\\s*)?(?:Edu(?:cation)?\\.?\\s*)?Cess(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`\\b(?:Health\\s*(?:&|and)\\s*)?(?:Edu(?:cation)?\\.?\\s*)?Cess(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ]),
      interest: pick([
        new RegExp(`(?:^|\\n)\\s*(?:[A-G]\\s+)?Interest(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`\\bInterest(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ]),
      penalty: pick([
        new RegExp(`(?:^|\\n)\\s*(?:[A-G]\\s+)?Penalty(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`\\bPenalty(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ]),
      fee_u_s_234e: pick([
        new RegExp(`(?:^|\\n)\\s*(?:[A-G]\\s+)?(?:Late\\s+)?Fee\\s*(?:u\\/s\\.?\\s*(?:234\\s*E|427)|under\\s+section\\s+(?:234\\s*E|427))(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
        new RegExp(`\\b(?:Late\\s+)?Fee\\s*(?:u\\/s\\.?\\s*(?:234\\s*E|427)|under\\s+section\\s+(?:234\\s*E|427))(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ]),
      others: pick([
        new RegExp(`(?:^|\\n)\\s*(?:[A-G]\\s+)?Others?(?:\\s*\\(\\s*[A-G]\\s*\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ]),
      total: pick([
        new RegExp(`(?:^|\\n)\\s*(?:Grand\\s+)?Total(?:\\s*\\([A-G+ ]+\\))?(?:\\s*\\((?:in\\s*)?(?:Rs\\.?|INR|₹)\\))?\\s*[:\\-]?\\s*(${AMT_OR_NIL})`, "i"),
      ], true),
    };
  }

  function breakupComponentSum(tb) {
    return (
      (tb.tax || 0) + (tb.surcharge || 0) + (tb.edu_cess || 0) +
      (tb.interest || 0) + (tb.penalty || 0) + (tb.fee_u_s_234e || 0) + (tb.others || 0)
    );
  }

  function effectiveDeductionMonth(ch) {
    const ov = (ch.deduction_month_override || "").trim();
    return ov || ch.assumed_deduction_month || "";
  }

  function deductionMonthStatus(ch) {
    if ((ch.deduction_month_override || "").trim()) return "Override";
    if (ch.assumed_deduction_month) return "Assumed";
    return "Missing";
  }

  function buildChallanIssues(ch) {
    const issues = [];
    const push = (severity, category, message) => {
      issues.push({
        severity,
        category,
        message,
        source_file: ch.source_file,
        challan_key: ch.challan_key,
        cin: ch.cin,
        challan_no: ch.challan_no,
        date_of_deposit: ch.date_of_deposit,
        payment_month: ch.payment_month,
        deduction_month: effectiveDeductionMonth(ch),
        amount: ch.amount,
      });
    };

    const req = [
      ["itns_no", "ITNS No"],
      ["tan", "TAN"],
      ["name", "Name"],
      ["tax_year", "Tax Year"],
      ["cin", "CIN"],
      ["date_of_deposit", "Date of Deposit"],
    ];
    const missing = req.filter(([k]) => !ch[k]).map(([, lbl]) => lbl);
    if (ch.amount === null) missing.push("Header Amount");
    if (missing.length > 0) {
      const sev = missing.some((f) => f === "CIN" || f === "Header Amount" || f === "Date of Deposit")
        ? "Error"
        : "Warning";
      push(sev, "Missing Fields", `Missing header field(s) (left blank, not guessed): ${missing.join(", ")}`);
    }

    const tb = ch.tax_breakup;
    const isNonTaxChargeOnly =
      (tb.tax || 0) === 0 && (tb.surcharge || 0) === 0 && (tb.edu_cess || 0) === 0 &&
      ((tb.interest || 0) > 0 || (tb.penalty || 0) > 0 || (tb.fee_u_s_234e || 0) > 0 || (tb.others || 0) > 0);

    if (!ch.sections.length) {
      if (!isNonTaxChargeOnly) {
        push("Error", "Missing Section Table", "No section rows could be extracted from this challan.");
      }
    } else {
      let sTax = 0, sSur = 0, sCess = 0;
      ch.sections.forEach((row, idx) => {
        const lbl = `Row ${row.s_no || idx + 1} (code ${row.section_code || "blank"})`;
        if (row.tax === null || row.surcharge === null || row.edu_cess === null || row.total === null) {
          push("Warning", "Incomplete Section Row", `${lbl} is missing one or more numeric values.`);
        } else if (row.tax + row.surcharge + row.edu_cess !== row.total) {
          push("Error", "Row Math Mismatch", `${lbl}: Tax+Surcharge+Cess (${row.tax + row.surcharge + row.edu_cess}) != Total (${row.total})`);
        }
        sTax += row.tax || 0;
        sSur += row.surcharge || 0;
        sCess += row.edu_cess || 0;
      });
      if (tb.tax !== null && sTax !== tb.tax) {
        push("Error", "Section vs Breakup Mismatch", `Sum of section Tax (${sTax}) != Breakup Tax (${tb.tax})`);
      }
      if (tb.surcharge !== null && sSur !== tb.surcharge) {
        push("Error", "Section vs Breakup Mismatch", `Sum of section Surcharge (${sSur}) != Breakup Surcharge (${tb.surcharge})`);
      }
      if (tb.edu_cess !== null && sCess !== tb.edu_cess) {
        push("Error", "Section vs Breakup Mismatch", `Sum of section Edu. Cess (${sCess}) != Breakup Cess (${tb.edu_cess})`);
      }
    }

    if (tb.total === null) {
      push("Error", "Missing Tax Breakup", "Tax Breakup Total could not be extracted.");
    } else {
      const compSum = breakupComponentSum(tb);
      if (compSum !== tb.total) {
        push("Error", "Breakup Sum Mismatch", `Breakup components sum (${compSum}) != Breakup Total (${tb.total})`);
      }
    }

    if (ch.amount !== null && tb.total !== null && tb.total !== ch.amount) {
      push("Error", "Breakup vs Header Mismatch", `Tax Breakup Total (${tb.total}) != Header Amount (${ch.amount})`);
    }

    if (ch.is_april_payment) {
      push(
        "Warning",
        "April Payment",
        `Deposited in April (${formatDateDisplay(ch.date_of_deposit)}). Deduction month assumed as ${ch.assumed_deduction_month} — confirm tax year cut-off and override if needed.`
      );
    }

    const charges = [];
    if (tb.interest) charges.push(`Interest: ${formatINR(tb.interest, false)}`);
    if (tb.penalty) charges.push(`Penalty: ${formatINR(tb.penalty, false)}`);
    if (tb.fee_u_s_234e) charges.push(`Fee u/s 234E/427: ${formatINR(tb.fee_u_s_234e, false)}`);
    if (tb.others) charges.push(`Others: ${formatINR(tb.others, false)}`);
    if (charges.length > 0) {
      push("Warning", "Interest/Penalty/Fee", `Verify non-zero challan-level charge(s): ${charges.join(", ")} (counted once per challan).`);
    }

    return issues;
  }

  function refreshAllIssues(challans, fileRecords) {
    const combined = [];

    for (const rec of fileRecords) {
      if (rec.status === "Ignored (ITNS 281)") {
        combined.push({ severity: "Info", category: "Ignored (ITNS 281)", source_file: rec.file_name, message: rec.message });
      } else if (rec.status === "Unsupported") {
        combined.push({ severity: "Warning", category: "Unsupported File", source_file: rec.file_name, message: rec.message });
      } else if (rec.status === "OCR Required") {
        combined.push({ severity: "Warning", category: "Scanned PDF / Image", source_file: rec.file_name, message: rec.message });
      } else if (rec.status === "Failed") {
        combined.push({ severity: "Error", category: "Processing Failed", source_file: rec.file_name, message: rec.message });
      }
    }

    const byCin = new Map();
    for (const ch of challans) {
      ch.is_duplicate_cin = false;
      ch.issues = buildChallanIssues(ch);
      ch.needs_review = ch.issues.some((i) => i.severity === "Error" || i.severity === "Warning") || ch.is_april_payment;
      const cin = (ch.cin || "").trim().toUpperCase();
      if (cin) {
        if (!byCin.has(cin)) byCin.set(cin, []);
        byCin.get(cin).push(ch);
      }
    }

    const duplicates = [];
    for (const [cin, group] of byCin.entries()) {
      if (group.length > 1) {
        duplicates.push(cin);
        const refs = group.map((c) => `${c.challan_key} (${c.source_file})`).join(", ");
        for (const ch of group) {
          ch.is_duplicate_cin = true;
          ch.needs_review = true;
          ch.issues.push({
            severity: "Error",
            category: "Duplicate CIN",
            message: `Duplicate CIN ${cin} appears in ${group.length} challans: ${refs}`,
            source_file: ch.source_file,
            challan_key: ch.challan_key,
            cin: ch.cin,
            challan_no: ch.challan_no,
            date_of_deposit: ch.date_of_deposit,
            payment_month: ch.payment_month,
            deduction_month: effectiveDeductionMonth(ch),
            amount: ch.amount,
          });
        }
      }
    }

    for (const ch of challans) {
      for (const iss of ch.issues) combined.push(iss);
    }

    const sevOrder = { Error: 0, Warning: 1, Info: 2 };
    combined.sort((a, b) => (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9) || a.category.localeCompare(b.category) || (a.source_file || "").localeCompare(b.source_file || ""));
    return { reviewIssues: combined, duplicateCins: duplicates };
  }

  async function parsePdfArrayBuffer(arrayBuffer, fileName, challanKey) {
    if (!global.pdfjsLib) {
      throw new Error("PDF.js library not loaded.");
    }
    const loadingTask = global.pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdf = await loadingTask.promise;
    const pagesLines = [];
    const pageTexts = [];
    let totalChars = 0;

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const lines = groupItemsIntoLines(tc.items);
      pagesLines.push(lines);
      const pText = lines.map((l) => l.text).join("\n");
      pageTexts.push(pText);
      totalChars += pText.replace(/\s+/g, "").length;
    }

    const fullText = pageTexts.join("\n");
    if (totalChars < 60) {
      return {
        status: "OCR Required",
        message: "This PDF looks scanned (little/no embedded text). Download the digital PDF from e-Pay Tax, or process it with the offline Python desktop tool (Tesseract OCR).",
      };
    }

    const formInfo = identifyForm(fullText);
    if (!formInfo.supported) {
      return {
        status: "Failed",
        message: `Could not identify this receipt as ITNS 281N or ITNS 281 (detected form: ${formInfo.form}). Not silently skipped.`,
      };
    }

    const header = parseHeader(fullText);
    const taxBreakup = parseTaxBreakup(fullText);
    let sections = [];
    let itnsNo = header.itns_no;
    let taxYear = header.tax_year;

    if (formInfo.form === "ITNS 281") {
      itnsNo = "ITNS 281";
      // Use Financial Year (same meaning as Tax Year in ITNS 281N)
      const fyM = fullText.match(/\bFinancial\s+Year\s*[:\-]?\s*(\d{4}\s*[-–\/]\s*\d{2,4}|\d{4})\b/i);
      const ayM = fullText.match(/\bAssessment\s+Year\s*[:\-]?\s*(\d{4}\s*[-–\/]\s*\d{2,4}|\d{4})\b/i);
      if (fyM) taxYear = normWS(fyM[1]).replace(/\s*[-–\/]\s*/g, "-");
      else if (ayM) taxYear = `AY ${normWS(ayM[1]).replace(/\s*[-–\/]\s*/g, "-")}`;

      const natM = fullText.match(/\bNature\s+of\s+Payment\s*[:\-]?\s*([A-Z0-9\-]{2,8})\b/i);
      const natCode = natM ? natM[1].trim().toUpperCase() : "";
      const tbTax = taxBreakup.tax || 0;
      const tbSur = taxBreakup.surcharge || 0;
      const tbCess = taxBreakup.edu_cess || 0;
      const hasTax = (tbTax + tbSur + tbCess) > 0;
      const isNonTaxOnly = !hasTax && (
        (taxBreakup.interest || 0) > 0 || (taxBreakup.penalty || 0) > 0 ||
        (taxBreakup.fee_u_s_234e || 0) > 0 || (taxBreakup.others || 0) > 0
      );

      if (natCode && !isNonTaxOnly) {
        const [secRef, desc] = map281Code(natCode);
        const hasAnyTaxField = taxBreakup.tax !== null || taxBreakup.surcharge !== null || taxBreakup.edu_cess !== null;
        sections = [{
          s_no: 1,
          description: desc,
          section_ref: secRef,
          section_code: natCode,
          tax: taxBreakup.tax,
          surcharge: taxBreakup.surcharge,
          edu_cess: taxBreakup.edu_cess,
          total: hasAnyTaxField ? tbTax + tbSur + tbCess : null,
        }];
      }
    } else {
      sections = extractSectionsFromPages(pagesLines);
    }

    const months = deriveMonths(header.date_of_deposit);

    const challan = {
      ...header,
      itns_no: itnsNo,
      tax_year: taxYear,
      tax_breakup: taxBreakup,
      sections,
      payment_month: months.paymentMonth,
      assumed_deduction_month: months.assumedDeductionMonth,
      deduction_month_override: "",
      is_april_payment: months.isAprilPayment,
      challan_key: challanKey,
      source_file: fileName,
      source_type: "Digital PDF (Browser)",
      is_duplicate_cin: false,
      needs_review: false,
      issues: [],
    };
    return { status: "Parsed", challan };
  }

  global.TDSParser = {
    parsePdfArrayBuffer,
    parseHeader,
    parseTaxBreakup,
    extractSectionsFromPages,
    groupItemsIntoLines,
    identifyForm,
    parseIndianAmount,
    parseChallanDate,
    deriveMonths,
    parseMonthStringToParts,
    monthSortKey,
    formatDateDisplay,
    formatINR,
    effectiveDeductionMonth,
    deductionMonthStatus,
    refreshAllIssues,
  };
})(typeof window !== "undefined" ? window : globalThis);
