#!/usr/bin/env bash
# ============================================================
# Write functions/.env.agape-sovereign for non-interactive deploys.
#
# `firebase deploy --non-interactive` refuses to run when a functions
# param has no value (it cannot prompt for one). The param set must match
# across every workflow that deploys functions: AppFlow used to write only
# GEMINI_API_KEY + PASSKEY_COOKIE_SIGNING_KEY, so production deploys died
# with:
#   Error: In non-interactive mode but have no value for the following
#   environment variables: GEMINI_MODEL
#
# This script is the single source of truth. Call it from the workflow step
# with the secrets in the environment; never commit the generated file
# (functions/.env.* is gitignored).
#
# Secrets: GEMINI_API_KEY, PASSKEY_COOKIE_SIGNING_KEY, ENGINEERING_* (empty =
# the documented runtime fallback in functions/src).
# Everything else is non-secret runtime config.
# ============================================================
set -euo pipefail

target="functions/.env.agape-sovereign"

mkdir -p "$(dirname "$target")"

{
  echo "GEMINI_API_KEY=${GEMINI_API_KEY:-}"
  echo "GEMINI_MODEL=${GEMINI_MODEL:-gemini-2.5-flash-lite}"
  echo "PASSKEY_COOKIE_SIGNING_KEY=${PASSKEY_COOKIE_SIGNING_KEY:-}"
  echo "RECAPTCHA_ENABLED=${RECAPTCHA_ENABLED:-true}"
  echo "NODE_ENV=${NODE_ENV:-production}"
  echo "WEBAUTHN_RP_ID=${WEBAUTHN_RP_ID:-sovereign.nyc}"
  echo "WEBAUTHN_ORIGIN=${WEBAUTHN_ORIGIN:-https://sovereign.nyc}"
  # engineering-sync provider tokens (empty = that provider is skipped).
  echo "ENGINEERING_LINEAR_API_KEY=${ENGINEERING_LINEAR_API_KEY:-}"
  echo "ENGINEERING_JIRA_BASE_URL=${ENGINEERING_JIRA_BASE_URL:-}"
  echo "ENGINEERING_JIRA_EMAIL=${ENGINEERING_JIRA_EMAIL:-}"
  echo "ENGINEERING_JIRA_API_TOKEN=${ENGINEERING_JIRA_API_TOKEN:-}"
  echo "ENGINEERING_NOTION_TOKEN=${ENGINEERING_NOTION_TOKEN:-}"
  echo "ENGINEERING_NOTION_DATABASE_ID=${ENGINEERING_NOTION_DATABASE_ID:-}"
} > "$target"

# Echo the keys, never the values.
echo "Wrote $target with params: $(sed 's/=.*//' "$target" | paste -sd ',' - | sed 's/,/, /g')"
