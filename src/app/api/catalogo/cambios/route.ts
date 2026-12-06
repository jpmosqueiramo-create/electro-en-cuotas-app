import { admin } from "@/lib/firebaseAdmin";

export const dynamic = "force-dynamic";
const listeners = new Map<() => void, () => void>();
let stop: (() => void) | undefined;

export function GET(req: Request) {
  let close: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const notify = () => send('data: cambio\n\n');

      const heartbeat = setInterval(() => send(': activo\n\n'), 20000);
      close = () => {
        if (!listeners.delete(notify)) return;
        clearInterval(heartbeat);
        req.signal.removeEventListener('abort',close!);
        if (controller.desiredSize !== null) controller.close();
        if (!listeners.size) { stop?.(); stop = undefined; }
      };
      listeners.set(notify,close);
      req.signal.addEventListener('abort',close,{once:true});
      if(req.signal.aborted) { close(); return; }
      if (!stop) {
        stop = admin.firestore().collection('catalogo_publico').where('publicado','==',true).onSnapshot(
          () => listeners.forEach((_,notify)=>notify()),
          () => { stop=undefined; listeners.forEach(disconnect=>disconnect()); }
        );
      }
      notify();
    },
    cancel() { try { close?.(); } catch { /* Stream already closed by the client. */ } }
  });
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform'}});
}
