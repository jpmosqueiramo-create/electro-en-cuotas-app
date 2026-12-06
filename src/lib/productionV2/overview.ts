import {editionBinding} from '../approvedDocumentEdition';
import {v9PackageId} from '../productionV9Policy';
import {LOOP_PACKAGE_ID} from './loopDocuments';
import {assertLoopContractForIssuance} from '../finalProposalIssuance';
import type {ContractDraftV2} from '../contractV2';
import {OWNER_FINAL_PACKAGE_ID} from './ownerFinalDocuments';
import {readProductionReadiness} from '../productionReadinessV2Server';
import {assertFinalRenderer} from './pdf';
import {revisionState,assertBeforeSignature,issuedManifestRef} from './documentRevisionState';
import { FieldPath, type CollectionReference } from 'firebase-admin/firestore';
import { opaque } from '../contractV2';
import { isAdminEmail } from '../adminIdentity';
import { argentinaBusinessDate, ISSUE_DATE_TIME_ZONE } from './businessDate';
import type { IssuanceRecovery } from './issuanceRecovery';
import { contractRefs } from '../contractV2Server';
import { operationFromAcceptance, operationRef, verifyOperation } from '../operationV2';
import type { BudgetAcceptanceV2 } from '../budgetAcceptanceV2';
import { legalRegistryRef } from '../legalApprovalV2Server';
import { runtimeData, type ProductionRuntime } from './runtime';
import { productionRef, approvedPackage, type OperationAuthorization } from './authorization';
import { readySource } from './source';
import { productionPaths, frozenOperation } from './freeze';
import { issuedOperation } from './documents';
export const productionHistoryKeys = ['approvalAfter', 'authorizationAfter', 'recoveryAfter'] as const;
export type ProductionHistoryPage = Partial<Record<typeof productionHistoryKeys[number], string>>;
function pageQuery(ref: CollectionReference, after?: string) {
    const q = ref.orderBy(FieldPath.documentId()).limit(21);
    return after ? q.startAfter(opaque(after)) : q;
}
export async function productionOverview(runtime: ProductionRuntime, id: string, v: number, actor: string, page: ProductionHistoryPage = {}) {
    if (Object.keys(page).some(k => !productionHistoryKeys.includes(k as typeof productionHistoryKeys[number]))) throw Error('INVALID_HISTORY_PAGE');
    for (const cursor of Object.values(page)) opaque(cursor);
    const { db, test, administrators, packages, auth } = runtimeData(runtime), user = await auth.getUser(actor);
    if (user.disabled || !user.emailVerified || !isAdminEmail(user.email)) throw Error('PRODUCTION_ADMIN_REQUIRED');
    const administratorAuthorized = !user.disabled && user.emailVerified && administrators.includes(actor), deploymentEnabled = test || process.env.PRODUCTION_OPERATIONS_ENABLED === 'true';
    const preparation=await readProductionReadiness(db,id,v);
    return db.runTransaction(async (tx) => {
        const r = contractRefs(db, id, v), ref = productionRef(db, id, v);
        const [ds, ac, op, counter, approvals, grants, recoveries] = await Promise.all([tx.get(r.draft), tx.get(r.acceptance), tx.get(operationRef(db, id, v)), tx.get(db.doc(productionPaths.counter)), tx.get(pageQuery(legalRegistryRef(db).collection('finalPackageApprovals'), page.approvalAfter)), tx.get(pageQuery(ref.collection('authorizations'), page.authorizationAfter)), tx.get(pageQuery(ref.collection('issuanceRecoveries'), page.recoveryAfter))]);
        if (!ac.exists || !op.exists)
            throw Error('PRODUCTION_ORIGIN_REQUIRED');
        const boundV9=Boolean(editionBinding(ds.data()??{}).documentEdition);
        const visiblePackages=packages.filter(p=>test || p.id!==v9PackageId || boundV9);
        const issuancePackages=visiblePackages.filter(p=>{
            if(!test && boundV9!==(p.id===v9PackageId))return false;
            try{assertFinalRenderer(p);return true;}catch{return false;}
        });
        const editorPackage=(boundV9?issuancePackages.find(p=>p.id===v9PackageId):undefined)??issuancePackages.find(p=>p.id===LOOP_PACKAGE_ID)??issuancePackages.find(p=>p.id===OWNER_FINAL_PACKAGE_ID)??(test&&issuancePackages.length===1?issuancePackages[0]:undefined);
        let editorPreparationError='';
        if(editorPackage?.templates.MANDATE.layout==='LOOP_CONSOLIDATED_V2'&&!ds.data()?.productionFreeze){try{assertLoopContractForIssuance(ds.data() as ContractDraftV2);}catch(e){editorPreparationError=e instanceof Error?e.message:'Completá el desglose del contrato.';}}
        const identity = operationFromAcceptance(ac.data() as BudgetAcceptanceV2);
        verifyOperation(op.data(), identity);
        let readyValid = false;
        const blockers: string[] = [];
        if (ds.data()?.status === 'READY_TO_FORMALIZE') {
            try {
                await readySource(db, tx, id, v, Number(ds.data()!.revision));
                readyValid = true;
            }
            catch {
                blockers.push('Revisar los datos guardados, la identidad y la aceptación de las condiciones.');
            }
        }
        else if (!ds.data()?.productionFreeze)
            blockers.push(...preparation.items.filter(i=>i.state!=='READY').map(i=>i.detail));
        if (!packages.length)
            blockers.push('Falta instalar la versión final del mandato y pagaré aprobada por hash, con la política de documentación externa de traslado. La declaración sobre los originales no aprueba una plantilla derivada.');
        const validApprovals: {
            basis: 'OWNER_AUTHORIZATION' | 'PROFESSIONAL_APPROVAL';
            id: string;
            packageId: string;
            at: string;
        }[] = [];
        const approvalHistory = [];
        for (const a of approvals.docs.slice(0, 20)) {
            let valid = false;
            try {
                await approvedPackage(runtime, tx, a.data().packageId, a.id);
                valid = true;
                validApprovals.push({ id: a.id, packageId: a.data().packageId, at: a.data().at, basis: a.data().status === 'OWNER_AUTHORIZED' ? 'OWNER_AUTHORIZATION' : 'PROFESSIONAL_APPROVAL' });
            }
            catch { /* Unrelated, revoked and stale approvals never authorize a package. */ }
            approvalHistory.push({ id: a.id, packageId: String(a.data().packageId ?? ''), at: String(a.data().at ?? ''), basis: a.data().status === 'OWNER_AUTHORIZED' ? 'OWNER_AUTHORIZATION' : a.data().status === 'PROFESSIONAL_VERSION_IDENTIFIED' ? 'PROFESSIONAL_APPROVAL' : 'UNKNOWN', valid });
        }
        // The explicit integrated emission confirms the exact owner package; no separate form required.
        const counterReady = counter.data()?.executionMode === 'PRODUCTION' && counter.data()?.active === true && !!counter.data()?.initializationAuthorizationReference;
        if (!counterReady)
            blockers.push('La numeración requiere inicialización expresamente autorizada después de inventariar los números existentes.');
        if (!administratorAuthorized)
            blockers.push('La cuenta administrativa no está habilitada expresamente para operaciones reales.');
        if (!deploymentEnabled)
            blockers.push('La ejecución productiva permanece deshabilitada por configuración del servidor.');
        const authorizations = [];
        for (const g of grants.docs.slice(0, 20)) {
            const a = g.data() as OperationAuthorization, revoked = await tx.get(g.ref.collection('revocations').doc('current'));
            authorizations.push({ id: g.id, hash: a.hash, at: a.at, expiresAt: a.expiresAt, scopes: a.scopes, readyRevision: a.readyRevision, revoked: revoked.exists, available: !revoked.exists && Date.parse(a.expiresAt) > Date.now() && a.readyRevision === ds.data()?.revision });
        }
        let frozen: null | {
            contractNumber: string;
            snapshotHash: string;
            authorizationId: string;
            issuanceExpired: boolean;
            issuanceRevoked: boolean;
            issueDate: string;
        } = null, issued: null | {
            hash: string;
            documents: {
                kind: string;
                templateVersion: string;
            }[];
        } = null;
        const revision=await revisionState(db,tx,id,v);let canReviseBeforeSignature=false;let revisionBlocker='';
        if (ds.data()?.productionFreeze) {
            const proof = await frozenOperation(runtime, tx, id, v, 'ISSUANCE', false);
            frozen = { contractNumber: proof.snapshot.contractNumber, snapshotHash: proof.snapshot.integrity.payloadHash, authorizationId: proof.authorization.id, issuanceExpired: Date.parse(proof.authorization.expiresAt) <= Date.now(),
                issuanceRevoked: (await tx.get(ref.collection('authorizations').doc(proof.authorization.id).collection('revocations').doc('current'))).exists,
                issueDate: proof.snapshot.documentContext.contractIssueDate };
            try{await assertBeforeSignature(db,tx,id,v,identity.operationId);canReviseBeforeSignature=true;}catch{revisionBlocker='Firma, recepción o actividad financiera registrada: la corrección requiere el procedimiento auditado posterior.';}
            if ((await tx.get(issuedManifestRef(db,id,v,proof.snapshot.snapshotVersion))).exists) {
                const d = await issuedOperation(runtime, tx, id, v, 'ISSUANCE', false);
                issued = { hash: d.manifest.hash, documents: Object.values(d.manifest.documents).map(doc => ({ kind: doc.kind, templateVersion: doc.templateVersion })) };
            }
        }
        const recoveryAuthorizations = [];
        for (const g of recoveries.docs.slice(0, 20)) {
            const a = g.data() as IssuanceRecovery, revoked = await tx.get(g.ref.collection('revocations').doc('current'));
            recoveryAuthorizations.push({ id: g.id, at: a.at, expiresAt: a.expiresAt, snapshotHash: a.snapshotHash, revoked: revoked.exists,
                available: !revoked.exists && Date.parse(a.expiresAt) > Date.now() && a.snapshotHash === frozen?.snapshotHash && !frozen?.issuanceRevoked && !issued });
        }
        const cursor = (s: typeof approvals) => s.size > 20 ? s.docs[19].id : null;
        const pagination = { approvalAfter: cursor(approvals), authorizationAfter: cursor(grants), recoveryAfter: cursor(recoveries) };
        return {loopPackage:editorPackage?.templates.MANDATE.layout==='LOOP_CONSOLIDATED_V2',editorPreparationError, preparationPending:preparation.items.filter(i=>i.state!=='READY').map(i=>({key:i.key,detail:i.detail})), documentScheduleCompatible:!editorPackage?.originalsPolicy||!(ds.data()?.paymentScheduleDraft??[]).slice(1).some((row:{dueDate:string})=>Number(row.dueDate.slice(8,10))>10||Number(row.dueDate.slice(8,10))<1), editorPrepared:!!ds.data()?.commercialPreparation&&!editorPreparationError, preparationComplete:preparation.items.every(i=>i.state==='READY'),contractTotal:ds.data()?.economicTerms?.contractTotal??null,issuancePackages:issuancePackages.map(p=>({id:p.id,version:p.version,hash:p.sha256,originalsBindingsRequired:!!p.originalsPolicy,externalDelivery:p.deliveryDocumentPolicy==='EXTERNAL_TRANSFER_AND_RECEIPT_V1'})), revisionPreparation:revision?.status==='EDITING'?{contractNumber:revision.allocationReceipt.contractNumber,snapshotVersion:revision.snapshotVersion}:null,canReviseBeforeSignature,revisionBlocker,approvalHistory, recoveryAuthorizations, pagination, issueDate: argentinaBusinessDate(), issueTimeZone: ISSUE_DATE_TIME_ZONE, operationId: identity.operationId, revision: ds.data()?.revision ?? 0, administratorAuthorized, deploymentEnabled, test, counterReady, readyValid, blockers, packages: visiblePackages.map(p => ({ id: p.id, version: p.version, hash: p.sha256, originalsBindingsRequired: !!p.originalsPolicy, templates: Object.values(p.templates).map(t => ({ kind: t.kind, title: t.title, version: t.version, hash: t.sha256 })) })), approvals: validApprovals, authorizations, frozen, issued, arcaEnabled: false as const };
    });
}
export type ProductionOverview = Awaited<ReturnType<typeof productionOverview>>;
