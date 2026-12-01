"""Verify the entire frozen archive before copying the private renderer's runtime inputs."""
import hashlib
import json
import shutil
import sys
from pathlib import Path

archive = Path('output/catalogo-economico/p55')
control = archive / '04 — Control de versiones e integridad'
version = control / 'version.json'
sums = control / 'SHA256SUMS.txt'

def verify(source, expected):
    if hashlib.sha256(source.read_bytes()).hexdigest() != expected:
        raise ValueError(f'Invalid archive digest: {source}')

verify(version, '91a4d995e4232dd93926b418ed7a19c9e2bc64fbd2b020a8c0d3e6a1cb2e1224')
verify(sums, '11435f0d2a0ef622c15dfc9556c8575c1ac24ffb3fc7c8e0153e590debb1dce8')
for source, expected in json.loads(version.read_bytes())['fuentes'].items():
    verify(Path(source), expected)
for row in sums.read_text().splitlines():
    expected, name = row.split('  ', 1)
    verify(archive / name, expected)

if sys.argv[1:] == ['--verify-only']:
    print('V9 archive verified; no converter files copied to the application.')
    sys.exit(0)
if len(sys.argv) != 2:
    sys.exit('Specify --verify-only or a private service build directory')
runtime = Path(sys.argv[1]) / 'document-runtime'
runtime.mkdir(exist_ok=True)
for source in (version, Path('scripts/renderApprovedEdition.py'), Path('scripts/buildContractArchiveP55.py')):
    shutil.copyfile(source, runtime / source.name)
(runtime / 'public').mkdir(exist_ok=True)
shutil.copyfile('public/logo-cuenta-hogar-oficial.png', runtime / 'public/logo-cuenta-hogar-oficial.png')
