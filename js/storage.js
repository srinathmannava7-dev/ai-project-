// localStorage and sessionStorage wrappers with error handling
export const LS = {
  get(key, def = null) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('LS write fail', e); } },
  remove(key) { try { localStorage.removeItem(key); } catch {} }
};

export const SS = {
  get(key, def = null) { try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(key, val) { try { sessionStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('SS write fail', e); } },
  remove(key) { try { sessionStorage.removeItem(key); } catch {} }
};
