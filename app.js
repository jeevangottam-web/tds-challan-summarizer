/* UI Controller for 100% Offline In-Browser TDS Challan Summarizer */
(function () {
  "use strict";

  const P = window.TDSParser;
  const S = window.TDSSections;
  const E = window.TDSExporter;

  const state = {
    challans: [],
    fileRecords: [],
    reviewIssues: [],
    duplicateCins: [],
    activeTab: "compliance",
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function readAllDirEntries(dirReader) {
    return new Promise((resolve, reject) => {
      const all = [];
      const readBatch = () => {
        dirReader.readEntries((entries) => {
          if (!entries.length) {
            resolve(all);
          } else {
            all.push(...entries);
            readBatch();
          }
        }, reject);
      };
      readBatch();
    });
  }

  function fileFromEntry(entry) {
    return new Promise((resolve, reject) => entry.file(resolve, reject));
  }

  async function walkEntry(entry, prefix) {
    if (!entry) return [];
    if (entry.isFile) {
      const file = await fileFromEntry(entry);
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      return [{ file, relPath }];
    }
    if (entry.isDirectory) {
      const dirReader = entry.createReader();
      const children = await readAllDirEntries(dirReader);
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      const results = [];
      for (const child of children) {
        const sub = await walkEntry(child, nextPrefix);
        results.push(...sub);
      }
      return results;
    }
    return [];
  }

  async function collectDroppedItems(dataTransfer) {
    const items = dataTransfer && dataTransfer.items ? [...dataTransfer.items] : [];
    const hasEntries = items.some((it) => typeof it.webkitGetAsEntry === "function");
    if (!hasEntries) {
      return [...(dataTransfer.files || [])].map((file) => ({
        file,
        relPath: file.webkitRelativePath || file.name,
      }));
    }
    const collected = [];
    for (const it of items) {
      if (it.kind !== "file") continue;
      const entry = it.webkitGetAsEntry();
      if (entry) {
        const found = await walkEntry(entry, "");
        collected.push(...found);
      }
    }
    return collected;
  }

  function normalizeFileList(fileList) {
    return [...fileList].map((file) => ({
      file,
      relPath: (file.webkitRelativePath || file.name).replace(/\\/g, "/"),
    }));
  }

  async function handleFileEntries(entries) {
    const filtered = entries.filter((e) => {
      if (!e || !e.file || !e.file.name) return false;
      const base = e.file.name;
      return !/^(?:\.gitkeep|\.ds_store|thumbs\.db|desktop\.ini)$/i.test(base);
    });
    if (!filtered.length) {
      $("progressLine").textContent = "No files found inside the selected folder.";
      return;
    }

    // Natural numeric sort so 1.Apr25, 2.May25, ..., 10.Jan26, 12.Mar26 stay in order
    filtered.sort((a, b) => a.relPath.localeCompare(b.relPath, undefined, { numeric: true, sensitivity: "base" }));

    const progress = $("progressLine");
    $("downloadBtn").disabled = true;

    let nextIdx = state.challans.length + 1;
    for (let i = 0; i < filtered.length; i++) {
      const { file, relPath } = filtered[i];
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      progress.textContent = `Processing ${i + 1} of ${filtered.length}: ${relPath}...`;

      if (["png", "jpg", "jpeg", "tif", "tiff", "bmp"].includes(ext)) {
        state.fileRecords.push({
          file_name: relPath,
          status: "OCR Required",
          message: "Image files require local OCR. Use the offline Python desktop tool (Tesseract OCR) or download the digital PDF from e-Pay Tax.",
        });
        continue;
      }
      if (ext !== "pdf") {
        state.fileRecords.push({
          file_name: relPath,
          status: "Unsupported",
          message: `Unsupported file type '.${ext || "(none)"}'. Drop digital ITNS 281N PDFs.`,
        });
        continue;
      }

      try {
        const buf = await file.arrayBuffer();
        const key = `CH-${String(nextIdx).padStart(4, "0")}`;
        const out = await P.parsePdfArrayBuffer(buf, relPath, key);
        if (out.status === "Parsed") {
          nextIdx++;
          state.challans.push(out.challan);
          state.fileRecords.push({
            file_name: relPath,
            status: "Parsed",
            challan_key: key,
            message: `Parsed ${out.challan.sections.length} section row(s).`,
          });
        } else {
          state.fileRecords.push({
            file_name: relPath,
            status: out.status,
            message: out.message,
          });
        }
      } catch (err) {
        state.fileRecords.push({
          file_name: relPath,
          status: "Failed",
          message: `Could not read PDF: ${err && err.message ? err.message : String(err)}`,
        });
      }
    }

    recomputeAndRender();
    progress.textContent = `Done! Processed ${filtered.length} file(s) across all subfolders locally in your browser (nothing uploaded).`;
  }

  function recomputeAndRender() {
    const res = P.refreshAllIssues(state.challans, state.fileRecords);
    state.reviewIssues = res.reviewIssues;
    state.duplicateCins = res.duplicateCins;

    const hasAny = state.fileRecords.length > 0;
    $("resultsSection").classList.toggle("hidden", !hasAny);
    $("kpiGrid").classList.toggle("hidden", !hasAny);
    $("downloadBtn").disabled = !hasAny;
    $("clearBtn").disabled = !hasAny;

    renderKPIs();
    renderActiveTab();
  }

  function renderKPIs() {
    let secTotal = 0;
    let interestTotal = 0;
    let otherCharges = 0;
    let headerTotal = 0;
    for (const ch of state.challans) {
      headerTotal += ch.amount || 0;
      for (const s of ch.sections) secTotal += s.total || 0;
      interestTotal += ch.tax_breakup.interest || 0;
      otherCharges += (ch.tax_breakup.penalty || 0) + (ch.tax_breakup.fee_u_s_234e || 0) + (ch.tax_breakup.others || 0);
    }
    const diff = (secTotal + interestTotal + otherCharges) - headerTotal;
    const errs = state.reviewIssues.filter((i) => i.severity === "Error").length;
    const warns = state.reviewIssues.filter((i) => i.severity === "Warning").length;

    $("kpiChallans").textContent = String(state.challans.length);
    $("kpiChallansSub").textContent = `${state.fileRecords.length} file(s) seen`;
    $("kpiTds").textContent = `₹ ${P.formatINR(secTotal, false)}`;
    $("kpiCharges").textContent = `₹ ${P.formatINR(interestTotal + otherCharges, false)}`;
    $("kpiTotal").textContent = `₹ ${P.formatINR(headerTotal, false)}`;

    const diffCard = $("kpiDiffCard");
    diffCard.className = `kpi ${diff === 0 ? "ok" : "err"}`;
    $("kpiDiff").textContent = diff === 0 ? "₹ 0 (OK)" : `₹ ${P.formatINR(diff, false)}`;

    const revCard = $("kpiReviewCard");
    revCard.className = `kpi ${errs > 0 ? "err" : (warns > 0 ? "warn" : "ok")}`;
    $("kpiReview").textContent = `${errs} Err / ${warns} Warn`;
    $("tabReviewCount").textContent = String(state.reviewIssues.length);
  }

  function renderActiveTab() {
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
    });
    const host = $("tabContent");
    if (state.activeTab === "compliance") host.innerHTML = buildComplianceHtml();
    else if (state.activeTab === "challans") host.innerHTML = buildChallansHtml();
    else if (state.activeTab === "review") host.innerHTML = buildReviewHtml();
    else host.innerHTML = buildFilesLogHtml();

    // Wire inline Deduction Month Override inputs
    host.querySelectorAll(".override-input").forEach((inp) => {
      inp.addEventListener("change", () => {
        const key = inp.dataset.key;
        const ch = state.challans.find((c) => c.challan_key === key);
        if (ch) {
          ch.deduction_month_override = inp.value.trim();
          recomputeAndRender();
        }
      });
    });
  }

  function buildComplianceHtml() {
    const grouped = new Map();
    for (const ch of state.challans) {
      const dm = P.effectiveDeductionMonth(ch);
      for (const s of ch.sections) {
        const sr = s.section_ref || "";
        const key = `${dm}\0${sr}`;
        if (!grouped.has(key)) {
          grouped.set(key, { dm, secRef: sr, description: s.description || "", byDate: new Map() });
        }
        const g = grouped.get(key);
        const dk = ch.date_of_deposit ? `${ch.date_of_deposit.year}-${String(ch.date_of_deposit.month).padStart(2, "0")}-${String(ch.date_of_deposit.day).padStart(2, "0")}` : "";
        if (!g.byDate.has(dk)) g.byDate.set(dk, { dt: ch.date_of_deposit, amt: 0 });
        g.byDate.get(dk).amt += s.total || 0;
      }
    }

    const groups = [...grouped.values()].sort((a, b) => {
      const ma = P.monthSortKey(a.dm), mb = P.monthSortKey(b.dm);
      if (ma !== mb) return ma - mb;
      const na = S.lookupSectionNatureAndRate(a.secRef, a.description);
      const nb = S.lookupSectionNatureAndRate(b.secRef, b.description);
      const ka = S.sectionDisplaySortKey(na.nature, a.secRef);
      const kb = S.sectionDisplaySortKey(nb.nature, b.secRef);
      return ka[0] !== kb[0] ? ka[0] - kb[0] : ka[1].localeCompare(kb[1]);
    });

    if (!groups.length) return `<div class="empty-state">No TDS section rows found yet.</div>`;

    let grand = 0;
    const rowsHtml = [];
    groups.forEach((g, idx) => {
      const dates = [...g.byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
      const rs = dates.length;
      const mp = P.parseMonthStringToParts(g.dm);
      const mShort = mp ? `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][mp.month - 1]}-${String(mp.year).slice(2)}` : escapeHtml(g.dm);
      const dueDt = mp
        ? (mp.month === 3 ? { year: mp.year, month: 4, day: 30, utc: new Date(Date.UTC(mp.year, 3, 30)) }
          : { year: mp.month === 12 ? mp.year + 1 : mp.year, month: mp.month === 12 ? 1 : mp.month + 1, day: 7, utc: new Date(Date.UTC(mp.month === 12 ? mp.year + 1 : mp.year, mp.month === 12 ? 0 : mp.month, 7)) })
        : null;
      const fmtDmy = (d) => d ? `${String(d.day).padStart(2, "0")}-${String(d.month).padStart(2, "0")}-${d.year}` : "";
      const info = S.lookupSectionNatureAndRate(g.secRef, g.description);

      dates.forEach((dEntry, off) => {
        grand += dEntry.amt;
        let delay = "";
        let isLate = false;
        if (dueDt && dEntry.dt) {
          const diffDays = Math.round((dueDt.utc.getTime() - dEntry.dt.utc.getTime()) / 86400000);
          delay = Math.min(0, diffDays);
          isLate = delay < 0;
        }
        rowsHtml.push(`<tr>
          ${off === 0 ? `<td class="center" rowspan="${rs}">${idx + 1}</td>` : ""}
          ${off === 0 ? `<td class="center" rowspan="${rs}">${mShort}</td>` : ""}
          ${off === 0 ? `<td class="center" rowspan="${rs}">${escapeHtml(g.secRef)}</td>` : ""}
          ${off === 0 ? `<td class="center" rowspan="${rs}">${escapeHtml(info.nature)}</td>` : ""}
          ${off === 0 ? `<td class="center" rowspan="${rs}">${escapeHtml(info.rate)}</td>` : ""}
          <td class="center">${fmtDmy(dueDt)}</td>
          <td class="center">${fmtDmy(dEntry.dt)}</td>
          <td class="${isLate ? "late-cell" : "num"}">${delay}</td>
          <td class="num">${P.formatINR(dEntry.amt, true)}</td>
        </tr>`);
      });
    });

    return `<div class="table-wrap"><table>
      <thead class="peach"><tr>
        <th>S.No</th><th>Months</th><th>TDS Sections</th><th>Nature of the TDS Sections</th>
        <th>Rate of TDS</th><th>Due Date of Payment</th><th>Actual Date of Payment</th>
        <th>Delay In Days</th><th>Amount as per challan</th>
      </tr></thead>
      <tbody>
        ${rowsHtml.join("")}
        <tr style="background:#ededed;font-weight:700;">
          <td colspan="8" style="text-align:right;">TOTAL (TDS Sections)</td>
          <td class="num">${P.formatINR(grand, true)}</td>
        </tr>
      </tbody>
    </table></div>
    <p class="hint">Preview of the <strong>TDS Compliance Summary</strong> sheet. The downloaded Excel file contains all 6 formula-linked sheets in Indian number format.</p>`;
  }

  function buildChallansHtml() {
    if (!state.challans.length) return `<div class="empty-state">No ITNS 281N challans parsed.</div>`;
    const rows = state.challans.map((ch) => {
      const status = P.deductionMonthStatus(ch);
      const badgeCls = status === "Override" ? "badge-info" : (status === "Assumed" ? "badge-ok" : "badge-err");
      const flags = [];
      if (ch.is_duplicate_cin) flags.push(`<span class="badge badge-err">DUP</span>`);
      if (ch.is_april_payment) flags.push(`<span class="badge badge-warn">APR</span>`);
      if (ch.tax_breakup.interest) flags.push(`<span class="badge badge-warn">INT</span>`);
      if (ch.tax_breakup.fee_u_s_234e) flags.push(`<span class="badge badge-warn">FEE</span>`);
      return `<tr>
        <td>${escapeHtml(ch.challan_key)}</td>
        <td><code>${escapeHtml(ch.cin || "(missing)")}</code></td>
        <td>${escapeHtml(ch.tan)}</td>
        <td class="center">${escapeHtml(P.formatDateDisplay(ch.date_of_deposit))}</td>
        <td>${escapeHtml(ch.payment_month)}</td>
        <td><input class="override-input" data-key="${escapeHtml(ch.challan_key)}" placeholder="${escapeHtml(ch.assumed_deduction_month || "e.g. April 2026")}" value="${escapeHtml(ch.deduction_month_override)}" title="Type e.g. 'March 2026' to override the assumed deduction month"></td>
        <td><span class="badge ${badgeCls}">${status}</span></td>
        <td class="num">${ch.sections.length}</td>
        <td class="num">${P.formatINR(ch.amount, false)}</td>
        <td>${flags.join(" ") || `<span class="badge badge-ok">OK</span>`}</td>
        <td>${escapeHtml(ch.source_file)}</td>
      </tr>`;
    }).join("");
    return `<div class="table-wrap"><table>
      <thead><tr>
        <th>Key</th><th>CIN</th><th>TAN</th><th class="center">Deposit Date</th>
        <th>Payment Month</th><th>Deduction Month (Edit)</th><th>Status</th>
        <th class="num">Rows</th><th class="num">Header Amt</th><th>Flags</th><th>File</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="hint">Type a month like <strong>March 2026</strong> in any yellow box to override the assumed deduction month before downloading Excel. Press Enter or click outside the box to apply.</p>`;
  }

  function buildReviewHtml() {
    if (!state.reviewIssues.length) {
      return `<div class="empty-state"><span class="badge badge-ok">OK</span> &nbsp;No errors or warnings found!</div>`;
    }
    const rows = state.reviewIssues.map((iss) => {
      const cls = iss.severity === "Error" ? "badge-err" : (iss.severity === "Warning" ? "badge-warn" : "badge-info");
      return `<tr>
        <td><span class="badge ${cls}">${escapeHtml(iss.severity)}</span></td>
        <td>${escapeHtml(iss.category)}</td>
        <td>${escapeHtml(iss.challan_key || "")}</td>
        <td><code>${escapeHtml(iss.cin || "")}</code></td>
        <td class="num">${iss.amount !== null && iss.amount !== undefined ? P.formatINR(iss.amount, false) : ""}</td>
        <td>${escapeHtml(iss.source_file || "")}</td>
        <td>${escapeHtml(iss.message || "")}</td>
      </tr>`;
    }).join("");
    return `<div class="table-wrap"><table>
      <thead><tr>
        <th>Severity</th><th>Category</th><th>Key</th><th>CIN</th><th class="num">Amount</th><th>Source File</th><th>Details</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  function buildFilesLogHtml() {
    if (!state.fileRecords.length) return `<div class="empty-state">No files loaded yet.</div>`;
    const rows = state.fileRecords.map((rec) => {
      const cls = rec.status === "Parsed" ? "badge-ok" : (rec.status === "Failed" ? "badge-err" : "badge-warn");
      return `<tr>
        <td><span class="badge ${cls}">${escapeHtml(rec.status)}</span></td>
        <td>${escapeHtml(rec.challan_key || "")}</td>
        <td>${escapeHtml(rec.file_name)}</td>
        <td>${escapeHtml(rec.message)}</td>
      </tr>`;
    }).join("");
    return `<div class="table-wrap"><table>
      <thead><tr><th>Status</th><th>Key</th><th>File Name</th><th>Note</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  // Wire DOM events
  document.addEventListener("DOMContentLoaded", () => {
    const dz = $("dropzone");
    const fileInput = $("fileInput");
    const folderInput = $("folderInput");

    $("pickFilesBtn").addEventListener("click", (e) => { e.stopPropagation(); fileInput.click(); });
    $("pickFolderBtn").addEventListener("click", (e) => { e.stopPropagation(); folderInput.click(); });
    dz.addEventListener("click", () => fileInput.click());

    fileInput.addEventListener("change", (e) => {
      handleFileEntries(normalizeFileList(e.target.files));
      fileInput.value = "";
    });
    folderInput.addEventListener("change", (e) => {
      handleFileEntries(normalizeFileList(e.target.files));
      folderInput.value = "";
    });

    ["dragenter", "dragover"].forEach((ev) => {
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    });
    ["dragleave", "drop"].forEach((ev) => {
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("dragover"); });
    });
    dz.addEventListener("drop", async (e) => {
      if (!e.dataTransfer) return;
      $("progressLine").textContent = "Scanning folders and subfolders...";
      try {
        const entries = await collectDroppedItems(e.dataTransfer);
        await handleFileEntries(entries);
      } catch (err) {
        $("progressLine").textContent = `Could not scan dropped folder: ${err && err.message ? err.message : String(err)}`;
      }
    });

    $("clearBtn").addEventListener("click", () => {
      state.challans = [];
      state.fileRecords = [];
      state.reviewIssues = [];
      state.duplicateCins = [];
      $("progressLine").textContent = "";
      recomputeAndRender();
    });

    $("downloadBtn").addEventListener("click", async () => {
      const btn = $("downloadBtn");
      btn.disabled = true;
      btn.textContent = "Building Excel...";
      try {
        await E.downloadWorkbook(state.challans, state.reviewIssues, "challan_register.xlsx");
      } catch (err) {
        alert("Failed to generate Excel workbook: " + (err && err.message ? err.message : String(err)));
      } finally {
        btn.textContent = "Download Excel (.xlsx)";
        btn.disabled = !state.fileRecords.length;
      }
    });

    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.dataset.tab;
        renderActiveTab();
      });
    });
  });
})();
