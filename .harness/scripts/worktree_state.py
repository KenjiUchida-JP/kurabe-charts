"""担当の作業ツリーに残る変更を調べる。稼働中かどうかは判定しない。"""

import os
import re
import subprocess

FAILURES = (OSError, subprocess.SubprocessError, ValueError, KeyError)


def output(*command):
    return subprocess.run(command, capture_output=True, check=True, timeout=10).stdout


def entries():
    """登録済みの作業ツリーの情報を、メインの作業ツリーから順に返す。"""
    command = ("git", "worktree", "list", "--porcelain")
    try:
        end, records = b"\0", output(*command, "-z")
    except subprocess.CalledProcessError:
        # Git 2.36 より前には -z がない。
        end, records = b"\n", output(*command)
    for record in records.rstrip(end).split(end * 2):
        fields = {}
        for line in record.split(end):
            key, _, value = line.partition(b" ")
            fields[key] = value
        yield fields


def worktrees(only=None):
    """issue-<番号> の作業ツリーごとに、番号、コミット ID、変更件数を返す。"""
    for fields in entries():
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
