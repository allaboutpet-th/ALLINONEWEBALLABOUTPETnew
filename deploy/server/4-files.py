#!/usr/bin/env python3
"""Copies the pictures (product photos, avatars) from the old project to the new one. Safe to run again: it carries on.
Usage: sudo python3 4-files.py https://abcd.supabase.co      (private files need OLD_SERVICE_KEY in the environment)"""
import os, sys, urllib.parse, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

old = sys.argv[1].rstrip('/')
base = os.path.join(os.environ.get('AAP_BASE', '/opt'), 'aap')
env = dict(l.rstrip('\n').split('=', 1) for l in open(f'{base}/.env') if '=' in l and not l.startswith('#'))
new, key, old_key = 'http://127.0.0.1:8000', env['SERVICE_ROLE_KEY'], os.environ.get('OLD_SERVICE_KEY')
done_path = f'{base}/old/files.done'
done = set(open(done_path, encoding='utf-8').read().splitlines()) if os.path.exists(done_path) else set()

def copy(line):
    bucket, name, mime = line.split('\t')
    path = urllib.parse.quote(f'{bucket}/{name}')
    try:
        src = urllib.request.Request(f'{old}/storage/v1/object/' + ('' if old_key else 'public/') + path, headers={'apikey': old_key, 'Authorization': f'Bearer {old_key}'} if old_key else {})
        data = urllib.request.urlopen(src, timeout=60).read()
        urllib.request.urlopen(urllib.request.Request(f'{new}/storage/v1/object/{path}', data=data, method='POST',
            headers={'apikey': key, 'Authorization': f'Bearer {key}', 'Content-Type': mime, 'x-upsert': 'true', 'cache-control': 'max-age=31536000'}), timeout=60).read()
        return line, None
    except urllib.error.HTTPError as e:
        return line, f'{e.code} {e.read()[:160]!r}'
    except Exception as e:
        return line, repr(e)

todo = [l for l in open(f'{base}/old/files.tsv', encoding='utf-8').read().splitlines() if l and l not in done]
bad = 0
with ThreadPoolExecutor(6) as pool, open(done_path, 'a', encoding='utf-8') as log:
    for line, err in pool.map(copy, todo):
        if err: bad += 1; print('ไม่สำเร็จ', line.split('\t')[:2], err)
        else: log.write(line + '\n')
print(f'คัดลอกแล้ว {len(todo) - bad} ไฟล์ · ไม่สำเร็จ {bad} · ทำไว้ก่อนหน้า {len(done)}')
sys.exit(1 if bad else 0)
