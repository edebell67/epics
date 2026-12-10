"""Reference-first reconciliation of one ledger against independent external feeds."""
import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from difflib import SequenceMatcher
from pathlib import Path

SCHEMA = ('reference', 'date', 'amount', 'currency', 'description')
FIELDS = ('id','feed','status','ledger_row','external_row','ledger_reference','external_reference',
          'ledger_date','external_date','ledger_amount','external_amount','currency',
          'ledger_description','external_description','reason','decision','note')

def load(path):
    path = Path(path)
    if path.suffix.lower() == '.csv':
        with path.open(encoding='utf-8-sig', newline='') as f:
            reader = csv.reader(f)
            return parse(next(reader, []), reader, path.name)
    if path.suffix.lower() == '.xlsx':
        from openpyxl import load_workbook
        wb = load_workbook(path, read_only=True, data_only=True)
        try:
            rows = wb.worksheets[0].values
            return parse(next(rows, ()), rows, path.name)
        finally:
            wb.close()
    raise ValueError('Use a .csv or .xlsx file.')

def parse(header, rows, name):
    header = [str(x or '').strip().lower() for x in header]
    if len(set(x for x in header if x)) != len([x for x in header if x]):
        raise ValueError(f'{name}: duplicate column names')
    if not set(SCHEMA).issubset(header):
        raise ValueError(f'{name}: expected columns {", ".join(SCHEMA)}')
    out = []
    for i, row in enumerate(rows, 2):
        if not any(v is not None and str(v).strip() for v in row):
            continue
        try:
            field = dict(zip(header, row))
            ref, dt, amount, cur, desc = (field[k] for k in SCHEMA)
            ref = str(ref or '').strip().upper()
            desc = str(desc or '').strip()
            cur = str(cur or '').strip().upper()
            dt = dt.date() if isinstance(dt, datetime) else date.fromisoformat(str(dt))
            amount = Decimal(str(amount))
            if not re.fullmatch(r'[A-Z]{3}',cur) or not amount.is_finite():
                raise ValueError('invalid currency or amount')
        except (ValueError, InvalidOperation, KeyError) as e:
            raise ValueError(f'{name}, row {i}: invalid or missing date, amount or currency') from e
        out.append(dict(row=i, reference=ref, date=dt, amount=amount, currency=cur, description=desc))
    return out

def compare(ledger, external, feed):
    results=[]; keys=defaultdict(list); dates=defaultdict(list)
    def add(status, a=None, b=None, reason=''):
        r=dict(id=f'{feed}:{len(results)+1}',feed=feed,status=status,reason=reason,decision='',note='')
        for prefix, row in [('ledger',a),('external',b)]:
            for key in ('row','reference','date','amount','description'):
                r[f'{prefix}_{key}']=str(row[key]) if row else ''
        r['currency']=(a or b)['currency']
        results.append(r)
    def key(r): return (r['currency'],r['reference'])
    counts_l=Counter(key(a) for a in ledger if a['reference'])
    counts_e=Counter(key(b) for b in external if b['reference'])
    duplicates={k for k,v in counts_l.items() if v>1} | {k for k,v in counts_e.items() if v>1}
    left=[]; right=[]
    for rows, dst, side in [(ledger,left,'ledger'),(external,right,'external')]:
        for row in rows:
            if key(row) in duplicates:
                add('Duplicate',row if side=='ledger' else None,row if side=='external' else None,
                    'Repeated reference in at least one source; no automatic match')
            else: dst.append(row)
    used=set(); rem=[]
    for b in right:
        if b['reference']: keys[key(b)].append(b)
        dates[(b['currency'],b['date'].toordinal())].append(b)
    for a in left:
        found=keys[key(a)] if a['reference'] else []
        if not found:
            rem.append(a); continue
        b=found[0]; used.add(b['row'])
        ok=a['date']==b['date'] and a['amount']==b['amount']
        diff=[k for k in ('date','amount') if a[k]!=b[k]]
        add('Matched' if ok else 'Discrepancy',a,b,'Same reference, date and amount' if ok else 'Same reference; differs: '+', '.join(diff))
    # A suggested pair must be the only plausible candidate in BOTH directions.
    candidates={}; contenders=Counter()
    for a in rem:
        pool=[b for off in (-1,0,1) for b in dates[(a['currency'],a['date'].toordinal()+off)]]
        norm=lambda t:' '.join(re.findall(r'\w+',t.casefold()))
        aa=norm(a['description'])
        cand=[b for b in pool if b['row'] not in used and a['amount']==b['amount'] and aa
              and norm(b['description']) and SequenceMatcher(None,aa,norm(b['description'])).ratio()>=.8]
        candidates[a['row']]=cand; contenders.update(b['row'] for b in cand)
    for a in rem:
        cand=candidates[a['row']]
        if len(cand)==1 and contenders[cand[0]['row']]==1:
            b=cand[0]; used.add(b['row'])
            add('Review',a,b,'Same amount/currency, date within one day, similar description; approval needed')
        else:
            add('Unmatched',a,None,'Ambiguous potential match; not paired' if cand else 'No eligible external record')
    for b in right:
        if b['row'] not in used: add('Unmatched',None,b,'No ledger record assigned')
    return results

def review(row, decision, note):
    if row['status'] not in ('Review','Discrepancy') or not row['ledger_row'] or not row['external_row']:
        raise ValueError('Select a suggested pair or discrepancy.')
    if decision not in ('Confirmed','Rejected') or not note.strip():
        raise ValueError('Select a decision and add a review note.')
    row.update(decision=decision, note=note.strip())

def safe_cell(v):
    s=str(v)
    if s.lstrip().startswith(('=','+','-','@')) or s.startswith(('\n','\r','\t')):
        try:
            if re.fullmatch(r'-?\d+(?:\.\d+)?',s): return s
        except TypeError: pass
        return "'"+s
    return s

def export(rows,path):
    path=Path(path)
    values=([safe_cell(row[k]) for k in FIELDS] for row in rows)
    if path.suffix.lower()=='.xlsx':
        from openpyxl import Workbook
        wb=Workbook(write_only=True); ws=wb.create_sheet('Results')
        ws.append(list(FIELDS))
        for row in values: ws.append(row)
        wb.save(path)
    elif path.suffix.lower()=='.csv':
        with path.open('w', newline='', encoding='utf-8-sig') as f:
            w=csv.writer(f); w.writerow(FIELDS); w.writerows(values)
    else: raise ValueError('Choose .csv or .xlsx.')

def run(ledger, feeds):
    left=load(ledger)
    return [r for i,p in enumerate(feeds,1) for r in compare(left,load(p),f'{i} {Path(p).name}')]

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('ledger'); p.add_argument('feeds',nargs='+'); p.add_argument('--output',required=True)
    args=p.parse_args(); rows=run(args.ledger,args.feeds); export(rows,args.output)
    print(json.dumps(dict(Counter(r['status'] for r in rows)),sort_keys=True))
