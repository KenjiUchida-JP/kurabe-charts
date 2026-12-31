"""GitHub から進行に必要な項目だけを取得する。永続状態は持たない。"""

import json
import re
import subprocess
import sys
import time
from contextlib import contextmanager

DIFFICULTIES = ("軽い", "標準", "難しい")

PRS = "closedByPullRequestsReferences"
# 担当権を表すブランチ。この下に issue-<番号> を作る。
CLAIMS = "refs/heads/harness-claim/"
CLAIM_FIELDS = f'refs(refPrefix: "{CLAIMS}", first: 100) {{ nodes {{ name }} }}'
PR_FIELDS = """
    number state baseRefName headRefName headRefOid isDraft isCrossRepository
    repository { nameWithOwner }
    reviewDecision mergeStateStatus
    commits(last: 1) { nodes { commit { oid statusCheckRollup { state } } } }
"""

# Issue 本文、コメント、ログは進行役に渡さない。
FIELDS = f"""
    number title state
    milestone {{ number state }}
    labels(first: 100) {{ totalCount nodes {{ name }} }}
    prs: {PRS}(first: 10, includeClosedPrs: true) {{
        totalCount nodes {{ {PR_FIELDS} }}
    }}
    blockedBy(first: 50) {{
        totalCount
        nodes {{
            number state repository {{ nameWithOwner }}
            prs: {PRS}(first: 10, includeClosedPrs: true) {{
                totalCount nodes {{ state baseRefName repository {{ nameWithOwner }} }}
            }}
        }}
    }}
"""


# 失敗の種類と、次に取る行動。gh の出力は秘密情報を含み得るため表示しない。
ACTIONS = {
    "gh_missing": "gh が見つかりません。インストールと PATH を確認してください。",
    "denied": "gh の実行が拒否されました。実行環境の権限をユーザーに確認してください。",
    "auth": "認証できません。ユーザーに gh auth login での再認証を依頼してください。",
    "permission": "権限が不足しています。必要な操作と権限をユーザーに伝えてください。",
    "rate_limit": "API の利用上限です。doctor で再開できる時刻を確認してください。",
    "network": "GitHub に接続できません。通信と実行環境の接続制限を確認してください。",
    "repository": "対象リポジトリを特定できません。origin と実行場所を確認してください。",
    "not_found": "対象が見つかりません。リポジトリ、番号、閲覧権限を確認してください。",
    "api_mismatch": "API の応答が想定と異なります。gh とハーネスの版を報告してください。",
    "unknown": "原因を特定できません。失敗した操作をユーザーに伝えてください。",
}


class GitHubError(Exception):
    def __init__(self, kind, retry=False):
        super().__init__(kind)
        self.kind = kind
        self.retry = retry


def failure_kind(code, message, errors=()):
    """gh の終了コードと出力から、失敗の種類を判定する。"""
    types = {error.get("type") for error in errors}
    codes = {(error.get("extensions") or {}).get("code") for error in errors}
    # 利用上限でも HTTP 403 が返るため、具体的な理由を優先する。
    if (types | codes) & {"RATE_LIMITED", "RATE_LIMIT"} or re.search(
        r"rate limit|HTTP 429", message, re.IGNORECASE
    ):
        return "rate_limit"
    if any(codes):
        return "api_mismatch"
    for kind, pattern in (
        # リモートの不備でも gh auth login を案内するため、認証より先に調べる。
        ("repository", r"not a git repository|git remotes|error parsing .* value"),
        ("auth", r"HTTP 401|gh auth login"),
        ("permission", r"HTTP 403|Resource not accessible"),
        ("not_found", r"HTTP 404|Could not resolve to an? "),
        (
            "network",
            (
                r"HTTP 5\d\d|error connecting|dial tcp|no such host|connection re(set|fused)"
                r"|network is unreachable|time(d )?out|TLS handshake|unexpected EOF"
            ),
        ),
    ):
        if re.search(pattern, message, re.IGNORECASE):
            return kind
    for kind, names in (
        ("permission", {"FORBIDDEN", "INSUFFICIENT_SCOPES"}),
        ("not_found", {"NOT_FOUND"}),
    ):
        if types & names:
            return kind
    return "auth" if code == 4 else "unknown"


def gh(*args):
    """gh を 1 回だけ実行する。書き込みにも使うため、ここでは再試行しない。"""
    try:
        result = subprocess.run(
            ["gh", *args], capture_output=True, timeout=60, check=False
        )
    except FileNotFoundError:
        raise GitHubError("gh_missing") from None
    except OSError:
        raise GitHubError("denied") from None
    except subprocess.TimeoutExpired:
        raise GitHubError("network") from None
    errors: list[dict] = []
    try:
        body = json.loads(result.stdout)
        if isinstance(body, dict):
            errors = body.get("errors") or []
    except ValueError:
        # JSON を返さない操作もある。必要な応答の検査は呼び出し側で行う。
        pass
    if result.returncode or errors:
        message = result.stderr.decode(errors="replace")
        kind = failure_kind(result.returncode, message, errors)
        raise GitHubError(kind, retry=kind == "network")
    return result.stdout


