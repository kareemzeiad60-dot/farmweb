import json, time
from playwright.sync_api import sync_playwright
def records(n):
    return [{"id": f"00000000-0000-4000-8000-{i:012d}", "title": f"Task number {i}", "status": ["Not started","In progress","Complete"][i%3], "priority": "Normal", "dueDate": f"2026-{1+i%12:02d}-{1+i%28:02d}", "assignedTo": "", "notes": "Some notes about this task " * 2, "createdAt": "2026-01-01T00:00:00Z"} for i in range(n)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width":1280,"height":800})
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.abort()); pg.route("**/open-meteo.com/**", lambda r: r.abort()); pg.route("**/nager.at/**", lambda r: r.abort())
    pg.goto("http://localhost:8124/app.html"); pg.wait_for_timeout(400)
    print("records | storage size | open app | open list | search | excel build | backup copy")
    for n in [1000, 5000, 10000, 20000, 30000, 40000]:
        stored = pg.evaluate("([k, d]) => { try { localStorage.setItem(k, JSON.stringify(d)); return true; } catch (e) { return false; } }", ["fieldwise-data-v1", {"tasks": records(n)}])
        if not stored:
            print(f"{n:>6} | does not fit in the browser's storage (quota exceeded)", flush=True); continue
        size = pg.evaluate("localStorage.getItem('fieldwise-data-v1').length")
        t0 = time.time(); pg.goto("http://localhost:8124/app.html"); pg.wait_for_function("document.querySelector('#main-content') && document.querySelector('#main-content').textContent.length > 50"); t_open = time.time() - t0
        t0 = time.time(); pg.evaluate("location.hash = '#/tasks'"); pg.wait_for_function("document.querySelectorAll('tbody tr').length > 0"); rows = pg.evaluate("document.querySelectorAll('tbody tr').length"); t_list = time.time() - t0
        t0 = time.time(); pg.fill("#record-search", "number 77"); pg.wait_for_timeout(50); pg.wait_for_function("true"); t_search = time.time() - t0
        pg.fill("#record-search", "")
        t_xlsx = pg.evaluate("async () => { const t = performance.now(); const bytes = await buildXlsx(buildExcelSheets()); return [performance.now() - t, bytes.length]; }")
        t_bak = pg.evaluate("async () => { const t = performance.now(); await saveBackup('manual'); return performance.now() - t; }")
        print(f"{n:>6} | {size/1048576:5.2f} MB | {t_open*1000:6.0f} ms | {t_list*1000:6.0f} ms ({rows} rows shown) | {t_search*1000:5.0f} ms | {t_xlsx[0]:6.0f} ms ({t_xlsx[1]/1048576:.1f} MB) | {t_bak:5.0f} ms", flush=True)
    # how many records fit before the browser refuses to save?
    pg.evaluate("localStorage.clear()"); pg.goto("http://localhost:8124/app.html"); pg.wait_for_timeout(300)
    res = pg.evaluate("""async () => {
      let n = 0; const batch = 2000; let failed = null;
      while (n < 200000) {
        const more = Array.from({length: batch}, (_, i) => ({ id: crypto.randomUUID(), title: 'Task number ' + (n + i), status: 'Not started', priority: 'Normal', dueDate: '2026-05-05', assignedTo: '', notes: 'Some notes about this task Some notes about this task ', createdAt: '2026-01-01T00:00:00Z' }));
        const ok = await commit({ ...store, tasks: [...store.tasks, ...more] }, []);
        if (!ok) { failed = document.querySelector('#toast')?.textContent || 'refused'; break; }
        n += batch;
      }
      return { saved: n, toast: failed, chars: localStorage.getItem('fieldwise-data-v1')?.length };
    }""")
    print("limit:", res)
    # a paid farm keeps its records in memory (not in localStorage): 220,000 records
    pg.goto("http://localhost:8124/app.html"); pg.wait_for_timeout(300)
    t = pg.evaluate('''() => { const t0 = performance.now(); const list = Array.from({length: 220000}, (_, i) => ({ id: crypto.randomUUID(), title: 'Task number ' + i, status: ['Not started','In progress','Complete'][i % 3], priority: 'Normal', dueDate: '2026-12-30', notes: 'Some notes about this task' }));
      store = { ...store, tasks: list }; const t1 = performance.now(); location.hash = '#/tasks'; render(); const t2 = performance.now();
      const input = document.querySelector('#record-search'); input.value = 'number 2199'; input.dispatchEvent(new Event('input', { bubbles: true })); const t3 = performance.now();
      return { build: t1 - t0, list: t2 - t1, search: t3 - t2, rows: document.querySelectorAll('tbody tr').length }; }''')
    print("220,000 records in memory:", {k: round(v) for k, v in t.items()})
    t = pg.evaluate('''async () => { const t0 = performance.now(); const bytes = await buildXlsx(buildExcelSheets()); return { excel_ms: Math.round(performance.now() - t0), excel_mb: +(bytes.length / 1048576).toFixed(1) }; }''')
    print("Excel of 220,000 records:", t)
    b.close()

