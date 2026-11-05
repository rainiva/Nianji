"""念迹 logo（方案 B：莲·成章）生成脚本。

用法：python gen_logo.py [输出目录]
改颜色或比例后重新运行，SVG 全部重新生成；PNG 需另行导出。
"""
import os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)

BG = "#F5F1E8"      # 暖白
INK = "#2E5A4C"     # 墨绿
SAGE = "#8BA597"    # 灰绿

# 反白版（深色背景用）
INK_LIGHT = "#F5F1E8"
SAGE_LIGHT = "#9DB8AA"


def petal(cx, base_y, h, w):
    """上尖下圆的花瓣：顶端收成尖角，最宽处靠下。"""
    top = base_y - h
    return (f"M{cx},{top} "
            f"C{cx + w * 0.35},{top + h * 0.25} {cx + w * 1.05},{base_y - h * 0.32} {cx},{base_y} "
            f"C{cx - w * 1.05},{base_y - h * 0.32} {cx - w * 0.35},{top + h * 0.25} {cx},{top} Z")


def mark(ink, sage):
    """三瓣莲花，下承三行文字（成章）。坐标基于 1024×1024 画布。"""
    base = 600
    side = petal(512, base, 320, 150)
    center = petal(512, base, 420, 150)
    out = (f'<path d="{side}" fill="{sage}" transform="rotate(-40 512 {base})"/>'
           f'<path d="{side}" fill="{sage}" transform="rotate(40 512 {base})"/>'
           f'<path d="{center}" fill="{ink}"/>')
    for length, y, sw in [(600, 690, 50), (440, 772, 38), (280, 854, 38)]:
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
MARK_BOX = (258, 250, 766, 795)   # 标志可见范围（x0, y0, x1, y1），用于排版对齐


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

for name, content in FILES.items():
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
        fh.write(content)
print("ok:", ", ".join(FILES))
