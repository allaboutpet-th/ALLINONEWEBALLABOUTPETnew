#!/usr/bin/env python3
"""Turns the Postgres schema (pg_dump --schema-only --schema=public) into the D1 one.
Usage: python3 build-schema.py dump.sql   → writes migrations/0001_schema.sql (tables, indexes, triggers) and src/meta.js (what the worker needs to know)"""
import json, os, re, sys

src = open(sys.argv[1], encoding='utf-8').read()
here = os.path.dirname(os.path.abspath(__file__))
NOW = "strftime('%Y-%m-%dT%H:%M:%f+00:00','now')"
UUID = "lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))"
q = lambda n: '"' + n + '"'

def kind(t):
    if t.startswith('timestamp'): return 'ts'
    if t.endswith('[]') or t.startswith('json'): return 'json'
    if t.startswith('time'): return 'time'
    if t in ('integer', 'bigint', 'smallint', 'numeric', 'double precision', 'real') or t.startswith('numeric('): return 'num'
    return {'boolean': 'bool', 'date': 'date', 'uuid': 'uuid'}.get(t, 'text')
SQL = {'num': 'NUMERIC', 'bool': 'INTEGER'}

def split(body):
    out, depth, cur, quote = [], 0, '', False
    for ch in body:
        if ch == "'": quote = not quote
        if not quote:
            depth += ch == '('; depth -= ch == ')'
            if ch == ',' and depth == 0: out.append(cur.strip()); cur = ''; continue
        cur += ch
    return out + [cur.strip()]

def expr(e):
    """a Postgres condition in SQLite words; {M:module} {R:roles} {U} are filled in per request"""
    e = re.sub(r'\s+', ' ', e)
    e = re.sub(r"public\.get_module_access\('(\w+)'::text\)", r'{M:\1}', e)
    e = re.sub(r"\( ?SELECT ({M:\w+}) AS get_module_access\)", r'\1', e)
    e = re.sub(r"public\.has_role\(ARRAY\[(.*?)\]\)", lambda m: '{R:' + ','.join(re.findall(r"'(\w+)'", m[1])) + '}', e)
    e = e.replace('( SELECT auth.uid() AS uid)', '{U}').replace('auth.uid()', '{U}')
    e = re.sub(r'public\.is_task_creator\((\w+), {U}\)', r'EXISTS (SELECT 1 FROM tasks t_ WHERE t_.id = \1 AND t_.created_by = {U})', e)
    e = re.sub(r'public\.is_task_assignee\((\w+), {U}\)', r'EXISTS (SELECT 1 FROM task_assignees a_ WHERE a_.task_id = tasks.\1 AND a_.user_id = {U})', e)
    e = re.sub(r'::(public\.)?[a-z_]+(\[\])?', '', e)
    e = re.sub(r'<> ALL \(ARRAY\[(.*?)\]\)', r'NOT IN (\1)', e)
    e = re.sub(r'= ANY \(ARRAY\[(.*?)\]\)', r'IN (\1)', e)
    e = e.replace('FROM public.routine_tasks t', 'FROM (SELECT * FROM routine_tasks WHERE {P:routine_tasks}) t')
    e = e.replace('public.', '').replace('true', '1')
    assert '::' not in e and 'ARRAY' not in e and 'auth.' not in e, e
    return e

tables = {}
for m in re.finditer(r'^CREATE TABLE public\.(\w+) \(\n(.*?)^\);', src, re.M | re.S):
    cols, checks = {}, []
    for part in split(m[2]):
        if part.startswith('CONSTRAINT'):
            checks.append(expr(re.match(r'CONSTRAINT \w+ CHECK (.*)', part, re.S)[1])); continue
        name, rest = re.match(r'"?(\w+)"? (.*)', part, re.S).groups()
        nn = rest.endswith(' NOT NULL'); rest = rest.removesuffix(' NOT NULL')
        t, _, d = rest.partition(' DEFAULT ')
        k, uid = kind(t), False
        if d == 'now()': d = f'({NOW})'
        elif d == 'gen_random_uuid()': d = f'({UUID})'
        elif d == 'CURRENT_DATE': d = "(date('now'))"
        elif d == 'auth.uid()': d, uid = '', True
        elif d: 
            d = re.sub(r'::(public\.)?[\w ]+(\[\])?$', '', d)
            if t.endswith('[]') and d == "'{}'": d = "'[]'"
            d = {'true': '1', 'false': '0'}.get(d, d)
            assert re.fullmatch(r"'[^']*'|-?[\d.]+", d), (m[1], name, d)
        cols[name] = dict(k=k, nn=nn, d=d, uid=uid)
    tables[m[1]] = dict(cols=cols, checks=checks, pk=[], uniq=[], fks=[], pol={}, touch=False, log=False)

