from pathlib import Path
root = Path(__file__).parent
read = lambda n: (root / 'src' / n).read_text(encoding='utf-8')
html = read('template.html').replace('/*STYLE*/', read('style.css')).replace('/*CORE*/', read('core.js')).replace('/*APP*/', ''.join(p.read_text(encoding='utf-8') for p in sorted((root / 'src' / 'app').glob('*.js'))))
(root / 'langforge.html').write_text(html, encoding='utf-8', newline='\n')
print('Built langforge.html')
