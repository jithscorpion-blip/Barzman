export class ApiErr extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const r = await fetch(path, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: {
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiErr(r.status, data.error ?? 'generic');
  return data as T;
}

export type Product = {
  id: string; sku: string; name_en: string; name_ar: string; desc_en: string; desc_ar: string;
  category: 'gallon' | 'bottle' | 'pack'; kind: 'returnable' | 'disposable' | 'standard'; pack_qty: number;
  price_baisa: number; deposit_baisa: number; subscribable: boolean; available: number; upp: number;
};
export type Area = { id: string; name_en: string; name_ar: string; route_code: string; lat: number | null; lng: number | null };
export type Address = { id: number; label: string; area_id: string; building: string; notes: string; lat: number | null; lng: number | null; geo_text: string; is_default: boolean; area_en: string; area_ar: string; route_code: string };
export type SlotT = { id: string; label: string };
export type SlotStatus = 'open' | 'few' | 'full' | 'closed';
export type SlotDays = { warehouse: { id: string; name_en: string; name_ar: string }; days: { date: string; slots: (SlotT & { status: SlotStatus; dropsLeft: number })[] }[] };
export type Me = {
  id: number; phone: string; name: string; lang: 'en' | 'ar'; walletBaisa: number; bottlesHeld: number; depositBaisa: number;
  addresses: Address[];
  nextDelivery: null | { id: number; number: string; delivery_date: string; slot: string; status: string; units: number };
  subscription: null | { id: number; product_id: string; qty: number; frequency: string; delivery_day: number; slot: string; status: string; next_date: string; name_en: string; name_ar: string; payment_method: string };
};
export type Quote = { goods_baisa: number; deposit_baisa: number; total_baisa: number; empties_expected: number; new_bottles: number; returnable_qty: number };
