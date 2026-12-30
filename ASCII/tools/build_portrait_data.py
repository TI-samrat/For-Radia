import os, json, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
try:
    import numpy as np
except ImportError:
    np = None

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_PATH = os.path.join(BASE_DIR, 'my_photo.jpg')
if not os.path.exists(IMG_PATH):
    IMG_PATH = os.path.join(BASE_DIR, 'my_photo (2).jpg')
SCRATCH_DIR = os.path.join(BASE_DIR, 'tools', 'preview')
OUT_JS = os.path.join(BASE_DIR, 'portrait-data.js')
os.makedirs(SCRATCH_DIR, exist_ok=True)

COLS = 220
ROWS = 92
W, H = 1024, 576
CW = W / COLS
CH = H / ROWS

# Region IDs
R_HAIR = 1
R_FACE = 2
R_EYE_L = 3
R_EYE_R = 4
R_BINDI = 5
R_HAND = 6
R_BODY = 7

# Exact polygon helper
def point_in_poly(x, y, poly):
    if not poly:
        return False
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-9) + xi):
            inside = not inside
        j = i
    return inside

def dist_to_poly_edges(x, y, poly):
    min_d = 1e9
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        dx, dy = x2 - x1, y2 - y1
        l2 = dx * dx + dy * dy
        if l2 < 1e-9:
            d = math.hypot(x - x1, y - y1)
        else:
            t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / l2))
            d = math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
        if d < min_d:
            min_d = d
    return min_d

# Prepare 1024x576 portrait with pure black background and balanced lighting
# Generous non-clipping subject silhouette in 1024x576 output space
SUBJECT_SILHOUETTE = [
    (400, 576), (400, 440), (420, 320), (455, 250), (510, 210),
    (515, 90), (525, 30), (565, 10), (635, 10), (675, 30), (690, 90),
    (695, 215), (765, 255), (825, 320), (855, 430), (855, 576)
]

def prepare_portrait_image(path):
    orig = Image.open(path).convert('RGB')
    if orig.size == (W, H):
        canvas = orig
    else:
        # Crop upper-body portrait (y: 175..895) and frame cleanly at 1024x576 without clipping either side
        y0, y1 = 175, 895
        scale = H / (y1 - y0)
        x_off = int(round(605.0 - 435.0 * scale))
        cropped = orig.crop((0, y0, orig.width, y1))
        resized = cropped.resize((int(round(orig.width * scale)), H), Image.Resampling.LANCZOS)
        canvas = Image.new('RGB', (W, H), (0, 0, 0))
        canvas.paste(resized, (x_off, 0))

    # Apply wide non-clipping silhouette mask onto pure black background
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon(SUBJECT_SILHOUETTE, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=2.0))
    black_bg = Image.new('RGB', (W, H), (0, 0, 0))
    canvas = Image.composite(canvas, black_bg, mask)

    # Clean tiny stray yellow gap pixel artifact near left sleeve/torso (x: 490..512, y: 430..468)
    px = canvas.load()
    for y in range(430, 468):
        for x in range(490, 512):
            r, g, b = px[x, y]
            if r > 90 and g > 90 and b < max(r, g) - 30:
                px[x, y] = (0, 0, 0)

    # Balance left-vs-right lighting and lift shadows softly on foreground pixels
    # (keeps pure black background untouched at 0,0,0)
    for y in range(H):
        for x in range(W):
            r, g, b = px[x, y]
            mx = max(r, g, b)
            if mx <= 6:
                continue
            # Smooth horizontal fill-light for darker left side (x < 640)
            t = max(0.0, min(1.0, (640.0 - x) / 170.0))
            st = t * t * (3.0 - 2.0 * t)
            fill_gain = 1.0 + 0.34 * st
            # Gentle shadow-lifting gamma curve (lifts darks/midtones while protecting highlights)
            nr = min(255, int(round(((min(255.0, r * fill_gain) / 255.0) ** 0.84) * 255.0)))
            ng = min(255, int(round(((min(255.0, g * fill_gain) / 255.0) ** 0.84) * 255.0)))
            nb = min(255, int(round(((min(255.0, b * fill_gain) / 255.0) ** 0.84) * 255.0)))
            px[x, y] = (nr, ng, nb)

    # Crisp micro-detail enhancement for facial features, buttons, and fabric folds
    canvas = canvas.filter(ImageFilter.UnsharpMask(radius=1.6, percent=45, threshold=3))
    # Re-apply pure black floor below threshold to ensure zero background noise
    px = canvas.load()
    for y in range(H):
        for x in range(W):
            r, g, b = px[x, y]
            if max(r, g, b) <= 8:
                px[x, y] = (0, 0, 0)
    return canvas

