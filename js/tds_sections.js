/* Section-to-Nature & TDS Rate lookup matching tds_sections.py (ITNS 281N + ITNS 281) */
(function (global) {
  "use strict";

  const SORT_ORDER = {
    "TDS on Contract/Sub-Contractor": 1,
    "TDS on Purchase of Goods": 2,
    "TDS on Professional Services": 3,
    "TDS on Rent": 4,
    "TDS on Salary": 5,
  };

  function lookupSectionNatureAndRate(sectionRef, description, sectionCode) {
    const sec = String(sectionRef || "").trim();
    const desc = String(description || "").trim();
    const code = String(sectionCode || "").trim().toUpperCase();
    const secLow = sec.toLowerCase();
    const descLow = desc.toLowerCase();

    if (
      descLow.includes("salary") ||
      ["392", "192", "192a", "192b", "92a", "92b"].includes(secLow) ||
      secLow.startsWith("392(") ||
      ["92A", "92B", "92C"].includes(code)
    ) {
      return { nature: "TDS on Salary", rate: "Slab" };
    }
    if (descLow.includes("contract") || descLow.includes("sub-contract") || secLow === "194c" || secLow === "94c" || code === "94C") {
      return { nature: "TDS on Contract/Sub-Contractor", rate: "1%, 2%" };
    }
    if (
      descLow.includes("purchase of goods") ||
      (descLow.includes("goods") && descLow.includes("purchase")) ||
      secLow === "194q" || secLow === "94q" || code === "94Q"
    ) {
      return { nature: "TDS on Purchase of Goods", rate: "0.10%" };
    }
    if (descLow.includes("rent") || secLow === "194i" || secLow === "94i" || code === "94I") {
      return { nature: "TDS on Rent", rate: "10%" };
    }
    if (
      descLow.includes("professional") || descLow.includes("technical") ||
      secLow === "194j" || secLow === "94j" || code === "94J"
    ) {
      return { nature: "TDS on Professional Services", rate: "10%" };
    }
    if (descLow.includes("commission") || descLow.includes("brokerage") || secLow === "194h" || secLow === "94h" || code === "94H") {
      return { nature: "TDS on Commission/Brokerage", rate: "" };
    }
    if (secLow === "194a" || secLow === "94a" || code === "94A") {
      return { nature: "TDS on Interest other than Securities", rate: "" };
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
