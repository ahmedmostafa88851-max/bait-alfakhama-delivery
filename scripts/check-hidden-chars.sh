#!/usr/bin/env bash
#
# check-hidden-chars.sh
# ------------------------------------------------------------------
# حارس CI يمنع تكرار المشكلة: يرفض أي مسار في Git يحتوي محارف
# غير مرئية (U+200B ZERO WIDTH SPACE وغيرها) لأن أسماء الملفات
# التي تحتويها لا تُحلّ على خوادم Linux (Vercel) بينما تعمل
# بصرياً على macOS/Windows.
#
# الاستخدام:
#   bash check-hidden-chars.sh            # يفحص HEAD الحالي
#   bash check-hidden-chars.sh --all      # يفحص كل الفروع/الوسوم
#   في GitHub Actions: أضف خطوة قبل npm run build
#
set -euo pipefail

MODE="${1:-head}"

check_paths() {
  local rev="$1"
  git -c core.quotepath=false ls-tree -r --name-only "$rev" | python3 -c '
import sys
INVISIBLE = set(range(0x200B, 0x2010)) | {0x2060, 0xFEFF}
bad = []
for line in sys.stdin:
    p = line.rstrip("\n")
    hits = ["U+%04X" % ord(c) for c in p if ord(c) in INVISIBLE]
    if hits:
        bad.append((p, hits))
if bad:
    print("FAIL: مسارات تحتوي محارف غير مرئية:")
    for p, hits in bad:
        print("  - %s   [%s]" % (p, ", ".join(hits)))
    sys.exit(1)
print("OK: لا محارف غير مرئية في المسارات")
'
}

if [ "$MODE" = "--all" ]; then
  echo "==> فحص كل المراجع"
  fail=0
  for ref in $(git for-each-ref --format='%(refname:short)' refs/heads refs/tags); do
    echo "--> $ref"
    check_paths "$ref" || fail=1
  done
  exit $fail
fi

echo "==> فحص المسارات في HEAD"
check_paths HEAD
