import csv
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from openpyxl import load_workbook
from reconcile import *

BASE=Path(__file__).parent/'samples'
def tx(ref='A', amount='2.10', currency='GBP', desc='Oak materials'):
    return [ref,'2026-11-01',amount,currency,desc]
def rows(*records):
    return parse(SCHEMA,records,'test')
class Checks(unittest.TestCase):
    def test_sample(self):
        out=run(BASE/'ledger.csv',[BASE/'bank.csv',BASE/'payments.xlsx'])
        self.assertEqual(Counter(r['status'] for r in out),dict(Matched=4,Duplicate=3,Discrepancy=1,Review=1,Unmatched=7))
    def test_one_per_source(self):
        o=compare(rows(tx(),tx()),rows(tx()),'bank')
        self.assertEqual([r['status'] for r in o],['Duplicate']*3)
    def test_ambiguity_in_both_directions(self):
        a,b,c=tx('A'),tx('B'),tx('C')
        for left,right in [((a,b),(c,)),((c,),(a,b))]:
            out=compare(rows(*left),rows(*right),'bank')
            self.assertEqual([r['status'] for r in out],['Unmatched']*3)
    def test_currencies_do_not_cross(self):
        self.assertEqual([r['status'] for r in compare(rows(tx()),rows(tx(currency='USD')),'bank')],['Unmatched']*2)
    def test_decimal_exact(self):
        self.assertEqual(compare(rows(tx(amount='0.10')),rows(tx(amount='.1')),'bank')[0]['status'],'Matched')
    def test_bad_input(self):
        for value in ('NaN','Infinity',''):
            with self.assertRaisesRegex(ValueError,'row 2'):rows(tx(amount=value))
    def test_missing_headers(self):
        with self.assertRaisesRegex(ValueError,'expected columns'):parse(['reference'],[],'file')
    def test_review_recorded(self):
        r=compare(rows(tx('A')),rows(tx('B')),'bank')[0]
        self.assertEqual(r['status'],'Review')
        with self.assertRaises(ValueError):review(r,'Confirmed','   ')
        review(r,'Confirmed','Checked the invoice'); self.assertEqual(r['status'],'Review')
        with tempfile.TemporaryDirectory() as d:
            for suffix in ('csv','xlsx'):
                p=Path(d)/f'report.{suffix}';export([r],p)
                if suffix=='xlsx':
                    wb=load_workbook(p,read_only=True); output=list(wb.active.values);wb.close()
                else:
                    with p.open(encoding='utf-8-sig') as f:output=list(csv.reader(f))
                self.assertEqual(output[1][-2:],('Confirmed','Checked the invoice') if suffix=='xlsx' else ['Confirmed','Checked the invoice'])
    def test_formula_text(self):
        for s in ('=1+2','  @SUM(1)','\ncmd'):
            self.assertEqual(safe_cell(s),"'"+s)
        self.assertEqual(safe_cell('-12.00'),'-12.00')
if __name__=='__main__':unittest.main()
