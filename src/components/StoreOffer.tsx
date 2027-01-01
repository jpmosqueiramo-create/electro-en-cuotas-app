import Link from "next/link";
import { DeliveryWhatsAppButton } from "./DeliveryCheck";
import {ars,type StorePrices} from "@/lib/storePrices";

export function StoreOffer({id,name,prices:p,preview=false}:{id:string;name:string;prices?:StorePrices;preview?:boolean}) {
  const contact="/solicitar?id="+encodeURIComponent(id);
  if(!p && preview)return <p>Precios pendientes de carga</p>;
  if(!p)return <Link className="public-button public-product-button" href={contact}>Consultar precio</Link>;
  const same=p.single===p.transfer;
  return <section aria-label={"Precios de "+name} className="store-offer">
    <div className="store-cash">
      <span>{same?"Un pago o transferencia":"Contado · un pago"}</span>
      <strong>{ars(p.single)}</strong>
      <small>PRECIO SIN IMPUESTOS NACIONALES {ars(p.net)}</small>
    </div>
    {!same && <div className="store-transfer">
      <span>Transferencia</span><strong>{ars(p.transfer)}</strong>
      <small>PRECIO SIN IMPUESTOS NACIONALES {ars(p.transferNet)}</small>
    </div>}
    <div className="store-visa">
      <span>Visa · Getnet</span>
      <strong>3 cuotas de {ars(p.visaPayment)}</strong>
      <small>Total {ars(p.visaPayment*3)} · CFTEA {(p.visaCfteaBps/100).toLocaleString("es-AR",{maximumFractionDigits:2})} %</small>
    </div>
    {!preview && <>
      <DeliveryWhatsAppButton className="public-button store-request"
        getnet={{ id, name, visaPayment: p.visaPayment, visaCfteaBps: p.visaCfteaBps }}>
        Pedir link por WhatsApp
      </DeliveryWhatsAppButton>
      <Link className="public-link store-contact" href={contact}>Consultar pago al contado</Link>
    </>}
  </section>;
}