def read(*args):
    """読み取りは重複しても影響がないため、一時的な通信障害だけ 2 回まで再試行する。"""
    for delay in (1, 2):
        try:
            return gh(*args)
        except GitHubError as error:
            if not error.retry:
                raise
            time.sleep(delay)
    return gh(*args)


def query(fields, **variables):
    declarations = ""
    args = ["api", "graphql", "-F", "owner={owner}", "-F", "repo={repo}"]
    for key, value in variables.items():
        integer = isinstance(value, int)
        declarations += f", ${key}: {'Int!' if integer else 'String!'}"
        args.extend(["-F" if integer else "-f", f"{key}={value}"])
    request = f"""
        query($owner: String!, $repo: String!{declarations}) {{
            repository(owner: $owner, name: $repo) {{
                nameWithOwner defaultBranchRef {{ name target {{ oid }} }}
                {fields}
            }}
        }}
    """
    response = read(*args, "-f", "query=" + request)
    try:
        return json.loads(response)["data"]["repository"]
    except (ValueError, KeyError, TypeError):
        raise GitHubError("api_mismatch") from None


def pages(connection, *path, **variables):
    """path で示す接続を最後のページまで取得し、ページ単位で返す。"""
    cursor = ""
    while True:
        repo = query(
            connection.replace("AFTER", ", after: $cursor" if cursor else ""),
            **variables,
        )
        page = repo
        for key in path:
            page = page and page[key]
        if page is None:
            raise SystemExit("指定した Milestone または Issue がありません")
        yield repo, page["nodes"]
        info = page["pageInfo"]
        if not info["hasNextPage"]:
            return
        if not info["endCursor"] or info["endCursor"] == cursor:
            raise ValueError("ページを取得できません")
        cursor = variables["cursor"] = info["endCursor"]


def find_milestone(title):
    matches = [
        milestone["number"]
        for _, nodes in pages(
            """milestones(first: 100, query: $title AFTER) {
                nodes { number title } pageInfo { hasNextPage endCursor }
            }""",
            "milestones",
            title=title,
        )
        for milestone in nodes
        if milestone["title"] == title
    ]
    if len(matches) != 1:
        raise SystemExit("指定名に一致する Milestone を一意に特定できません")
    return matches[0]


def milestone_issues(number):
    """未完了の Issue と、追加作業の整理が残るクローズ済みの Issue を返す。"""
    for condition in ("states: [OPEN]", 'states: [CLOSED], labels: ["要計画"]'):
        for repo, nodes in pages(
            """milestone(number: $number) {
                state
                issues(first: 25, CONDITION AFTER) {
                    nodes { FIELDS } pageInfo { hasNextPage endCursor }
                }
            } CLAIMS""".replace("CLAIMS", CLAIM_FIELDS)
            .replace("CONDITION", condition)
            .replace("FIELDS", FIELDS),
            "milestone",
            "issues",
            number=number,
        ):
            if repo["milestone"]["state"] != "OPEN":
                raise SystemExit("指定した Milestone は閉じられています")
            for issue in nodes:
                yield repo, fill_prs(repo, issue)


def single_issue(number):
    repo = query(f"issue(number: $number) {{ {FIELDS} }} {CLAIM_FIELDS}", number=number)
    return repo, fill_prs(repo, repo["issue"])


def fill_prs(repo, issue):
    """関連 PR が最初の取得件数を超えた Issue だけ、残りを含めて取得し直す。"""
    for item in [issue, *issue["blockedBy"]["nodes"]]:
        prs = item["prs"]
        if len(prs["nodes"]) == prs["totalCount"] or (
            item is not issue
            and item["repository"]["nameWithOwner"] != repo["nameWithOwner"]
        ):
            continue
        prs["nodes"] = [
            pr
            for _, nodes in pages(
                f"""issue(number: $number) {{
                    prs: {PRS}(first: 50, includeClosedPrs: true AFTER) {{
                        nodes {{ {PR_FIELDS} }} pageInfo {{ hasNextPage endCursor }}
                    }}
                }}""",
                "issue",
                "prs",
                number=item["number"],
            )
            for pr in nodes
        ]
    return issue


def complete(connection):
    return (
        connection is not None and len(connection["nodes"]) == connection["totalCount"]
    )


