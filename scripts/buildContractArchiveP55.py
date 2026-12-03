"""Build the private documentary edition from the synthetic emulator export."""
import hashlib, json, re, sys
from pathlib import Path
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_ALIGN_PARAGRAPH

root=Path(sys.argv[1])
docs=json.loads(Path(sys.argv[2]).read_text())
operation=json.loads(Path(sys.argv[3]).read_text())
pack=json.loads(Path('docs/catalogo-economico/paquete-v9-candidato.json').read_text())
inputs=sorted(Path('src/lib/documentArchive').glob('*.ts'))+[Path(__file__),Path('scripts/exportContractArchiveP55.ts'),Path('docs/catalogo-economico/paquete-v9-candidato.json'),Path('src/lib/productionV2/proposedPackages/loop-consolidated-20261030.json'),Path('public/logo-cuenta-hogar-oficial.png')]
sha=lambda b:hashlib.sha256(b).hexdigest()
sources={str(p.relative_to(Path.cwd()) if p.is_absolute() else p):sha(p.read_bytes()) for p in inputs}
edition='V9-'+sha(json.dumps(sources,sort_keys=True).encode())[:12]
names=['01_Propuesta_Economica','02_Contrato_Mandato_Compra','03_Anexo_I_Autorizacion','04_Anexo_II_Liquidacion','05_Anexo_III_Entrega','06_Pagare_ARS']
folders=['01 — Documentación contractual Word','02 — Documentación contractual PDF','03 — Ejemplos completos de operaciones','04 — Control de versiones e integridad','05 — Documentación operativa complementaria']
for f in folders:(root/f).mkdir(parents=True,exist_ok=True)
def clean(t):
 for a,b in [('Cliente demo','[Nombre del mandante]'),('20123456786','[CUIT/CUIL]'),('12345678','[DNI]'),('demo@example.test','[Correo]'),('5491100000000','[Teléfono]'),('Domicilio demo','[Domicilio]'),('Lincoln','[Localidad]'),('Buenos Aires','[Provincia]'),('6070','[CP]'),('Localidad sintética','[Lugar de emisión]'),('Domicilio sintético de pago','[Lugar de pago]'),('CH-000001','[N.º de contrato]'),('Referencia 2','[Bien]'),('SECRET_PROVIDER','[Proveedor]'),(operation['reference'],'[Referencia de propuesta]'),(operation['issued']['sourceDraft']['budgetId']+' / 1','[Presupuesto y versión]'),('UN MILLÓN SETECIENTOS CUARENTA MIL PESOS CON 00/100','[Importe en pesos en letras]'),('12 cuotas de','[Cantidad] cuotas de'),('Cantidad: 1','Cantidad: [Cantidad]'),('Condición: Nuevo','Condición: [Condición]'),('Categoría: C','Categoría: [Categoría]'),('Canal: WhatsApp','Canal: [Canal]'),('Traslado adicional','[Servicio adicional pactado]')]:t=t.replace(a,b)
 t=re.sub(r'\b\d{2}/\d{2}/\d{4}\b','[Fecha]',t)
 t=re.sub(r'\$[\s\xa0]*(?!0\b)\d[\d.]*,\d\d', '$ [Importe]',t)
 return re.sub(r'\d+,\d+ %','[Tasa] %',t)
def style(d):
 s=d.sections[0];s.page_height=Cm(29.7);s.page_width=Cm(21);s.top_margin=Cm(2.5);s.bottom_margin=Cm(2);s.left_margin=s.right_margin=Cm(1.85)
 n=d.styles['Normal'];n.font.name='Arial';n.font.size=Pt(10);n.paragraph_format.space_after=Pt(4)
 for k,size in [('Title',18),('Heading 1',14),('Heading 2',11)]:
  st=d.styles[k];st.font.name='Arial';st.font.size=Pt(size);st.font.color.rgb=RGBColor.from_string('17403C');st.paragraph_format.keep_with_next=True
 h=s.header.paragraphs[0];h.add_run().add_picture('public/logo-cuenta-hogar-oficial.png',width=Cm(2));h.add_run('     LOOP GESTIÓN INTEGRAL S.R.L.  |  CUIT 30-71962686-2').font.size=Pt(9)
 p=s.footer.paragraphs[0];p.alignment=WD_ALIGN_PARAGRAPH.RIGHT;p.add_run(edition+'    ·    ');x=OxmlElement('w:fldSimple');x.set(qn('w:instr'),'PAGE');p._p.append(x)
def make(name,blocks,blank=False):
 d=Document();style(d)
 for i,b in enumerate(blocks):
  conv=clean if blank else lambda t:t
  if b['kind']=='table':
   t=d.add_table(rows=0,cols=len(b['head']));t.style='Light Shading Accent 1'
   body=b['body']
   if blank and b['head'][0]=='Cuota':body=[['[N.º]','[Fecha]']+['[Importe]']*(len(b['head'])-2)]
   for idx,row in enumerate([b['head']]+body):
    r=t.add_row();pr=r._tr.get_or_add_trPr();pr.append(OxmlElement('w:cantSplit'))
    if idx==0:pr.append(OxmlElement('w:tblHeader'))
    for col,v in enumerate(row):
     if blank and idx and col==1 and b['head'][0]=='Dato' and b['head'][1]!='Valor' and '____' not in v:v='['+row[0]+']'
     if blank and idx and row[0]=='Cantidad de cuotas' and col:v='[Cantidad]'
     cell=r.cells[col];p=cell.paragraphs[0];p.paragraph_format.space_after=Pt(2);p.paragraph_format.space_before=Pt(2);run=p.add_run(conv(v));run.font.size=Pt(9);run.bold=idx==0
   d.add_paragraph().paragraph_format.space_after=Pt(0)
  elif b['kind']=='signatures':
   for label in b['labels']:
    p=d.add_paragraph();p.paragraph_format.space_before=Pt(20);p.add_run('__________________________________\n'+label)
  else:d.add_paragraph(conv(b['text']),style='Title' if i==0 else 'Heading 2' if b['kind'] in ['heading','section'] else 'Normal')
 d.save(name)
for n,blocks in zip(names,docs):
 make(root/folders[0]/(n+'_'+edition+'.docx'),blocks,True)
 make(root/folders[2]/('Ejemplo_Financiado_'+n+'_'+edition+'.docx'),blocks)
m=operation['offered']['modalities'];money=lambda n:'$ '+format(n/100,',.2f').translate(str.maketrans(',.','.,'))
make(root/folders[2]/('Ejemplo_Contado_Liquidacion_'+edition+'.docx'),[{'kind':'heading','text':'Liquidación de contado contra entrega'},{'kind':'table','head':['Concepto','Importe final'], 'body':[['Adquisición al proveedor',money(operation['offered']['capitalCents'])]]+[[r['label'],money(r['grossCents'])] for r in operation['offered']['services'][:2]]+[['Pago íntegro contra entrega',money(m['cashCents'])]]}])
(root/folders[3]/'version.json').write_text(json.dumps(dict(edicion=edition,origen=pack['id'],huellaOrigen=pack['sha256'],fuentes=sources),ensure_ascii=False,indent=2))
print(edition)
