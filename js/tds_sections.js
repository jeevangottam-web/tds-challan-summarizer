/* Section-to-Nature & TDS Rate lookup matching tds_sections.py */
(function (global) {
  "use strict";

  const SORT_ORDER = {
    "TDS on Contract/Sub-Contractor": 1,
    "TDS on Purchase of Goods": 2,
    "TDS on Professional Services": 3,
    "TDS on Rent": 4,
    "TDS on Salary": 5,
  };

  function lookupSectionNatureAndRate(sectionRef, description) {
    const sec = String(sectionRef || "").trim();
    const desc = String(description || "").trim();
    const secLow = sec.toLowerCase();
    const descLow = desc.toLowerCase();

    if (descLow.includes("salary") || secLow === "392" || secLow.startsWith("392(")) {
      return { nature: "TDS on Salary", rate: "Slab" };
    }
    if (descLow.includes("contract") || descLow.includes("sub-contract")) {
      return { nature: "TDS on Contract/Sub-Contractor", rate: "1%, 2%" };
    }
    if (descLow.includes("purchase of goods") || (descLow.includes("goods") && descLow.includes("purchase"))) {
      return { nature: "TDS on Purchase of Goods", rate: "0.10%" };
    }
    if (descLow.includes("rent")) {
      return { nature: "TDS on Rent", rate: "10%" };
    }
    if (descLow.includes("professional") || descLow.includes("technical")) {
      return { nature: "TDS on Professional Services", rate: "10%" };
    }

    if (secLow.includes("6(i)") && secLow.includes("d(a)")) {
      return { nature: "TDS on Contract/Sub-Contractor", rate: "1%, 2%" };
    }
    if (secLow.includes("8(ii)")) {
      return { nature: "TDS on Purchase of Goods", rate: "0.10%" };
    }
    if (secLow.includes("2(ii)") && secLow.includes("d(b)")) {
      return { nature: "TDS on Rent", rate: "10%" };
    }

    // Never guess an unknown TDS rate
    return { nature: desc || sec, rate: "" };
  }

  function sectionDisplaySortKey(nature, sectionRef) {
    return [SORT_ORDER[nature] || 99, sectionRef || ""];
  }

  global.TDSSections = {
    lookupSectionNatureAndRate,
    sectionDisplaySortKey,
  };
})(typeof window !== "undefined" ? window : globalThis);
