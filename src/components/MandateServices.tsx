export function MandateServices({mode,extra}:{mode?:'cash'|'plan';extra?:string}={}) {
  return <>

    <details className="public-details">
      <summary>Servicios incluidos</summary>
      <p>Gestión de compra por mandato, recepción y almacenamiento temporal, traslado y entrega a domicilio dentro de la zona cubierta.</p>
      {extra&&<p>{extra}</p>}
      {mode!=='cash'&&<><p>En cuotas se incluye además la asistencia logística técnica a CABA.</p>
      <details>
        <summary>Conocé el alcance de los servicios incluidos</summary>
        <p>La asistencia comprende una gestión por operación durante el plazo original de financiación. Coordinamos el retiro en tu domicilio dentro de la zona cubierta, el traslado a un servicio técnico oficial o autorizado en CABA y la devolución a tu domicilio. La cancelación anticipada conserva el plazo original. El servicio excluye diagnóstico, reparación y repuestos. No constituye una garantía comercial adicional ni limita tus derechos legales de garantía o las responsabilidades correspondientes.</p>
      </details></>}
    </details>
  </>;
}
