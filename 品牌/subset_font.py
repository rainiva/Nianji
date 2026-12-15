"""生成应用内置的霞鹜文楷子集（ADR-025）。

用法：python 品牌/subset_font.py
收字：GB2312 全部字符（含 6763 个汉字与符号）+ ASCII 可打印字符 + domain/、presentation/、pages/ 与 widget/ 源码里出现的全部非 ASCII 字符。
输出：entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf、同目录的 OFL.txt，以及收字清单 品牌/字体子集.txt。
字体原件缺任何一个要收的字时报错退出、不写文件（fontTools 会静默跳过缺字）。
界面文案改动后重新运行；tests/font-coverage.test.mjs 检查清单覆盖了界面用字、子集字体里每个字都有字形。
"""
import os
import shutil
import sys

from fontTools import subset

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE_FONT = os.path.join(HERE, "字体", "LXGWWenKai-Regular.ttf")
LICENSE = os.path.join(HERE, "字体", "OFL.txt")
OUT_DIR = os.path.join(ROOT, "entry", "src", "main", "resources", "rawfile", "fonts")
OUT_FONT = os.path.join(OUT_DIR, "LXGWWenKai-Subset.ttf")
MANIFEST = os.path.join(HERE, "字体子集.txt")
SOURCE_DIRS = [
    *[os.path.join(ROOT, "entry", "src", "main", "ets", d) for d in ("domain", "presentation", "pages", "widget")],
    os.path.join(ROOT, "android", "core-domain", "src", "main", "kotlin"),
    os.path.join(ROOT, "android", "core-presentation", "src", "main", "kotlin"),
    os.path.join(ROOT, "android", "app", "src", "main", "kotlin"),
    os.path.join(ROOT, "android", "app", "src", "main", "res", "values"),
]


def gb2312_chars():
    chars = set()
    for high in range(0xA1, 0xF8):
        for low in range(0xA1, 0xFF):
            try:
                chars.add(bytes([high, low]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return chars


def source_chars():
    chars = set()
    for base in SOURCE_DIRS:
        if not os.path.isdir(base):
            continue
        for folder, _, names in os.walk(base):
            for name in names:
                if name.endswith((".ts", ".ets", ".kt")) or name == "strings.xml":
                    with open(os.path.join(folder, name), encoding="utf-8") as handle:
                        chars.update(ch for ch in handle.read() if ord(ch) > 0x7E and not ch.isspace())
    return chars


def main():
    chars = gb2312_chars() | source_chars() | {chr(c) for c in range(0x20, 0x7F)}
    text = "".join(sorted(chars))
    options = subset.Options()
    options.name_IDs = ["*"]
    options.notdef_outline = True
    font = subset.load_font(SOURCE_FONT, options)
    missing = [ch for ch in text if ord(ch) not in font.getBestCmap()]
    if missing:
        print("字体原件缺这些字，请改用其他写法：" + "".join(missing), file=sys.stderr)
        sys.exit(1)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    os.makedirs(OUT_DIR, exist_ok=True)
    subset.save_font(font, OUT_FONT, options)
    shutil.copyfile(LICENSE, os.path.join(OUT_DIR, "OFL.txt"))
    with open(MANIFEST, "w", encoding="utf-8", newline="\n") as handle:
        for i in range(0, len(text), 64):
            handle.write(text[i:i + 64] + "\n")
    print(f"{len(chars)} characters, {os.path.getsize(OUT_FONT) // 1024} KiB -> {OUT_FONT}")


if __name__ == "__main__":
    main()
