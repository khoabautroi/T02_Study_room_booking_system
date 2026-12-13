"""Record actual HTTP health samples; no retroactive timestamps or invented samples."""
import argparse
import csv
from datetime import datetime, timezone
import json
from pathlib import Path
import time
from urllib.request import urlopen

FIELDS = ['timestamp_utc', 'url', 'status', 'http_code', 'latency_ms', 'detail']

def check(url):
    start = time.monotonic()
    stamp = datetime.now(timezone.utc).isoformat()
    code = ''
    try:
        with urlopen(url, timeout=15) as resp:
            code = resp.status
            ok = code == 200 and json.loads(resp.read()).get('status') == 'ok'
            detail = 'ok' if ok else 'unexpected health response'
    except Exception as exc:
        ok = False
        code = getattr(exc, 'code', code)
        detail = str(exc)
    return dict(timestamp_utc=stamp, url=url, status='UP' if ok else 'DOWN', http_code=code,
                latency_ms=round((time.monotonic()-start)*1000), detail=detail)

def append(path, row):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('a', newline='', encoding='utf-8') as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS)
        if file.tell() == 0: writer.writeheader()
        writer.writerow(row)


def summary(path, interval):
    with path.open(newline='', encoding='utf-8') as file:
        rows = list(csv.DictReader(file))
    if not rows: raise SystemExit('No samples recorded')
    if len({r['url'] for r in rows}) != 1: raise SystemExit('Use separate logs for separate URLs')
    times = [datetime.fromisoformat(r['timestamp_utc']) for r in rows]
    gaps = [(b-a).total_seconds() for a,b in zip(times,times[1:])]
    if any(g <= 0 for g in gaps): raise SystemExit('Invalid timestamps: check clock or duplicate monitor')
    elapsed = (times[-1]-times[0]).total_seconds()/3600
    # Allow up to 15 seconds scheduling jitter; missing data is not a pass.
    missing = sum(max(0, round(g/interval)-1) for g in gaps if g > interval+15)
    irregular = any(g > interval+15 or g < interval-15 for g in gaps)
    up = sum(r['status']=='UP' for r in rows)
    rate = 100*up/len(rows)
    print(json.dumps(dict(start=times[0].isoformat(), end=times[-1].isoformat(), hours=round(elapsed,3),
        samples=len(rows), up=up, down=len(rows)-up, estimated_missing_samples=missing,
        irregular_sampling=irregular, observed_availability_pct=round(rate,4),
        planned_maintenance_excluded=False,
        target_met=(elapsed>=168 and not irregular and rate>=99)), indent=2))

if __name__ == '__main__':
    p=argparse.ArgumentParser(); p.add_argument('--url'); p.add_argument('--log', type=Path, required=True)
    p.add_argument('--interval', type=int, default=300); p.add_argument('--once', action='store_true'); p.add_argument('--summary', action='store_true')
    a=p.parse_args()
    if a.interval < 30: p.error('interval must be >= 30 seconds')
    if a.summary: summary(a.log, a.interval)
    else:
        if not a.url: p.error('--url is required')
        next_at = time.monotonic()
        while True:
            row=check(a.url); append(a.log,row); print(json.dumps(row),flush=True)
            if a.once: break
            next_at += a.interval
            time.sleep(max(0,next_at-time.monotonic()))
