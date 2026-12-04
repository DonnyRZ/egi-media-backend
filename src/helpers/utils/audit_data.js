const PRIVATE_KEY = /(password|token|secret|authorization|cookie|api[_-]?key|credential)/i;
const HIDDEN = "[Disembunyikan]";

// Preserve ordinary audit data, including dates and legacy JSON-string payloads.
function redactAuditData(value) {
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(redactAuditData);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key, PRIVATE_KEY.test(key) ? HIDDEN : redactAuditData(item),
    ]));
  }
  if (typeof value === "string" && /^[\s]*[\[{]/.test(value)) {
    try { return JSON.stringify(redactAuditData(JSON.parse(value))); }
    catch { return value; }
  }
  return value;
}

module.exports = { redactAuditData };
