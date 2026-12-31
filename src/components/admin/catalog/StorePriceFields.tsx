import {ars, parsePriceForm, type PriceForm} from "@/lib/storePrices";
import {Field,Section} from "../references/ReferenceConfigurator";

export function StorePriceFields({form,onChange}:{form:PriceForm;onChange:(value:PriceForm)=>void}) {
  const same=Number(form.single.replace(",","."))===Number(form.transfer.replace(",","."));
  function field(key:keyof PriceForm,label:string) {
    return <Field label={label}><input name={key} type="text" inputMode="decimal"
      placeholder="0,00" autoComplete="off" value={form[key]}
      onChange={event=>onChange({...form,[key]:event.target.value})}
      className="min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface px-3 text-base tabular-nums"/></Field>;
  }
  let message="Sin precio público. Podés guardar la ficha interna.";
  try {
    const prices=parsePriceForm(form);
    if(prices)message="Total de las 3 cuotas con Visa · "+ars(prices.visaPayment*3);
  } catch { message="Completá los precios y revisá las condiciones antes de guardar."; }
  return <Section title="Precios del catálogo público" number="06">
    <p className="mb-4 text-sm">Importes finales en pesos, sin separador de miles. Usá el neto sin IVA ni otros impuestos nacionales indirectos que correspondan al producto.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      {field("single","Contado · un pago ($)")}
      {field("net","Precio sin impuestos nacionales ($)")}
      {field("transfer","Transferencia ($)")}
      {!same && field("transferNet","Transferencia sin impuestos nacionales ($)")}
      {field("visaPayment","Visa · importe de cada una de las 3 cuotas ($)")}
      {field("visaCfteaBps","CFTEA de Visa informado para el plan (%)")}
    </div>
    <p role="status" className="mt-4 font-bold text-brand-primary">{message}</p>
    <p className="mt-2 text-sm">El cliente pide el link por WhatsApp. Confirmá la disponibilidad, el total y el plan de tres cuotas antes de generar el link en Getnet. No pidas datos de tarjeta por chat.</p>
    {!same && form.transfer && <p className="mt-2 text-sm">Revisá las condiciones legales de cualquier diferencia de precio entre medios de pago en un solo pago antes de publicar.</p>}
  </Section>;
}
