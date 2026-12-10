"""Browser smoke test; requires Python Playwright and locally available Chromium."""
import csv
import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':390,'height':840},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(e))
    page.goto((Path(__file__).parent/'demo.html').resolve().as_uri())
    expect(page.locator('tbody tr')).to_have_count(16)
    page.get_by_role('button',name='Open Riverside example').click()
    expect(page.locator('tbody tr')).to_have_count(1)
    expect(page.locator('#evidence')).to_contain_text('Riverside services')
    page.locator('#note').fill('Compared with source receipt.')
    page.get_by_role('button',name='Save review').click()
    expect(page.locator('#message')).to_have_text('Decision saved: Confirmed')
    expect(page.locator('#counts')).to_contain_text('Reviewed: 1')
    with page.expect_download() as dl:
        page.get_by_role('button',name='Export all results (CSV)').click()
    with open(dl.value.path(),newline='') as f:
        entries=list(csv.DictReader(f))
    assert len(entries)==16 and [r['note'] for r in entries if r['decision']=='Confirmed']==['Compared with source receipt.']
    page.get_by_role('button',name='Reset demo').click()
    expect(page.locator('tbody tr')).to_have_count(16)
    expect(page.locator('#counts')).to_contain_text('Reviewed: 0')
    assert page.evaluate('document.documentElement.scrollWidth === window.innerWidth')
    assert not errors,errors
    b.close()
print('PASS: mobile layout, 16 results, Riverside filter/details, review, CSV download, reset, no JavaScript errors.')
