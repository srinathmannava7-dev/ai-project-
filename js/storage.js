// Thin wrappers around localStorage (persistent) and sessionStorage (tab-scoped)
export const Storage = {
  local: {
    get(key, def = null) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; }
      catch { return def; }
    },
    set(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('localStorage set failed', e); }
    },
    remove(key) { try { localStorage.removeItem(key); } catch {} }
  },
  session: {
    get(key, def = null) {
      try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : def; }
      catch { return def; }
    },
    set(key, val) {
      try { sessionStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('sessionStorage set failed', e); }
    },
    remove(key) { try { sessionStorage.removeItem(key); } catch {} }
  }
};
