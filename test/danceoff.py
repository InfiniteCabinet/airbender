# Dance-off sheet: each AI's 2D and 3D character side by side (rows = makers).
# Shoots each maker's studio sheets, then crops the same tiles from each. python danceoff.py [out.jpg]
import cv2, numpy as np, os, subprocess, sys
ROOT = os.path.dirname(os.path.abspath(__file__)); WEB = os.path.join(ROOT, '..', 'web')
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'render', 'danceoff.jpg')
d = os.path.join(ROOT, 'render', 'dance'); os.makedirs(d, exist_ok=True)
T = 360
tiles2d = [(1, 'straight'), (2, 'turn left'), (8, 'look down'), (10, 'talk'), (11, 'tongue')]   # studio2d: 4 columns
tiles3d = [(1, 'front'), (2, '3/4 left'), (3, 'profile'), (8, 'talk'), (9, 'tongue')]            # studio: 3 columns
rows = []
for m in ['ours', 'fable', 'codex', 'grok']:
    has2 = m == 'ours' or os.path.exists(os.path.join(WEB, 'models2d', m + '.js'))
    has3 = m == 'ours' or os.path.exists(os.path.join(WEB, 'models', m + '.js'))
    if not (has2 or has3): continue
    row = []
    for has, kind, shot, args, cols, tiles in [(has2, '2d', 'studio2d-shot.js', [m], 4, tiles2d), (has3, '3d', 'studio-shot.js', ['{}', m], 3, tiles3d)]:
        f = os.path.join(d, f'{kind}-{m}.png')
        if has:
            r = subprocess.run(['node', os.path.join(ROOT, shot), f] + args, capture_output=True, text=True, timeout=180, creationflags=0x08000000)
            if r.stdout.strip(): print(m, kind, r.stdout.strip()[:300])
        im = cv2.imread(f) if has and os.path.exists(f) else None
        for i, name in tiles:
            t = np.full((T, T, 3), 40, np.uint8)
            if im is not None:
                y, x = (i // cols) * T, (i % cols) * T
                if y + T <= im.shape[0]: t = im[y:y + T, x:x + T].copy()
            cv2.rectangle(t, (0, 0), (T, 26), (0, 0, 0), -1)
            cv2.putText(t, f'{"Claude" if m == "ours" else m.capitalize()} {kind.upper()} - {name}', (6, 19), 0, 0.55, (255, 255, 255), 1, cv2.LINE_AA)
            row.append(cv2.resize(t, (240, 240)))
    rows.append(np.hstack(row))
cv2.imwrite(out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 88]); print('wrote', out)
