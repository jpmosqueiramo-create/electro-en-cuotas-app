import {fail} from './budgetAcceptanceV2';
export async function boundedBody(req: Request, max: number) {
  if (Number(req.headers.get('content-length')) > max) fail('La solicitud supera el tamaño permitido.');
  const reader = req.body?.getReader(); if (!reader) fail();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); fail('La solicitud supera el tamaño permitido.'); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