# Polygons traced from 1024x576 prepared portrait
HAIR_POLY = [
    (537, 110), (536, 75), (540, 48), (554, 29), (578, 20), (608, 19),
    (638, 26), (654, 42), (662, 70), (665, 110), (655, 108), (652, 78),
    (642, 62), (602, 58), (564, 65), (550, 82), (544, 110)
]

FACE_POLY = [
    (544, 110), (550, 82), (564, 65), (602, 58), (642, 62), (652, 78), (655, 108),
    (665, 110), (670, 126), (664, 144), (658, 152), (655, 178), (644, 196),
    (624, 204), (598, 206), (572, 202), (554, 190), (546, 170), (544, 150),
    (538, 138), (536, 118)
]

HAND_POLY = [
    (644, 302), (668, 310), (692, 336), (705, 368), (692, 382),
    (664, 370), (642, 344), (638, 316)
]

LEFT_SHOULDER_POLY = [
    (400, 576), (400, 440), (420, 320), (455, 250), (508, 212), (512, 576)
]

RIGHT_SHOULDER_POLY = [
    (695, 215), (765, 255), (825, 320), (855, 430), (855, 576), (695, 576)
]

CHEST_POLY = [
    (505, 576), (508, 212), (546, 190), (572, 202), (598, 206), (624, 204),
    (644, 196), (655, 178), (695, 215), (700, 576)
]

# Eye definitions (almond apertures) from 1024x576 face grid:
# Viewer's LEFT eye: x: 567..592 (cx=579.5, rx=12.5), y: 105..120 (cy=112.5, ry=7.5)
EYE_L = {'cx': 579.5, 'cy': 112.5, 'rx': 12.5, 'ry': 7.5, 'tilt': -0.02, 'iris_x': 580.0, 'iris_y': 112.5}
# Viewer's RIGHT eye: x: 617.5..642.5 (cx=630.0, rx=12.5), y: 102.5..117.5 (cy=110.0, ry=7.5)
EYE_R = {'cx': 630.0, 'cy': 110.0, 'rx': 12.5, 'ry': 7.5, 'tilt': -0.02, 'iris_x': 629.5, 'iris_y': 109.5}

# No bindi in this portrait
BINDI = None

def eye_local_coords(x, y, eye):
    dx = x - eye['cx']
    dy = y - eye['cy']
    ct, st = math.cos(eye['tilt']), math.sin(eye['tilt'])
    rx_p = dx * ct + dy * st
    ry_p = -dx * st + dy * ct
    u = rx_p / eye['rx']
    v = ry_p / eye['ry']
    # Almond shape boundary: |v| <= (1 - u^2)^0.72
    if abs(u) >= 1.0:
        return None
    max_v = (1.0 - u * u) ** 0.70
    if abs(v) <= max_v:
        # Normalize v to [-1, 1] inside almond vertical span
        return (u, v / (max_v + 1e-6), max_v)
    return None

prepared_rgb = prepare_portrait_image(IMG_PATH)
prepared_rgb.save(os.path.join(SCRATCH_DIR, 'prepared_1024x576.png'))
img = prepared_rgb.convert('L')
smooth = img.filter(ImageFilter.GaussianBlur(radius=1.7))

if np is not None:
    raw_arr = np.array(img, dtype=float)
    sm_arr = np.array(smooth, dtype=float)
else:
    raw_px = img.load()
    sm_px = smooth.load()

def cell_stats(x0, y0, x1, y1):
    if np is not None:
        raw_blk = raw_arr[y0:y1, x0:x1]
        sm_blk = sm_arr[y0:y1, x0:x1]
        return float(sm_blk.mean()), float(raw_blk.mean()), float(np.percentile(raw_blk, 90))
    vals_raw = [raw_px[x, y] for y in range(y0, y1) for x in range(x0, x1)]
    vals_sm = [sm_px[x, y] for y in range(y0, y1) for x in range(x0, x1)]
    vals_raw.sort()
    p90_idx = min(len(vals_raw) - 1, int(0.90 * (len(vals_raw) - 1)))
    return sum(vals_sm) / len(vals_sm), sum(vals_raw) / len(vals_raw), float(vals_raw[p90_idx])

