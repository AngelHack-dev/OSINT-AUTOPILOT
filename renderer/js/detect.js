/* Input type detection with confidence + suggestions */
function detectType(raw) {
  const s = (raw || "").trim();
  if (!s) return { type: null, confidence: 0, alternatives: [] };

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phoneRe = /^\+?[\d][\d\s().-]{6,}$/;
  const domainRe = /^(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,24}$/i;
  const ipRe = /^(\d{1,3}\.){3}\d{1,3}$/;
  const usernameRe = /^[a-z0-9._-]{2,30}$/i;

  if (emailRe.test(s)) return { type: "email", confidence: 1, value: s.toLowerCase(), alternatives: [] };
  if (ipRe.test(s) && s.split(".").every(o => +o <= 255)) return { type: "ip", confidence: 1, value: s, alternatives: [] };

  const digits = s.replace(/[\s().+-]/g, "");
  if (phoneRe.test(s) && /^\+?\d+$/.test(digits) && digits.length >= 7 && digits.length <= 15) {
    return { type: "phone", confidence: .95, value: s.replace(/[\s().-]/g, ""), alternatives: [] };
  }
  if (domainRe.test(s) && s.includes(".")) return { type: "domain", confidence: .9, value: s.toLowerCase(), alternatives: ["username"] };

  // name: two+ words, letters
  if (/\s/.test(s) && /^[\p{L}.\s'-]+$/u.test(s) && s.split(/\s+/).length >= 2) {
    return { type: "name", confidence: .85, value: s, alternatives: ["username"] };
  }
  if (usernameRe.test(s)) return { type: "username", confidence: .8, value: s, alternatives: ["name"] };
  // fallback: treat as name if has spaces else username
  if (/\s/.test(s)) return { type: "name", confidence: .5, value: s, alternatives: ["username"] };
  return { type: "username", confidence: .5, value: s, alternatives: ["name", "domain"] };
}

const TYPE_META = {
  username: { icon: "user", color: "var(--accent)" },
  email:    { icon: "mail", color: "var(--info)" },
  phone:    { icon: "phone", color: "var(--ok)" },
  domain:   { icon: "globe", color: "var(--priv)" },
  ip:       { icon: "server", color: "var(--warn)" },
  name:     { icon: "name", color: "var(--accent-2)" },
};
function typeMeta(t) { return TYPE_META[t] || TYPE_META.username; }
function typeHintKey(t) {
  return ({ username: "type_username", email: "type_email", phone: "type_phone",
            domain: "type_domain", ip: "type_domain", name: "type_name" })[t] || "type_unknown";
}
