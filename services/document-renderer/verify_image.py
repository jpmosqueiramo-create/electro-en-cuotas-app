"""Inspect the final local image without mounting the repository or exposing its contents."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
docker = ['docker', '--context', os.environ.get('DOCUMENT_DOCKER_CONTEXT','colima-p572')]
image = sys.argv[1]
base = 'sha256:0b6938551c5125a7d08d5a7d89be250da576b86a4a5d37961bf4785f9c113f2f'

def inspect(ref):
    return json.loads(subprocess.check_output(docker + ['image','inspect',ref]))[0]

parent, child = inspect(base), inspect(image)
layers = parent['RootFS']['Layers']
if child['RootFS']['Layers'][:len(layers)] != layers or len(child['RootFS']['Layers']) != len(layers)+1:
    raise ValueError('Unexpected image ancestry or new filesystem layers')
if child['Config']['User']!='33:33' or child['Config']['Entrypoint']!=['python3','/opt/document-service/server.py']:
    raise ValueError('Unexpected runtime configuration')
from tempfile import TemporaryDirectory
import tarfile
with TemporaryDirectory() as tmp:
    # Inspect the only additional layer, including files subsequently hidden by whiteouts.
    archive=Path(tmp)/'image.tar'
    subprocess.run(docker+['save','-o',str(archive),image],check=True)
    with tarfile.open(archive) as outer:
        layer=json.load(outer.extractfile('manifest.json'))[0]['Layers'][-1]
        with tarfile.open(fileobj=outer.extractfile(layer),mode='r|*') as contents:
            files={}
            for entry in contents:
                name=entry.name.removeprefix('./')
                if entry.isdir() and name.rstrip('/') in ('opt','opt/document-service'):continue
                if not entry.isfile() or name in files:raise ValueError('Unexpected layer entry')
                files[name]=hashlib.sha256(contents.extractfile(entry).read()).hexdigest()
expected={'opt/document-service/'+n:hashlib.sha256((root/n).read_bytes()).hexdigest() for n in ['identity.py','server.py','layout.json']}
if files!=expected:raise ValueError('Service layer differs from allowlist')
print('Verified base image ID, filesystem layer allowlist and three file digests.')
