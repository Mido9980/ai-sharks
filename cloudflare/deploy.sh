#!/usr/bin/env bash
# One-command deploy for EASY CHAT on Cloudflare.
set -e
cd "$(dirname "$0")"
command -v wrangler >/dev/null || npm i -g wrangler
echo "1) Login"; wrangler login
echo "2) Create KV (copy the id into wrangler.toml)"; wrangler kv namespace create CREDITS || true
echo "3) Secrets"; wrangler secret put AI_KEY; wrangler secret put ADMIN_PASSWORD
echo "4) Deploy"; wrangler deploy
