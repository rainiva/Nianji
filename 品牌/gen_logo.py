"""念迹 logo（莲台五瓣）生成脚本。

五片花瓣从同一底点扇形展开，由后往前叠放，中瓣在最前；花瓣之间挖出细缝，单色或同色填满时仍分得出一片片花瓣；中瓣四周的缝更宽。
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

# 单瓣：底点在原点、瓣尖朝上，两段三次曲线，单位为“瓣单位”
PETAL = [((0, 0), (-15, -6), (-19, -30), (0, -44)),
         ((0, -44), (19, -30), (15, -6), (0, 0))]
# 由后往前：（转角°，缩放）；最后一片是中瓣
LAYOUT = [(-62, 0.72), (62, 0.72), (-31, 0.88), (31, 0.88), (0, 1.0)]
CENTER = len(LAYOUT) - 1
SEAM = 2.6          # 花瓣间缝宽（瓣单位）
# 中瓣四周的缝加宽：深色中瓣配细浅缝，在桌面图标尺寸上像一圈发光描边（2026-11-16 真机发现）
CENTER_SEAM = 5.5
UNIT = 11.5         # 1024 画布上每个瓣单位的像素


def transform_curves(curves, point):
    return [tuple(point(x, y) for x, y in segment) for segment in curves]


def petals_at(unit, ox, oy):
    """按 LAYOUT 旋转缩放后平移到底点 (ox, oy)；变换烘焙进坐标，应用端不需要 transform。"""
    out = []
    for deg, scale in LAYOUT:
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        k = unit * scale
        out.append(transform_curves(PETAL, lambda x, y, c=c, s=s, k=k: (ox + k * (c * x - s * y), oy + k * (s * x + c * y))))
    return out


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


def petal_curves():
    """1024 画布上的五瓣，可见范围上下居中于 512。"""
    _, y0, _, y1 = curve_bounds(petals_at(UNIT, 0, 0))
    return petals_at(UNIT, 512, 512 - (y0 + y1) / 2)


def path_commands(curves):
    def coords(points):
        return " ".join(f"{v:.1f}" for point in points for v in point)
    return "M" + coords([curves[0][0]]) + " " + " ".join("C" + coords(segment[1:]) for segment in curves) + " Z"


def mark_bounds():
    return curve_bounds(petal_curves())


LOTUS_WIDTH, LOTUS_STROKE = 434, 22


def lotus_paths():
    """应用端路径：可见宽 434，四周留半个描边宽度，尺寸向上取整以免裁边。返回 (宽, 高, 缝宽, 路径)。"""
    x0, y0, x1, y1 = curve_bounds(petals_at(1, 0, 0))
    unit = LOTUS_WIDTH / (x1 - x0)
    half = LOTUS_STROKE / 2
    petals = petals_at(unit, -x0 * unit + half, -y0 * unit + half)
    height = math.ceil((y1 - y0) * unit + LOTUS_STROKE)
    return math.ceil(LOTUS_WIDTH + LOTUS_STROKE), height, SEAM * unit, [path_commands(c) for c in petals]


def mark(ink, sage):
    """五瓣莲台。每片用遮罩挖去叠在它前面的花瓣（外扩半个缝宽），透明底上也是真缝。坐标基于 1024×1024 画布。"""
    petals = petal_curves()
    seam = SEAM * UNIT
    defs = ""
    body = ""
    for i, curves in enumerate(petals):
        cover = "".join(f'<path d="{path_commands(c)}" fill="#000" stroke="#000" '
                        f'stroke-width="{CENTER_SEAM * UNIT if j == CENTER else seam:.1f}" '
                        f'stroke-linejoin="round"/>' for j, c in enumerate(petals[i + 1:], i + 1))
        if cover:
            defs += (f'<mask id="m{i}" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">'
                     f'<rect width="1024" height="1024" fill="#fff"/>{cover}</mask>')
        color = ink if i == CENTER else sage
        masked = f' mask="url(#m{i})"' if cover else ""
        body += f'<path d="{path_commands(curves)}" fill="{color}"{masked}/>'
    return f"<defs>{defs}</defs>{body}"


def svg(body, bg=None, scale=1.0):
    rect = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ""
    if scale != 1.0:
        body = f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)">{body}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{rect}{body}</svg>\n'


# ---------- 文字（霞鹜文楷，转为轮廓路径，不依赖字体安装） ----------
FONT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "字体")
NAME, SLOGAN = "念迹", "念念有迹，久久成章"
MARK_BOX = mark_bounds()   # 花瓣曲线的可见范围，用于排版对齐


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
    width, height, seam, paths = lotus_paths()
    print(f"export const LOTUS_BOX_WIDTH: number = {width};")
    print(f"export const LOTUS_BOX_HEIGHT: number = {height};")
    print(f"export const LOTUS_STROKE: number = {LOTUS_STROKE};")
    print(f"export const LOTUS_SEAM: number = {seam:.1f};")
    print(f"export const LOTUS_CENTER_SEAM: number = {seam * CENTER_SEAM / SEAM:.1f};")
    print(f"export const LOTUS_CENTER: number = {CENTER};")
    print("export const PETALS: string[] = [")
    for path in paths:
        print(f"  '{path}',")
    print("];" )
    sys.exit(0)


# 应用图标里莲花可见宽度占画布 66%（2026-11-16 真机上看 49% 偏小）
ICON_SCALE = 0.66 * 1024 / (MARK_BOX[2] - MARK_BOX[0])

FILES = {
    # 透明底标志，用于文档、启动页、关于页
    "念迹-logo.svg": svg(mark(INK, SAGE)),
    "念迹-logo-反白.svg": svg(mark(INK_LIGHT, SAGE_LIGHT)),
    # 完整应用图标：满版方形底，圆角由系统蒙版裁切
    "念迹-icon.svg": svg(mark(INK, SAGE), bg=BG, scale=ICON_SCALE),
    # 分层图标：前景（透明底）+ 背景（纯色）
    "念迹-icon-foreground.svg": svg(mark(INK, SAGE), scale=ICON_SCALE),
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
