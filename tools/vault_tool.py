#!/usr/bin/env python3
"""동연 AI 오피스 자료실(data/vault) 암호화 도구

브라우저(app.js)와 같은 형식(PBKDF2-SHA256 100,000회 → AES-256-GCM)을 씁니다.

  # 저장소에 올라간 암호문 풀기
  python3 tools/vault_tool.py decrypt data/vault/index.json
  python3 tools/vault_tool.py decrypt data/vault/2026…_doc_ab12.enc.json
  python3 tools/vault_tool.py decrypt data/vault/index.json --pass '비밀번호'

  # (검증용) 로컬 파일을 암호화해 보기
  python3 tools/vault_tool.py encrypt memo.txt --name memo.txt

비밀번호는 인자 또는 환경변수 AI_OFFICE_PASS 로 넘깁니다. 없으면 프롬프트로 묻습니다.
"""
import argparse
import base64
import getpass
import hashlib
import json
import os
import sys
from datetime import datetime, timezone

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 100000
ALG = 'PBKDF2-AES-256-GCM'


def derive(passcode: str, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac('sha256', passcode.encode('utf-8'), salt, iterations, 32)


def decrypt_obj(obj: dict, passcode: str) -> dict:
    if not isinstance(obj, dict) or 'salt' not in obj or 'iv' not in obj or 'ct' not in obj:
        raise ValueError('암호문 형식이 아닙니다.')
    salt = base64.b64decode(obj['salt'])
    iv = base64.b64decode(obj['iv'])
    ct = base64.b64decode(obj['ct'])
    key = derive(passcode, salt, int(obj.get('iter') or ITER))
    raw = AESGCM(key).decrypt(iv, ct, None)
    return json.loads(raw.decode('utf-8'))


def encrypt_payload(payload: dict, passcode: str, iterations: int = ITER) -> dict:
    salt = os.urandom(16)
    iv = os.urandom(12)
    key = derive(passcode, salt, iterations)
    ct = AESGCM(key).encrypt(iv, json.dumps(payload, ensure_ascii=False).encode('utf-8'), None)
    return {
        'v': 1,
        'alg': ALG,
        'iter': iterations,
        'salt': base64.b64encode(salt).decode('ascii'),
        'iv': base64.b64encode(iv).decode('ascii'),
        'ct': base64.b64encode(ct).decode('ascii'),
    }


def load_pass(args) -> str:
    p = args.passcode or os.environ.get('AI_OFFICE_PASS') or ''
    if not p:
        p = getpass.getpass('오피스 비밀번호: ')
    if not p:
        raise SystemExit('비밀번호가 필요합니다.')
    return p


def cmd_decrypt(args) -> int:
    passcode = load_pass(args)
    with open(args.path, encoding='utf-8') as f:
        obj = json.load(f)
    if 'docs' in obj and 'v' in obj and 'ct' not in obj:
        # index.json — 각 항목의 meta(이름·크기)를 풀어 표로 보여 준다.
        print('자료 %d건 (index.json)' % len(obj.get('docs') or []))
        for i, d in enumerate(obj.get('docs') or [], 1):
            name = '(meta 없음)'
            if d.get('meta'):
                try:
                    m = decrypt_obj(d['meta'], passcode)
                    name = '%s · %s · %s' % (m.get('name'), m.get('type') or '', m.get('size') or '')
                except Exception as e:  # noqa: BLE001
                    name = '(복호화 실패: %s)' % e
            print('  %2d. %s' % (i, name))
            print('      file: %s' % d.get('file'))
        return 0
    payload = decrypt_obj(obj, passcode)
    if args.text:
        print(payload.get('textContent') or '')
    else:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


def cmd_encrypt(args) -> int:
    passcode = load_pass(args)
    with open(args.path, 'rb') as f:
        data = f.read()
    text = data.decode('utf-8')
    payload = {
        'name': args.name or os.path.basename(args.path),
        'type': os.path.splitext(args.path)[1].lstrip('.').lower(),
        'size': len(data),
        'uploadedAt': int(datetime.now(timezone.utc).timestamp() * 1000),
        'textContent': text,
    }
    out = json.dumps(encrypt_payload(payload, passcode), ensure_ascii=False, indent=2)
    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            f.write(out)
        print('저장: ' + args.out)
    else:
        print(out)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description='AI 오피스 자료실 암호문 도구')
    sub = ap.add_subparsers(dest='cmd', required=True)
    d = sub.add_parser('decrypt', help='암호화 파일(index.json 포함) 풀기')
    d.add_argument('path')
    d.add_argument('--pass', dest='passcode')
    d.add_argument('--text', action='store_true', help='textContent만 출력')
    d.set_defaults(func=cmd_decrypt)
    e = sub.add_parser('encrypt', help='로컬 파일을 암호화')
    e.add_argument('path')
    e.add_argument('--name')
    e.add_argument('--pass', dest='passcode')
    e.add_argument('--out')
    e.set_defaults(func=cmd_encrypt)
    args = ap.parse_args()
    return args.func(args)


if __name__ == '__main__':
    raise SystemExit(main())
