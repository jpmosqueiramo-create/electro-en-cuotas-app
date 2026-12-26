export const clientSources={solicitudes:'Solicitud tradicional',solicitudes_cuenta:'Solicitud / consulta',ventas_anteriores_v1:'Venta anterior',independent_note_intakes:'Datos recibidos para pagaré',independent_promissory_notes:'Pagaré guardado',contractClientDataRequests:'Datos recibidos por enlace de solicitud'} as const;
export type ClientSource=keyof typeof clientSources;
export type ClientFields={clientName:string;clientDocument:string;phone:string;locality:string};
export type ClientCandidate=ClientFields&{source:ClientSource;id:string;revision:string};
export type ClientCursor=Partial<Record<ClientSource,string|null>>;
export function clientSearchText(s:string){return s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
