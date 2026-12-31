#!/usr/bin/env python3
"""دمج نسخ الويب من برامج عالم أيمن في الموقع.

كل تطبيق ليه مجلد في webapps/ جوه المشروع، وفيه:
  app.json       بيانات: slug، ومسار الصفحة اللي بيتضاف فيها القسم، ومسار النسخة الويب
  section-ar.html / section-en.html   القسم اللي بيتضاف في صفحة البرنامج (فيه {apk} و{web})
  ملفات التطبيق نفسها (index.html وassets وvendor…)

السكربت بيعمل لكل تطبيق:
  1. ينسخ مجلد التطبيق إلى site/<dest>/ (مثل site/programs/qaree/app/)
  2. يضيف القسم في صفحة البرنامج العربية والإنجليزية (مرة واحدة بس، لو موجود بيتخطى)

مهم: ملفات التطبيق مخزّنة في webapps/ بره site/، عشان gen.py (اللي بيمسح site/ ويعيد بناءه)
ميمسحهاش.

بيتشغّل بعد gen.py و redirect_old_story.py وقبل deploy.py:

    python3 qaree_web_patch.py
    python3 qaree_web_patch.py --root /downloads/aw --site /downloads/aw/site
"""

import argparse
import json
import re
import shutil
from pathlib import Path

SKIP = {'app.json', 'section-ar.html', 'section-en.html', '__pycache__', '.git'}
FALLBACK_APK = 'https://github.com/aymanfathy100af-pixel/ayman-apps/releases/latest'


def find_apk_href(html: str) -> str:
    """بياخد لينك التحميل الموجود في الصفحة نفسها، عشان يفضل هو هو."""
    for pattern in (
        r'href="([^"]+\.apk[^"]*)"',
        r'href="(https://github\.com/[^"]*releases[^"]*)"',
        r'href="(https://drive\.google\.com/[^"]*)"',
    ):
        match = re.search(pattern, html)
        if match:
            return match.group(1)
    return FALLBACK_APK


def esc(text: str) -> str:
    return (text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))


def caveats_block(meta: dict, lang: str) -> str:
    """النقط اللي لازم تظهر على الصفحة، بتيجي من app.json نفسه."""
    items = ((meta.get('caveats') or {}).get(lang) or [])
    items = [i for i in items if str(i).strip()]
    if not items:
        return ''
    slug = meta.get('slug') or ''
    title = 'اللي في النسخة الويب' if lang == 'ar' else 'In the web version'
    lis = ''.join(f'\n<li>{esc(str(i))}</li>' for i in items)
    return (f'<!-- webapp-caveats:{slug} -->\n<div class="caveats">\n'
            f'<h3>{title}</h3>\n<ul>{lis}\n</ul>\n</div>\n'
            f'<!-- /webapp-caveats:{slug} -->')


def render_section(section: str, meta: dict, lang: str, html: str) -> str:
    block = section.replace('{apk}', find_apk_href(html)).replace('{web}', meta['web_url'])
    cav = caveats_block(meta, lang)
    if '<!-- caveats -->' in block:
        block = block.replace('<!-- caveats -->', cav)
    elif cav:
        end = block.rfind('</section>')
        block = block[:end] + cav + '\n' + block[end:]
    return block


def inject(html: str, section: str, slug: str) -> str:
    # لو القسم موجود، بنعيد كتابته من الملف المصدر عشان أي تعديل في app.json
    # (زي نقط النسخة الويب) يوصل للصفحة، مش نسيبه زي ما هو.
    marker = f'<!-- webapp:{slug} -->'
    if marker in html:
        start = html.index(marker)
        end = html.index('</section>', start) + len('</section>')
        return html[:start] + section + html[end:]
    heading = re.search(r'<h2 id="([^"]+)"', section)
    if heading and f'id="{heading.group(1)}"' in html:
        # قسم قديم اتحط قبل كده من غير علامة: بنستبدله بالنسخة الجديدة
        hid = f'id="{heading.group(1)}"'
        pos = html.index(hid)
        start = html.rfind('<section', 0, pos)
        end = html.index('</section>', pos) + len('</section>')
        if start == -1:
            return html
        return html[:start] + section + html[end:]
    block = section
    anchor = re.search(r'<p class="lead">.*?</p>\s*', html, re.S)
    if anchor:
        return html[: anchor.end()] + block + html[anchor.end():]
    download = re.search(r'<section>\s*<h2>([^<]*(تحميل|Download)[^<]*)</h2>', html)
    if download:
        return html[: download.start()] + block + html[download.start():]
    main_end = html.find('</main>')
    if main_end == -1:
        raise SystemExit('مش لاقي مكان أحط فيه القسم')
    return html[:main_end] + block + html[main_end:]


