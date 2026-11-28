#!/usr/bin/env python3
"""동연 AI 오피스 — 💬 미로 채팅(텔레그램) 암호화 도구

봇 토큰·chat_id를 비밀번호(PBKDF2-SHA256 15만 회 → AES-256-GCM)로 암호화해
data/telegram-config.enc.json 에 넣고, 최근 대화 기록을 data/telegram-history.enc.json
에 같은 방식으로 보관합니다. 저장소가 공개여도 암호문만 올라갑니다.

  # 1) 채팅 연결 설정 만들기 (봇 정보가 든 JSON에서 bot_token / chat_id 만 읽음)
  AI_OFFICE_PASS='비밀번호' python3 tools/telegram_crypto.py make-config \\
      --source '../scheduled-actions/💬-텔레그램-비서실-확인/state/config.json'

  # 2) 대화 기록 파일 새로 만들기 (빈 배열 [])
  AI_OFFICE_PASS='비밀번호' python3 tools/telegram_crypto.py make-history

  # 3) 미로의 답장을 기록에 덧붙이기 (같은 대화가 이미 있으면 중복 저장하지 않음)
  AI_OFFICE_PASS='비밀번호' python3 tools/telegram_crypto.py append \\
      --dir in --text '답장 내용' --who 미로

  # 4) 암호문 확인
  AI_OFFICE_PASS='비밀번호' python3 tools/telegram_crypto.py read data/telegram-history.enc.json

비밀번호는 인자 대신 환경변수 AI_OFFICE_PASS 로 넘기면 셸 기록에 남지 않습니다.
"""
import argparse
import base64
import hashlib
import json
import os
import sys
import time

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 150000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_PATH = os.path.join(ROOT, 'data', 'telegram-config.enc.json')
HISTORY_PATH = os.path.join(ROOT, 'data', 'telegram-history.enc.json')


def encrypt(payload, passcode):
    salt = os.urandom(16)
    iv = os.urandom(12)
    key = hashlib.pbkdf2_hmac('sha256', passcode.encode('utf-8'), salt, ITER, 32)
    ct = AESGCM(key).encrypt(iv, json.dumps(payload, ensure_ascii=False).encode('utf-8'), None)
    return {
        'v': 1,
        'alg': 'PBKDF2-AES-256-GCM',
        'iter': ITER,
        'salt': base64.b64encode(salt).decode('ascii'),
        'iv': base64.b64encode(iv).decode('ascii'),
        'ct': base64.b64encode(ct).decode('ascii'),
    }


def decrypt(obj, passcode):
    salt = base64.b64decode(obj['salt'])
    iv = base64.b64decode(obj['iv'])
    ct = base64.b64decode(obj['ct'])
    key = hashlib.pbkdf2_hmac('sha256', passcode.encode('utf-8'), salt, int(obj.get('iter') or ITER), 32)
    return json.loads(AESGCM(key).decrypt(iv, ct, None).decode('utf-8'))


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write('\n')
    os.replace(tmp, path)


def read_enc(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def cmd_make_config(args, passcode):
    with open(args.source, encoding='utf-8') as f:
        src = json.load(f)
    token = str(src.get('bot_token') or '').strip()
    chat_id = src.get('chat_id', src.get('group_chat_id'))
    if not token or chat_id is None:
        print('원본 JSON에 bot_token / chat_id(group_chat_id)가 없습니다.', file=sys.stderr)
        return 2
    payload = {'bot_token': token, 'chat_id': int(chat_id)}
    write_json(args.out or CONFIG_PATH, encrypt(payload, passcode))
    print('설정을 암호화했습니다 → ' + (args.out or CONFIG_PATH))
    print('  chat_id: %s · 토큰 길이: %d자 (평문은 저장하지 않음)' % (payload['chat_id'], len(token)))
    return 0


def cmd_make_history(args, passcode):
    path = args.out or HISTORY_PATH
    write_json(path, encrypt([], passcode))
    print('빈 대화 기록을 만들었습니다 → ' + path)
    return 0


def cmd_append(args, passcode):
    path = args.file or HISTORY_PATH
    items = []
    if os.path.exists(path):
        items = decrypt(read_enc(path), passcode)
        if not isinstance(items, list):
            print('기록 파일 형식이 배열이 아닙니다.', file=sys.stderr)
            return 2
    at = args.at or int(time.time() * 1000)
    text = args.text
    entry = {
        'id': '%s-%s-%s' % (args.dir, at, text[:40]),
        'dir': 'in' if args.dir != 'out' else 'out',
        'text': text,
        'who': args.who or ('미로' if args.dir != 'out' else '나'),
        'at': int(at),
    }
    for it in items:
        if it.get('id') == entry['id']:
            print('이미 같은 기록이 있습니다.')
            return 0
    items.append(entry)
    items.sort(key=lambda x: int(x.get('at') or 0))
    items = items[-args.keep:]
    write_json(path, encrypt(items, passcode))
    print('기록 %d건을 저장했습니다 → %s' % (len(items), path))
    return 0


def cmd_read(args, passcode):
    path = args.file or HISTORY_PATH
    obj = read_enc(path)
    print(json.dumps(decrypt(obj, passcode), ensure_ascii=False, indent=2))
    return 0


def main():
    ap = argparse.ArgumentParser(description='AI 오피스 미로 채팅 암호화 도구')
    sub = ap.add_subparsers(dest='cmd', required=True)

    p = sub.add_parser('make-config', help='봇 토큰·chat_id를 암호화해 설정 파일 만들기')
    p.add_argument('--source', required=True, help='bot_token / chat_id 가 든 JSON 경로')
    p.add_argument('--out', help='출력 경로 (기본 data/telegram-config.enc.json)')
    p.set_defaults(func=cmd_make_config)

    p = sub.add_parser('make-history', help='빈 대화 기록 파일 만들기')
    p.add_argument('--out', help='출력 경로 (기본 data/telegram-history.enc.json)')
    p.set_defaults(func=cmd_make_history)

    p = sub.add_parser('append', help='대화 기록에 한 줄 덧붙이기')
    p.add_argument('--file', help='기록 파일 경로 (기본 data/telegram-history.enc.json)')
    p.add_argument('--dir', choices=['in', 'out'], default='in', help='in=미로 답장, out=내가 보낸 말')
    p.add_argument('--text', required=True, help='메시지 내용')
    p.add_argument('--who', help='보낸 사람 이름 (기본 미로 / 나)')
    p.add_argument('--at', type=int, help='시각 (밀리초, 기본 지금)')
    p.add_argument('--keep', type=int, default=200, help='최근 몇 건만 남길지 (기본 200)')
    p.set_defaults(func=cmd_append)

    p = sub.add_parser('read', help='암호문을 풀어서 보기')
    p.add_argument('file', nargs='?')
    p.set_defaults(func=cmd_read)

    args = ap.parse_args()
    passcode = os.environ.get('AI_OFFICE_PASS', '')
    if not passcode:
        print('비밀번호를 AI_OFFICE_PASS 환경변수로 주세요.', file=sys.stderr)
        return 2
    return args.func(args, passcode)


if __name__ == '__main__':
    raise SystemExit(main())
