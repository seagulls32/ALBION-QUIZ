"""Compare public GitHub Pages app assets byte-for-byte to a Git commit.

Run from the repository root: python tests/check-pages.py [COMMIT]
ALBION_PAGES_URL can override the existing Hub directory.
"""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import os
from pathlib import PurePosixPath
import subprocess
import sys
from urllib.parse import quote

def git(*args):
    return subprocess.check_output(('git', *args))

sha = git('rev-parse', sys.argv[1] if len(sys.argv) > 1 else 'HEAD').decode().strip()
base = os.environ.get('ALBION_PAGES_URL', 'https://seagulls32.github.io/ALBION-QUIZ').rstrip('/')
suffixes = {'.html', '.js', '.css', '.webmanifest', '.png', '.webp'}
files = [
    path for path in git('ls-tree', '--name-only', sha).decode().splitlines()
    if PurePosixPath(path).suffix in suffixes
]

def check(path):
    local = git('show', sha + ':' + path)
    result = subprocess.run(
        ('curl', '--fail', '--location', '--silent', '--show-error', '--max-time', '20',
         base + '/' + quote(path) + '?release=' + sha[:12]),
        capture_output=True, check=False,
    )
    if result.returncode:
        return f'{path}: could not fetch (curl {result.returncode})'
    if sha256(local).digest() != sha256(result.stdout).digest():
        return f'{path}: live asset differs'
    return None

with ThreadPoolExecutor(max_workers=5) as pool:
    failures = [failure for failure in pool.map(check, files) if failure]
for failure in failures:
    print(failure, file=sys.stderr)
if failures or not files:
    raise SystemExit(1)
print(f'PASS: {len(files)} GitHub Pages app assets match {sha[:12]} byte-for-byte.')
