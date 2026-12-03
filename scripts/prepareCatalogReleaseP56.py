"""Prepare the restricted review queue from the reconciled P5.2 cut; no write API."""
import csv,json,os,sys
from pathlib import Path
source,target=map(Path,sys.argv[1:3])
def read(name):
    with (source/name).open(encoding='utf-8-sig') as f:return list(csv.DictReader(f,delimiter=';'))
items={r['id']:{'referencia':r['id'],'planesCompatibles':[],'planesObservados':[],'soloPublicos':[],'accion':'REVISAR_RESPALDOS'} for r in read('referencias.csv')}
for row in read('planes.csv'):
    key='planesCompatibles' if row['conciliado'].lower()=='true' else 'planesObservados'
    items[row['id']][key].append(int(row['n']))
for row in read('planes-solo-publicos.csv'):items[row['id']]['soloPublicos'].append(int(row['n']))
assert len(items)==143 and sum(len(r['planesCompatibles']) for r in items.values())==246
assert sum(len(r['planesObservados']) for r in items.values())==35
target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
with os.fdopen(os.open(target,os.O_CREAT|os.O_WRONLY|os.O_TRUNC,0o600),'w') as f:json.dump(list(items.values()),f,indent=2)
