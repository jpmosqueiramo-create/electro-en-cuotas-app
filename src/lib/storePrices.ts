/** Public amounts are ARS cents. The rate is supplied by the merchant, in hundredths of a percent. */
export type StorePrices = {
  single: number;
  transfer: number;
  net: number;
  transferNet: number;
  visaPayment: number;
  visaCfteaBps: number;
};
export const priceFields = ["single","transfer","net","transferNet","visaPayment","visaCfteaBps"] as const;
type PriceField = typeof priceFields[number];
export type PriceForm = Record<PriceField,string>;
const amount = (value:unknown):value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 100_000_000_000_000;

export function readStorePrices(input:unknown):StorePrices|null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const {single,transfer,net,transferNet,visaPayment,visaCfteaBps} = input as Record<string,unknown>;
  if (!amount(single) || !amount(transfer) || !amount(net) || !amount(transferNet) ||
      !amount(visaPayment) || net > single || transferNet > transfer ||
      (single===transfer && net!==transferNet) ||
      typeof visaCfteaBps!=="number" || !Number.isSafeInteger(visaCfteaBps) || visaCfteaBps<0 ||
      visaCfteaBps>100_000_000 || (visaPayment*3>single && visaCfteaBps===0)) return null;
  return {single,transfer,net,transferNet,visaPayment,visaCfteaBps};
}

export function priceForm(input?:unknown):PriceForm {
  const p=readStorePrices(input);
  return Object.fromEntries(priceFields.map(key=>[key,p?(p[key]/100).toFixed(2):""])) as PriceForm;
}
export function parsePriceForm(form:PriceForm):StorePrices|null {
  if (priceFields.every(key=>!form[key].trim())) return null;
  function cents(text:string) {
    if(!/^\d+(?:[.,]\d{1,2})?$/.test(text.trim())) throw Error("Completá los precios, los importes netos y el CFTEA de Visa con hasta dos decimales.");
    const [whole,part=""]=text.trim().split(/[.,]/);
    return Number(whole)*100+Number(part.padEnd(2,"0"));
  }
  const single=cents(form.single), transfer=cents(form.transfer), net=cents(form.net);
  const prices=readStorePrices({single,transfer,net,transferNet:single===transfer?net:cents(form.transferNet),
    visaPayment:cents(form.visaPayment),visaCfteaBps:cents(form.visaCfteaBps)});
  if(!prices) throw Error("Revisá los importes netos y los valores de Visa. Si el total supera el contado, el CFTEA debe ser positivo.");
  return prices;
}
export const ars=(cents:number)=>(cents/100).toLocaleString("es-AR",{style:"currency",currency:"ARS"});
export function getnetRequest(id:string,name:string,prices:StorePrices) {
  const text="Hola, quiero solicitar un link de pago de Getnet para "+name+
    " con Visa en 3 cuotas de "+ars(prices.visaPayment)+" (total "+ars(prices.visaPayment*3)+")."+
    " ¿Me confirman disponibilidad y condiciones antes de pagar?\nhttps://www.cuentahogar.com.ar/servicio-de-compra/"+encodeURIComponent(id);
  return "https://wa.me/5491125659686?text="+encodeURIComponent(text);
}
