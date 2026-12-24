export const intakeTitle='Completar solicitud para mandato de compra';
export const intakeDocumentTypes=['DNI_FRONT','DNI_BACK','ADDRESS_PROOF'] as const;
export type IntakeDocumentType=typeof intakeDocumentTypes[number];
export const intakeDocumentLabels:Record<IntakeDocumentType,string>={DNI_FRONT:'DNI frente',DNI_BACK:'DNI dorso',ADDRESS_PROOF:'Servicio / comprobante de domicilio'};
export type IntakePersonalData={name:string;dni:string;address:string;city:string;province:string;phone:string;email:string};
export const intakeFields:[keyof IntakePersonalData,string,number][]=[['name','Nombre y apellido',120],['dni','DNI sin puntos',8],['address','Domicilio (calle y número)',120],['city','Localidad',40],['province','Provincia',30],['phone','Teléfono / WhatsApp',25],['email','Correo electrónico (opcional)',150]];
export class IntakeError extends Error{constructor(message:string,readonly status=400){super(message);}}
export function exactIntake(value:unknown,keys:string[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw new IntakeError('Datos inválidos.');return value as Record<string,unknown>;}
export function parseIntakePersonal(value:unknown):IntakePersonalData{
 const obj=exactIntake(value,intakeFields.map(f=>f[0])),result={} as IntakePersonalData;
 for(const [key,label,max] of intakeFields){const v=obj[key];if(typeof v!=='string'||v.length>max||/[^\u0020-\u007e\u00a0-\u00ff]/u.test(v))throw new IntakeError('Revisá '+label+'.');result[key]=v.trim().replace(/ +/g,' ');if(key!=='email'&&result[key].length<2)throw new IntakeError('Completá '+label+'.');}
 if(!/^\d{7,8}$/.test(result.dni))throw new IntakeError('Ingresá DNI de 7 u 8 dígitos sin puntos.');
 if(!/^[+()\d -]+$/.test(result.phone)||result.phone.replace(/\D/g,'').length<8||result.phone.replace(/\D/g,'').length>15)throw new IntakeError('Revisá el teléfono.');
 if(result.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))throw new IntakeError('Revisá el correo electrónico.');
 return result;
}
export function intakeAddress(data:IntakePersonalData){return `${data.address}, ${data.city}, ${data.province}`;}
export type IntakeSummary={id:string;createdAt:string;expiresAt:string;status:'ACTIVE'|'SUBMITTED'|'REVOKED';expired:boolean;name:string|null;dni:string|null;reviewedAt?:string|null};
export type IntakeDetails=IntakeSummary&{personal:IntakePersonalData|null;documents:IntakeDocumentType[]};

export const intakeAlertType='DOCUMENTACION_PAGARE_RECIBIDA';
export const intakeAlertSchema='INDEPENDENT_NOTE_INTAKE_ALERT_V1';
export function isIntakeRequestId(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);}
