// Shared by the browser (src/) and the server (server.js).
// Turns an XposedOrNot breach-analytics response into the app's result shape.

/**
 * @typedef {Object} Breach
 * @property {string} name
 * @property {string} domain
 * @property {string} industry
 * @property {string} description
 * @property {string[]} dataClasses
 * @property {string} year
 * @property {number} records
 * @property {boolean} verified
 * @property {string} passwordRisk
 */

/**
 * @typedef {Object} EmailResult
 * @property {string} email
 * @property {string|null} riskLabel
 * @property {number|null} riskScore
 * @property {Breach[]} breaches
 * @property {{name: string, count: number}[]} dataTypes
 * @property {number} pasteCount
 * @property {string} [source]
 */

/**
 * @param {string} email
 * @param {any} data
 * @returns {EmailResult}
 */
export function summarizeBreaches(email, data) {
  /** @type {any[]} */
  const raw = data?.ExposedBreaches?.breaches_details ?? [];
  /** @type {Breach[]} */
  const breaches = raw
    .map((b) => ({
      name: String(b?.breach ?? "Unknown"),
      domain: String(b?.domain ?? ""),
      industry: String(b?.industry ?? ""),
      description: String(b?.details ?? ""),
      dataClasses: String(b?.xposed_data ?? "")
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean),
      year: String(b?.xposed_date ?? ""),
      records: Number(b?.xposed_records ?? 0),
      verified: b?.verified === "Yes",
      passwordRisk: String(b?.password_risk ?? "unknown"),
    }))
    .sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || b.records - a.records);

  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const b of breaches) for (const d of b.dataClasses) counts.set(d, (counts.get(d) ?? 0) + 1);
  const dataTypes = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  const risk = data?.BreachMetrics?.risk?.[0];
  return {
    email,
    riskLabel: breaches.length && risk?.risk_label ? String(risk.risk_label) : null,
    riskScore: breaches.length && typeof risk?.risk_score === "number" ? risk.risk_score : null,
    breaches,
    dataTypes,
    pasteCount: Number(data?.PastesSummary?.cnt ?? 0),
  };
}

/** Breaches known only by name (from XposedOrNot's simpler check-email lookup). */
/** @param {string[]} names @returns {Breach[]} */
export function breachesFromNames(names) {
  return names.map((name) => ({
    name,
    domain: "",
    industry: "",
    description: "",
    dataClasses: [],
    year: "",
    records: 0,
    verified: false,
    passwordRisk: "unknown",
  }));
}