tables = {t: x for t, x in tables.items() if '_backup_' not in t}
names = lambda s: [x.strip().strip('"') for x in s.split(',')]
for t, kw, c in re.findall(r'ALTER TABLE ONLY public\.(\w+)\n    ADD CONSTRAINT \w+ (PRIMARY KEY|UNIQUE) \((.*?)\)', src):
    if kw == 'UNIQUE': tables[t]['uniq'].append(names(c))
    else: tables[t]['pk'] = names(c)
for t, n, c, sch, rt, rc, act in re.findall(r'ALTER TABLE ONLY public\.(\w+)\n    ADD CONSTRAINT (\w+) FOREIGN KEY \((.*?)\) REFERENCES (\w+)\.(\w+)\((.*?)\)(.*?);', src):
    if sch == 'public': tables[t]['fks'].append([n, names(c)[0], rt, names(rc)[0], act.strip().replace(' NOT VALID', ''), names(c), names(rc)])
for n, t, body in re.findall(r'^CREATE TRIGGER (\w+) .*? ON public\.(\w+) (.*?);$', src, re.M):
    if 'updated_at()' in body: tables[t]['touch'] = True
    if 'log_activity()' in body: tables[t]['log'] = True
for t, rest in re.findall(r'^CREATE POLICY .*? ON public\.(\w+)(.*?);$', src, re.M | re.S):
    cmd = (re.search(r' FOR (\w+)', rest) or [0, 'ALL'])[1]
    using = re.search(r' USING \((.*?)\)(?: WITH CHECK |$)', rest, re.S); check = re.search(r' WITH CHECK \((.*)\)$', rest, re.S)
    u = expr(using[1]) if using else None; c = expr(check[1]) if check else u
    p = tables[t]['pol']
    for k in (['SELECT', 'INSERT', 'UPDATE', 'DELETE'] if cmd == 'ALL' else [cmd]):
        if k != 'INSERT': p.setdefault(k[0], []).append(u)
        if k in ('INSERT', 'UPDATE'): p.setdefault('IC' if k == 'INSERT' else 'UC', []).append(c)
        if k == 'SELECT' and 'anon' in rest: p['anon'] = ['1']

# Only indexes that narrow a search a lot: every index is one more counted write per row on the free plan.
WORTH = re.compile(r'(_at|date|day|month|period_start|exp)$|^(user_id|product_id|sku|phone|name|parent_id|customer_id|partner_id|lot_id|table_id|task_id|store_id|loan_id|advance_id|online_order_id|purchase_\w+_id|key|list_key|brand)$')
out = ['-- Generated by build-schema.py from the Postgres schema. Do not edit by hand.']
order, seen = [], set()
def visit(t):
    if t in seen: return
    seen.add(t)
    for f in tables[t]['fks']: visit(f[2])
    order.append(t)
for t in tables: visit(t)
for t in order:
    x = tables[t]; lines = []
    for n, c in x['cols'].items():
        lines.append(f"{q(n)} {SQL.get(c['k'], 'TEXT')}" + (' NOT NULL' if c['nn'] else '') + (f" DEFAULT {c['d']}" if c['d'] else ''))
    lines.append(f"PRIMARY KEY ({', '.join(map(q, x['pk']))})")
    # A new product gets an empty lot with cost 0, so the old "cost above 0" rule cannot have been in force.
    lines += [f"UNIQUE ({', '.join(map(q, u))})" for u in x['uniq']] + [f'CHECK {c}' for c in x['checks'] if 'cost_price' not in c]
    lines += [f"FOREIGN KEY ({', '.join(map(q, c))}) REFERENCES {q(rt)}({', '.join(map(q, rc))}) {a}".strip() for _, _, rt, _, a, c, rc in x['fks']]
    out.append(f"CREATE TABLE {q(t)} (\n  " + ',\n  '.join(lines) + ('\n) WITHOUT ROWID;' if t in ('stock_movements', 'lots', 'book_cells', 'work_cells', 'price_items', 'partner_bills', 'products', 'attendance') else '\n);'))  # the longest tables: fewer writes a row
