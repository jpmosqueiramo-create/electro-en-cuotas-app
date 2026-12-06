export function watchPublicCatalog(refresh: () => void, signal: AbortSignal) {
  if (signal.aborted) return;
  const events = new EventSource('/api/catalogo/cambios');
  events.onmessage = refresh;
  const fallback = window.setInterval(()=>{ if (!document.hidden) refresh(); },60000);
  const focus = () => { if (!document.hidden) refresh(); };
  document.addEventListener('visibilitychange',focus);
  signal.addEventListener('abort',()=>{
    events.close();
    window.clearInterval(fallback);
    document.removeEventListener('visibilitychange',focus);
  },{once:true});
}
