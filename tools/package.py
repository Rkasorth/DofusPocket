"""Package the built x64 app with the layout expected by the updater."""
import json
import re
import zipfile
from pathlib import Path


def package():
    repo = Path(__file__).resolve().parents[1]
    source = repo / 'bin' / 'Release' / 'net48'
    version = json.loads((repo / 'package.json').read_text(encoding='utf8'))['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Version invalide')
    label = version.removesuffix('.0')
    if f'<Version>{version}</Version>' not in (repo / 'DofusPocket.csproj').read_text(encoding='utf8'):
        raise ValueError('Versions .NET et npm différentes')
    required = ['app/spells.idx','app/phone/index.html','app/phone/phone.css','app/phone/phone.js','app/mobile.js','app/vendor/qrcode.js','DofusPocket.exe', 'app/index.html', 'app/panel.html', 'app/archis.json',
                'app/economy.js','app/market-watch.js','app/market-vision.js','app/patrimoine.js','app/recipes.json',
                'app/harebourg.js', 'app/hunts.js', 'app/stock-worker.js','app/hover-reader.js','app/hover-session.js', 'app/collection-scan.js', 'app/bag.js', 'app/inventory.js',
                'app/features.bin', 'app/supplies.bin', 'app/equipment.json', 'app/supplies.json',
                'app/vendor/fra.traineddata', 'app/vendor/version.js', 'LIRE-MOI.txt', 'TIERS.txt',
                'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll',
                'runtimes/win-x64/native/WebView2Loader.dll']
    for part in required:
        if not (source / part).is_file():
            raise ValueError(f'Fichier manquant dans la compilation : {part}')
    if f'"{label}"' not in (source / 'app/vendor/version.js').read_text(encoding='utf8'):
        raise ValueError('Relancer npm run build')
    files = sorted(p for p in source.rglob('*') if p.is_file())
    for file in files:
        parts = file.relative_to(source).parts
        if 'accounts.json' in parts or 'WebView' in parts or file.suffix.lower() in ('.pdb', '.bak', '.tmp'):
            raise ValueError(f'Fichier inattendu {file}')
    target = repo / 'dist' / f'DofusPocket-{label}-Windows-x64.zip'
    target.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for file in files:
            archive.write(file, 'DofusPocket/' + file.relative_to(source).as_posix())
    with zipfile.ZipFile(target) as archive:
        if archive.testzip() is not None:
            raise ValueError('Archive illisible')
    print(target)


if __name__ == '__main__':
    package()
