import type {AdminRecordStatus, AdminRecordSubject} from './adminRecordRemoval';

export type LogisticsSubject = {kind:'LOGISTICS';id:string;version:number};
export type RemovalSubject = AdminRecordSubject | LogisticsSubject;
export type LogisticsArchiveStatus = AdminRecordStatus;
