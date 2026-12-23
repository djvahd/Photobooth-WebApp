# Membuat foto cetak contoh dan gambar "kamera" tiruan dengan sudut yang diketahui.
# python percobaan/ar-cetak/adegan.py <folder hasil>   (butuh opencv-python, numpy, matplotlib)
import json, sys
from pathlib import Path
import cv2, numpy as np, matplotlib

out = Path(sys.argv[1])
hopper = cv2.imread(str(Path(matplotlib.get_data_path()) / 'sample_data' / 'grace_hopper.jpg'))
rng = np.random.default_rng(1)

def isi(img, w, h, geser=0):  # seperti object-fit: cover
    s = max(w / img.shape[1], h / img.shape[0]) * 1.05
    r = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    y = min(int((r.shape[0] - h) * geser), r.shape[0] - h)
    x = (r.shape[1] - w) // 2
    return r[y:y + h, x:x + w]

# strip bawaan kiosk: tiga foto orang yang sama, seperti sesi asli
frame = cv2.imread('kiosk/assets/frame.png', cv2.IMREAD_UNCHANGED)
strip = np.full((3201, 1081, 3), 255, np.uint8)
for i, (x, y, w, h) in enumerate([(74, 573, 932, 621), (74, 1289, 932, 622), (74, 2007, 932, 622)]):
    strip[y:y + h, x:x + w] = isi(hopper if i != 1 else hopper[:, ::-1], w, h, 0.1 * i)
a = frame[:, :, 3:] / 255
strip = (frame[:, :, :3] * a + strip * (1 - a)).astype(np.uint8)
# satu foto besar 4x6 bertepi putih
satu = np.full((1800, 1200, 3), 255, np.uint8)
satu[60:1500, 60:1140] = isi(hopper, 1080, 1440, 0.1)
cv2.putText(satu, 'Wisuda 2026', (330, 1680), cv2.FONT_HERSHEY_DUPLEX, 3, (40, 40, 40), 4)

W, H = 1280, 720
latar = cv2.GaussianBlur(rng.integers(60, 200, (45, 80, 3), np.uint8), (0, 0), 1)
latar = cv2.resize(latar, (W, H), interpolation=cv2.INTER_CUBIC)

def adegan(foto, tinggi, miring=0, putar=0, terang=1, noise=4, kilap=0, buram=0.8):
    h, w = foto.shape[:2]
    k = np.array([[-w / h / 2, -.5, 0], [w / h / 2, -.5, 0], [w / h / 2, .5, 0], [-w / h / 2, .5, 0]])
    m, p = np.radians(miring), np.radians(putar)
    R = np.array([[np.cos(p), -np.sin(p), 0], [np.sin(p), np.cos(p), 0], [0, 0, 1]]) @ np.array([[np.cos(m), 0, np.sin(m)], [0, 1, 0], [-np.sin(m), 0, np.cos(m)]])
    k = k @ R.T
    f = 1100  # HP: sudut pandang vertikal sekitar 36 derajat
    z = f / (tinggi * H) + k[:, 2]
    sudut = np.stack([k[:, 0] * f / z + W / 2, k[:, 1] * f / z + H / 2], 1).astype(np.float32)
    kecil = cv2.resize(foto, None, fx=min(1, 900 / h), fy=min(1, 900 / h), interpolation=cv2.INTER_AREA)
    kh, kw = kecil.shape[:2]
    P = cv2.getPerspectiveTransform(np.float32([[0, 0], [kw, 0], [kw, kh], [0, kh]]), sudut)
    img = cv2.warpPerspective(kecil, P, (W, H), latar.copy(), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_TRANSPARENT).astype(np.float32)
    img = 20 + img * 0.85  # tinta: hitam lebih abu-abu, putih lebih redup
    if kilap:
        yy, xx = np.mgrid[0:H, 0:W]
        c = sudut.mean(0) + [sudut[:, 0].std() * .3, -sudut[:, 1].std() * .4]
        r = np.sqrt(cv2.contourArea(sudut) * kilap / np.pi)
        g = np.clip(1.6 - np.hypot(xx - c[0], yy - c[1]) / r, 0, 1)[..., None]
        img = img * (1 - g) + 255 * g
    img = cv2.GaussianBlur(img, (0, 0), buram) * terang
    return np.clip(img, 0, 255).astype(np.uint8), sudut.tolist(), noise

kondisi = {
    'biasa': dict(tinggi=.8), 'miring 40': dict(tinggi=.8, miring=40), 'putar 25': dict(tinggi=.7, putar=25),
    'jauh': dict(tinggi=.45), 'redup': dict(tinggi=.8, terang=.3, noise=10, buram=1.2), 'sangat redup': dict(tinggi=.8, terang=.12, noise=14, buram=1.5),
    'kilap 15%': dict(tinggi=.8, kilap=.15), 'kilap 35%': dict(tinggi=.8, kilap=.35)
}
meta = {}
for nama, foto in [('strip', strip), ('satu', satu)]:
    cv2.imwrite(str(out / f'{nama}.jpg'), foto, [cv2.IMWRITE_JPEG_QUALITY, 92])
    meta[nama] = []
    for i, (label, k) in enumerate(kondisi.items()):
        img, sudut, noise = adegan(foto, **k)
        cv2.imwrite(str(out / f'{nama}-{i}.png'), img)
        meta[nama].append(dict(label=label, sudut=sudut, noise=noise, file=f'{nama}-{i}.png'))
(out / 'meta.json').write_text(json.dumps(meta))
