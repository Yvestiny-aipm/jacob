#!/usr/bin/env python3
"""把应用文件打成上传包（不含 tools/、文档、点文件、__pycache__）。"""

from __future__ import annotations

import argparse
import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# 与已通过测试的 v5.6 上传包相同的 46 个应用文件。
# 若日后新增应用资源，把路径加进这张表，或改成按白名单目录扫描。
APP_FILES = [
    "_headers",
    "index.html",
    "manifest.webmanifest",
    "robots.txt",
    "sw.js",
    "css/content-layout.css",
    "css/styles.css",
    "css/tokens.css",
    "js/app.js",
    "js/config.js",
    "js/content-data.js",
    "js/storage.js",
    "js/timer.js",
    "assets/fonts/Geist-Variable.woff2",
    "assets/fonts/OFL.txt",
    "assets/fonts/SOURCE.txt",
    "assets/icons/apple-touch-icon.png",
    "assets/icons/icon-192.png",
    "assets/icons/icon-192.svg",
    "assets/icons/icon-512.png",
    "assets/icons/icon-512.svg",
    "assets/icons/icon.svg",
    "assets/original/PC肌位置.jpg",
    "assets/original/correct-c04351b40a1218719098a3689236cad4.gif",
    "assets/original/hold1-08fb4921454a2d6dca23278083cafe31.jpg",
    "assets/original/hold2-4653e29108a44cf08ad9a0c382092e9d.jpg",
    "assets/original/image-dd58627bc39f.jpg",
    "assets/original/image.gif",
    "assets/original/image.jpg",
    "assets/original/jelq2-c19a5ec040adaf5839f370cc2028e12b.gif",
    "assets/original/jelq3-37f72e925c7cf6e6e4070d0b11aab94c.gif",
    "assets/original/jelq4-e1c004243924dba87f65b68841e8cf9b.gif",
    "assets/original/pc-68105c7b4fcd420d3c5923ede3883904.gif",
    "assets/original/pcmuscle-9845a3648ec880bd5b43ce5d1eba26b3.gif",
    "assets/original/penis-6a2b600c8d63d69c69488c1f4d50687d.jpg",
    "assets/original/penisglans-6dce6db5f1ef4f3b38d8d1f665042438.gif",
    "assets/original/powerarabicjelq-7016a30fe37c13b0386fcfc9a82b8d27.gif",
    "assets/original/powerpenis-715ed1a0415030386fb4107237cbc92e.gif",
    "assets/original/reproduction-105f36b93bdde343de34a9bd2424bc0c.gif",
    "assets/original/table-1d335d5ea676344989768fd0072eabb7.jpg",
    "assets/original/testis-6da06c98fee5376fd3f045ebc8af7d0c.jpg",
    "assets/original/热敷-7d2ccb4db704.jpg",
    "assets/original/热敷.jpg",
    "assets/original/site/author.png",
    "assets/original/site/logo.svg",
    "assets/original/site/logo_dark.svg",
]


def pack(out: Path) -> None:
    missing = [p for p in APP_FILES if not (ROOT / p).is_file()]
    if missing:
        raise SystemExit("缺少应用文件:\n" + "\n".join(missing))
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        out.unlink()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in APP_FILES:
            zf.write(ROOT / rel, arcname=rel)
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    print(f"wrote {out} ({len(APP_FILES)} files)")
    print(f"sha256 {digest}")


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="打包应用上传 zip")
    parser.add_argument(
        "-o",
        "--out",
        default=str(Path.cwd() / "Jacob-开发-上传包.zip"),
        help="输出路径（默认当前目录）",
    )
    args = parser.parse_args(argv)
    pack(Path(args.out).resolve())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
