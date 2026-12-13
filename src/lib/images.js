// Files from the phone, made small enough to send: photos -> ~90 KB JPEG (AI Gateway caps request size on
// smaller plans), PDFs as-is in base64.

/** Shrink a phone photo to a small JPEG (readable invoice text, under the gateway's size cap); also a bubble preview. */
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const draw = (max, q) => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", q);
    };
    // AI Gateway caps request size on smaller plans: step quality, then size, down until the photo is ~90 KB.
    const LIMIT = 120_000; // base64 characters
    let max = 1280, q = 0.72, out = draw(max, q);
    while (out.length > LIMIT && max >= 640) {
      if (q > 0.45) q -= 0.1;
      else { max = Math.round(max * 0.85); q = 0.6; }
      out = draw(max, q);
    }
    return { media_type: "image/jpeg", data: out.split(",")[1], preview: draw(360, 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Any file -> base64 (no data: prefix). */
export function toBase64(file) {
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => bad(r.error);
    r.readAsDataURL(file);
  });
}
