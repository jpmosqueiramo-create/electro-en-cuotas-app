/** Explicit public origins: App Hosting may expose an internal req.url behind its proxy.
 * Never trust Host/X-Forwarded-* to expand this allowlist. Origin does not replace authentication. */
const publicOrigins = new Set([
 'https://www.cuentahogar.com.ar',
 'https://cuentahogar.com.ar',
 'https://cuenta-hogar--negocio-facil-page.us-central1.hosted.app',
]);
export function isHistoricalShareOriginAllowed(req:Request,mode=process.env.NODE_ENV):boolean {
 const origin=req.headers.get('origin');
 if(!origin||origin==='null')return false;
 if(publicOrigins.has(origin))return true;
 if(mode==='production')return false;
 try{
  const target=new URL(req.url);
  return ['localhost','127.0.0.1'].includes(target.hostname)&&['http:','https:'].includes(target.protocol)&&origin===target.origin;
 }catch{return false;}
}
