import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Area, type Me, type Product } from './api';
import { t as tt, type Key, type Lang } from '../../shared/i18n';

type Ctx = {
  lang: Lang; setLang: (l: Lang) => void; t: (k: Key, v?: Record<string, string | number>) => string;
  token: string | null; setToken: (t: string | null) => void;
  me: Me | null; refreshMe: () => Promise<void>;
  products: Product[]; areas: Area[];
  cart: Record<string, number>; setQty: (id: string, qty: number) => void; clearCart: () => void;
  name: (o: { name_en: string; name_ar: string }) => string;
};

const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

function stored<T>(key: string, init: T): T {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : init; } catch { return init; }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => stored('bz.lang', 'en'));
  const [token, setTokenState] = useState<string | null>(() => stored('bz.token', null));
  const [me, setMe] = useState<Me | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [cart, setCart] = useState<Record<string, number>>(() => stored('bz.cart', {}));

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('bz.lang', JSON.stringify(lang));
  }, [lang]);
  useEffect(() => { localStorage.setItem('bz.cart', JSON.stringify(cart)); }, [cart]);
  useEffect(() => { api('/api/catalog').then((c) => { setProducts(c.products); setAreas(c.areas); }); }, []);

  const setToken = (v: string | null) => { setTokenState(v); localStorage.setItem('bz.token', JSON.stringify(v)); if (!v) setMe(null); };
  const refreshMe = useCallback(async () => {
    if (!token) return;
    try { setMe(await api('/api/me', { token })); } catch { setToken(null); }
  }, [token]);
  useEffect(() => { refreshMe(); }, [refreshMe]);

  const value = useMemo<Ctx>(() => ({
    lang, setLang: setLangState, t: (k, v) => tt(lang, k, v), token, setToken, me, refreshMe, products, areas, cart,
    setQty: (id, qty) => setCart((c) => { const n = { ...c }; if (qty <= 0) delete n[id]; else n[id] = Math.min(qty, 50); return n; }),
    clearCart: () => setCart({}),
    name: (o) => (lang === 'ar' ? o.name_ar : o.name_en),
  }), [lang, token, me, refreshMe, products, areas, cart]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
