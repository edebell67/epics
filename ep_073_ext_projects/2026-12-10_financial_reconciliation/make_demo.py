"""Bake synthetic results from the Python engine into a self-contained web demo."""
from pathlib import Path
from json import dumps
from reconcile import run,FIELDS
p=Path(__file__).parent
rows=run(p/'samples/ledger.csv',[p/'samples/bank.csv',p/'samples/payments.xlsx'])
data=dumps([rows,FIELDS]).replace('<','\\u003c')
(p/'demo.html').write_text((p/'demo-template.html').read_text().replace('/* DATA */',data),encoding='utf-8')
