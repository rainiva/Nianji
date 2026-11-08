"""念迹 logo（方案 B：莲·成章）生成脚本。

花瓣为圆弧瓣尖＋三次曲线收底，侧瓣不对称。
用法：python gen_logo.py [输出目录]；python gen_logo.py --lotus 输出应用路径。
改颜色或比例后重新运行，SVG 全部重新生成；PNG 需另行导出。
"""
import math
import os, sys

ARGS = [arg for arg in sys.argv[1:] if arg != "--lotus"]
OUT = ARGS[0] if ARGS else os.path.dirname(os.path.abspath(__file__))

BG = "#F5F1E8"      # 暖白
INK = "#2E5A4C"     # 墨绿
SAGE = "#8BA597"    # 灰绿

# 反白版（深色背景用）
INK_LIGHT = "#F5F1E8"
SAGE_LIGHT = "#9DB8AA"


def arc_cubics(cx, cy, radius, start, span):
    """圆弧转绝对三次曲线；每段不超过 90°，控制圆弧近似误差。"""
    count = math.ceil(span / (math.pi / 2))
    step = span / count
    handle = 4 / 3 * math.tan(step / 4) * radius
    segments = []
    for i in range(count):
        a, b = start + i * step, start + (i + 1) * step
        p0 = (cx + radius * math.cos(a), cy + radius * math.sin(a))
        p3 = (cx + radius * math.cos(b), cy + radius * math.sin(b))
        segments.append((p0,
                         (p0[0] - handle * math.sin(a), p0[1] + handle * math.cos(a)),
                         (p3[0] + handle * math.sin(b), p3[1] - handle * math.cos(b)), p3))
    return segments


def petal(h, wl, wr, y, tx, bt=0.35):
    """基点在原点；每段保存起点、两个控制点与终点，便于变换和取界。"""
    d = h * (1 - y)
    ar, al = wr - tx, wl + tx
    rr, rl = (ar * ar + d * d) / (2 * ar), (al * al + d * d) / (2 * al)
    tr, tl = math.atan2(d, rr - ar), math.atan2(d, rl - al)
    right = arc_cubics(wr - rr, -h * y, rr, -tr, tr)
    left = arc_cubics(-wl + rl, -h * y, rl, math.pi, tl)
    return right + [
        ((wr, -h * y), (wr, -h * (y - 0.27)), (wr * bt, -h * 0.06), (0, 0)),
        ((0, 0), (-wl * bt, -h * 0.06), (-wl, -h * (y - 0.27)), (-wl, -h * y)),
    ] + left


def transform_curves(curves, point):
    return [tuple(point(x, y) for x, y in segment) for segment in curves]


def petal_curves():
    """变换烘焙到坐标；镜像在旋转之后执行，与 SVG 变换顺序一致。"""
    side = petal(305, 110, 80, 0.46, -14)
    angle = math.radians(-21)
    c, s = math.cos(angle), math.sin(angle)
    rotated = transform_curves(side, lambda x, y: (c * x - s * y, s * x + c * y))
    return [transform_curves(rotated, lambda x, y: (452 + x, 652 + y)),
            transform_curves(rotated, lambda x, y: (572 - x, 652 + y)),
            transform_curves(petal(465, 120, 120, 0.47, 0), lambda x, y: (512 + x, 640 + y))]


def curve_bounds(petals):
    """细采样三次曲线本身，避免把控制点误当成可见边界。"""
    points = []
    for curves in petals:
        for segment in curves:
            for i in range(4097):
                t = i / 4096
                u = 1 - t
                weights = (u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3)
                points.append(tuple(sum(w * p[axis] for w, p in zip(weights, segment)) for axis in (0, 1)))
    xs, ys = zip(*points)
    return min(xs), min(ys), max(xs), max(ys)


def path_commands(curves):
    def coords(points):
        return " ".join(f"{v:.1f}" for point in points for v in point)
    return "M" + coords([curves[0][0]]) + " " + " ".join("C" + coords(segment[1:]) for segment in curves) + " Z"


LINES = [(560, 708, 42), (420, 772, 36), (280, 834, 30)]


def mark_bounds():
    x0, y0, x1, y1 = curve_bounds(petal_curves())
    for length, y, sw in LINES:
        x0, y0 = min(x0, 512 - length / 2 - sw / 2), min(y0, y - sw / 2)
        x1, y1 = max(x1, 512 + length / 2 + sw / 2), max(y1, y + sw / 2)
    return x0, y0, x1, y1


def lotus_paths():
    """应用沿可见瓣界留半个描边宽度，尺寸向上取整以免裁边。"""
    petals = petal_curves()
    x0, y0, x1, y1 = curve_bounds(petals)
    paths = [path_commands(transform_curves(curves, lambda x, y: (x - x0 + 11, y - y0 + 11)))
             for curves in petals]
    return math.ceil(x1 - x0 + 22), math.ceil(y1 - y0 + 22), paths


def mark(ink, sage):
    """三瓣莲花，下承三行文字（成章）。坐标基于 1024×1024 画布。"""
    out = "".join(f'<path d="{path_commands(curves)}" fill="{color}"/>'
                  for curves, color in zip(petal_curves(), (sage, sage, ink)))
    for length, y, sw in LINES:
        out += (f'<line x1="{512 - length / 2}" y1="{y}" x2="{512 + length / 2}" y2="{y}" '
                f'stroke="{ink}" stroke-width="{sw}" stroke-linecap="round"/>')
    return out


def svg(body, bg=None, scale=1.0):
    rect = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ""
    if scale != 1.0:
        body = f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)">{body}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{rect}{body}</svg>\n'


