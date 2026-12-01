"""Verify Google service-account ID tokens; the local issuer requires an isolated profile."""
import base64
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import urllib.request

lock = threading.Lock()
keys = {}
expires = 0
local = os.environ.get('DOCUMENT_LOCAL_TEST') == '1' and not os.environ.get('K_SERVICE')
audience = os.environ['DOCUMENT_AUDIENCE']
subject = os.environ['DOCUMENT_INVOKER_SUB']
email = os.environ['DOCUMENT_INVOKER_EMAIL']
if not local and not (audience.startswith('https://') and audience.endswith('.run.app')):
    raise ValueError('Invalid service audience')


def unpack(value):
    return base64.b64decode(value + '=' * (-len(value) % 4), altchars=b'-_', validate=True)


def public_key(kid):
    global keys, expires
    if local:
        if kid != 'local': raise ValueError()
        return Path('/run/test-id/public.pem').read_bytes()
    with lock:
        if time.monotonic() >= expires:
            with urllib.request.urlopen('https://www.googleapis.com/oauth2/v1/certs', timeout=4) as response:
                certs = json.loads(response.read(100000))
            keys = {name: subprocess.run(['openssl', 'x509', '-pubkey', '-noout'], input=cert.encode(), capture_output=True, check=True, timeout=2).stdout for name, cert in certs.items()}
            expires = time.monotonic() + 300
        return keys[kid]


def authenticate(header):
    if len(header) > 8192 or not header.startswith('Bearer '): raise ValueError()
    h, p, s = header[7:].split('.')
    algorithm, claims = json.loads(unpack(h)), json.loads(unpack(p))
    if algorithm['alg'] != 'RS256': raise ValueError()
    issuer = 'urn:cuenta-hogar:local' if local else 'https://accounts.google.com'
    now = time.time()
    if not (claims['iss'] == issuer and claims['aud'] == audience and claims['sub'] == subject and claims['email'] == email and claims['email_verified'] is True and claims['iat'] <= now + 30 and now < claims['exp'] <= claims['iat'] + 3600):
        raise ValueError()
    with tempfile.TemporaryDirectory() as folder:
        key, sig = Path(folder)/'key', Path(folder)/'signature'
        key.write_bytes(public_key(algorithm['kid']))
        sig.write_bytes(unpack(s))
        result = subprocess.run(['openssl','dgst','-sha256','-verify',str(key),'-signature',str(sig)],input=(h+'.'+p).encode('ascii'),capture_output=True,timeout=3)
        if result.returncode: raise ValueError()
