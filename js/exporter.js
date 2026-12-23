/* 6-sheet ExcelJS Workbook Exporter matching excel_exporter.py 1:1 */
(function (global) {
  "use strict";

  const INR_INT_FMT = '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0';
  const INR_DEC_FMT = '[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00';
  const INR_DIFF_INT_FMT = '[>=100000]##\\,##\\,##0;[<0]-##,##0;##,##0';
  const INR_DIFF_DEC_FMT = '[>=100000]##\\,##\\,##0.00;[<0]-##,##0.00;##,##0.00';
  const DATE_MMM_FMT = "dd-mmm-yyyy";
  const DATE_DMY_FMT = "dd-mm-yyyy";
  const PCT_FMT = "0.0%";

  const THIN_GREY = { style: "thin", color: { argb: "FFBFBFBF" } };
  const THIN_BLACK = { style: "thin", color: { argb: "FF000000" } };
  const DOUBLE_NAVY = { style: "double", color: { argb: "FF1F4E78" } };
  const DOUBLE_BLACK = { style: "double", color: { argb: "FF000000" } };

  const BORDER_STD = { left: THIN_GREY, right: THIN_GREY, top: THIN_GREY, bottom: THIN_GREY };
  const BORDER_TOT = { left: THIN_GREY, right: THIN_GREY, top: THIN_GREY, bottom: DOUBLE_NAVY };
  const BORDER_BLK = { left: THIN_BLACK, right: THIN_BLACK, top: THIN_BLACK, bottom: THIN_BLACK };
  const BORDER_BLK_TOT = { left: THIN_BLACK, right: THIN_BLACK, top: THIN_BLACK, bottom: DOUBLE_BLACK };

  const FILL_NAVY = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
  const FILL_BLUE_HDR = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F5597" } };
  const FILL_SUB_HDR = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } };
  const FILL_TOTAL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDEDED" } };
  const FILL_PEACH = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFCD5B4" } };
  const FILL_YELLOW = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2CC" } };
  const FILL_ERR = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFC7CE" } };
  const FILL_WARN = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFEB9C" } };
  const FILL_INFO = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } };
  const FILL_OK = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC6EFCE" } };

  const FONT_TITLE = { name: "Calibri", size: 14, bold: true, color: { argb: "FF1F4E78" } };
  const FONT_SUB = { name: "Calibri", size: 10, italic: true, color: { argb: "FF595959" } };
  const FONT_SEC_TITLE = { name: "Calibri", size: 11, bold: true, color: { argb: "FF1F4E78" } };
  const FONT_HDR_W = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  const FONT_HDR_B = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  const FONT_TOTAL = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  const FONT_BODY = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
  const FONT_LATE = { name: "Calibri", size: 10, color: { argb: "FF9C0006" } };

  const REG_HEADERS = [
    "ITNS No", "TAN", "Name", "Tax Year", "Major Head", "Minor Head", "Header Amount",
    "CIN", "Mode of Payment", "Bank Name", "Bank Reference Number", "Date of Deposit",
    "BSR Code", "Challan No", "Tender Date", "S. No", "Description", "Section", "Code",
    "Tax", "Surcharge", "Edu. Cess", "Total", "Row Diff", "First Row of Challan",
    "Breakup Tax (Once)", "Breakup Surcharge (Once)", "Breakup Cess (Once)",
    "Interest (Once)", "Penalty (Once)", "Fee u/s 234E/427 (Once)", "Breakup Total (Once)",
    "Sec vs Breakup Diff", "Breakup vs Header Diff", "Payment Month",
    "Assumed Deduction Month", "Deduction Month Override", "Deduction Month",
    "Month Status", "Duplicate CIN", "Review Flag", "Source Type", "Source File", "Challan Key",
  ];

  function colLetter(n) {
    let s = "";
    let num = n;
    while (num > 0) {
      const rem = (num - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      num = Math.floor((num - 1) / 26);
    }
    return s;
  }

  function toExcelDate(dObj) {
    return dObj && dObj.utc ? dObj.utc : null;
  }

  function monthToExcelDate(monthStr) {
    const p = global.TDSParser.parseMonthStringToParts(monthStr);
    if (!p) return null;
    return new Date(Date.UTC(p.year, p.month - 1, 1));
  }

  function hasFractional(challans) {
    for (const ch of challans) {
      const vals = [
        ch.amount,
        ch.tax_breakup.tax, ch.tax_breakup.surcharge, ch.tax_breakup.edu_cess,
        ch.tax_breakup.interest, ch.tax_breakup.penalty, ch.tax_breakup.fee_u_s_234e,
        ch.tax_breakup.total,
      ];
      for (const s of ch.sections) vals.push(s.tax, s.surcharge, s.edu_cess, s.total);
      if (vals.some((v) => v !== null && v !== undefined && Math.abs(v % 1) > 1e-9)) return true;
    }
    return false;
  }

  function computeDueDateUTC(monthParts) {
    if (!monthParts) return null;
    if (monthParts.month === 3) return new Date(Date.UTC(monthParts.year, 3, 30));
    const y = monthParts.month === 12 ? monthParts.year + 1 : monthParts.year;
    const m = monthParts.month === 12 ? 1 : monthParts.month + 1;
    return new Date(Date.UTC(y, m - 1, 7));
  }

  function applyLandscape(ws) {
    ws.pageSetup = {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };
  }

  function buildWorkbook(challans, reviewIssues) {
    const P = global.TDSParser;
    const S = global.TDSSections;
    const wb = new global.ExcelJS.Workbook();
    wb.creator = "TDS Challan Summarizer (Offline Browser App)";
    wb.created = new Date();

    const frac = hasFractional(challans);
    const numFmt = frac ? INR_DEC_FMT : INR_INT_FMT;
    const diffFmt = frac ? INR_DIFF_DEC_FMT : INR_DIFF_INT_FMT;

    // Create sheets in exact desired order
    const wsComp = wb.addWorksheet("TDS Compliance Summary");
    const wsSec = wb.addWorksheet("Section Summary");
    const wsMon = wb.addWorksheet("Month Summary");
    const wsSxm = wb.addWorksheet("Section x Month");
    const wsReg = wb.addWorksheet("Challan Register");
    const wsRev = wb.addWorksheet("Needs Review");

    // ------------------------------------------------------------------
    // Sheet 5: Challan Register (build first to compute exact lastDataRow)
    // ------------------------------------------------------------------
    const regHdrRow = wsReg.getRow(1);
    regHdrRow.height = 30;
    REG_HEADERS.forEach((h, i) => {
      const c = wsReg.getCell(1, i + 1);
      c.value = h;
      c.font = FONT_HDR_W;
      c.fill = i + 1 >= 26 && i + 1 <= 34 ? FILL_BLUE_HDR : FILL_NAVY;
      c.border = BORDER_STD;
      c.alignment = { horizontal: "center", vertical: "center", wrapText: true };
    });

    let r = 2;
    for (const ch of challans) {
      const secs = ch.sections.length ? ch.sections : [null];
      const tb = ch.tax_breakup;

      secs.forEach((sec, idx) => {
        const isFirst = idx === 0;
        const set = (col, val, fmt, align) => {
          const cell = wsReg.getCell(r, col);
          if (val !== undefined) cell.value = val;
          if (fmt) cell.numFmt = fmt;
          cell.font = FONT_BODY;
          cell.border = BORDER_STD;
          cell.alignment = align || { vertical: "top" };
          return cell;
        };

        set(1, ch.itns_no || null);
        set(2, ch.tan || null);
        set(3, ch.name || null);
        set(4, ch.tax_year || null, "@");
        set(5, ch.major_head || null);
        set(6, ch.minor_head || null);
        set(7, isFirst && ch.amount !== null ? ch.amount : null, numFmt);
        set(8, ch.cin || null, "@");
        set(9, ch.mode_of_payment || null);
        set(10, ch.bank_name || null);
        set(11, ch.bank_ref_number || null, "@");
        set(12, toExcelDate(ch.date_of_deposit), DATE_MMM_FMT);
        set(13, ch.bsr_code || null, "@");
        set(14, ch.challan_no || null, "@");
        set(15, toExcelDate(ch.tender_date), DATE_MMM_FMT);

        if (sec) {
          set(16, sec.s_no);
          set(17, sec.description || null, null, { wrapText: true, vertical: "top" });
          set(18, sec.section_ref || null, null, { wrapText: true, vertical: "top" });
          set(19, sec.section_code || null, "@");
          set(20, sec.tax, numFmt);
          set(21, sec.surcharge, numFmt);
          set(22, sec.edu_cess, numFmt);
          set(23, sec.total, numFmt);
        } else {
          for (let k = 16; k <= 23; k++) set(k, null);
        }

        set(24, { formula: `IF(COUNT(T${r}:W${r})=0,"",N(W${r})-(N(T${r})+N(U${r})+N(V${r})))` }, diffFmt);
        set(25, isFirst ? "Yes" : "No");

        set(26, isFirst ? tb.tax : null, numFmt);
        set(27, isFirst ? tb.surcharge : null, numFmt);
        set(28, isFirst ? tb.edu_cess : null, numFmt);
        set(29, isFirst ? tb.interest : null, numFmt);
        set(30, isFirst ? tb.penalty : null, numFmt);
        set(31, isFirst ? tb.fee_u_s_234e : null, numFmt);
        set(32, isFirst ? tb.total : null, numFmt);

        set(33, null, diffFmt); // filled after lastDataRow known
        set(34, null, diffFmt);

        set(35, ch.payment_month || null);
        set(36, ch.assumed_deduction_month || null);
        const ovCell = set(37, ch.deduction_month_override || null);
        ovCell.fill = FILL_YELLOW;
        set(38, { formula: `IF(TRIM(AK${r})<>"",TRIM(AK${r}),AJ${r})` });
        set(39, { formula: `IF(TRIM(AK${r})<>"","Override",IF(AJ${r}<>"","Assumed","Missing"))` });
        const dupCell = set(40, ch.is_duplicate_cin ? "Yes" : "No");
        if (ch.is_duplicate_cin) dupCell.fill = FILL_ERR;
        const revCell = set(41, ch.needs_review ? "Yes" : "No");
        if (ch.needs_review) revCell.fill = FILL_WARN;
        set(42, ch.source_type || null);
        set(43, ch.source_file || null);
        set(44, ch.challan_key || null);
        r++;
      });
    }

    const lastReg = Math.max(r - 1, 2);
    if (r > 2) {
      for (let rr = 2; rr < r; rr++) {
        wsReg.getCell(rr, 33).value = {
          formula: `IF(Y${rr}="Yes",(SUMIFS($T$2:$T$${lastReg},$AR$2:$AR$${lastReg},AR${rr})+SUMIFS($U$2:$U$${lastReg},$AR$2:$AR$${lastReg},AR${rr})+SUMIFS($V$2:$V$${lastReg},$AR$2:$AR$${lastReg},AR${rr}))-(N(Z${rr})+N(AA${rr})+N(AB${rr})),"")`,
        };
        wsReg.getCell(rr, 34).value = {
          formula: `IF(Y${rr}="Yes",N(AF${rr})-N(G${rr}),"")`,
        };
      }
    }

    const regTotRow = r > 2 ? r : 2;
    for (let c = 1; c <= REG_HEADERS.length; c++) {
      const cell = wsReg.getCell(regTotRow, c);
      cell.fill = FILL_TOTAL;
      cell.border = BORDER_TOT;
      cell.font = FONT_TOTAL;
    }
    wsReg.getCell(regTotRow, 1).value = "TOTAL";
    [7, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 34].forEach((c) => {
      const ltr = colLetter(c);
      const cell = wsReg.getCell(regTotRow, c);
      cell.value = r > 2 ? { formula: `SUM(${ltr}2:${ltr}${lastReg})` } : 0;
      cell.numFmt = c === 24 || c === 33 || c === 34 ? diffFmt : numFmt;
    });

    wsReg.autoFilter = `A1:${colLetter(REG_HEADERS.length)}${Math.max(r - 1, 1)}`;
    wsReg.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
    const regWidths = [12, 14, 26, 11, 22, 22, 15, 22, 15, 16, 20, 14, 11, 12, 14, 7, 38, 30, 9, 14, 13, 13, 14, 11, 12, 15, 14, 14, 13, 13, 15, 15, 13, 13, 15, 17, 17, 16, 13, 12, 12, 19, 30, 11];
    regWidths.forEach((w, i) => { wsReg.getColumn(i + 1).width = w; });
    applyLandscape(wsReg);

    const regRef = (col) => `'Challan Register'!$${colLetter(col)}$2:$${colLetter(col)}$${lastReg}`;

    // ------------------------------------------------------------------
    // Sheet 1: TDS Compliance Summary (exact reference layout)
    // ------------------------------------------------------------------
    const compHeaders = [
      "S.No", "Months", "TDS Sections", "Nature of the TDS Sections",
      "Rate of TDS", "Due Date of Payment", "Actual Date of Payment",
      "Delay In Days", "Amount as per challan",
    ];
    wsComp.getRow(1).height = 36;
    compHeaders.forEach((h, i) => {
      const c = wsComp.getCell(1, i + 1);
      c.value = h;
      c.font = FONT_HDR_B;
      c.fill = FILL_PEACH;
      c.border = BORDER_BLK;
      c.alignment = { horizontal: "center", vertical: "center", wrapText: true };
    });

    const grouped = new Map();
    for (const ch of challans) {
      const dm = P.effectiveDeductionMonth(ch);
      for (const s of ch.sections) {
        const sr = s.section_ref || "";
        const key = `${dm}\0${sr}`;
        if (!grouped.has(key)) {
          grouped.set(key, { dm, secRef: sr, datesMap: new Map(), description: s.description || "", code: s.section_code || "" });
        }
        const g = grouped.get(key);
        const dk = ch.date_of_deposit ? `${ch.date_of_deposit.year}-${String(ch.date_of_deposit.month).padStart(2, "0")}-${String(ch.date_of_deposit.day).padStart(2, "0")}` : "";
        if (!g.datesMap.has(dk)) g.datesMap.set(dk, ch.date_of_deposit || null);
      }
    }

    const sortedGroups = [...grouped.values()].sort((a, b) => {
      const ma = P.monthSortKey(a.dm), mb = P.monthSortKey(b.dm);
      if (ma !== mb) return ma - mb;
      const na = S.lookupSectionNatureAndRate(a.secRef, a.description, a.code);
      const nb = S.lookupSectionNatureAndRate(b.secRef, b.description, b.code);
      const ka = S.sectionDisplaySortKey(na.nature, a.secRef);
      const kb = S.sectionDisplaySortKey(nb.nature, b.secRef);
      return ka[0] !== kb[0] ? ka[0] - kb[0] : ka[1].localeCompare(kb[1]);
    });

    let cr = 2;
    if (!sortedGroups.length) {
      wsComp.mergeCells("A2:I2");
      wsComp.getCell("A2").value = "No section rows parsed";
      wsComp.getCell("A2").font = FONT_SUB;
      for (let c = 1; c <= 9; c++) wsComp.getCell(2, c).border = BORDER_BLK;
      cr = 3;
    } else {
      sortedGroups.forEach((g, idx) => {
        const spanStart = cr;
        const payDates = [...g.datesMap.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b))).map(([, d]) => d);
        const spanEnd = cr + payDates.length - 1;
        const mDate = monthToExcelDate(g.dm);
        const mParts = P.parseMonthStringToParts(g.dm);
        const duePy = computeDueDateUTC(mParts);
        const info = S.lookupSectionNatureAndRate(g.secRef, g.description, g.code);

        wsComp.getCell(spanStart, 1).value = idx + 1;
        const cM = wsComp.getCell(spanStart, 2);
        cM.value = mDate || g.dm || null;
        if (mDate) cM.numFmt = "mmm-yy";
        wsComp.getCell(spanStart, 3).value = g.secRef || null;
        wsComp.getCell(spanStart, 4).value = info.nature || null;
        wsComp.getCell(spanStart, 5).value = info.rate || null;

        payDates.forEach((actDt, off) => {
          const rr = spanStart + off;
          if (mDate) {
            const cDue = wsComp.getCell(rr, 6);
            cDue.value = { formula: `IF(MONTH(B${spanStart})=3,DATE(YEAR(B${spanStart}),4,30),DATE(YEAR(B${spanStart}),MONTH(B${spanStart})+1,7))` };
            cDue.numFmt = DATE_DMY_FMT;
          }
          const cAct = wsComp.getCell(rr, 7);
          cAct.value = toExcelDate(actDt);
          if (actDt) cAct.numFmt = DATE_DMY_FMT;

          const cDel = wsComp.getCell(rr, 8);
          cDel.value = { formula: `IF(OR(F${rr}="",G${rr}=""),"",MIN(0,F${rr}-G${rr}))` };
          cDel.numFmt = "0";
          let isLate = false;
          if (duePy && actDt && actDt.utc.getTime() > duePy.getTime()) {
            isLate = true;
            cDel.fill = FILL_ERR;
            cDel.font = FONT_LATE;
          }

          const dmCrit = mDate ? `TEXT(B${spanStart},"mmmm yyyy")` : (g.dm ? `B${spanStart}` : '"="');
          const secCrit = g.secRef ? `C${spanStart}` : '"="';
          const depCrit = actDt ? `G${rr}` : '"="';
          const cAmt = wsComp.getCell(rr, 9);
          cAmt.value = { formula: `SUMIFS(${regRef(23)},${regRef(38)},${dmCrit},${regRef(18)},${secCrit},${regRef(12)},${depCrit})` };
          cAmt.numFmt = INR_DEC_FMT;

          for (let c = 1; c <= 9; c++) {
            const cell = wsComp.getCell(rr, c);
            cell.border = BORDER_BLK;
            if (!(c === 8 && isLate)) cell.font = FONT_BODY;
            cell.alignment = c <= 7
              ? { horizontal: "center", vertical: "center", wrapText: true }
              : { horizontal: "right", vertical: "center" };
          }
        });

        if (spanEnd > spanStart) {
          for (let c = 1; c <= 5; c++) wsComp.mergeCells(spanStart, c, spanEnd, c);
        }
        cr = spanEnd + 1;
      });
    }

    wsComp.mergeCells(cr, 1, cr, 8);
    wsComp.getCell(cr, 1).value = "TOTAL";
    wsComp.getCell(cr, 1).alignment = { horizontal: "right", vertical: "center" };
    wsComp.getCell(cr, 9).value = sortedGroups.length ? { formula: `SUM(I2:I${cr - 1})` } : 0;
    wsComp.getCell(cr, 9).numFmt = INR_DEC_FMT;
    wsComp.getCell(cr, 9).alignment = { horizontal: "right", vertical: "center" };
    for (let c = 1; c <= 9; c++) {
      const cell = wsComp.getCell(cr, c);
      cell.font = FONT_TOTAL;
      cell.fill = FILL_TOTAL;
      cell.border = BORDER_BLK_TOT;
    }

    const noteRow = cr + 2;
    wsComp.mergeCells(noteRow, 1, noteRow, 9);
    wsComp.getCell(noteRow, 1).value =
      "Notes: Due Date = 7th of following month (30-Apr for March deductions). Delay In Days = 0 if paid on/before due date, negative if late (e.g. -1 = 1 day late). Rates are not printed on ITNS 281N challans; blank rates indicate sections not in the standard lookup table (js/tds_sections.js). Interest, Penalty & Fee u/s 234E/427 are tracked once per challan in 'Section Summary', 'Month Summary', and 'Challan Register'.";
    wsComp.getCell(noteRow, 1).font = FONT_SUB;
    wsComp.getCell(noteRow, 1).alignment = { wrapText: true, vertical: "top" };
    wsComp.getRow(noteRow).height = 28;
    wsComp.views = [{ state: "frozen", ySplit: 1 }];
    [7, 11, 28, 34, 13, 16, 17, 13, 21].forEach((w, i) => { wsComp.getColumn(i + 1).width = w; });
    applyLandscape(wsComp);

    // ------------------------------------------------------------------
    // Sheet 2: Section Summary
    // ------------------------------------------------------------------
    wsSec.getCell("A1").value = "TDS Challan Section Summary (ITNS 281N)";
    wsSec.getCell("A1").font = FONT_TITLE;
    wsSec.getCell("A2").value = "Formula-linked to 'Challan Register'. Challan-level Interest, Penalty & Fee u/s 234E/427 are shown separately below (counted once per challan).";
    wsSec.getCell("A2").font = FONT_SUB;

    ["Code", "Section", "Row Count", "Tax", "Surcharge", "Edu. Cess", "Total", "% of Section Total"].forEach((h, i) => {
      const c = wsSec.getCell(4, i + 1);
      c.value = h;
      c.font = FONT_HDR_W;
      c.fill = FILL_NAVY;
      c.border = BORDER_STD;
      c.alignment = { horizontal: "center", vertical: "center", wrapText: true };
    });

    const secSet = new Map();
    for (const ch of challans) {
      for (const s of ch.sections) {
        const k = `${s.section_code || ""}\0${s.section_ref || ""}`;
        if (!secSet.has(k)) secSet.set(k, [s.section_code || "", s.section_ref || ""]);
      }
    }
    const secKeys = [...secSet.values()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const secTotRow = 5 + Math.max(secKeys.length, 1);

    if (!secKeys.length) {
      wsSec.getCell(5, 1).value = "(No section rows parsed)";
      wsSec.getCell(5, 1).font = FONT_SUB;
    } else {
      secKeys.forEach(([code, sr], i) => {
        const rr = 5 + i;
        wsSec.getCell(rr, 1).value = code;
        wsSec.getCell(rr, 1).numFmt = "@";
        wsSec.getCell(rr, 2).value = sr;
        const cc = code ? `A${rr}` : '"="';
        const sc = sr ? `B${rr}` : '"="';
        wsSec.getCell(rr, 3).value = { formula: `COUNTIFS(${regRef(19)},${cc},${regRef(18)},${sc})` };
        wsSec.getCell(rr, 3).numFmt = "#,##0";
        wsSec.getCell(rr, 4).value = { formula: `SUMIFS(${regRef(20)},${regRef(19)},${cc},${regRef(18)},${sc})` };
        wsSec.getCell(rr, 5).value = { formula: `SUMIFS(${regRef(21)},${regRef(19)},${cc},${regRef(18)},${sc})` };
        wsSec.getCell(rr, 6).value = { formula: `SUMIFS(${regRef(22)},${regRef(19)},${cc},${regRef(18)},${sc})` };
        wsSec.getCell(rr, 7).value = { formula: `SUMIFS(${regRef(23)},${regRef(19)},${cc},${regRef(18)},${sc})` };
        [4, 5, 6, 7].forEach((c) => { wsSec.getCell(rr, c).numFmt = numFmt; });
        wsSec.getCell(rr, 8).value = { formula: `IF($G$${secTotRow}=0,0,G${rr}/$G$${secTotRow})` };
        wsSec.getCell(rr, 8).numFmt = PCT_FMT;
        for (let c = 1; c <= 8; c++) {
          const cell = wsSec.getCell(rr, c);
          cell.border = BORDER_STD;
          cell.font = FONT_BODY;
          if (c === 2) cell.alignment = { wrapText: true, vertical: "top" };
        }
      });
    }

    wsSec.getCell(secTotRow, 1).value = "TOTAL";
    [3, 4, 5, 6, 7, 8].forEach((c) => {
      const ltr = colLetter(c);
      wsSec.getCell(secTotRow, c).value = { formula: `SUM(${ltr}5:${ltr}${secTotRow - 1})` };
      wsSec.getCell(secTotRow, c).numFmt = c === 3 ? "#,##0" : (c === 8 ? PCT_FMT : numFmt);
    });
    for (let c = 1; c <= 8; c++) {
      const cell = wsSec.getCell(secTotRow, c);
      cell.font = FONT_TOTAL;
      cell.fill = FILL_TOTAL;
      cell.border = BORDER_TOT;
    }

    const recStart = secTotRow + 2;
    wsSec.getCell(recStart, 1).value = "Challan-Level Reconciliation (Counted Once Per Challan)";
    wsSec.getCell(recStart, 1).font = FONT_SEC_TITLE;
    const recRows = [
      ["Total Challans", `COUNTIF(${regRef(25)},"Yes")`, "#,##0"],
      ["Section Rows Total (Tax + Surcharge + Cess)", `G${secTotRow}`, numFmt],
      ["Interest (challan-level)", `SUMIFS(${regRef(29)},${regRef(25)},"Yes")`, numFmt],
      ["Penalty (challan-level)", `SUMIFS(${regRef(30)},${regRef(25)},"Yes")`, numFmt],
      ["Fee u/s 234E/427 (challan-level)", `SUMIFS(${regRef(31)},${regRef(25)},"Yes")`, numFmt],
      ["Computed Grand Total (Sections + Int + Pen + Fee)", `SUM(D${recStart + 2}:D${recStart + 5})`, numFmt],
      ["Tax Breakup Total (per Challan Register)", `SUMIFS(${regRef(32)},${regRef(25)},"Yes")`, numFmt],
      ["Header Amount Total (per Challan Register)", `SUMIFS(${regRef(7)},${regRef(25)},"Yes")`, numFmt],
      ["Difference (Computed vs Breakup Total)", `D${recStart + 6}-D${recStart + 7}`, diffFmt],
      ["Difference (Breakup Total vs Header Amount)", `D${recStart + 7}-D${recStart + 8}`, diffFmt],
    ];
    recRows.forEach(([lbl, formula, fmt], i) => {
      const rr = recStart + 1 + i;
      wsSec.mergeCells(rr, 1, rr, 3);
      wsSec.getCell(rr, 1).value = lbl;
      wsSec.getCell(rr, 4).value = { formula };
      wsSec.getCell(rr, 4).numFmt = fmt;
      const isBold = lbl.startsWith("Computed") || lbl.startsWith("Difference");
      wsSec.getCell(rr, 1).font = isBold ? FONT_TOTAL : FONT_BODY;
      wsSec.getCell(rr, 4).font = isBold ? FONT_TOTAL : FONT_BODY;
      for (let c = 1; c <= 4; c++) {
        wsSec.getCell(rr, c).border = BORDER_STD;
        if (lbl.startsWith("Computed")) wsSec.getCell(rr, c).fill = FILL_TOTAL;
      }
    });

    wsSec.autoFilter = `A4:H${secTotRow - 1}`;
    wsSec.views = [{ state: "frozen", ySplit: 4 }];
    [12, 38, 12, 16, 14, 14, 16, 16].forEach((w, i) => { wsSec.getColumn(i + 1).width = w; });
    applyLandscape(wsSec);

    // ------------------------------------------------------------------
    // Sheet 3: Month Summary
    // ------------------------------------------------------------------
    wsMon.getCell("A1").value = "TDS Challan Month Summary";
    wsMon.getCell("A1").font = FONT_TITLE;
    wsMon.getCell("A2").value = "Linked to Effective Deduction Month in 'Challan Register' (reflects overrides automatically). Interest/Penalty/Fee/Total counted once per challan.";
    wsMon.getCell("A2").font = FONT_SUB;
    const monHeaders = [
      "Deduction Month", "Challans", "Section Rows", "Tax", "Surcharge", "Edu. Cess",
      "Section Total", "Interest", "Penalty", "Fee u/s 234E/427", "Breakup Total",
      "Header Amount", "Assumed Challans", "Override Challans", "Review Flagged",
    ];
    wsMon.getRow(4).height = 28;
    monHeaders.forEach((h, i) => {
      const c = wsMon.getCell(4, i + 1);
      c.value = h;
      c.font = FONT_HDR_W;
      c.fill = FILL_NAVY;
      c.border = BORDER_STD;
      c.alignment = { horizontal: "center", vertical: "center", wrapText: true };
    });

    const dedMonths = [...new Set(challans.map((c) => P.effectiveDeductionMonth(c) || "(Missing)"))].sort((a, b) => P.monthSortKey(a) - P.monthSortKey(b));
    const monTotRow = 5 + Math.max(dedMonths.length, 1);
    if (!dedMonths.length) {
      wsMon.getCell(5, 1).value = "(No challans parsed)";
    } else {
      dedMonths.forEach((m, i) => {
        const rr = 5 + i;
        wsMon.getCell(rr, 1).value = m === "(Missing)" ? "" : m;
        const mc = m === "(Missing)" ? '"="' : `A${rr}`;
        wsMon.getCell(rr, 2).value = { formula: `COUNTIFS(${regRef(38)},${mc},${regRef(25)},"Yes")` };
        wsMon.getCell(rr, 3).value = { formula: `COUNTIFS(${regRef(38)},${mc})` };
        wsMon.getCell(rr, 4).value = { formula: `SUMIFS(${regRef(20)},${regRef(38)},${mc})` };
        wsMon.getCell(rr, 5).value = { formula: `SUMIFS(${regRef(21)},${regRef(38)},${mc})` };
        wsMon.getCell(rr, 6).value = { formula: `SUMIFS(${regRef(22)},${regRef(38)},${mc})` };
        wsMon.getCell(rr, 7).value = { formula: `SUMIFS(${regRef(23)},${regRef(38)},${mc})` };
        wsMon.getCell(rr, 8).value = { formula: `SUMIFS(${regRef(29)},${regRef(38)},${mc},${regRef(25)},"Yes")` };
        wsMon.getCell(rr, 9).value = { formula: `SUMIFS(${regRef(30)},${regRef(38)},${mc},${regRef(25)},"Yes")` };
        wsMon.getCell(rr, 10).value = { formula: `SUMIFS(${regRef(31)},${regRef(38)},${mc},${regRef(25)},"Yes")` };
        wsMon.getCell(rr, 11).value = { formula: `SUMIFS(${regRef(32)},${regRef(38)},${mc},${regRef(25)},"Yes")` };
        wsMon.getCell(rr, 12).value = { formula: `SUMIFS(${regRef(7)},${regRef(38)},${mc},${regRef(25)},"Yes")` };
        wsMon.getCell(rr, 13).value = { formula: `COUNTIFS(${regRef(38)},${mc},${regRef(25)},"Yes",${regRef(39)},"Assumed")` };
        wsMon.getCell(rr, 14).value = { formula: `COUNTIFS(${regRef(38)},${mc},${regRef(25)},"Yes",${regRef(39)},"Override")` };
        wsMon.getCell(rr, 15).value = { formula: `COUNTIFS(${regRef(38)},${mc},${regRef(25)},"Yes",${regRef(41)},"Yes")` };
        for (let c = 1; c <= 15; c++) {
          const cell = wsMon.getCell(rr, c);
          cell.font = FONT_BODY;
          cell.border = BORDER_STD;
          if (c >= 4 && c <= 12) cell.numFmt = numFmt;
          else if (c !== 1) cell.numFmt = "#,##0";
        }
      });
    }
    wsMon.getCell(monTotRow, 1).value = "TOTAL";
    for (let c = 2; c <= 15; c++) {
      const ltr = colLetter(c);
      wsMon.getCell(monTotRow, c).value = { formula: `SUM(${ltr}5:${ltr}${monTotRow - 1})` };
      wsMon.getCell(monTotRow, c).numFmt = c >= 4 && c <= 12 ? numFmt : "#,##0";
    }
    for (let c = 1; c <= 15; c++) {
      const cell = wsMon.getCell(monTotRow, c);
      cell.font = FONT_TOTAL;
      cell.fill = FILL_TOTAL;
      cell.border = BORDER_TOT;
    }

    const pmTitle = monTotRow + 3;
    wsMon.getCell(pmTitle, 1).value = "By Payment Month (Date of Deposit)";
    wsMon.getCell(pmTitle, 1).font = FONT_SEC_TITLE;
    const pmHdr = pmTitle + 1;
    ["Payment Month", "Challans", "Section Total", "Interest", "Penalty", "Fee u/s 234E/427", "Breakup Total", "Header Amount"].forEach((h, i) => {
      const c = wsMon.getCell(pmHdr, i + 1);
      c.value = h;
      c.font = FONT_TOTAL;
      c.fill = FILL_SUB_HDR;
      c.border = BORDER_STD;
      c.alignment = { horizontal: "center" };
    });
    const payMonths = [...new Set(challans.map((c) => c.payment_month || "(Missing)"))].sort((a, b) => P.monthSortKey(a) - P.monthSortKey(b));
    const pmStart = pmHdr + 1;
    const pmTot = pmStart + Math.max(payMonths.length, 1);
    payMonths.forEach((pm, i) => {
      const rr = pmStart + i;
      wsMon.getCell(rr, 1).value = pm === "(Missing)" ? "" : pm;
      const pc = pm === "(Missing)" ? '"="' : `A${rr}`;
      wsMon.getCell(rr, 2).value = { formula: `COUNTIFS(${regRef(35)},${pc},${regRef(25)},"Yes")` };
      wsMon.getCell(rr, 3).value = { formula: `SUMIFS(${regRef(23)},${regRef(35)},${pc})` };
      wsMon.getCell(rr, 4).value = { formula: `SUMIFS(${regRef(29)},${regRef(35)},${pc},${regRef(25)},"Yes")` };
      wsMon.getCell(rr, 5).value = { formula: `SUMIFS(${regRef(30)},${regRef(35)},${pc},${regRef(25)},"Yes")` };
      wsMon.getCell(rr, 6).value = { formula: `SUMIFS(${regRef(31)},${regRef(35)},${pc},${regRef(25)},"Yes")` };
      wsMon.getCell(rr, 7).value = { formula: `SUMIFS(${regRef(32)},${regRef(35)},${pc},${regRef(25)},"Yes")` };
      wsMon.getCell(rr, 8).value = { formula: `SUMIFS(${regRef(7)},${regRef(35)},${pc},${regRef(25)},"Yes")` };
      for (let c = 1; c <= 8; c++) {
        const cell = wsMon.getCell(rr, c);
        cell.font = FONT_BODY;
        cell.border = BORDER_STD;
        if (c === 2) cell.numFmt = "#,##0";
        else if (c >= 3) cell.numFmt = numFmt;
      }
    });
    wsMon.getCell(pmTot, 1).value = "TOTAL";
    for (let c = 2; c <= 8; c++) {
      const ltr = colLetter(c);
      wsMon.getCell(pmTot, c).value = { formula: `SUM(${ltr}${pmStart}:${ltr}${pmTot - 1})` };
      wsMon.getCell(pmTot, c).numFmt = c === 2 ? "#,##0" : numFmt;
    }
    for (let c = 1; c <= 8; c++) {
      const cell = wsMon.getCell(pmTot, c);
      cell.font = FONT_TOTAL;
      cell.fill = FILL_TOTAL;
      cell.border = BORDER_TOT;
    }

    wsMon.views = [{ state: "frozen", xSplit: 1, ySplit: 4 }];
    [18, 10, 13, 14, 13, 13, 15, 13, 12, 16, 15, 15, 15, 15, 14].forEach((w, i) => { wsMon.getColumn(i + 1).width = w; });
    applyLandscape(wsMon);

    // ------------------------------------------------------------------
    // Sheet 4: Section x Month (by TAN & Tax Year)
    // ------------------------------------------------------------------
    wsSxm.getCell("A1").value = "Section x Deduction Month (by TAN and Tax Year)";
    wsSxm.getCell("A1").font = FONT_TITLE;
    wsSxm.getCell("A2").value = "Section row totals linked via SUMIFS to 'Challan Register' using Effective Deduction Month.";
    wsSxm.getCell("A2").font = FONT_SUB;

    const mCols = dedMonths.length ? dedMonths : ["(No Data)"];
    const sxmHeaders = ["TAN", "Tax Year", "Code", "Section", ...mCols.map((m) => (m === "(Missing)" ? "" : m)), "Row Total"];
    sxmHeaders.forEach((h, i) => {
      const c = wsSxm.getCell(4, i + 1);
      c.value = h;
      c.font = FONT_HDR_W;
      c.fill = FILL_NAVY;
      c.border = BORDER_STD;
      c.alignment = { horizontal: "center", vertical: "center", wrapText: true };
    });

    const comboMap = new Map();
    for (const ch of challans) {
      for (const s of ch.sections) {
        const key = `${ch.tan || ""}\0${ch.tax_year || ""}\0${s.section_code || ""}\0${s.section_ref || ""}`;
        if (!comboMap.has(key)) comboMap.set(key, [ch.tan || "", ch.tax_year || "", s.section_code || "", s.section_ref || ""]);
      }
    }
    const combos = [...comboMap.values()].sort((a, b) => a.join("\0").localeCompare(b.join("\0")));
    const sxmTotRow = 5 + Math.max(combos.length, 1);
    const lastMonCol = 4 + mCols.length;
    const rtCol = lastMonCol + 1;

    if (!combos.length) {
      wsSxm.getCell(5, 1).value = "(No section rows parsed)";
    } else {
      combos.forEach(([tan, ty, code, sr], i) => {
        const rr = 5 + i;
        wsSxm.getCell(rr, 1).value = tan || null;
        wsSxm.getCell(rr, 2).value = ty || null; wsSxm.getCell(rr, 2).numFmt = "@";
        wsSxm.getCell(rr, 3).value = code || null; wsSxm.getCell(rr, 3).numFmt = "@";
        wsSxm.getCell(rr, 4).value = sr || null;

        const tc = tan ? `$A${rr}` : '"="';
        const yc = ty ? `$B${rr}` : '"="';
        const cc = code ? `$C${rr}` : '"="';
        const sc = sr ? `$D${rr}` : '"="';

        mCols.forEach((mLbl, mi) => {
          const mc = 5 + mi;
          const ml = colLetter(mc);
          const mCrit = mLbl === "(Missing)" ? '"="' : `${ml}$4`;
          const cell = wsSxm.getCell(rr, mc);
          cell.value = { formula: `SUMIFS(${regRef(23)},${regRef(2)},${tc},${regRef(4)},${yc},${regRef(19)},${cc},${regRef(18)},${sc},${regRef(38)},${mCrit})` };
          cell.numFmt = numFmt;
        });

        const rtCell = wsSxm.getCell(rr, rtCol);
        rtCell.value = { formula: `SUM(E${rr}:${colLetter(lastMonCol)}${rr})` };
        rtCell.numFmt = numFmt;

        for (let c = 1; c <= rtCol; c++) {
          const cell = wsSxm.getCell(rr, c);
          cell.font = FONT_BODY;
          cell.border = BORDER_STD;
          if (c === 4) cell.alignment = { wrapText: true, vertical: "top" };
        }
      });
    }

    wsSxm.getCell(sxmTotRow, 1).value = "TOTAL";
    for (let c = 5; c <= rtCol; c++) {
      const ltr = colLetter(c);
      wsSxm.getCell(sxmTotRow, c).value = { formula: `SUM(${ltr}5:${ltr}${sxmTotRow - 1})` };
      wsSxm.getCell(sxmTotRow, c).numFmt = numFmt;
    }
    for (let c = 1; c <= rtCol; c++) {
      const cell = wsSxm.getCell(sxmTotRow, c);
      cell.font = FONT_TOTAL;
      cell.fill = FILL_TOTAL;
      cell.border = BORDER_TOT;
    }
    wsSxm.views = [{ state: "frozen", xSplit: 4, ySplit: 4 }];
    wsSxm.getColumn(1).width = 14;
    wsSxm.getColumn(2).width = 11;
    wsSxm.getColumn(3).width = 10;
    wsSxm.getColumn(4).width = 36;
    for (let c = 5; c <= rtCol; c++) wsSxm.getColumn(c).width = 15;
    applyLandscape(wsSxm);

    // ------------------------------------------------------------------
    // Sheet 6: Needs Review
    // ------------------------------------------------------------------
    wsRev.getCell("A1").value = "Needs Review & Processing Exceptions";
    wsRev.getCell("A1").font = FONT_TITLE;
    wsRev.getCell("A2").value = "Lists April payments, non-zero Interest/Penalty/Fee u/s 234E/427, validation mismatches, duplicate CINs, ignored ITNS 281 files, scanned PDFs needing OCR, and failed files.";
    wsRev.getCell("A2").font = FONT_SUB;

    ["Severity", "Category", "Source File", "Challan Key", "CIN", "Challan No", "Date of Deposit", "Payment Month", "Deduction Month", "Header Amount", "Issue / Details"].forEach((h, i) => {
      const c = wsRev.getCell(4, i + 1);
      c.value = h;
      c.font = FONT_HDR_W;
      c.fill = FILL_NAVY;
      c.border = BORDER_STD;
      c.alignment = { horizontal: "center", vertical: "center", wrapText: true };
    });

    if (!reviewIssues.length) {
      const c = wsRev.getCell(5, 1);
      c.value = "OK";
      c.fill = FILL_OK;
      c.font = FONT_TOTAL;
      wsRev.getCell(5, 2).value = "No issues found";
      for (let col = 1; col <= 11; col++) wsRev.getCell(5, col).border = BORDER_STD;
    } else {
      reviewIssues.forEach((iss, i) => {
        const rr = 5 + i;
        const sc = wsRev.getCell(rr, 1);
        sc.value = iss.severity;
        sc.fill = iss.severity === "Error" ? FILL_ERR : (iss.severity === "Warning" ? FILL_WARN : FILL_INFO);
        sc.font = FONT_TOTAL;
        sc.alignment = { horizontal: "center", vertical: "top" };

        wsRev.getCell(rr, 2).value = iss.category || "";
        wsRev.getCell(rr, 3).value = iss.source_file || "";
        wsRev.getCell(rr, 4).value = iss.challan_key || "";
        wsRev.getCell(rr, 5).value = iss.cin || ""; wsRev.getCell(rr, 5).numFmt = "@";
        wsRev.getCell(rr, 6).value = iss.challan_no || ""; wsRev.getCell(rr, 6).numFmt = "@";
        wsRev.getCell(rr, 7).value = toExcelDate(iss.date_of_deposit);
        if (iss.date_of_deposit) wsRev.getCell(rr, 7).numFmt = DATE_MMM_FMT;
        wsRev.getCell(rr, 8).value = iss.payment_month || "";
        wsRev.getCell(rr, 9).value = iss.deduction_month || "";
        wsRev.getCell(rr, 10).value = iss.amount !== null && iss.amount !== undefined ? iss.amount : null;
        if (iss.amount !== null && iss.amount !== undefined) wsRev.getCell(rr, 10).numFmt = numFmt;
        wsRev.getCell(rr, 11).value = iss.message || "";
        wsRev.getCell(rr, 11).alignment = { wrapText: true, vertical: "top" };

        for (let col = 1; col <= 11; col++) {
          const cell = wsRev.getCell(rr, col);
          cell.border = BORDER_STD;
          if (col !== 1) cell.font = FONT_BODY;
          if (col !== 1 && col !== 11) cell.alignment = { vertical: "top" };
        }
      });
    }

    wsRev.autoFilter = `A4:K${Math.max(4 + reviewIssues.length, 5)}`;
    wsRev.views = [{ state: "frozen", ySplit: 4 }];
    [11, 24, 30, 12, 22, 13, 14, 15, 16, 15, 62].forEach((w, i) => { wsRev.getColumn(i + 1).width = w; });
    applyLandscape(wsRev);

    return wb;
  }

  async function downloadWorkbook(challans, reviewIssues, fileName) {
    const wb = buildWorkbook(challans, reviewIssues);
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "challan_register.xlsx";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  global.TDSExporter = {
    buildWorkbook,
    downloadWorkbook,
  };
})(typeof window !== "undefined" ? window : globalThis);
