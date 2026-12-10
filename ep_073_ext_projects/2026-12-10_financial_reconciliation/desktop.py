import tkinter as tk
from tkinter import ttk, filedialog, messagebox, simpledialog
from collections import Counter
from reconcile import FIELDS, run, review, export
from pathlib import Path

class App:
    def __init__(self, root):
        self.root=root; self.rows={}; self.ledger=None; self.feeds=[]
        root.title('Reconciliation Workbench'); root.geometry('1180x580')
        f=ttk.Frame(root,padding=12); f.pack(fill='both',expand=True)
        bar=ttk.Frame(f); bar.pack(fill='x')
        for label,method in [('1. Select ledger', self.pick_ledger),('2. Select external files',self.pick_feeds),
                             ('3. Run reconciliation',self.calculate),('Load sample',self.sample),('Export all',self.save)]:
            ttk.Button(bar,text=label,command=method).pack(side='left',padx=3)
        self.files=ttk.Label(f,text='Choose CSV/XLSX or load the synthetic sample.');self.files.pack(anchor='w',pady=6)
        self.count=ttk.Label(f);self.count.pack(anchor='w')
        self.status=ttk.Combobox(f,state='readonly',values=['All','Matched','Discrepancy','Duplicate','Review','Unmatched']); self.status.set('All')
        self.status.pack(anchor='w',pady=6);self.status.bind('<<ComboboxSelected>>',lambda _: self.render())
        self.cols=['feed','status','ledger_reference','external_reference','ledger_amount','external_amount','currency','decision']
        pane=ttk.Frame(f);pane.pack(fill='both',expand=True)
        self.table=ttk.Treeview(pane,columns=self.cols,show='headings',selectmode='browse')
        for k in self.cols:self.table.heading(k,text=k.replace('_',' ').title()); self.table.column(k,width=118)
        sc=ttk.Scrollbar(pane,command=self.table.yview);self.table.configure(yscrollcommand=sc.set)
        sc.pack(side='right',fill='y');self.table.pack(side='left',fill='both',expand=True)
        self.detail=ttk.Label(f,wraplength=1050);self.detail.pack(anchor='w',pady=6)
        self.table.bind('<<TreeviewSelect>>',lambda _: self.details())
        bar=ttk.Frame(f);bar.pack(anchor='w')
        for label in ('Confirmed','Rejected'):
            ttk.Button(bar,text=label,command=lambda d=label:self.decide(d)).pack(side='left',padx=4)
    def pick_ledger(self):
        p=filedialog.askopenfilename(filetypes=[('Data files','*.csv *.xlsx')])
        if p:self.ledger=p; self.changed()
    def pick_feeds(self):
        p=filedialog.askopenfilenames(filetypes=[('Data files','*.csv *.xlsx')])
        if p:self.feeds=p; self.changed()
    def changed(self):
        self.rows={}; self.label(); self.render()
    def label(self):
        self.files.config(text='Ledger: '+(Path(self.ledger).name if self.ledger else 'none')+
                          ' | External: '+(', '.join(Path(p).name for p in self.feeds) or 'none'))
    def sample(self):
        s=Path(__file__).parent/'samples'
        self.ledger=s/'ledger.csv'; self.feeds=[s/'bank.csv',s/'payments.xlsx']; self.calculate()
    def calculate(self):
        if not self.ledger or not self.feeds:
            messagebox.showinfo('Inputs needed','Choose a ledger and at least one external file.');return
        try:
            self.rows={r['id']:r for r in run(self.ledger,self.feeds)}; self.label();self.render()
        except Exception as e:
            self.rows={};self.render();messagebox.showerror('Reconciliation did not run',str(e))
    def render(self):
        sel=self.table.selection()
        self.table.delete(*self.table.get_children())
        n=Counter(r['status'] for r in self.rows.values())
        labels=[f'{k}: {v}' for k,v in sorted(n.items())]
        labels.append(f'Reviewed: {sum(bool(r["decision"]) for r in self.rows.values())}')
        self.count.config(text=' | '.join(labels)); self.detail.config(text='')
        for k,r in self.rows.items():
            if self.status.get() in ('All',r['status']):self.table.insert('','end',iid=k,values=[r[x] for x in self.cols])
        if sel and self.table.exists(sel[0]):self.table.selection_set(sel[0]);self.details()
    def details(self):
        sel=self.table.selection()
        if sel:
            r=self.rows[sel[0]]
            self.detail.config(text=f"Ledger row {r['ledger_row'] or '—'} ({r['ledger_date']}, {r['ledger_description']}) | External row {r['external_row'] or '—'} ({r['external_date']}, {r['external_description']})\n{r['reason']}  {r['note']}")
    def decide(self,d):
        sel=self.table.selection()
        if not sel:return
        r=self.rows[sel[0]]
        if r['status'] not in ('Review','Discrepancy'):
            messagebox.showinfo('Not reviewable','Choose a suggested pair or a discrepancy.');return
        note=simpledialog.askstring('Review note','Why did you make this decision?')
        if note is None:return
        try:review(r,d,note);self.render()
        except ValueError as e:messagebox.showerror('Review not saved',str(e))
    def save(self):
        if not self.rows:return
        path=filedialog.asksaveasfilename(defaultextension='.csv',filetypes=[('CSV','*.csv'),('Excel','*.xlsx')])
        if path:
            try:export(self.rows.values(),path)
            except Exception as e:messagebox.showerror('Export failed',str(e))

if __name__=='__main__':
    root=tk.Tk(); App(root);root.mainloop()
