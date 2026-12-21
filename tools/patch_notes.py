"""Copy docs/patch-notes.md into game/src/patchnotes.js, the in-game copy (main menu > Patch notes).

python3 tools/patch_notes.py           write game/src/patchnotes.js
python3 tools/patch_notes.py --check   print 'patch notes match' or say what differs (tools/ship.py runs this)

The markdown is the source. Versions are `## <version> · <date> · <title>` headings, newest first; a version's
paragraphs before its list are its summary; each change is `- **#NN** text` (or another tag such as **start**).
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'docs', 'patch-notes.md')
OUT = os.path.join(ROOT, 'game', 'src', 'patchnotes.js')


def parse(text):
    versions, cur = [], None
    for line in text.splitlines():
        m = re.match(r'^## (.+?) · (.+?) · (.+)$', line)
        if m:
            cur = {'v': m.group(1).strip(), 'date': m.group(2).strip(), 'title': m.group(3).strip(), 'about': '', 'items': []}
            versions.append(cur)
            continue
        if cur is None:
            continue
        m = re.match(r'^- \*\*(.+?)\*\* (.+)$', line)
        if m:
            cur['items'].append({'tag': m.group(1), 'text': m.group(2).strip()})
        elif line.strip() and not cur['items']:
            cur['about'] = (cur['about'] + ' ' + line.strip()).strip()
    if not versions or any(not v['items'] for v in versions):
        raise SystemExit('patch notes: every version needs at least one "- **#NN** ..." line')
    return versions


def render(versions):
    body = json.dumps(versions, ensure_ascii=False, indent=1)
    return ('/* Generated from docs/patch-notes.md by tools/patch_notes.py: edit that file, not this one. */\n'
            'const PATCH_NOTES = ' + body + ';\n'
            "if (typeof module !== 'undefined') module.exports = PATCH_NOTES;\n")


def main(args):
    want = render(parse(open(SRC, encoding='utf-8').read()))
    if '--check' in args:
        have = open(OUT, encoding='utf-8').read() if os.path.exists(OUT) else ''
        if have != want:
            print('patch notes differ: run python3 tools/patch_notes.py')
            return 1
        print('patch notes match')
        return 0
    open(OUT, 'w', encoding='utf-8').write(want)
    print('wrote', os.path.relpath(OUT, ROOT))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