def pr_state(ci, review, merge, draft):
    """担当が直す状態、CI の実行中、CI の未起動を区別し、判定と理由を返す。"""
    if ci in ("FAILURE", "ERROR"):
        return "resume", "ci_failed"
    if review == "CHANGES_REQUESTED":
        return "resume", "changes_requested"
    if merge in ("DIRTY", "BEHIND"):
        return "resume", {"DIRTY": "conflict", "BEHIND": "behind"}[merge]
    if ci == "PENDING":
        return "waiting_checks", "ci_running"
    # EXPECTED は必須チェックの報告がまだない状態で、実行中とは限らない。
    if ci in ("MISSING", "EXPECTED"):
        return "resume" if draft else "waiting_checks", "ci_missing"
    if draft:
        return "resume", "draft"
    if ci == "SUCCESS" and merge == "CLEAN" and review in (None, "APPROVED"):
        return "waiting_merge", None
    return (
        "waiting_checks",
        "approval" if review == "REVIEW_REQUIRED" else "merge_blocked",
    )


def classify(repo, issue, milestone=None):
    """完了の根拠が足りない場合は着手・マージの候補から外す。

    milestone を渡すと、その番号の開いている Milestone に属する Issue だけを進める。
    """
    result = {"issue": issue["number"], "status": "blocked"}
    default = repo["defaultBranchRef"]["name"]

    def same_repo(item):
        return item["repository"]["nameWithOwner"] == repo["nameWithOwner"]

    def merged(item):
        return any(
            pr["state"] == "MERGED" and same_repo(pr) and pr["baseRefName"] == default
            for pr in item["prs"]["nodes"]
        )

    if not all(complete(issue[key]) for key in ("labels", "blockedBy", "prs")):
        return dict(result, reason="incomplete")
    labels = {label["name"] for label in issue["labels"]["nodes"]}
    if "要判断" in labels:
        return dict(result, reason="decision")
    closed = issue["state"] == "CLOSED"
    if closed and "要計画" not in labels:
        return dict(result, status="merged" if merged(issue) else "closed")
    if milestone is not None:
        current = issue["milestone"]
        if not current or current["number"] != milestone:
            return dict(result, reason="milestone_changed")
        if current["state"] != "OPEN":
            return dict(result, reason="milestone_closed")
    if not closed and (issue["state"] != "OPEN" or merged(issue)):
        return dict(result, reason="check_issue")
    if "要計画" in labels:
        return dict(result, status="followup")
    levels = labels.intersection(DIFFICULTIES)
    if len(levels) > 1:
        return dict(result, reason="difficulty_conflict")
    result["difficulty"] = next(iter(levels), "標準")

    external, waiting, unmerged = [], [], []
    for dependency in issue["blockedBy"]["nodes"]:
        number = dependency["number"]
        if not same_repo(dependency):
            external.append(f"{dependency['repository']['nameWithOwner']}#{number}")
        elif (
            dependency["state"] != "CLOSED"
            or not complete(dependency["prs"])
            or not merged(dependency)
        ):
            waiting.append(number)
            # 閉じただけの先行 Issue は、待っていても解消しない。
            if dependency["state"] == "CLOSED" and complete(dependency["prs"]):
                unmerged.append(number)
    if external:
        return dict(result, reason="external_dependency", waiting=sorted(external))
    if waiting:
        reason = "dependency_unmerged" if unmerged else "dependency"
        return dict(result, reason=reason, waiting=sorted(waiting))

    prs = [pr for pr in issue["prs"]["nodes"] if pr["state"] != "CLOSED"]
    if not prs:
        return dict(result, status="ready")
    if len(prs) != 1:
        return dict(result, reason="multiple_prs")
    pr = prs[0]
    if (
        not same_repo(pr)
        or pr["baseRefName"] != default
        or (default == "develop" and pr["headRefName"] != f"issue-{issue['number']}")
        or pr["isCrossRepository"]
        or pr["state"] != "OPEN"
    ):
        return dict(result, reason="check_pr")
    commits = pr["commits"]["nodes"]
    if (
        not commits
        or not pr["headRefOid"]
        or commits[0]["commit"]["oid"] != pr["headRefOid"]
    ):
        return dict(result, reason="stale_head")

    ci = (commits[0]["commit"]["statusCheckRollup"] or {}).get("state", "MISSING")
    review, merge = pr["reviewDecision"], pr["mergeStateStatus"]
    state, reason = pr_state(ci, review, merge, pr["isDraft"])
    if default == "develop":
        result["base"] = repo["defaultBranchRef"]["target"]["oid"]
    elif default == "main" and state == "waiting_merge":
        state, reason = "waiting_checks", "manual_merge"
    if reason:
        result["reason"] = reason
    return dict(
        result,
        status=state,
        pr=pr["number"],
        head=pr["headRefOid"],
        draft=pr["isDraft"],
        ci=ci,
        review=review,
        merge=merge,
    )


