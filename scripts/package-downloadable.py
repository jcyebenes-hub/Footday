#!/usr/bin/env python3
"""Empaqueta el descargable Kairo Picks: HTML único + PWA + ZIP.

Uso: npm run build && python3 scripts/package-downloadable.py [versión]
La versión por defecto sale de package.json. El HTML único incrusta JS,
CSS e icono para abrirse tal cual en el móvil; la PWA es dist/ tal cual.
Falla si el HTML contiene el banner de modo demostración o referencias
a assets sueltos. Ninguna clave debe ir en el cliente (ver engineService).
"""
import base64
import json
import pathlib
import re
import shutil
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
OUT = ROOT.parent / "descargable"
version = sys.argv[1] if len(sys.argv) > 1 else json.loads((ROOT / "package.json").read_text())["version"]

html = (DIST / "index.html").read_text()
js = next((DIST / "assets").glob("index-*.js")).read_text()
css = next((DIST / "assets").glob("index-*.css")).read_text()
icon_path = DIST / "icons/icon-192.png"
if icon_path.exists():
    icon = base64.b64encode(icon_path.read_bytes()).decode()
else:
    import re as _re
    icon = _re.search(r'base64,([A-Za-z0-9+/=]+)', (ROOT / "services/logoData.ts").read_text()).group(1)
html = re.sub(r'<link rel="manifest"[^>]*>', "", html)
html = re.sub(r'<link rel="icon"[^>]*>', f'<link rel="icon" type="image/png" href="data:image/png;base64,{icon}" />', html)
html = re.sub(r'<link rel="apple-touch-icon"[^>]*>', f'<link rel="apple-touch-icon" href="data:image/png;base64,{icon}" />', html)
html = re.sub(r'<link rel="stylesheet"[^>]*>', lambda m: "<style>" + css.replace("</style", "<\\/style") + "</style>", html)
html = re.sub(
    r'<script type="module"[^>]*src="[^"]*"[^>]*></script>',
    lambda m: '<script type="module">' + js.replace("</script", "<\\/script") + "</script>",
    html,
)
assert "assets/index-" not in html, "quedan referencias a assets sueltos"
assert "demostración" not in html.lower(), "el banner de modo demostración sigue en el HTML"

OUT.mkdir(exist_ok=True)
single = OUT / f"kairo-picks-{version}.html"
single.write_text(html)
pwa = OUT / f"kairo-picks-{version}-pwa"
if pwa.exists():
    shutil.rmtree(pwa)
shutil.copytree(DIST, pwa)

zip_path = OUT / f"kairo-picks-{version}.zip"
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
    z.write(single, single.name)
    leeme = OUT / f"LEEME-INSTALACION-{version}.md"
    if leeme.exists():
        z.write(leeme, leeme.name)
    for path in sorted(pwa.rglob("*")):
        if path.is_file():
            z.write(path, path.relative_to(OUT))
print(f"{single.name}: {single.stat().st_size} bytes")
print(f"{zip_path.name}: {zip_path.stat().st_size} bytes")
