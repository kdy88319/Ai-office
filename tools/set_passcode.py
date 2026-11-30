#!/usr/bin/env python3
"""동연 AI 오피스 — 접속 비밀번호(잠금) 설정 도구

index.html 의 <meta name="ai-office-lock"> 값을 새 비밀번호의
PBKDF2-SHA256 해시로 바꿉니다. 평문 비밀번호는 저장하지 않습니다.

  python3 tools/set_passcode.py '내-새-비밀번호'
  python3 tools/set_passcode.py --temp '임시-테스트-비밀번호'   # 테스트용(업로드 잠김)
  python3 tools/set_passcode.py --check '내-새-비밀번호'     # 지금 설정 확인
  AI_OFFICE_PASS='내-새-비밀번호' python3 tools/set_passcode.py   # 셸 기록에 남기지 않기

비밀번호를 바꾸면 이전 비밀번호로 암호화한 자료실 파일은 열 수 없습니다.
"""
import argparse
import base64
import hashlib
import os
import re
import sys

ITER = 150000
SALT_BYTES = 16
HASH_BYTES = 32
META_RE = re.compile(r'(<meta name="ai-office-lock" content=")([^"]*)(")')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 마을 화면(index.html)과 주식·거상 오버레이에 쓰는 기존 화면(office.html)의 열쇠를 같이 바꾼다
TARGETS = [os.path.join(ROOT, 'index.html'), os.path.join(ROOT, 'office.html')]
INDEX = TARGETS[0]


def make_config(passcode: str, temp: bool, iterations: int = ITER):
    salt = os.urandom(SALT_BYTES)
    digest = hashlib.pbkdf2_hmac('sha256', passcode.encode('utf-8'), salt, iterations, HASH_BYTES)
    tag = 'AIOL1-TEMP' if temp else 'AIOL1'
    return tag, '%s:%d:%s:%s' % (
        tag, iterations,
        base64.b64encode(salt).decode('ascii'),
        base64.b64encode(digest).decode('ascii'),
    )


def read_config():
    for path in TARGETS:
        try:
            with open(path, encoding='utf-8') as f:
                html = f.read()
        except OSError:
            continue
        m = META_RE.search(html)
        if m:
            return m.group(2)
    return None


def parse_config(raw: str):
    parts = (raw or '').split(':')
    if len(parts) != 4:
        return None
    return {
        'temp': parts[0].endswith('-TEMP'),
        'iter': int(parts[1]),
        'salt': base64.b64decode(parts[2]),
        'hash': base64.b64decode(parts[3]),
    }


def check(passcode: str) -> int:
    cfg = parse_config(read_config())
    if not cfg:
        print('잠금 설정을 읽지 못했습니다. index.html 을 확인하세요.', file=sys.stderr)
        return 2
    digest = hashlib.pbkdf2_hmac('sha256', passcode.encode('utf-8'), cfg['salt'], cfg['iter'], len(cfg['hash']))
    ok = digest == cfg['hash']
    print(('일치합니다' if ok else '일치하지 않습니다') + (' (테스트용 설정)' if cfg['temp'] else ''))
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser(description='AI 오피스 잠금 비밀번호 설정')
    ap.add_argument('passcode', nargs='?', help='오피스에 쓸 비밀번호')
    ap.add_argument('--temp', action='store_true', help='테스트용 임시 설정 (GitHub 업로드 잠금)')
    ap.add_argument('--iterations', type=int, default=ITER, help='PBKDF2 반복 횟수 (기본 150000)')
    ap.add_argument('--check', action='store_true', help='현재 설정과 비밀번호가 맞는지 확인만 함')
    args = ap.parse_args()

    if args.check:
        target = args.passcode or os.environ.get('AI_OFFICE_PASS', '')
        if not target:
            print('확인할 비밀번호를 함께 적어 주세요.', file=sys.stderr)
            return 2
        return check(target)

    passcode = args.passcode or os.environ.get('AI_OFFICE_PASS', '')
    if not passcode:
        print('비밀번호를 인자로 주세요. 예: python3 tools/set_passcode.py "내비밀번호"', file=sys.stderr)
        return 2
    if len(passcode) < 8:
        print('너무 짧습니다. 8자 이상으로 정해 주세요.', file=sys.stderr)
        return 2

    tag, content = make_config(passcode, args.temp, args.iterations)
    changed = []
    for path in TARGETS:
        try:
            with open(path, encoding='utf-8') as f:
                html = f.read()
        except OSError:
            continue
        if not META_RE.search(html):
            continue
        html = META_RE.sub(lambda m: m.group(1) + content + m.group(3), html, count=1)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(html)
        changed.append(os.path.basename(path))
    if not changed:
        print('index.html / office.html 에서 ai-office-lock meta 를 찾지 못했습니다.', file=sys.stderr)
        return 2
    print('설정 완료: ' + content[:24] + '…')
    print('  - ' + ('테스트용(TEMP) 설정입니다. GitHub 업로드가 잠겨 있습니다.' if args.temp
                   else '실제 비밀번호로 설정했습니다. 기존에 TEMP로 올린 자료는 열 수 없습니다.'))
    print('  - 바꾼 파일: ' + ', '.join(changed))
    print('  - 다음: git add -A && git commit -m "lock: 오피스 비밀번호 설정" && git push')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
