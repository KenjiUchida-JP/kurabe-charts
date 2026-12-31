"""担当の作業ツリーに残る変更を調べる。稼働中かどうかは判定しない。"""

import os
import re
import subprocess

FAILURES = (OSError, subprocess.SubprocessError, ValueError, KeyError)


def output(*command):
    return subprocess.run(command, capture_output=True, check=True, timeout=10).stdout


def worktrees(only=None):
    """issue-<番号> の作業ツリーごとに、番号、コミット ID、変更件数を返す。"""
    records = output("git", "worktree", "list", "--porcelain", "-z")
    for record in records.rstrip(b"\0").split(b"\0\0"):
        fields = {}
        for line in record.split(b"\0"):
            key, _, value = line.partition(b" ")
            fields[key] = value
        issue = re.fullmatch(rb"refs/heads/issue-([0-9]+)", fields.get(b"branch", b""))
        if not issue or b"prunable" in fields:
            continue
        number, head = int(issue[1]), fields[b"HEAD"].decode()
        if only not in (None, number):
            continue
        changes = output(
            "git",
            "-C",
            os.fsdecode(fields[b"worktree"]),
            "--no-optional-locks",
            "status",
            "--porcelain",
            "-z",
            "--no-renames",
            "--untracked-files=normal",
        )
        yield number, head if head.strip("0") else None, changes.count(b"\0")
