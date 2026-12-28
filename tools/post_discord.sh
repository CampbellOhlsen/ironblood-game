#!/usr/bin/env bash
# Shared Discord post for this project's games (see AGENTS.md, "Discord posts").
#
# Sends ONE Discord message with four parts: the game name, what changed in
# this update, the live link and one screenshot as a file attachment. Use it at
# the end of every deploy, after the live site is checked, and after any visual
# change the user asks to post. A post without --changed is refused, so the
# script can never post a bare "is live" line.
#
# Usage:
#   tools/post_discord.sh --game "IRONBLOOD" --image shots/live-desktop.png \
#     --changed "first change; second change" \
#     [--live https://example.com/game/] [--text "optional extra line"]
#
#   --game     Game name. Required.
#   --image    Screenshot to attach (.png, .jpg, .webp or .gif). Required.
#   --changed  What changed in this update. Required: give at least one short
#              line. Repeat it, or separate items with a semicolon.
#   --live     Live game URL. Optional. If left out, the script reads the first
#              http(s) link on a line of the game repo's README.md that says
#              "Play now", "Play:", "Live link", "Live game", "Live at" or
#              "Live:" (for example "**Play now:** https://...").
#   --text     Extra line added after the standard lines (for example a phone
#              link). Optional. It never replaces --changed.
#   --dry-run  Print the message and attachment. Send nothing.
#   -h, --help Show this help.
#
# The whole text is sent as ONE content field, so Discord keeps every line.
# The webhook URL comes from the DISCORD_WEBHOOK_URL secret (environment).
# This script never prints that URL or its value. It prints only the result
# line, Discord's answer (status and message id) and the message it sent.
#
# Exit codes: 0 = posted (or dry run OK), 2 = bad arguments,
#             3 = secret missing, 4 = image problem, 5 = live link not found,
#             6 = Discord did not accept the post.
set -u

say() { printf '%s\n' "$*"; }
err() { printf 'post_discord: %s\n' "$*" >&2; }

usage() { sed -n '2,35p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

GAME=""
IMAGE=""
LIVE=""
EXTRA=""
DRY_RUN=0
# "What changed" items are kept as one string per line; bash 3.2 (macOS) treats
# an empty array as unset under set -u, so a plain string avoids that trap.
CHANGED_RAW=""

while [ $# -gt 0 ]; do
  case "$1" in
    --game)    [ $# -ge 2 ] || { err "--game needs a value"; exit 2; }; GAME="$2"; shift 2 ;;
    --image)   [ $# -ge 2 ] || { err "--image needs a value"; exit 2; }; IMAGE="$2"; shift 2 ;;
    --live)    [ $# -ge 2 ] || { err "--live needs a value"; exit 2; }; LIVE="$2"; shift 2 ;;
    --changed) [ $# -ge 2 ] || { err "--changed needs a value"; exit 2; }
               CHANGED_RAW="${CHANGED_RAW}$(printf '%s' "$2" | tr ';' '\n')"$'\n'
               shift 2 ;;
    --text)    [ $# -ge 2 ] || { err "--text needs a value"; exit 2; }; EXTRA="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) err "unknown argument: $1 (try --help)"; exit 2 ;;
  esac
done

[ -n "$GAME" ]  || { err "--game is required"; exit 2; }
[ -n "$IMAGE" ] || { err "--image is required"; exit 2; }

# Trim spaces, drop empty items, drop a trailing full stop, and put each item on its own line.
CHANGES="$(printf '%s' "$CHANGED_RAW" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/[.;]*$//' -e '/^$/d')"
[ -n "$CHANGES" ] || { err "--changed is required: give at least one short line on what changed in this update (a bare 'is live' post is not allowed)"; exit 2; }

# ---- image check ----------------------------------------------------------
[ -f "$IMAGE" ] && [ -r "$IMAGE" ] || { err "image not found or not readable: $IMAGE"; exit 4; }
SIZE="$(wc -c < "$IMAGE" | tr -d ' ')"
[ "$SIZE" -gt 0 ] || { err "image is empty: $IMAGE"; exit 4; }
[ "$SIZE" -le 10485760 ] || { err "image is larger than 10 MB ($SIZE bytes): $IMAGE. Compress it first."; exit 4; }
MAGIC="$(od -An -tx1 -N4 "$IMAGE" 2>/dev/null | tr -d ' \n')"
RIFF="$(od -An -tx1 -j8 -N4 "$IMAGE" 2>/dev/null | tr -d ' \n')"
MIME=""
case "$MAGIC" in
  89504e47*) MIME="image/png" ;;
  ffd8ff*)   MIME="image/jpeg" ;;
  47494638*) MIME="image/gif" ;;