def copy_app(app_dir: Path, dest: Path) -> None:
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)

    def ignore(directory, names):
        return [n for n in names if n in SKIP]

    for item in app_dir.iterdir():
        if item.name in SKIP:
            continue
        target = dest / item.name
        if item.is_dir():
            shutil.copytree(item, target, ignore=ignore)
        else:
            shutil.copy2(item, target)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', default=str(Path(__file__).resolve().parent), help='مجلد المشروع')
    parser.add_argument('--site', default='', help='مجلد site لو مش جوه مجلد المشروع')
    parser.add_argument('--app', default='', help='مسار تطبيق واحد بس (اختياري)')
    args = parser.parse_args()

    root = Path(args.root)
    site = Path(args.site) if args.site else root / 'site'
    if not site.is_dir():
        raise SystemExit(f'مفيش مجلد site في {site}')

    webapps = root / 'webapps'
    if not webapps.is_dir():
        raise SystemExit(f'مفيش مجلد webapps في {root}')

    dirs = [Path(args.app)] if args.app else sorted(p for p in webapps.iterdir() if p.is_dir())
    done = 0
    for app_dir in dirs:
        meta_path = app_dir / 'app.json'
        if not meta_path.is_file():
            continue
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        slug = meta.get('slug') or app_dir.name
        dest = site / meta['dest']
        copy_app(app_dir, dest)
        shared = webapps / '_shared'
        if shared.is_dir():
            for item in shared.iterdir():
                target = dest / item.name
                if item.is_dir():
                    shutil.copytree(item, target, dirs_exist_ok=True)
                else:
                    shutil.copy2(item, target)
        print(f'[{slug}] نسخت التطبيق إلى {dest}')

        for key, section_name in (('page_ar', 'section-ar.html'), ('page_en', 'section-en.html')):
            page = site / meta[key]
            section_file = app_dir / section_name
            if not page.is_file() or not section_file.is_file():
                print(f'[{slug}] تحذير: {page} أو {section_file} مش موجود، اتخطى')
                continue
            html = page.read_text(encoding='utf-8')
            lang = 'ar' if key == 'page_ar' else 'en'
            raw = section_file.read_text(encoding='utf-8')
            section = render_section(raw, meta, lang, html)
            updated = inject(html, section, slug)
            if updated == html:
                print(f'[{slug}] {page}: القسم موجود بالفعل')
                continue
            page.write_text(updated, encoding='utf-8')
            print(f'[{slug}] {page}: اتضاف قسم النسخة الويب')
        done += 1

    # دالة السيرفرلس: بتتحط في جذر الموقع عشان فيرسل يلاقيها على /api/ai
    api_src = webapps / '_shared' / 'api' / 'ai.js'
    if api_src.is_file():
        api_dir = site / 'api'
        api_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(api_src, api_dir / 'ai.js')
        print(f'[api] نسخت الدالة إلى {api_dir / "ai.js"}')
        env_note = site / 'api' / 'اقرأني — الدالة.txt'
        env_note.write_text(
            'دالة /api/ai محتاجة متغير بيئة واحد في فيرسل:\n'
            'GEMINI_API_KEY = المفتاح من Google AI Studio (حساب أيمن)\n\n'
            'لو المتغير مش موجود، الدالة بترجّع 503 والتطبيقات بترجع لوضعها اللي على الجهاز.\n',
            encoding='utf-8')
    else:
        print('[api] تحذير: مش لاقي webapps/_shared/api/ai.js')

    print(f'خلص: {done} تطبيق')


if __name__ == '__main__':
    main()
