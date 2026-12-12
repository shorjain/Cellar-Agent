import { useEffect, useState } from "react";
import QRCode from "qrcode";
import business from "../../shared/business.config.js";

// Printable sign for the cart/counter: scan → order ahead.
export default function Sign() {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(location.origin, { width: 600, margin: 1 }).then(setSrc); }, []);
  return (
    <div className="sign">
      <div className="hero-emoji">{business.theme.emoji}</div>
      <h1>Skip the line</h1>
      <p className="big">Scan to order ahead at<br /><b>{business.name}</b></p>
      {src && <img src={src} alt="QR code" />}
      {business.membership.enabled && <p>Join <b>{business.membership.name}</b>: {business.membership.perks[0].toLowerCase()} + more</p>}
      <p className="muted">{location.host}</p>
      <button className="noprint primary" onClick={() => print()}>Print</button>
    </div>
  );
}
