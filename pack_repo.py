#!/usr/bin/env python3
from __future__ import annotations

import argparse
import fnmatch
import json
from pathlib import Path
import re

DEFAULT_EXCLUDE_DIRS = {
    ".git",
    ".idea",
    ".junie",
    ".codex",
    "node_modules",
    "_repo_chunks",
    "__pycache__",
    ".pytest_cache",
    "dist",
    "build",
}

DEFAULT_EXCLUDE_GLOBS = [
    "*.png",
    "*.jpg",
    "*.jpeg",
    "*.webp",
    "package-lock.json",
    "artifacts/*",
    "*.iml",
    "*.pyc",
    "*.pyo",
    "*.zst",
    "artifacts/lol-intel-cache/*",
    "artifacts/lol-intel-cache/**",
    "artifacts/step27-*.log",
    "artifacts/step27-*.json",
    "data/inspect-final-state.json",
    "public/lol-intel.json",
    "src/fixture.json",
    "src/fixture-multi.json",
    "src/global-draft-index.json",
    "src/team-index.json",
]

# Opsional: aktifkan lewat --include-processed-data jika butuh snapshot hasil build
PROCESSED_DATA_GLOBS = {
    "data/fixture-multi.json",
    "data/champion-roles.json",
    "src/champion-roles.json",
    "public/sample-replay.json",
}


def is_excluded(rel_posix: str, parts: tuple[str, ...], include_processed: bool) -> bool:
    if any(part in DEFAULT_EXCLUDE_DIRS for part in parts):
        return True
    if include_processed and rel_posix in PROCESSED_DATA_GLOBS:
        return False
    return any(fnmatch.fnmatch(rel_posix, pat) for pat in DEFAULT_EXCLUDE_GLOBS)


def collect_files(root: Path, include_processed: bool) -> list[Path]:
    files: list[Path] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(root)
        rel_posix = rel.as_posix()
        if is_excluded(rel_posix, rel.parts, include_processed):
            continue
        files.append(path)
    return files


def write_manifest(root: Path, out_dir: Path, include_processed: bool) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    files = collect_files(root, include_processed)
    lines = ["# REPO MANIFEST", f"Total files: {len(files)}", ""]

    for path in files:
        rel_posix = path.relative_to(root).as_posix()
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
            line_count = len(text.splitlines())
            char_count = len(text)
            lines.append(f"- `{rel_posix}` ({line_count} lines, {char_count} chars)")
        except OSError as exc:
            lines.append(f"- `{rel_posix}` (error: {exc})")

    manifest_path = out_dir / "00-manifest.md"
    manifest_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return manifest_path



def make_chunk_slug(rel_paths: list[str], index: int) -> str:
    """Bangun label nama chunk dari path/modul di dalamnya (tanpa nomor saja)."""
    tokens: list[str] = []
    seen: set[str] = set()
    for rel in rel_paths:
        parts = Path(rel).parts
        if len(parts) >= 2:
            stem = Path(parts[-1]).stem
            label = f"{parts[0]}-{stem}"
        else:
            label = Path(rel).stem
        slug = re.sub(r"[^A-Za-z0-9_-]+", "-", label).strip("-").lower()
        if slug and slug not in seen:
            seen.add(slug)
            tokens.append(slug)
        if len(tokens) >= 2:
            break
    summary = "_".join(tokens) if tokens else "misc"
    return f"chunk-{index:02d}-{summary[:60]}.md"




def write_chunks(root: Path, out_dir: Path, include_processed: bool, max_chars: int = 120_000) -> list[Path]:
    """Kelompokkan file per folder/topik dan tulis sebagai chunk-<isi>.md (bukan nomor saja)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("chunk-*.md"):
        old.unlink()

    files = collect_files(root, include_processed)
    groups: dict[str, list[Path]] = {}
    for path in files:
        rel_parts = path.relative_to(root).parts
        raw_key = rel_parts[0] if len(rel_parts) > 1 else "root"
        key = raw_key.lstrip(".") or "root"
        groups.setdefault(key, []).append(path)

    written: list[Path] = []
    for key, group_files in sorted(groups.items()):
        part = 1
        buf: list[str] = []
        buf_chars = 0

        def flush(part_num: int, chunks: list[str]) -> None:
            suffix = "" if part_num == 1 else f"-part{part_num}"
            out_path = out_dir / f"chunk-{key}{suffix}.md"
            out_path.write_text("\n".join(chunks) + "\n", encoding="utf-8")
            written.append(out_path)

        for fpath in group_files:
            rel_posix = fpath.relative_to(root).as_posix()
            try:
                content = fpath.read_text(encoding="utf-8", errors="replace")
            except OSError as exc:
                content = f"[ERROR reading file: {exc}]"
            section = f"## `{rel_posix}`\n\n```\n{content}\n```\n"
            if buf and buf_chars + len(section) > max_chars:
                flush(part, buf)
                part += 1
                buf = []
                buf_chars = 0
            buf.append(section)
            buf_chars += len(section)

        if buf:
            flush(part, buf)

    return written

def main() -> None:
    parser = argparse.ArgumentParser(description="Pack c9-fearless-sandbox manifest.")
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--out-dir", type=Path, default=Path("_repo_chunks"))
    parser.add_argument("--include-processed-data", action="store_true")
    parser.add_argument("--json-summary", action="store_true")
    args = parser.parse_args()

    root = args.root.resolve()
    out_dir = args.out_dir.resolve()
    manifest = write_manifest(root, out_dir, args.include_processed_data)
    chunks = write_chunks(root, out_dir, args.include_processed_data)

    if args.json_summary:
        print(json.dumps({"manifest": str(manifest)}, indent=2))
    else:
        print(f"Wrote {manifest} and {len(chunks)} chunks")


if __name__ == "__main__":
    main()
