#!/usr/bin/env python3
"""Linux Herdr sampler. Run with --seconds 180, or --report PATH to reread a log."""
import argparse
import csv
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
from collections import defaultdict


HZ = os.sysconf('SC_CLK_TCK')
PAGE_MIB = os.sysconf('SC_PAGE_SIZE') / 2**20


def command(*args):
    try:
        return subprocess.check_output(args, text=True, stderr=subprocess.DEVNULL, timeout=1)
    except (OSError, subprocess.SubprocessError):
        return ''


def activity():
    # Only the desktop-wide idle duration, not keys, mouse positions or window names.
    idle = command('gdbus', 'call', '--session', '--dest', 'org.gnome.Mutter.IdleMonitor',
                   '--object-path', '/org/gnome/Mutter/IdleMonitor/Core', '--method',
                   'org.gnome.Mutter.IdleMonitor.GetIdletime')
    match = re.search(r'uint64 (\d+)', idle)
    desktop = ('quiet' if int(match[1]) >= 10000 else 'recent') if match else 'unknown'
    try:
        data = json.loads(command('herdr-app', 'ls'))
    except ValueError:
        return 'unknown', desktop
    # A split tab may show multiple Pi sessions. Never call it idle if one is busy.
    states = {t.get('status') for s in data['spaces'] if s['active']
              for tab in s['tabs'] if tab['active'] for t in tab['terminals'] if t.get('app') == 'pi'}
    state = next((x for x in ('working', 'blocked', 'done') if x in states), None)
    return state or ('idle' if states == {'idle'} else 'unknown'), desktop


def gpu_clients(proc):
    # Duplicated DRM file descriptors can expose the same client several times.
    clients = {}
    for fd in (proc / 'fdinfo').iterdir():
        try:
            fields = dict(line.split(':', 1) for line in fd.read_text().splitlines()
                          if line.startswith('drm-') and ':' in line)
        except OSError:
            continue
        if 'drm-client-id' in fields and 'drm-engine-render' in fields:
            key = (fields.get('drm-pdev'), fields['drm-client-id'])
            clients[key] = int(fields['drm-engine-render'].split()[0])
    return clients


def sample(proc):
    fields = (proc / 'stat').read_text().rsplit(')', 1)[1].split()
    return (time.monotonic(), int(fields[11]) + int(fields[12]),
            int(fields[21]) * PAGE_MIB, gpu_clients(proc), activity())


def record(proc, seconds, stream):
    writer = csv.writer(stream)
    writer.writerow(['elapsed_s', 'pi', 'desktop', 'cpu_pct', 'rss_mib', 'gpu_render_pct'])
    prev = sample(proc)
    start = prev[0]
    for i in range(1, seconds // 2 + 1):
        time.sleep(max(0, start + 2 * i - time.monotonic()))
        now = sample(proc)
        dt = now[0] - prev[0]
        cpu = (now[1] - prev[1]) * 100 / (dt * HZ)
        clients = now[3].keys() & prev[3].keys()
        gpu = sum(max(0, now[3][k] - prev[3][k]) for k in clients) / (dt * 1e7)
        labels = [a if a == b else 'transition' for a, b in zip(prev[4], now[4])]
        writer.writerow([round(now[0] - start, 2), *labels, round(cpu, 2), round(now[2], 1),
                         round(gpu, 2) if clients else ''])
        stream.flush()
        prev = now


def report(path):
    groups = defaultdict(list)
    with open(path, newline='') as stream:
        for row in csv.DictReader(stream):
            groups[row['pi'], row['desktop']].append(row)
    print('Pi desktop samples CPU(avg/min/max/p95) RSS_MiB(avg) GPU_render_pct(avg)')
    for key, rows in sorted(groups.items()):
        cpu = sorted(float(r['cpu_pct']) for r in rows)
        gpu = [float(r['gpu_render_pct']) for r in rows if r['gpu_render_pct']]
        n = len(cpu)
        print(*key, n, f'{sum(cpu)/n:.1f}/{cpu[0]:.1f}/{cpu[-1]:.1f}/{cpu[math.ceil(.95*n)-1]:.1f}',
              round(sum(float(r['rss_mib']) for r in rows) / n, 1),
              round(sum(gpu) / len(gpu), 1) if gpu else 'n/a')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', type=Path)
    parser.add_argument('--seconds', type=int, default=20)
    parser.add_argument('--pid', type=int)
    args = parser.parse_args()
    if args.report:
        report(args.report)
    else:
        pid = str(args.pid or command('pgrep', '-xn', 'herdr-app').strip())
        proc = Path('/proc') / pid
        if not pid or not proc.is_dir() or (proc / 'comm').read_text().strip() != 'herdr-app':
            parser.error('No running herdr-app process')
        if args.seconds < 2 or args.seconds % 2:
            parser.error('Use an even number of seconds >= 2')
        with tempfile.NamedTemporaryFile('w', prefix='herdr-', suffix='.csv', delete=False) as log:
            print(log.name, flush=True)
            record(proc, args.seconds, log)
        report(log.name)