esac
[ "$MAGIC" = "52494646" ] && [ "$RIFF" = "57454250" ] && MIME="image/webp"
[ -n "$MIME" ] || { err "image must be a PNG, JPEG, WebP or GIF file: $IMAGE"; exit 4; }
ATTACH="$(basename -- "$IMAGE" | tr -cd 'A-Za-z0-9._-' | sed -e 's/^\.\{1,2\}$//')"
[ -n "$ATTACH" ] || ATTACH="screenshot"


# ---- live link ------------------------------------------------------------
# If --live is not given, read the first link on the README line that names the live link.
# The README is read from the game repo root: the folder that holds this script's tools/
# folder when there is one (so the script also works when run from tools/), else the
# current folder. The link may be plain (Play now: https://...) or a markdown link to it.
if [ -z "$LIVE" ]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)"
  ROOT_DIR="$(pwd)"
  if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/../README.md" ]; then ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"; fi
  README="$ROOT_DIR/README.md"
  if [ -f "$README" ]; then
    # mawk (Debian/Ubuntu awk) has no gensub and no IGNORECASE: use tolower and match/substr.
    LIVE="$(awk '
             function url(s,   m, i) {
               match(s, /https?:[\/][\/][^ )>]+/)
               if (RSTART == 0) return ""
               m = substr(s, RSTART, RLENGTH)
               i = index(m, ">](")
               if (i > 0) m = substr(m, i + 3)
               return m
             }
             { l = tolower($0) }
             l ~ /(play[[:space:]]+now|play[[:space:]]+at|live[[:space:]]+link|live[[:space:]]+game|live[[:space:]]+at)/ { live = 1; hit = 1 }
             l ~ /^[[:space:]]*[-*]*[[:space:]]*[*][*]live[*][*][[:space:]]*:/ { live = 1; hit = 1 }
             l ~ /^[[:space:]]*(live|play[[:space:]]+now|play)[[:space:]]*:/ { live = 1; hit = 1 }
             l ~ /^[[:space:]]*[*][*](live|play[[:space:]]+now|play)[[:space:]]*:[*][*]/ { live = 1; hit = 1 }
             live { u = url($0); if (u != "") { print u; exit } live = 0 }
             hit { started = 1 }
             started && l !~ /^[[:space:]]*$/ { exit }
             ' "$README" | sed -e 's/[.,;:]*$//')"
  fi
fi
if [ -z "$LIVE" ]; then
  err "no live link: pass --live URL, or add a 'Play now: https://...' line to README.md in the game repo root"
  exit 5
fi
case "$LIVE" in
  http://*|https://*) ;;
  *) err "live link must start with http:// or https://"; exit 5 ;;
esac

# ---- webhook secret -------------------------------------------------------
# Never run this script with bash -x: the trace would print the webhook URL.
if [ -z "${DISCORD_WEBHOOK_URL:-}" ]; then
  err "DISCORD_WEBHOOK_URL is not set in this shell. Save it in Settings -> Project settings -> Secrets, then run the post again."
  exit 3
fi
case "$DISCORD_WEBHOOK_URL" in
  https://discord.com/api/webhooks/*|https://discordapp.com/api/webhooks/*|https://canary.discord.com/api/webhooks/*|https://ptb.discord.com/api/webhooks/*) ;;
  *) err "DISCORD_WEBHOOK_URL is set but is not a Discord webhook URL. Check the secret value (do not print it)."; exit 3 ;;
esac

# ---- build the message ----------------------------------------------------
# Four parts, always in this order: game name, what changed, live link, and
# (as the attachment) the screenshot. --text is only an optional extra line.
LINES=""
add_line() { LINES="${LINES}$1"$'\n'; }
add_line "$GAME is live."
add_line ""
add_line "What changed:"
while IFS= read -r c; do add_line "- $c"; done < <(printf '%s\n' "$CHANGES")
add_line ""
add_line "Play: $LIVE"
[ -n "$EXTRA" ] && add_line "$EXTRA"
MESSAGE="${LINES%$'\n'}"

# ONE content field with real newlines inside it. Do not send one content field
# per line: Discord then keeps only one of them (the earlier posts showed only
# the first 'is live' line). --form-string keeps the text exact (no @ or < file reads).
CHARS="${#MESSAGE}"
[ "$CHARS" -le 2000 ] || { err "the message is $CHARS characters; Discord allows 2000. Shorten --changed or --text."; exit 2; }
# Discord multipart expects nested JSON fields in payload_json, not as a plain
# form string. Build one JSON payload with the whole content and the safe
# allowed_mentions object (no pings or role mentions).
PAYLOAD_JSON="$(python3 -c 'import json,sys; print(json.dumps({"content": sys.argv[1], "allowed_mentions": {"parse": []}}))' "$MESSAGE")" || { err "python3 is needed to build the Discord JSON payload"; exit 6; }
CONTENT_ARGS=(--form-string "payload_json=$PAYLOAD_JSON")