# Rich ASCII density ramp matching reference aesthetic
RAMP = " .,:;-~=+*!?#%@08&$"

cells = []
mask_img = prepared_rgb.copy()
mdraw = ImageDraw.Draw(mask_img)

# Preview render
prev = Image.new('RGB', (1280, 720), (0, 0, 0))
pdraw = ImageDraw.Draw(prev)
font = None
for fp in (
    'C:/Windows/Fonts/consola.ttf',
    'C:/Windows/Fonts/lucon.ttf',
    '/System/Library/Fonts/Menlo.ttc',
):
    if os.path.exists(fp):
        try:
            font = ImageFont.truetype(fp, int(720 / ROWS * 1.08))
            break
        except Exception:
            pass
if font is None:
    try:
        font = ImageFont.load_default(size=int(720 / ROWS * 1.08))
    except TypeError:
        font = ImageFont.load_default()
sx_p, sy_p = 1280 / COLS, 720 / ROWS

region_counts = {1:0, 2:0, 3:0, 4:0, 5:0, 6:0, 7:0}

for r in range(ROWS):
    y0, y1 = int(r * CH), max(int(r * CH) + 1, int((r + 1) * CH))
    cy = (r + 0.5) * CH
    for c in range(COLS):
        x0, x1 = int(c * CW), max(int(c * CW) + 1, int((c + 1) * CW))
        cx = (c + 0.5) * CW

        val_sm, val_raw, val_p90 = cell_stats(x0, y0, x1, y1)
        raw_v = 0.50 * val_sm + 0.35 * val_raw + 0.15 * val_p90

        # Check eye sockets first
        el = eye_local_coords(cx, cy, EYE_L)
        er = eye_local_coords(cx, cy, EYE_R)

        # Check bindi if defined
        bd = 999.0 if BINDI is None else (((cx - BINDI['cx']) / BINDI['rx']) ** 2 + ((cy - BINDI['cy']) / BINDI['ry']) ** 2)

        region = None
        extra = {}

        if el is not None:
            region = R_EYE_L
            extra = {'u': round(el[0], 3), 'v': round(el[1], 3), 'mv': round(el[2], 3)}
        elif er is not None:
            region = R_EYE_R
            extra = {'u': round(er[0], 3), 'v': round(er[1], 3), 'mv': round(er[2], 3)}
        elif bd <= 1.0:
            region = R_BINDI
        elif point_in_poly(cx, cy, HAND_POLY):
            region = R_HAND
        elif point_in_poly(cx, cy, FACE_POLY):
            region = R_FACE
        elif point_in_poly(cx, cy, LEFT_SHOULDER_POLY) or point_in_poly(cx, cy, RIGHT_SHOULDER_POLY) or point_in_poly(cx, cy, CHEST_POLY):
            region = R_BODY
        elif point_in_poly(cx, cy, HAIR_POLY):
            region = R_HAIR
        else:
            continue

        # Region-specific tone shaping
        if region == R_HAIR:
            # Lift dark hair strands so hair texture & highlights render crisply in ASCII
            v = max(0.0, (raw_v - 2.0) * 2.25)
            v = min(255.0, (v / 255.0) ** 0.78 * 255.0) if v > 0 else 0.0
            threshold = 7.0
        elif region in (R_EYE_L, R_EYE_R):
            # Include EVERY cell inside the eye socket so blinking/tracking can animate dark pupils seamlessly!
            v = min(255.0, max(0.0, (raw_v - 4.0) * 1.15))
            threshold = -1.0  # Keep all eye cells
        elif region == R_BINDI:
            v = min(255.0, max(0.0, (raw_v - 18.0) * 0.9))
            threshold = 28.0
        elif region == R_FACE:
            # Make facial features stand out crisply above the shirt with balanced shadows
            v = max(0.0, (raw_v - 2.0) * 1.18)
            v = min(255.0, (v / 255.0) ** 0.78 * 255.0) if v > 0 else 0.0
            threshold = 8.0
        else:
            # Body/shirt/hand/backpack: clear fabric folds & dark backpack without overpowering the face
            v = max(0.0, (raw_v - 6.0) * 0.94)
            v = min(255.0, (v / 255.0) ** 0.92 * 255.0) if v > 0 else 0.0
            threshold = 9.0

        if v < threshold:
            continue

        # Hair metadata: strand ID, zone (0 = short crown hair), and subtle anchor weight
        hw = 0.0
        hs = 0
        hz = 0
        if region == R_HAIR:
            d_face = dist_to_poly_edges(cx, cy, FACE_POLY)
            w_dist = min(1.0, d_face / 65.0)
            hw = max(0.08, min(0.42, 0.10 + 0.32 * (w_dist ** 0.75)))
            hz = 0
            hs = int(max(0.0, cx - 530) / 18) % 8

            # Outer edge flag (useful for occasional drifting stray hair characters)
            outer_c = max(0, c - 2) if cx < 602 else min(COLS - 1, c + 2)
            ox0, ox1 = int(outer_c * CW), max(int(outer_c * CW) + 1, int((outer_c + 1) * CW))
            outer_sm, _, _ = cell_stats(ox0, y0, ox1, y1)
            is_edge = 1 if outer_sm < 8.0 and cy > 18 else 0
            extra['edge'] = is_edge

        idx = 0 if v < 10 else min(len(RAMP) - 1, max(1, int((v / 255.0) ** 0.90 * (len(RAMP) - 1))))
        lum = int(min(255, 0 if v < 10 else (50 + v * 0.82)))

        # Pack compactly: [c, r, idx, lum, region, hw_int(0..100), hs, hz, u_or_edge, v_or_0]
        if region in (R_EYE_L, R_EYE_R):
            u_int = int(round(extra['u'] * 100))
            v_int = int(round(extra['v'] * 100))
        else:
            u_int = extra.get('edge', 0)
            v_int = 0

        cells.append([c, r, idx, lum, region, int(round(hw * 100)), hs, hz, u_int, v_int])
        region_counts[region] += 1

        # Draw preview
        if idx > 0:
            pdraw.text((c * sx_p, r * sy_p), RAMP[idx], fill=(lum, lum, lum), font=font)

        # Draw mask overlay color
        colors = {
            R_HAIR: (40, 140, 255) if hz in (0, 1, 2) else (0, 220, 220),
            R_FACE: (255, 200, 80),
            R_EYE_L: (80, 255, 110),
            R_EYE_R: (80, 255, 110),
            R_BINDI: (255, 40, 80),
            R_HAND: (230, 110, 255),
            R_BODY: (170, 170, 170),
        }
        col_rgb = colors[region]
        if idx > 0 or region in (R_EYE_L, R_EYE_R):
            mdraw.rectangle([x0, y0, x0 + 3, y0 + 4], fill=col_rgb)

