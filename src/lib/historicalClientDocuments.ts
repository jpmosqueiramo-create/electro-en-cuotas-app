import type {ClientCursor} from './historicalClientLookup';
import type {IntakeDocumentType} from './independentNoteIntake';
export type HistoricalDocumentSource='independent_note_intakes'|'contractClientDataRequests';
export type HistoricalDocumentGroup={source:HistoricalDocumentSource;id:string;revision:string;name:string;documents:{type:IntakeDocumentType;id:string;uploadedAt:string}[]};
export type HistoricalDocumentList={items:HistoricalDocumentGroup[];nextCursor:ClientCursor|null};
export function historicalDocumentDni(value:unknown){if(typeof value!=='string')return '';const v=value.replace(/[.\s]/g,'');return /^\d{7,8}$/.test(v)?v:'';}
