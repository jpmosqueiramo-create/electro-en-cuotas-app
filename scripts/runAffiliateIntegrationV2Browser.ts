import './helpers/requireSafeEmulatorEnvironment';
import { admin } from '../src/lib/firebaseAdmin';
import { testAffiliateIntegrationBrowser } from './testAffiliateIntegrationV2Browser';

async function main() {
  if (process.env.FIREBASE_STORAGE_EMULATOR_HOST !== '127.0.0.1:9199') {
    throw new Error('STORAGE_EMULATOR_REQUIRED');
  }
  try {
    await testAffiliateIntegrationBrowser();
  } finally {
    await admin.app().delete();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
