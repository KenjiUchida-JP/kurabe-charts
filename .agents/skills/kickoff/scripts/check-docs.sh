#!/bin/sh
# 方針の書類とハーネスの導入物を検査する。リポジトリのルートで実行する。
# 引数を省略すると作業ツリーを検査する。
set -eu

if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ -z "$1" ]; }; then
    echo "使い方: sh $0 [Git の参照]" >&2
    exit 2
fi

status=0
for file in docs/PRODUCT.md docs/SECURITY.md docs/ARCHITECTURE.md REVIEW.md docs/DESIGN.md docs/OPERATIONS.md; do
    if [ "$#" -eq 1 ]; then
        entry=$(git ls-tree "$1" -- "$file")
        case "$entry" in
            "100644 blob "*|"100755 blob "*) content=$(git show "$1:$file") ;;
            "") content= ;;
            *) echo "$file は通常のファイルではありません" >&2; exit 1 ;;
        esac
    elif [ -L "$file" ] || { [ -e "$file" ] && [ ! -f "$file" ]; }; then
        echo "$file は通常のファイルではありません" >&2
        exit 1
    elif [ -f "$file" ]; then
        entry=$file
        content=$(cat "$file")
    else
        entry=
    fi

    if [ -z "$entry" ]; then
        case "$file" in
            docs/DESIGN.md|docs/OPERATIONS.md) continue ;;
        esac
        echo "$file がありません" >&2
        status=1
        continue
    fi

    if ! printf '%s\n' "$content" | awk -v path="$file" '
        /【未記入/ { print path ":" NR " 未記入"; incomplete = 1 }
        {
            # HTML コメントを除いた部分だけを本文とみなす。
            rest = $0
            text = ""
            while (rest != "") {
                mark = comment ? "-->" : "<!--"
                at = index(rest, mark)
                if (!comment) text = text (at ? substr(rest, 1, at - 1) : rest)
                if (!at) break
                rest = substr(rest, at + length(mark))
                comment = !comment
            }
            if (text !~ /^[[:space:]]*(#|$)/) body = 1
        }
        END {
            if (!body) print path " に本文がありません"
            exit (incomplete || !body)
        }
    ' >&2; then
        status=1
    fi
done

setup=.harness/scripts/check-setup
if [ -f "$setup" ]; then
    sh "$setup" "$@" || status=1
else
    echo "$setup がありません。ハーネスの導入状態を確認してください" >&2
    status=1
fi
exit "$status"
