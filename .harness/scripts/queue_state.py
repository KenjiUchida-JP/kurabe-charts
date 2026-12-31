"""一覧の判定と、Issue 間の関係から分かる問題をまとめる。永続状態は持たない。"""

from github_state import (
    classify,
    complete,
    find_milestone,
    milestone_issues,
    query,
    single_issue,
)

BATCH = 25
# 対象の外へ続く依存を調べる件数の上限。超えた分は未確認として返す。
LOOKUPS = 100
PATHS = 5


def add_target(parser, *, single):
    """対象を指定する共通の引数を加える。"""
    target = parser.add_mutually_exclusive_group(required=True)
    if single:
        target.add_argument("--issue", type=int)
    target.add_argument("--milestone", help="Milestone 名。結果に番号を含める")
    target.add_argument("--milestone-number", type=int, help="開始時に確認した番号")
    parser.add_argument(
        "--running", type=int, nargs="+", default=[], help="起動済みの Issue 番号"
    )


def batches(numbers):
    numbers = sorted(numbers)
    for start in range(0, len(numbers), BATCH):
        yield numbers[start : start + BATCH]


def dependencies(repo, issues):
    """未完了の Issue 同士の依存と、依存を確認しきれなかった番号を返す。"""
    graph, unverified = {}, set()

    def add(issue):
        blockers = issue["blockedBy"]
        if not complete(blockers):
            unverified.add(issue["number"])
        graph[issue["number"]] = [
            item["number"]
            for item in (blockers or {"nodes": []})["nodes"]
            if issue["state"] == "OPEN"
            and item["state"] == "OPEN"
            and item["repository"]["nameWithOwner"] == repo["nameWithOwner"]
        ]

    for issue in issues:
        add(issue)
    looked = 0
    while missing := {n for waits in graph.values() for n in waits} - set(graph):
        if looked + len(missing) > LOOKUPS:
            return graph, unverified | missing
        looked += len(missing)
        for numbers in batches(missing):
            found = query(
                " ".join(
                    f"i{number}: issue(number: {number}) {{ number state"
                    " blockedBy(first: 50) { totalCount nodes {"
                    " number state repository { nameWithOwner } } } }"
                    for number in numbers
                )
            )
            for number in numbers:
                add(found[f"i{number}"])
    return graph, unverified


def cycles(graph):
    """各番号から自身へ戻る最短の経路を、同じ循環につき 1 回だけ返す。"""
    seen = set()
    for start in sorted(graph):
        previous, queue = {}, [start]
        for number in queue:
            for target in graph.get(number, ()):
                if target not in previous:
                    previous[target] = number
                    queue.append(target)
        if start not in previous:
            continue
        path = [start, previous[start]]
        while path[-1] != start:
            path.append(previous[path[-1]])
        if frozenset(path) not in seen:
            seen.add(frozenset(path))
            yield path[::-1]


def overlaps(pulls):
    """作業中の PR が変更したファイルを比べ、重なる組と比較しきれない番号を返す。"""
    paths, partial = {}, []
    for numbers in batches(pulls):
        found = query(
            " ".join(
                f"p{pulls[number]}: pullRequest(number: {pulls[number]})"
                " { files(first: 100) { totalCount nodes { path } } }"
                for number in numbers
            )
        )
        for number in numbers:
            changed = found[f"p{pulls[number]}"]["files"]
            if not complete(changed):
                partial.append(number)
            nodes = (changed or {"nodes": []})["nodes"]
            paths[number] = {node["path"] for node in nodes}
    pairs = []
    for first in sorted(paths):
        for second in sorted(paths):
            shared = sorted(paths[first] & paths[second]) if first < second else ()
            if shared:
                pairs.append(
                    {
                        "issues": [first, second],
                        "count": len(shared),
                        "paths": shared[:PATHS],
                    }
                )
    return pairs, partial


def open_pull(repo, issue):
    """この Issue の作業中の PR を 1 件に特定できる場合だけ返す。"""
    numbers = {
        pr["number"]
        for pr in (issue["prs"] or {"nodes": []})["nodes"]
        if pr["state"] == "OPEN"
        and pr["repository"]["nameWithOwner"] == repo["nameWithOwner"]
    }
    return numbers.pop() if len(numbers) == 1 else None


def survey(args):
    """対象の Issue ごとの判定と、一覧全体から分かる問題を返す。"""
    milestone = args.milestone_number
    if args.milestone is not None:
        milestone = find_milestone(args.milestone)
    if getattr(args, "issue", None) is not None:
        found = [single_issue(args.issue)]
    else:
        found = list(milestone_issues(milestone))
    records, pulls = {}, {}
    for repo, issue in found:
        number = issue["number"]
        if number in records:
            raise SystemExit("取得中に一覧が変化しました。再取得してください。")
        item = {"issue": number, "status": "running"}
        if number not in args.running:
            item = classify(repo, issue, milestone)
        records[number] = {**item, "title": issue["title"][:100]}
        pull = open_pull(repo, issue) if issue["state"] == "OPEN" else None
        if pull is not None:
            pulls[number] = pull

    extra: dict[str, object] = {}
    if found:
        names = {ref["name"] for ref in found[0][0]["refs"]["nodes"]}
        claimed = [n for n in sorted(records) if f"issue-{n}" in names]
        # この進行役が起動した担当の分は、呼び出し側が既に把握している。
        if others := [n for n in claimed if n not in args.running]:
            extra["claimed"] = others
        graph, unverified = dependencies(found[0][0], [issue for _, issue in found])
        deadlocks = []
        for path in cycles(graph):
            reason = "self_dependency" if len(path) == 2 else "dependency_cycle"
            deadlocks.append({"reason": reason, "issues": path})
            for number in path:
                if records.get(number, {}).get("reason") == "dependency":
                    records[number]["reason"] = reason
        if deadlocks:
            extra["deadlocks"] = deadlocks
        if unverified:
            extra["cycles_unverified"] = sorted(unverified)
        if {item["status"] for item in records.values()} == {"blocked"}:
            extra["stalled"] = True
    if len(set(pulls.values())) > 1:
        pairs, partial = overlaps(pulls)
        if pairs:
            extra["overlaps"] = pairs
        if partial:
            extra["overlaps_unverified"] = partial
    return milestone, records, extra
