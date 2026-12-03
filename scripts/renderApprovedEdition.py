"""Isolated adapter for the immutable P5.5 Word layout; outputs PDF bytes only."""
import ast, io, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
from pypdf import PdfReader, PdfWriter

archive=Path('output/catalogo-economico/p55')
control=archive/'04 — Control de versiones e integridad'
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
runtime = Path(__file__).resolve().parent
packaged = runtime.name == 'document-runtime'
if packaged:
    os.chdir(runtime)
    control = runtime
    if digest(control/'version.json') != '91a4d995e4232dd93926b418ed7a19c9e2bc64fbd2b020a8c0d3e6a1cb2e1224':
        raise ValueError('ARCHIVE_MANIFEST_INVALID')
    manifest = json.loads((control/'version.json').read_bytes())
    layout_path = runtime/'buildContractArchiveP55.py'
    for source, path in [('scripts/buildContractArchiveP55.py', layout_path), ('public/logo-cuenta-hogar-oficial.png', Path('public/logo-cuenta-hogar-oficial.png'))]:
        if digest(path) != manifest['fuentes'][source]:
            raise ValueError('ARCHIVE_SOURCE_INVALID')
else:
    layout_path = Path('scripts/buildContractArchiveP55.py')
    if digest(control/'version.json')!='91a4d995e4232dd93926b418ed7a19c9e2bc64fbd2b020a8c0d3e6a1cb2e1224' or digest(control/'SHA256SUMS.txt')!='11435f0d2a0ef622c15dfc9556c8575c1ac24ffb3fc7c8e0153e590debb1dce8':
        raise ValueError('ARCHIVE_MANIFEST_INVALID')
    manifest=json.loads((control/'version.json').read_text())
    for source,expected in manifest['fuentes'].items():
        if digest(Path(source))!=expected:raise ValueError('ARCHIVE_SOURCE_INVALID')
    for row in (control/'SHA256SUMS.txt').read_text().splitlines():
        expected,name=row.split('  ',1)
        if digest(archive/name)!=expected:raise ValueError('ARCHIVE_FILE_INVALID')
# Load the approved, hash-checked layout without invoking its example-export CLI.
tree=ast.parse(layout_path.read_text())
tree.body=[n for n in tree.body if isinstance(n,(ast.Import,ast.ImportFrom)) or isinstance(n,ast.FunctionDef) and n.name in ('style','make')]
layout={'edition':manifest['edicion']}
exec(compile(tree,'approved_archive_layout','exec'),layout)
parts=json.load(sys.stdin)
with tempfile.TemporaryDirectory() as folder:
    tmp=Path(folder);words=[]
    for i,blocks in enumerate(parts):
        path=tmp/f'{i}.docx';layout['make'](path,blocks);words.append(path)
    subprocess.run(['soffice','-env:UserInstallation='+(tmp/'profile').as_uri(),'--headless','--convert-to','pdf','--outdir',folder,*words],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True,timeout=60,env={**os.environ,'SOURCE_DATE_EPOCH':'946684800','TZ':'UTC'})
    result=PdfWriter()
    for word in words:
        pdf=PdfReader(word.with_suffix('.pdf'))
        for page in pdf.pages:result.add_page(page)
    stream=io.BytesIO()
    result.write(stream)
    sys.stdout.buffer.write(stream.getvalue())