def ancestry(base, head):
    """head の履歴に base が含まれない理由を返す。含まれていれば None。"""
    if not all(re.fullmatch("[0-9a-f]{40}", oid) for oid in (base, head)):
        return "history_missing"
    command = ["git", "--no-replace-objects", "merge-base", "--is-ancestor"]
    try:
        result = subprocess.run(
            [*command, base, head], capture_output=True, check=False, timeout=30
        )
    except (OSError, subprocess.TimeoutExpired):
        return "history_missing"
    return {0: None, 1: "behind"}.get(result.returncode, "history_missing")


def protection(repo):
    """develop の従来の保護と ruleset から、必須チェックの名前と確認できない保護を返す。"""
    ref = repo["ref"] or {}
    # 前者は管理者だけ、後者は閲覧者にも見える。最新化の要否は前者だけが示す。
    rule = ref.get("branchProtectionRule") or {}
    visible = ref.get("refUpdateRule") or {}
    try:
        path = "repos/{owner}/{repo}/rules/branches/develop?per_page=100"
        rulesets = json.loads(read("api", path))
    except GitHubError as error:
        # 契約や権限により保護を読めない環境では、確認できない項目として扱う。
        if error.kind not in ("permission", "not_found"):
            raise
        rulesets = []
    checks = [
        item["parameters"]
        for item in rulesets
        if item["type"] == "required_status_checks"
    ]
    required = {
        *(rule.get("requiredStatusCheckContexts") or []),
        *(visible.get("requiredStatusCheckContexts") or []),
        *(
            check["context"]
            for item in checks
            for check in item["required_status_checks"]
        ),
    }
    confirmed = {
        "pull_request": rule.get("requiresApprovingReviews")
        or visible.get("requiredApprovingReviewCount") is not None
        or any(item["type"] == "pull_request" for item in rulesets),
        "required_checks": required,
        "up_to_date": rule.get("requiresStrictStatusChecks")
        or any(item["strict_required_status_checks_policy"] for item in checks),
    }
    return required, [name for name, value in confirmed.items() if not value]


def check_merge(item, verified_head, verified_base):
    """検証した版と現在の状態を照合し、機械的に分かる条件をすべて確認する。"""
    if item["status"] != "waiting_merge":
        return item
    if "base" not in item:
        return dict(item, status="waiting_checks", reason="manual_merge")

    def hold(reason, **details):
        return dict(item, status="blocked", reason=reason, **details)

    if item["head"] != verified_head:
        return hold("stale_head")
    problem = ancestry(item["base"], verified_head)
    if problem == "behind":
        return dict(item, status="resume", reason="behind")
    if problem:
        return hold(problem)
    if item["base"] != verified_base:
        return hold("stale_base")

    repo = query(
        """ref(qualifiedName: "refs/heads/develop") {
            branchProtectionRule {
                requiresApprovingReviews requiresStrictStatusChecks
                requiredStatusCheckContexts
            }
            refUpdateRule { requiredApprovingReviewCount requiredStatusCheckContexts }
        }
        pullRequest(number: $number) {
            headRefOid
            reviewThreads(first: 100) { totalCount nodes { isResolved } }
            commits(last: 1) { nodes { commit { statusCheckRollup {
                contexts(first: 100) { totalCount nodes {
                    ... on CheckRun { name conclusion }
                    ... on StatusContext { context state }
                } }
            } } } }
        }""",
        number=item["pr"],
    )
    pull = repo["pullRequest"]
    # 判定の間に進んだ版を、検証済みとして扱わない。
    if pull["headRefOid"] != verified_head:
        return hold("stale_head")
    if repo["defaultBranchRef"]["target"]["oid"] != verified_base:
        return hold("stale_base")
    threads = pull["reviewThreads"]
    contexts = pull["commits"]["nodes"][0]["commit"]["statusCheckRollup"]["contexts"]
    if not complete(threads) or not complete(contexts):
        return hold("incomplete")
    required, missing = protection(repo)
    if missing:
        return hold("protection_unverified", missing=missing)
    # スキップされただけのチェックは、実行済みとみなさない。
    passed = {
        check.get("name") or check.get("context")
        for check in contexts["nodes"]
        if "SUCCESS" in (check.get("conclusion"), check.get("state"))
    }
    if required - passed:
        return hold("required_checks", missing=sorted(required - passed))
    if not all(thread["isResolved"] for thread in threads["nodes"]):
        return hold("unresolved_threads")
    return item


@contextmanager
def report_failure():
    """失敗の種類と対処だけを表示して終了する。"""
    try:
        yield
    except (
        GitHubError,
        OSError,
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
    ) as error:
        kind = error.kind if isinstance(error, GitHubError) else "api_mismatch"
        sys.exit(f"GitHub の操作に失敗しました [{kind}] {ACTIONS[kind]}")


def run(command):
    with report_failure():
        result = command()
        print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
        return result
