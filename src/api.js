async function call(path, { method = "GET", body, pin } = {}) {
  const r = await fetch(path, {
    method,
    headers: { "content-type": "application/json", ...(pin ? { "x-vendor-pin": pin } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}
export const api = {
  state: () => call("/api/state"),
  order: (id) => call(`/api/orders?id=${encodeURIComponent(id)}`),
  placeOrder: (body) => call("/api/orders", { method: "POST", body }),
  member: (phone) => call(`/api/member?phone=${encodeURIComponent(phone)}`),
  checkout: (body) => call("/api/checkout", { method: "POST", body }),
  vendor: (pin) => call("/api/vendor", { pin }),
  vendorAction: (pin, body) => call("/api/vendor", { method: "POST", body, pin }),
};
