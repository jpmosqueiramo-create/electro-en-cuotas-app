// The fixture is emitted by the previous release against the same isolated emulator.
import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { admin } from '../src/lib/firebaseAdmin';
import { approvedFinalPackages } from '../src/lib/productionV2/catalog';
import { productionRuntimeForEmulator } from '../src/lib/productionV2/runtime';
import { readIssuedDocumentDownload } from '../src/lib/productionV2/documents';
import { getBudgetDocumentationBucket } from '../src/lib/budgetDocumentationStorage';

import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
async function verify() {
  const fixture = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const runtime = process.argv.includes('--candidate')?catalogEconomicsTestRuntime(admin.firestore(),admin.auth(),[fixture.actor]):productionRuntimeForEmulator(admin.firestore(), admin.auth(), approvedFinalPackages, [fixture.actor]);
  const bucket = await getBudgetDocumentationBucket();
  for (const kind of ['MANDATE', 'PAGARE'] as const) {
    const download = await readIssuedDocumentDownload(runtime, bucket, fixture.id, 1, kind, fixture.actor);
    assert.equal(createHash('sha256').update(download.bytes).digest('hex'), fixture.hashes[kind]);
  }
  console.log('Descarga histórica desde el código candidato: ambos SHA-256 coinciden.');
}
verify().then(()=>admin.app().delete()).catch(error=>{console.error(error);process.exitCode=1;});
