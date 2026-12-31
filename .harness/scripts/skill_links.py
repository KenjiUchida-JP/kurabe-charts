"""共通 Skill への相対リンクを計画し、既存の設定との競合を検出する。"""

import os
from pathlib import Path


def directory(root, relative):
    """書き込み先の親から外部へのリンクをたどらない。"""
    folder = root
    for part in Path(relative).parts:
        folder = folder / part
        if folder.is_symlink() or (folder.exists() and not folder.is_dir()):
            raise ValueError(
                f"配置先のディレクトリが不正です: {folder.relative_to(root)}"
            )
    return folder


def plan_links(root, additional=()):
    skills = directory(root, ".agents/skills")
    claude = directory(root, ".claude/skills")
    names = set(additional)
    if skills.is_dir():
        for folder in skills.iterdir():
            if folder.name.startswith(".") or folder.is_symlink():
                continue
            entry = folder / "SKILL.md"
            if not entry.is_symlink() and entry.is_file():
                names.add(folder.name)

    links = {}
    for name in sorted(names):
        link = claude / name
        target = os.path.relpath(skills / name, link.parent)
        if link.is_symlink() and os.readlink(link) == target:
            continue
        if link.is_symlink() or link.exists():
            raise ValueError(
                f"Skill の配置先が競合しています: {link.relative_to(root)}"
            )
        links[link] = target
    return links


def apply_links(root, links, dry_run):
    for link, target in links.items():
        print(f"LINK  {link.relative_to(root)} -> {target}")
        if not dry_run:
            link.parent.mkdir(parents=True, exist_ok=True)
            link.symlink_to(target, target_is_directory=True)