done = {(t, tuple(x['pk'])) for t, x in tables.items()} | {(t, tuple(u)) for t, x in tables.items() for u in x['uniq']}
for uq, n, t, c, where in re.findall(r'^CREATE (UNIQUE )?INDEX (\w+) ON public\.(\w+) USING btree \((.*?)\)( WHERE .*)?;', src, re.M):
    cols = names(c); key = (t, tuple(x.split()[0] for x in cols))
    if key in done or t == 'audit_logs' and key[1] != ('created_at',): continue
    if not uq and (not WORTH.search(key[1][0]) or any(d[0] == t and d[1][:len(key[1])] == key[1] for d in done)): continue
    if (t, c) == ('stock_movements', 'partner_id'): where = ' WHERE partner_id IS NOT NULL'
    if n in ('idx_lots_expiry', 'idx_partner_bills_partner_id'): continue  # not worth their writes
    done.add(key); out.append(f"CREATE {uq}INDEX {n} ON {q(t)} ({c}){where};")

LABEL = ['title', 'name', 'full_name', 'product_name', 'order_number', 'case_code', 'log_date', 'check_date', 'case_date', 'damage_date', 'order_date']
def js(r, n, k):
    c = f'{r}.{q(n)}'
    return f"coalesce({c},'null')" if k == 'json' else f"(case {c} when 1 then 'true' when 0 then 'false' else 'null' end)" if k == 'bool' else f'json_quote({c})'
for t in order:
    x = tables[t]
    if not x['log']: continue
    for op, r in (('INSERT', 'NEW'), ('UPDATE', 'NEW'), ('DELETE', 'OLD')):
        lab = [f'{r}.{q(l)}' for l in LABEL if l in x['cols']]
        label = f"substr(coalesce({', '.join(lab + [chr(39) * 2])}),1,200)" if lab else "''"
        rid = f'{r}."id"' if x['cols'].get('id', {}).get('k') == 'uuid' else 'NULL'
        skip = ('updated_at', 'created_at', 'updated_by')
        if op == 'UPDATE':
            rows = ','.join(f"('{n}',{js('OLD', n, c['k'])},{js('NEW', n, c['k'])})" for n, c in x['cols'].items() if n not in skip)
            data = f"(SELECT json_group_object(column1, CASE WHEN length(column2)<160 AND length(column3)<160 THEN json_array(json(column2),json(column3)) ELSE 'changed' END) FROM (VALUES {rows}) WHERE column2 IS NOT column3)"
            when = ' OR '.join(f'OLD.{q(n)} IS NOT NEW.{q(n)}' for n in x['cols'] if n not in skip)
            when = f' AND ({when})'; col = 'changes'
        else:
            rows = ','.join(f"('{n}',{js(r, n, c['k'])})" for n, c in x['cols'].items())
            data = f"(SELECT CASE WHEN length(j)<4000 THEN j END FROM (SELECT json_group_object(column1,json(column2)) j FROM (VALUES {rows})))"
            when = ''; col = 'new_value' if op == 'INSERT' else 'old_value'
        out.append(f"CREATE TRIGGER log_{t}_{op.lower()} AFTER {op} ON {q(t)} WHEN (SELECT uid FROM _ctx) IS NOT NULL{when} BEGIN\n"
                   f"  INSERT INTO audit_logs (actor_id, actor_name, table_name, record_id, action, label, {col}) SELECT uid, name, '{t}', {rid}, '{op.lower()}', {label}, {data} FROM _ctx;\nEND;")
out.append(open(os.path.join(here, 'extra.sql'), encoding='utf-8').read().replace('$NOW', NOW).replace('$UUID', UUID).strip())
os.makedirs(os.path.join(here, 'migrations'), exist_ok=True)
open(os.path.join(here, 'migrations', '0001_schema.sql'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')

any_ = lambda l: '(' + ' OR '.join(f'({e})' for e in dict.fromkeys(l)) + ')'
meta = {t: dict(c={n: c['k'] for n, c in tables[t]['cols'].items()}, nn=[n for n, c in tables[t]['cols'].items() if c['nn']], d={n: c['d'] for n, c in tables[t]['cols'].items() if c['d']},
                uid=[n for n, c in tables[t]['cols'].items() if c['uid']], pk=tables[t]['pk'], fk=[f[:4] for f in tables[t]['fks']], touch=tables[t]['touch'],
                p={k: any_(v) for k, v in tables[t]['pol'].items()}) for t in order}
os.makedirs(os.path.join(here, 'src'), exist_ok=True)
open(os.path.join(here, 'src', 'meta.js'), 'w', encoding='utf-8').write('// Generated by build-schema.py. Do not edit by hand.\nexport default ' + ',\n'.join(json.dumps(meta, ensure_ascii=False, separators=(',', ':')).split(',"')).replace(',\n', ',"') + ';\n')
print(len(tables), 'tables', sum(o.startswith('CREATE TRIGGER') for o in out), 'triggers', sum('INDEX' in o[:20] for o in out), 'indexes')