# ---------- 文字（霞鹜文楷，转为轮廓路径，不依赖字体安装） ----------
FONT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "字体")
NAME, SLOGAN = "念迹", "念念有迹，久久成章"
MARK_BOX = mark_bounds()   # 曲线与圆头横线的可见范围，用于排版对齐


def load_font(weight):
    from fontTools.ttLib import TTFont
    path = os.path.join(FONT_DIR, f"LXGWWenKai-{weight}.ttf")
    if not os.path.exists(path):
        path = os.path.join(FONT_DIR, "LXGWWenKai-Regular.ttf")
    return TTFont(path)


def text_outline(font, text, size, tracking=0.0):
    """返回 (path_d, 宽, 上沿, 下沿)。坐标以基线为 y=0、向下为正；tracking 为字距（em 比例）。"""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.pens.boundsPen import BoundsPen
    gs, cmap = font.getGlyphSet(), font.getBestCmap()
    scale = size / font["head"].unitsPerEm
    pen, bounds = SVGPathPen(gs), BoundsPen(gs)
    x = 0.0
    for i, ch in enumerate(text):
        name = cmap[ord(ch)]
        t = (scale, 0, 0, -scale, x, 0)
        gs[name].draw(TransformPen(pen, t))
        gs[name].draw(TransformPen(bounds, t))
        x += gs[name].width * scale + (tracking * size if i < len(text) - 1 else 0)
    x0, y0, x1, y1 = bounds.bounds
    return pen.getCommands(), x, y0, y1


def lockup(ink, sage, vertical=False):
    """标志＋名称＋Slogan 组合，返回完整 SVG。"""
    name_d, name_w, name_top, name_bot = text_outline(load_font("Medium"), NAME, 300, 0.12)
    slo_d, slo_w, slo_top, slo_bot = text_outline(load_font("Regular"), SLOGAN, 74, 0.2)
    mx0, my0, mx1, my1 = MARK_BOX
    pad = 80
    if not vertical:
        k = 380 / (my1 - my0)                       # 标志可见高度 380
        mark_w, mark_h = (mx1 - mx0) * k, 380
        gap_name_slogan = 56
        text_h = (name_bot - name_top) + gap_name_slogan + (slo_bot - slo_top)
        h = max(mark_h, text_h) + pad * 2
        tx = pad + mark_w + 100
        name_y = (h - text_h) / 2 - name_top
        slo_y = name_y + name_bot + gap_name_slogan - slo_top
        w = tx + max(name_w, slo_w) + pad
        mark_tf = f"translate({pad} {(h - mark_h) / 2}) scale({k:.4f}) translate({-mx0} {-my0})"
        name_tf = f"translate({tx:.1f} {name_y:.1f})"
        slo_tf = f"translate({tx:.1f} {slo_y:.1f})"
    else:
        k = 520 / (my1 - my0)
        mark_w, mark_h = (mx1 - mx0) * k, 520
        w = max(mark_w, name_w, slo_w) + pad * 2
        name_y = pad + mark_h + 130 - name_top
        slo_y = name_y + name_bot + 70 - slo_top
        h = slo_y + slo_bot + pad
        mark_tf = f"translate({(w - mark_w) / 2:.1f} {pad}) scale({k:.4f}) translate({-mx0} {-my0})"
        name_tf = f"translate({(w - name_w) / 2:.1f} {name_y:.1f})"
        slo_tf = f"translate({(w - slo_w) / 2:.1f} {slo_y:.1f})"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}">'
            f'<g transform="{mark_tf}">{mark(ink, sage)}</g>'
            f'<path transform="{name_tf}" fill="{ink}" d="{name_d}"/>'
            f'<path transform="{slo_tf}" fill="{sage}" d="{slo_d}"/></svg>\n')


def wordmark(ink):
    d, w, top, bot = text_outline(load_font("Medium"), NAME, 260, 0.12)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {bot - top:.0f}">'
            f'<path transform="translate(0 {-top:.1f})" fill="{ink}" d="{d}"/></svg>\n')


if __name__ == "__main__" and "--lotus" in sys.argv:
    width, height, paths = lotus_paths()
    print(f"export const LOTUS_BOX_WIDTH: number = {width};")
    print(f"export const LOTUS_BOX_HEIGHT: number = {height};")
    print("export const PETALS: string[] = [")
    for path in paths:
        print(f"  '{path}',")
    print("];" )
    sys.exit(0)


FILES = {
    # 透明底标志，用于文档、启动页、关于页
    "念迹-logo.svg": svg(mark(INK, SAGE)),
    "念迹-logo-反白.svg": svg(mark(INK_LIGHT, SAGE_LIGHT)),
    # 完整应用图标：满版方形底，圆角由系统蒙版裁切
    "念迹-icon.svg": svg(mark(INK, SAGE), bg=BG, scale=0.78),
    # 分层图标：前景（透明底）+ 背景（纯色）
    "念迹-icon-foreground.svg": svg(mark(INK, SAGE), scale=0.78),
    "念迹-icon-background.svg": svg("", bg=BG),
    # 标志＋文字组合（文字已转轮廓）
    "念迹-横版组合.svg": lockup(INK, SAGE),
    "念迹-横版组合-反白.svg": lockup(INK_LIGHT, SAGE_LIGHT),
    "念迹-竖版组合.svg": lockup(INK, SAGE, vertical=True),
    "念迹-竖版组合-反白.svg": lockup(INK_LIGHT, SAGE_LIGHT, vertical=True),
    "念迹-文字.svg": wordmark(INK),
}

os.makedirs(OUT, exist_ok=True)
for name, content in FILES.items():
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
        fh.write(content)
print("ok:", ", ".join(FILES))