if [ "$DRY_RUN" = "1" ]; then
  say "DRY RUN: no post sent. This is what would be posted:"
  say "---"
  printf '%s' "$LINES"
  say "---"
  say "attachment: $ATTACH ($MIME, $SIZE bytes)"
  exit 0
fi

# ---- post -----------------------------------------------------------------
TMP="$(mktemp -d 2>/dev/null || mktemp -d -t postdiscord)"
trap 'rm -rf "$TMP"' EXIT
BODY="$TMP/body.json"
HEAD="$TMP/head.txt"
ERRS="$TMP/curl.err"

# files[0] attaches the screenshot; payload_json carries the whole text.
http_post() {
  curl -sS -o "$BODY" -D "$HEAD" -w '%{http_code}' \
    -X POST "$DISCORD_WEBHOOK_URL" \
    "${CONTENT_ARGS[@]}" \
    -F "files[0]=@$IMAGE;type=$MIME;filename=$ATTACH" 2>"$ERRS"
}

CODE="$(http_post)"; RC=$?
if [ "$RC" -ne 0 ]; then
  why="$(sed -e 's#https\?://[^ ]*#<url hidden>#g' -e 's#https://discord[^ ]*#<webhook hidden>#g' "$ERRS" | head -1)"
  err "curl failed (exit $RC): $why"
  err "Post FAILED. Say so in the reply."
  exit 6
fi

# Rate limited: wait the time Discord asks for (at most 30 s), then try once more.
if [ "$CODE" = "429" ]; then
  WAIT="$(tr -d '\r' < "$HEAD" | awk -F': *' 'tolower($1)=="retry-after"{print $2}' | head -1)"
  WAIT="${WAIT%%.*}"
  case "$WAIT" in ''|*[!0-9]*) WAIT=2 ;; esac
  [ "$WAIT" -gt 30 ] && WAIT=30
  sleep "$WAIT"
  CODE="$(http_post)"; RC=$?
  if [ "$RC" -ne 0 ]; then
    err "curl failed after rate-limit wait (exit $RC)"
    exit 6
  fi
fi

# Summarise Discord's answer with plain shell tools. No URL is ever printed.
json_field() { # json_field FILE NAME -> value of "NAME":"..." or "NAME":123 in FILE (first match)
  # grep -o takes the shortest match, so nested fields (author.id, webhook id) never
  # replace the top-level value; the old greedy sed printed the last nested id.
  grep -o "\"$2\"[[:space:]]*:[[:space:]]*\(\"[^\"]*\"\|[0-9][0-9]*\)" "$1" 2>/dev/null | head -1 | sed -e "s/^\"$2\"[[:space:]]*:[[:space:]]*//" -e 's/^"//' -e 's/"$//'
}
if [ "$CODE" = "200" ] || [ "$CODE" = "204" ]; then
  MSG_ID="$(json_field "$BODY" id)"
  AN="$(json_field "$BODY" filename)"
  AW="$(json_field "$BODY" width)"
  AH="$(json_field "$BODY" height)"
  AS="$(json_field "$BODY" size)"
  if [ -n "$AN" ]; then EXTRA_INFO="$AN ${AW}x${AH} $AS bytes"; else EXTRA_INFO="no attachment"; fi
  # Check that Discord stored the same text we sent (same four parts, all lines).
  TEXT_OK=""
  if [ -n "$MSG_ID" ] && command -v python3 >/dev/null 2>&1; then
    GOT="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8")).get("content", ""), end="")' "$BODY" 2>/dev/null)" || GOT=""
    if [ "$GOT" = "$MESSAGE" ]; then TEXT_OK=", text OK (${CHARS} chars, all lines)"; else TEXT_OK=", WARNING: Discord text differs from what was sent"; fi
  fi
  say "OK: posted. Discord HTTP $CODE. message id ${MSG_ID:-?}, attachment $EXTRA_INFO$TEXT_OK"
  STATUS=0
else
  MSG="$(json_field "$BODY" message)"
  [ -n "$MSG" ] || MSG="$(tr '\r\n' '  ' < "$BODY" | sed -e 's/<[^>]*>//g' -e 's/[{}"]//g' | tr -s ' ' | cut -c1-140)"
  case "$MSG" in *[A-Za-z0-9]*) ;; *) MSG="$(tr '\r\n' '  ' < "$BODY" | sed -e 's/<[^>]*>//g' -e 's/[{}"]//g' | tr -s ' ' | cut -c1-140)" ;; esac
  say "FAILED: Discord HTTP $CODE: ${MSG:-no detail}"
  STATUS=6
fi
if [ "$STATUS" -ne 0 ]; then
  err "Post FAILED. Say so in the reply and show the FAILED line above."
  exit 6
fi
say "--- message posted ---"
printf '%s' "$LINES"
say "attachment: $ATTACH ($MIME, $SIZE bytes)"
exit 0
