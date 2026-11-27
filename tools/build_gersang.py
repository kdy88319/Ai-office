#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""거상_통합정보.xlsx -> data/gersang_*.json (웹앱용 압축 JSON)

사용법:  python3 tools/build_gersang.py /path/to/거상_통합정보.xlsx
결과:    data/gersang_meta.json, gersang_monsters.json, gersang_items.json,
         gersang_skills.json, gersang_maps.json, gersang_tables.json
"""
import json
import os
import re
import sys
from collections import OrderedDict, defaultdict

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'data')


# ---------------------------------------------------------------- helpers
def clean(v):
    if v is None:
        return None
    if isinstance(v, str):
        s = v.replace('\u00a0', ' ').strip()
        s = re.sub(r'\s+', ' ', s)
        return s or None
    if isinstance(v, float):
        if v != v or v in (float('inf'), float('-inf')):
            return None
        if v == int(v):
            return int(v)
        return round(v, 8)
    return v


def num(v):
    v = clean(v)
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return v
    s = str(v).replace(',', '')
    try:
        return int(s)
    except ValueError:
        try:
            return round(float(s), 8)
        except ValueError:
            return None


def row_clean(row):
    return [clean(c) for c in row]


def trim_tail(row):
    r = list(row)
    while r and r[-1] is None:
        r.pop()
    return r


def pct(fraction):
    """확률(0~1)을 % 숫자로. 소수점은 유효숫자 위주로 정리."""
    if fraction is None:
        return None
    p = fraction * 100.0
    if p >= 10:
        return round(p, 2)
    if p >= 1:
        return round(p, 3)
    if p >= 0.01:
        return round(p, 4)
    return round(p, 6)


def pct_text(fraction):
    if fraction is None:
        return '확인 필요'
    p = pct(fraction)
    if p >= 1:
        s = ('%.2f' % p).rstrip('0').rstrip('.')
    elif p >= 0.01:
        s = ('%.4f' % p).rstrip('0').rstrip('.')
    else:
        s = ('%.6f' % p).rstrip('0').rstrip('.')
    return s + '%'


def sheet_rows(wb, name):
    ws = wb[name]
    rows = list(ws.iter_rows(values_only=True))
    return rows


def header_map(header):
    out = {}
    for i, h in enumerate(header):
        if h is None:
            continue
        out.setdefault(str(h).strip(), i)
    return out


# ---------------------------------------------------------------- main
def main(src):
    wb = openpyxl.load_workbook(src, read_only=True, data_only=True)
    os.makedirs(OUT, exist_ok=True)

    read_me = sheet_rows(wb, '읽는 법')
    notes = []
    for r in read_me[2:]:
        v = [c for c in row_clean(r) if c is not None]
        if len(v) >= 2:
            notes.append('%s: %s' % (v[0], v[1]))

    # ------------------------------------------------------------ monsters
    monsters = OrderedDict()   # key -> dict
    by_name = defaultdict(list)
    by_code = defaultdict(list)

    def add_monster(rec, prefer_key=None):
        key = prefer_key or ((rec.get('c') or '') + '|' + (rec.get('n') or ''))
        if key in monsters:
            cur = monsters[key]
            for k, v in rec.items():
                if v not in (None, '', [], 0) and cur.get(k) in (None, '', [], 0):
                    cur[k] = v
            return cur
        monsters[key] = rec
        if rec.get('n'):
            by_name[rec['n']].append(key)
        if rec.get('c'):
            by_code[rec['c']].append(key)
        return monsters[key]

    def find_monster(name, code):
        if code and len(by_code.get(code, [])) == 1:
            return monsters[by_code[code][0]]
        if name and len(by_name.get(name, [])) == 1:
            rec = monsters[by_name[name][0]]
            if code and rec.get('c') and rec['c'] != code:
                return None
            return rec
        for k in (by_code.get(code, []) if code else []):
            if monsters[k].get('n') == name:
                return monsters[k]
        for k in (by_name.get(name, []) if name else []):
            if monsters[k].get('c') == code:
                return monsters[k]
        return None

    # 1) 몬스터 목록 (드랍 있는 몬스터) — 기준 레코드
    rows = sheet_rows(wb, '몬스터 목록')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        rec = OrderedDict()
        rec['n'] = g('몬스터 이름')
        rec['c'] = g('코드')
        rec['k'] = g('구분')
        rec['st'] = g('현재 출현 판정')
        rec['co'] = g('국가')
        rec['r'] = g('공식 출몰지역')
        rec['sp'] = g('도감 출현장소')
        rec['e'] = num(g('필요 레벨'))
        rec['b'] = '예' if g('보스') == '예' else None
        rec['hp'] = num(g('체력'))
        rec['mp'] = num(g('마력'))
        rec['xp'] = num(g('경험치'))
        rec['at1'] = num(g('최소 공격력'))
        rec['at2'] = num(g('최대 공격력'))
        rec['df'] = num(g('방어력'))
        rec['rh'] = num(g('타격저항'))
        rec['rm'] = num(g('마법저항'))
        rec['el'] = g('속성')
        rec['ed'] = num(g('속성 데미지'))
        rec['dl'] = num(g('드랍 수'))
        ref = g('다른 참조')
        if ref and len(ref) > 50:
            ref = ref[:50] + '…'
        rec['ref'] = ref
        rec['s'] = 'l'
        add_monster(rec)

    # 2) 몬스터 도감
    rows = sheet_rows(wb, '몬스터 도감')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        name = g('이름')
        code = g('코드')
        if not name:
            continue
        rec = find_monster(name, code)
        if rec is None:
            rec = add_monster({'n': name, 'c': code})
        rec['s'] = (rec.get('s') or '') + 'd'
        rec['co'] = rec.get('co') or g('국가')
        rec['r'] = rec.get('r') or g('지역')
        rec['sp'] = rec.get('sp') or g('출현장소')
        for a, b in (('hp', '체력'), ('mp', '마법력'), ('rh', '타격저항'), ('rm', '마법저항'),
                     ('at1', '최소 공격력'), ('at2', '최대 공격력'), ('xp', '경험치'), ('e', '필요 레벨')):
            if rec.get(a) in (None, 0) and num(g(b)) is not None:
                rec[a] = num(g(b))
        if g('보스') == '예':
            rec['b'] = '예'
        if not rec.get('k'):
            rec['k'] = '몬스터'
        drops = g('드랍 아이템(확률 없음)')
        if drops:
            rec['dg'] = [x.strip() for x in str(drops).split(',') if x.strip()][:8]
        if g('속성값') is not None and rec.get('ed') in (None, 0):
            rec['ed'] = num(g('속성값'))

    # 3) 캐릭터 능력치 (주인공·용병·몬스터·보스)
    rows = sheet_rows(wb, '캐릭터 능력치')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        name = g('이름')
        code = g('코드')
        rec = find_monster(name, code)
        if rec is None:
            rec = add_monster({'n': name, 'c': code})
        rec['s'] = (rec.get('s') or '') + 'c'
        rec['k'] = rec.get('k') or g('구분')
        for a, b in (('hp', '체력'), ('mp', '마력'), ('xp', '경험치'), ('at1', '최소 공격력'),
                     ('at2', '최대 공격력'), ('df', '방어력'), ('rh', '타격저항'), ('rm', '마법저항')):
            if rec.get(a) in (None, 0) and num(g(b)) is not None:
                rec[a] = num(g(b))
        for a, b in (('str', '힘'), ('dex', '민첩'), ('vit', '생명력'), ('int', '지력'), ('mv', '이동속도')):
            if rec.get(a) is None and num(g(b)) is not None:
                rec[a] = num(g(b))
        if not rec.get('el') and g('속성'):
            rec['el'] = g('속성')

    # 4) 공식에만 있는 몬스터
    rows = sheet_rows(wb, '공식에만 있는 몬스터')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        name = g('공식 이름')
        rec = find_monster(name, None)
        if rec is None:
            rec = add_monster({'n': name, 'k': '몬스터'})
        rec['s'] = (rec.get('s') or '') + 'o'
        rec['r'] = rec.get('r') or g('출몰지역')
        rec['gr'] = g('등급')
        st = g('능력치')
        if st:
            rec['stt'] = st
        drops = g('드랍 아이템(공식, 확률 없음)')
        if drops and drops != '-':
            rec['dg'] = [x.strip() for x in str(drops).split(',') if x.strip()]

    # 5) 몬스터 드랍 (확률)
    drops_by_monster = defaultdict(list)
    rows = sheet_rows(wb, '몬스터 드랍')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        name = g('몬스터 이름')
        code = g('코드')
        item = g('아이템명')
        raw = num(g('원값(10만분율)'))
        frac = num(g('드랍률'))
        if not item:
            continue
        drops_by_monster[(code or '') + '|' + (name or '')].append(
            [item, num(g('아이템 코드')), raw, frac])

    for key, rec in monsters.items():
        dl = drops_by_monster.get(key)
        if not dl:
            # 코드만 같은 레코드에 붙이기
            cand = [k for k in drops_by_monster if rec.get('c') and k.startswith(rec['c'] + '|')]
            if len(cand) == 1:
                dl = drops_by_monster[cand[0]]
        if dl:
            seen = set()
            arr = []
            for item, icode, raw, frac in dl:
                if item in seen:
                    continue
                seen.add(item)
                arr.append([item, icode, raw])
            arr.sort(key=lambda x: -(x[2] or 0))
            rec['dr'] = arr
            rec['dl'] = rec.get('dl') or len(arr)
            rec.pop('dg', None)

    # 6) 몬스터 스킬 (이름 기준 중복 제거, 사용 스킬 목록만)
    rows = sheet_rows(wb, '몬스터 스킬')
    h = header_map(row_clean(rows[1]))
    tmp = defaultdict(list)
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        code = g('몬스터 코드')
        if not code:
            continue
        sname = g('스킬 이름')
        if not sname:
            continue
        tmp[code].append([
            sname, g('페이즈'), g('발동 방식'), g('확률 또는 HP%'), g('스킬 코드')
        ])

    for rec in monsters.values():
        code = rec.get('c')
        lst = tmp.get(code)
        if not lst:
            continue
        seen = set()
        out = []
        for sname, phase, how, prob, sid in lst:
            if sname in seen:
                continue
            seen.add(sname)
            out.append([sname, phase, how, prob])
        rec['sk'] = out
        rec['skn'] = len(out)

    # ------------------------------------------------------------ items
    items = OrderedDict()
    item_by_name = defaultdict(list)
    item_by_code = defaultdict(list)

    rows = sheet_rows(wb, '아이템 사전')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        name = g('아이템명')
        code = num(g('코드'))
        key = (str(code) if code is not None else '') + '|' + name
        if key in items:
            continue
        rec = OrderedDict()
        rec['n'] = name
        rec['c'] = code
        rec['k'] = g('도감 대분류')
        rec['s'] = g('도감 소분류')
        rec['dn'] = num(g('드랍하는 몬스터 수'))
        rec['mr'] = pct(num(g('최고 드랍률')))
        rec['on'] = num(g('기타 획득표 등장 수'))
        cr = g('제작 정보')
        if cr and len(cr) > 60:
            cr = cr[:60] + '…'
        rec['cr'] = cr
        ob = g('획득 경로(도감)')
        if ob and len(ob) > 60:
            ob = ob[:60] + '…'
        rec['ob'] = ob
        rec['pr'] = num(g('가격'))
        desc = g('설명')
        if desc and len(desc) > 60:
            desc = desc[:60] + '…'
        rec['d'] = desc
        items[key] = rec
        item_by_name[name].append(key)
        if code is not None:
            item_by_code[str(code)].append(key)

    def find_item(name, code):
        if code is not None and len(item_by_code.get(str(code), [])) >= 1:
            for k in item_by_code[str(code)]:
                if items[k]['n'] == name:
                    return items[k]
        if name and len(item_by_name.get(name, [])) == 1:
            return items[item_by_name[name][0]]
        return None

    # 아이템별 드랍처 (확률 기준은 출처별로 한 번만 저장)
    src_by_item = defaultdict(list)
    src_basis = {}
    rows = sheet_rows(wb, '아이템별 드랍처')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        name = g('아이템명')
        kind = g('출처')
        who = g('몬스터·구분')
        region = g('지역')
        frac = num(g('확률'))
        qty = num(g('수량'))
        raw = num(g('원값'))
        basis = g('확률 기준')
        if kind and basis:
            src_basis[kind] = basis
        item_row = [kind, who, region, pct(frac), qty]
        if frac is None and raw is not None:
            item_row.append(raw)
        src_by_item[name].append(item_row)

    for key, rec in items.items():
        src = src_by_item.get(rec['n'])
        if not src:
            continue
        src.sort(key=lambda x: (0 if x[0] == '몬스터 드랍' else 1, -(x[3] or 0)))
        rec['sr'] = src[:10]
        rec['sc'] = len(src)
        rec.pop('ob', None)

    # ------------------------------------------------------------ skills
    skills = []
    rows = sheet_rows(wb, '스킬 계수')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        users = g('사용 캐릭터')
        if users and len(users) > 90:
            users = users[:90] + '…'
        skills.append(OrderedDict([
            ('n', g('스킬 이름')),
            ('id', g('스킬 ID')),
            ('u', users),
            ('lv', num(g('기술 레벨'))),
            ('need', num(g('사용 가능 레벨'))),
            ('mp', num(g('마나 비용'))),
            ('rng', num(g('사거리'))),
            ('tgt', g('공격 대상')),
            ('stk', g('겹뎀')),
            ('at', num(g('공격력 계수'))),
            ('st', num(g('힘 계수'))),
            ('dx', num(g('민첩 계수'))),
            ('vt', num(g('생명 계수'))),
            ('it', num(g('지력 계수'))),
            ('lvk', num(g('레벨 계수'))),
            ('fix', num(g('고정값'))),
            ('calc', g('계산 방식')),
            ('f', g('공식(한글 풀이)')),
            ('f2', g('부가 공식(마나·범위·지속시간)')),
            ('mon', g('몬스터 기술')),
        ]))

    mskills = []
    rows = sheet_rows(wb, '몬스터 스킬 계수')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        mskills.append(OrderedDict([
            ('id', g('스킬 코드')),
            ('n', g('스킬 이름')),
            ('mp', num(g('마나 비용'))),
            ('rng', num(g('사거리'))),
            ('tgt', g('공격 대상')),
            ('at', num(g('공격력 계수'))),
            ('lvk', num(g('레벨 계수'))),
            ('calc', g('계산 방식')),
            ('f', g('공식(한글 풀이)')),
            ('add', g('추가 반환값(범위·횟수 등)')),
            ('kind', g('타격/마법')),
        ]))

    dmg = []
    rows = sheet_rows(wb, '데미지 공식')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        d = g('설명(개발 주석)')
        if d and len(d) > 70:
            d = d[:70] + '…'
        dmg.append(OrderedDict([
            ('fn', g('공식 함수명')),
            ('d', d),
            ('calc', g('계산 방식')),
            ('f', g('공식(한글 풀이)')),
        ]))

    extra = []
    rows = sheet_rows(wb, '부가 공식')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        extra.append(OrderedDict([
            ('fn', g('공식 함수명')),
            ('d', g('설명(개발 주석)')),
            ('f', g('공식(한글 풀이)')),
            ('raw', g('공식 원문')),
        ]))

    # ------------------------------------------------------------ maps
    maps = []
    rows = sheet_rows(wb, '맵 목록')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        maps.append([
            num(g('맵 번호')), g('맵 이름'), g('종류'), g('맵 파일'), g('날씨'),
            g('안개'), num(g('마을 코드')), g('전투'), num(g('도감 몬스터 수'))
        ])

    # ------------------------------------------------------------ tables
    other = OrderedDict()
    other_basis = {}
    rows = sheet_rows(wb, '기타 획득 확률')
    h = header_map(row_clean(rows[1]))
    for r in rows[2:]:
        r = row_clean(r)
        if not r or not r[0]:
            continue
        g = lambda key: r[h[key]] if key in h and h[key] < len(r) else None
        t = g('표 이름')
        if not t:
            continue
        basis = g('확률 기준')
        if basis:
            other_basis[t] = basis
        frac = num(g('확률'))
        row = [g('구분'), g('아이템명'), num(g('아이템 코드')), num(g('수량')), pct(frac)]
        raw = num(g('원값'))
        if frac is None and raw is not None:
            row.append(raw)
        other.setdefault(t, []).append(row)

    # 같은 표 안의 완전 중복 줄 제거
    for t in list(other.keys()):
        seen = set()
        out = []
        for row in other[t]:
            k = json.dumps(row, ensure_ascii=False)
            if k in seen:
                continue
            seen.add(k)
            out.append(row)
        other[t] = out

    enh = []
    rows = sheet_rows(wb, '강화·제작 확률')
    blocks = []
    cur = None
    for r in rows:
        v = [c for c in row_clean(r) if c is not None]
        if not v:
            continue
        first = str(v[0])
        if re.match(r'^\d\d\.\s', first):
            if cur:
                blocks.append(cur)
            cur = {'t': first, 'lines': []}
            continue
        if first.startswith('▲'):
            if cur:
                blocks.append(cur)
                cur = None
            continue
        if cur is not None:
            cur['lines'].append((v, r))
    if cur:
        blocks.append(cur)

    for b in blocks:
        lines = b['lines']
        if not lines:
            continue
        hi = None
        for i, (v, _) in enumerate(lines):
            if len(v) >= 3:
                hi = i
                break
        if hi is None:
            for i, (v, _) in enumerate(lines[:-1]):
                if len(v) == 2 and all(isinstance(x, str) for x in v):
                    nxt = lines[i + 1][0]
                    if len(nxt) >= 2 and any(isinstance(x, (int, float)) for x in nxt):
                        hi = i
                        break
        if hi is None:
            pre = [' '.join(str(x) for x in v) for v, _ in lines]
            enh.append(OrderedDict([('t', b['t']), ('notes', pre), ('h', []), ('rows', []), ('n', 0)]))
            continue
        pre = [' '.join(str(x) for x in v) for v, _ in lines[:hi]]
        header = lines[hi][0]
        data = []
        for v, _ in lines[hi + 1:]:
            if len(v) < 2:
                continue
            data.append(trim_tail(v))
        enh.append(OrderedDict([
            ('t', b['t']), ('notes', pre), ('h', header),
            ('rows', data), ('n', len(data))
        ]))

    # ------------------------------------------------------------ write
    counts = {
        'monsters': len(monsters),
        'items': len(items),
        'skills': len(skills),
        'monsterSkills': len(mskills),
        'damageFormulas': len(dmg),
        'extraFormulas': len(extra),
        'maps': len(maps),
        'otherTables': len(other),
        'otherRows': sum(len(v) for v in other.values()),
        'enhTables': len(enh),
        'enhRows': sum(t['n'] for t in enh),
        'monsterDrops': sum(len(m.get('dr', [])) for m in monsters.values()),
        'itemSources': sum(m.get('sc', 0) for m in items.values()),
    }

    meta = OrderedDict([
        ('v', '2026-11-23'),
        ('built', '2026-11-27'),
        ('src', '거상_통합정보.xlsx (거상 클라이언트 데이터 + 공식 홈페이지)'),
        ('counts', counts),
        ('notes', notes),
        ('files', {
            'monsters': 'data/gersang_monsters.json',
            'items': 'data/gersang_items.json',
            'skills': 'data/gersang_skills.json',
            'maps': 'data/gersang_maps.json',
            'tables': 'data/gersang_tables.json',
        })
    ])

    def dump(name, obj):
        p = os.path.join(OUT, name)
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(obj, f, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
        return os.path.getsize(p)

    # 몬스터 필드 순서 정리
    mcols = ['n', 'c', 'k', 'st', 'co', 'r', 'sp', 'e', 'b', 'hp', 'mp', 'xp',
             'at1', 'at2', 'df', 'rh', 'rm', 'el', 'ed', 'str', 'dex', 'vit', 'int', 'mv',
             'dl', 'dr', 'dg', 'gr', 'stt', 'ref', 's', 'sk', 'skn']
    mrows = []
    for rec in monsters.values():
        mrows.append([rec.get(k) for k in mcols])
    mrows.sort(key=lambda x: (x[0] or ''))

    icols = ['n', 'c', 'k', 's', 'dn', 'mr', 'on', 'cr', 'ob', 'pr', 'd', 'sr', 'sc']
    irows = []
    for rec in items.values():
        irows.append([rec.get(k) for k in icols])
    irows.sort(key=lambda x: (x[0] or ''))

    sizes = {}
    sizes['gersang_meta.json'] = dump('gersang_meta.json', meta)
    sizes['gersang_monsters.json'] = dump('gersang_monsters.json', OrderedDict([
        ('c', mcols), ('r', mrows)]))
    sizes['gersang_items.json'] = dump('gersang_items.json', OrderedDict([
        ('c', icols), ('bases', src_basis), ('r', irows)]))
    sizes['gersang_skills.json'] = dump('gersang_skills.json', OrderedDict([
        ('skills', skills), ('monsterSkills', mskills),
        ('damageFormulas', dmg), ('extraFormulas', extra)]))
    sizes['gersang_maps.json'] = dump('gersang_maps.json', OrderedDict([
        ('c', ['no', 'n', 'k', 'file', 'w', 'fog', 'vill', 'battle', 'mon']), ('r', maps)]))
    sizes['gersang_tables.json'] = dump('gersang_tables.json', OrderedDict([
        ('other', [OrderedDict([('t', k), ('basis', other_basis.get(k)), ('rows', v)])
                   for k, v in other.items()]),
        ('enh', enh)]))

    print(json.dumps(counts, ensure_ascii=False, indent=1))
    total = 0
    for k, v in sizes.items():
        total += v
        print('%-28s %8.2f KB' % (k, v / 1024.0))
    print('%-28s %8.2f KB' % ('TOTAL', total / 1024.0))



if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '/workspace/downloads/거상_통합정보.xlsx')