# Save diagnostic images
prev.save(os.path.join(SCRATCH_DIR, 'ascii_preview_tuned.png'))
mask_img.save(os.path.join(SCRATCH_DIR, 'mask_preview.png'))

# Write portrait-data.js
payload = {
    'cols': COLS,
    'rows': ROWS,
    'srcW': W,
    'srcH': H,
    'ramp': RAMP,
    'faceCenter': [604 / W, 124 / H],
    'eyes': {
        'left': {'cx': EYE_L['cx'] / W, 'cy': EYE_L['cy'] / H, 'rx': EYE_L['rx'] / W, 'ry': EYE_L['ry'] / H},
        'right': {'cx': EYE_R['cx'] / W, 'cy': EYE_R['cy'] / H, 'rx': EYE_R['rx'] / W, 'ry': EYE_R['ry'] / H},
    },
    'cells': cells
}

with open(OUT_JS, 'w') as f:
    f.write('// Auto-generated from my_photo.jpg ASCII portrait (220x92 grid)\n')
    f.write('window.PORTRAIT_DATA = ')
    json.dump(payload, f, separators=(',', ':'))
    f.write(';\n')

print('Total cells exported:', len(cells))
print('Region breakdown:', region_counts)
print('JS size (KB):', round(os.path.getsize(OUT_JS) / 1024, 1))
