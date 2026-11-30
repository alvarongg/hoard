import type { Watch } from "@/types";

export function makeWatch(id: string, domain = "a.com", over: Partial<Watch> = {}): Watch {
  return {
    id,
    wishlist_item_id: "i",
    url: `https://${domain}/${id}`,
    domain,
    selectors: { price: { css: "#p", xpath: "", sample: "", attr: null } },
    interval_minutes: 360,
    enabled: true,
    currency_hint: null,
    last_checked_at: null,
    last_status: null,
    last_error: null,
    last_name: null,
    last_price: null,
    last_currency: null,
    last_in_stock: null,
    item_title: "t",
    due: true,
    ...over,
  };
}
