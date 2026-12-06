// ============================================================================
//  API-Helfer + kleine Utilities. Wird von allen Seiten genutzt.
// ============================================================================
const API_BASE = (window.SVF_CONFIG && window.SVF_CONFIG.API_BASE_URL || "").replace(/\/$/, "");

const SVF = {
  // ---- Auth-Token (Admin) ----
  token() { return localStorage.getItem("svf_token") || null; },
  setToken(t) { t ? localStorage.setItem("svf_token", t) : localStorage.removeItem("svf_token"); },
  user() { try { return JSON.parse(localStorage.getItem("svf_user") || "null"); } catch { return null; } },
  setUser(u) { u ? localStorage.setItem("svf_user", JSON.stringify(u)) : localStorage.removeItem("svf_user"); },

  // ---- HTTP ----
  async get(path) {
    const r = await fetch(API_BASE + path, { headers: this._authHeaders() });
    return this._handle(r);
  },
  async send(method, path, body, isForm = false) {
    const opts = { method, headers: this._authHeaders() };
    if (isForm) { opts.body = body; }
    else if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    const r = await fetch(API_BASE + path, opts);
    return this._handle(r);
  },
  _authHeaders() {
    const h = {};
    const t = this.token();
    if (t) h["Authorization"] = "Bearer " + t;
    return h;
  },
  async _handle(r) {
    if (r.status === 401) { // Token ungültig/abgelaufen
      const hadToken = !!this.token();
      if (hadToken) { this.setToken(null); this.setUser(null); }
      // Nur bei einer zuvor bestehenden Sitzung (nicht beim Login-Versuch) den
      // Abgelaufen-Handler auslösen – der Adminbereich springt dann zur Anmeldung.
      if (hadToken && typeof this.onAuthError === "function") this.onAuthError();
      throw new ApiError("Nicht angemeldet.", 401);
    }
    if (r.status === 204) return null;
    const text = await r.text();
    const data = text ? safeJson(text) : null;
    if (!r.ok) throw new ApiError((data && data.message) || ("Fehler " + r.status), r.status, data);
    return data;
  },

  // ---- Bild-URL aus Image-Id ----
  imageUrl(id) { return id ? `${API_BASE}/api/images/${id}` : null; },
  downloadUrl(id) { return `${API_BASE}/api/downloads/${id}/file`; },
  apiBase() { return API_BASE; }
};

class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}

function safeJson(t) { try { return JSON.parse(t); } catch { return null; } }

// ---- Formatierung / Sicherheit ----
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatDate(iso, withTime = false) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const opt = withTime
    ? { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }
    : { day: "2-digit", month: "long", year: "numeric" };
  // hour12:false erzwingt 24h (kein AM/PM), unabhängig von der Browser-Sprache
  return withTime ? d.toLocaleString("de-DE", opt) : d.toLocaleDateString("de-DE", opt);
}

function qs(name) { return new URLSearchParams(location.search).get(name); }

// ============================================================================
//  Saison-Fenster je Bereich
//  Eine Saison heißt im Verein "2026/27", die Bereiche laufen darin aber
//  unterschiedlich: der Liga-Spielbetrieb startet im Sommer (Spieltage ab ca.
//  September), der Monatspokal läuft von Dezember bis November – die Pokale
//  werden auf der Weihnachtsfeier übergeben, der Dezember gehört also schon
//  zur neuen Saison. Deshalb wird die laufende Saison je Bereich aus dem Datum
//  bestimmt und nicht allein aus dem Kennzeichen "aktuelle Saison" (das kann
//  nur auf eine Saison zeigen und liegt zwischen September und November
//  zwangsläufig für einen der beiden Bereiche falsch).
//  Das Fenster dauert immer zwölf Monate ab dem Startmonat im Startjahr.
// ============================================================================
const SEASON_WINDOW_START_MONTH = {   // 0 = Januar
  Monatspokal: 11,                    // Dez (Startjahr) – Nov (Startjahr + 1)
  _default: 6                         // Jul (Startjahr) – Jun (Startjahr + 1)
};

// Startjahr einer Saison: "2026/27" -> 2026; ersatzweise aus dem Startdatum.
function seasonStartYear(season) {
  const m = String((season && season.name) || "").match(/(\d{4})/);
  if (m) return Number(m[1]);
  if (season && season.startDate) {
    const d = new Date(season.startDate);
    if (!isNaN(d)) return d.getFullYear();
  }
  return null;
}

// Erster Tag des Saison-Fensters eines Bereichs (null = Saison ohne Jahreszahl).
function seasonWindowStart(season, type) {
  const year = seasonStartYear(season);
  if (year === null) return null;
  const month = SEASON_WINDOW_START_MONTH[type] ?? SEASON_WINDOW_START_MONTH._default;
  return new Date(year, month, 1);
}

// Die zum Stichtag (Standard: heute) laufende Saison eines Bereichs – sonst null.
// Bei mehreren Treffern gewinnt die zuletzt begonnene Saison.
function seasonForDate(seasons, type, date) {
  const day = date || new Date();
  let best = null, bestStart = null;
  for (const s of seasons || []) {
    const start = seasonWindowStart(s, type);
    if (!start || start > day) continue;
    const end = new Date(start.getFullYear() + 1, start.getMonth(), 1);   // exklusiv
    if (day >= end) continue;
    if (!bestStart || start > bestStart) { best = s; bestStart = start; }
  }
  return best;
}
