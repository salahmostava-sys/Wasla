#!/usr/bin/env bash
# =========================================================
# github-cleanup.sh — تنظيف GitHub repository
# =========================================================
# الاستخدام:
#   GITHUB_TOKEN=... bash scripts/github-cleanup.sh
# =========================================================

set -euo pipefail

if [[ $# -gt 0 ]]; then
  echo "❌ لا تمرّر الرمز في سطر الأوامر (يظهر في السجل وقائمة العمليات). استخدم: GITHUB_TOKEN=... bash scripts/github-cleanup.sh"
  exit 1
fi

TOKEN="${GITHUB_TOKEN:-}"
OWNER="salahmostava-sys"
REPO="Wasla"
REMOTE="https://github.com/${OWNER}/${REPO}.git"
API="https://api.github.com/repos/${OWNER}/${REPO}"

if [[ -z "$TOKEN" ]]; then
  echo "❌ يجب ضبط المتغير البيئي GITHUB_TOKEN: GITHUB_TOKEN=... bash scripts/github-cleanup.sh"
  exit 1
fi

ASKPASS_SCRIPT="$(mktemp)"
chmod 700 "$ASKPASS_SCRIPT"
trap 'rm -f "$ASKPASS_SCRIPT"' EXIT
cat <<'EOF' > "$ASKPASS_SCRIPT"
#!/usr/bin/env bash
case "$1" in
  *Username*) printf '%s\n' "x-access-token" ;;
  *) printf '%s\n' "$GITHUB_TOKEN" ;;
esac
EOF

gh_curl() {
  curl -sf --config - "$@" <<EOF
header = "Authorization: Bearer ${TOKEN}"
header = "Accept: application/vnd.github+json"
EOF
}

echo "🔍 التحقق من الاتصال..."
gh_curl "$API" > /dev/null && echo "✅ متصل بـ GitHub"

# ── 1. حذف الفروع القديمة ─────────────────────────────────
echo ""
echo "🌿 حذف الفروع القديمة..."

STALE_BRANCHES=(
  "deepsource-autofix-92dfe058"
  "session-019dc73e-1f28-76cb-ad0e-e01e04d33258"
)

for branch in "${STALE_BRANCHES[@]}"; do
  STATUS=$(gh_curl -o /dev/null -w "%{http_code}" \
    -X DELETE \
    "$API/git/refs/heads/$branch" 2>/dev/null || true)
  if [[ "$STATUS" = "204" ]] || [[ "$STATUS" = "422" ]]; then
    echo "  ✅ $branch محذوف (أو لم يكن موجوداً)"
  else
    echo "  ⚠️  $branch — HTTP $STATUS"
  fi
done

# ── 2. إزالة الملفات غير المرغوبة من git index ───────────
echo ""
echo "🗂️  إزالة الملفات المؤقتة من git tracking..."

FILES_TO_UNTRACK=(
  "REPO_CLEANUP_REPORT.md"
)

for f in "${FILES_TO_UNTRACK[@]}"; do
  if git ls-files --error-unmatch "$f" &>/dev/null; then
    git rm --cached "$f"
    echo "  ✅ تم إلغاء تتبع: $f"
  else
    echo "  ℹ️  ليس في git: $f"
  fi
done

# ── 3. إضافة commit ورفعه ────────────────────────────────
if ! git diff --cached --quiet; then
  git commit -m "chore: untrack temp files from repo"
  GIT_TERMINAL_PROMPT=0 GIT_ASKPASS="$ASKPASS_SCRIPT" git push "$REMOTE" main
  echo ""
  echo "✅ تم الـ commit والـ push"
else
  echo ""
  echo "ℹ️  لا تغييرات جديدة للـ commit"
fi

echo ""
echo "🎉 تم التنظيف بنجاح!"
echo "   الفروع المتبقية:"
gh_curl "$API/branches" | grep '"name"' | sed 's/.*"name": "\(.*\)".*/   - \1/'
