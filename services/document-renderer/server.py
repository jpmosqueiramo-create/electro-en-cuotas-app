import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from identity import authenticate

layout = json.loads(Path(__file__).with_name('layout.json').read_bytes())
edition = 'V9-cb6a203ac641'
manifest = '91a4d995e4232dd93926b418ed7a19c9e2bc64fbd2b020a8c0d3e6a1cb2e1224'
slot = threading.BoundedSemaphore(1)
limit = 262144


def validate(req):
    if set(req) != {'edition','manifest','kind','parts'} or req['edition'] != edition or req['manifest'] != manifest: raise ValueError()
    template = layout[req['kind']]
    parts = req['parts']
    if not isinstance(parts,list) or len(parts) != len(template): raise ValueError()
    for part, specs in zip(parts,template):
        if not isinstance(part,list) or len(part) != len(specs): raise ValueError()
        for block, spec in zip(part,specs):
            kind = spec['kind']
            expected = set(spec) | ({'body'} if kind=='table' else set() if kind=='signatures' else {'text'})
            if set(block)!=expected or any(block[k]!=v for k,v in spec.items()): raise ValueError()
            if kind=='table':
                rows = block['body']
                if not isinstance(rows,list) or not 1 <= len(rows) <= 180: raise ValueError()
                for row in rows:
                    if not isinstance(row,list) or len(row)!=len(spec['head']) or not all(isinstance(cell,str) and len(cell)<=4096 for cell in row): raise ValueError()
            elif kind!='signatures' and not (isinstance(block['text'],str) and 0<len(block['text'])<=12000): raise ValueError()
    return parts


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def log_message(self, *args):
        pass

    def finish_response(self, status, body=b'', headers=None):
        self.send_response(status)
        for k,v in (headers or {}).items(): self.send_header(k,v)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path!='/v1/render': return self.finish_response(404)
        try: authenticate(self.headers.get('Authorization',''))
        except Exception: return self.finish_response(401)
        if self.headers.get('Content-Type')!='application/json' or self.headers.get('Transfer-Encoding'): return self.finish_response(415)
        length = self.headers.get('Content-Length','')
        if not length.isdecimal() or not 0<int(length)<=limit: return self.finish_response(413)
        if not slot.acquire(blocking=False): return self.finish_response(429)
        try:
            raw = self.rfile.read(int(length))
            if len(raw)!=int(length): return self.finish_response(400)
            try: parts=validate(json.loads(raw))
            except (KeyError,IndexError,TypeError,ValueError,RecursionError): return self.finish_response(400)
            with tempfile.TemporaryDirectory(prefix='conversion-') as tmp:
                proc = subprocess.Popen(['python3','/opt/document-runtime/renderApprovedEdition.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,start_new_session=True,env={**os.environ,'TMPDIR':tmp,'HOME':tmp,'XDG_CONFIG_HOME':tmp+'/config','XDG_CACHE_HOME':tmp+'/cache'})
                try:
                    pdf,_=proc.communicate(json.dumps(parts).encode(),timeout=65)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid,signal.SIGKILL)
                    proc.communicate()
                    return self.finish_response(504)
                if proc.returncode or len(pdf)>4000000 or not pdf.startswith(b'%PDF-'): return self.finish_response(502)
            return self.finish_response(200,pdf,{'Content-Type':'application/pdf','X-Request-Digest':hashlib.sha256(raw).hexdigest(),'X-PDF-Digest':hashlib.sha256(pdf).hexdigest()})
        finally: slot.release()


class Server(ThreadingHTTPServer):
    def handle_error(self,*args): pass


Server(('0.0.0.0',int(os.environ.get('PORT','8080'))),Handler).serve_forever()
