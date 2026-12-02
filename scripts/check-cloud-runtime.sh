#!/usr/bin/env bash
# Exercise Render's resource budget with disposable containers and isolated fixtures.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
stage=$(mktemp -d)
name="recipe-hub-runtime-$(basename "$stage" | tr '[:upper:]' '[:lower:]')"
network="$name-net"
mongo="$name-mongo"
api="$name-api"
node_image="node:$(cat .nvmrc | sed 's/^v//')-bookworm-slim"

cleanup() {
  docker rm -f -v "$api" "$mongo" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -rf -- "$stage"
}
trap cleanup EXIT

# Copy only package metadata and application modules. Keep environment files outside the mount.
mkdir -p "$stage/backend" "$stage/frontend"
cp package{,-lock}.json "$stage/"
cp backend/package.json "$stage/backend/"
cp frontend/package.json "$stage/frontend/"
cp -R backend/src "$stage/backend/"
cp -R shared "$stage/"
docker run --rm --user "$(id -u):$(id -g)" -e npm_config_cache=/tmp/npm \
  -e NODE_ENV=production -v "$stage:/app" -w /app "$node_image" \
  npx --yes npm@12.2.3 ci --no-audit --no-fund

docker network create "$network" >/dev/null
docker run -d --name "$mongo" --network "$network" --network-alias testdb mongo:8.0 >/dev/null
docker run -d --name "$api" --network "$network" -p 127.0.0.1::3000 \
  --memory=512m --memory-swap=512m --cpus=.5 --read-only --tmpfs /tmp \
  -v "$stage:/app:ro" -w /app -e NODE_ENV=test -e UV_THREADPOOL_SIZE=1 \
  -e NODE_OPTIONS=--max-old-space-size=256 -e MALLOC_ARENA_MAX=2 \
  -e DB_NAME=recipe-hub-test -e MONGODB_URI=mongodb://testdb:27017/recipe-hub-test \
  -e DB_TIMEOUT_MS=10000 -e HOST=0.0.0.0 -e PORT=3000 -e SMTP_ENABLED=false \
  -e MEDIA_PROVIDER=fake -e CLOUDINARY_FOLDER_MODE=dynamic -e IMAGE_DELIVERY_POLICY=authenticated \
  "$node_image" node backend/src/server.js >/dev/null

port=$(docker port "$api" 3000/tcp | cut -d: -f2)
await_status() {
  local path=$1 expected=$2 status
  for ((attempt=0; attempt<75; attempt++)); do
    status=$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$path" || true)
    if [[ "$status" == "$expected" ]]; then
      echo "$path $status"
      return 0
    fi
    sleep 1
  done
  echo "Expected $path to return $expected, observed $status" >&2
  return 1
}
await_status /health/ready 200
docker exec -i "$api" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import argon2 from 'argon2';
import sharp from 'sharp';
const hash = await argon2.hash('cold-start fixture');
assert(await argon2.verify(hash, 'cold-start fixture'));
const image = sharp({ create: { width: 8, height: 8, channels: 3, background: 'white' } });
assert((await image.png().toBuffer()).length > 0);
console.log('Argon2id and sharp OK');
JS
docker stop -t 10 "$mongo" >/dev/null
await_status /health/ready 503
await_status /health/live 200
docker start "$mongo" >/dev/null
await_status /health/ready 200
docker stats "$api" --no-stream --format 'Memory sample {{.MemUsage}}'
docker stop -t 10 "$api" >/dev/null
termination=$(docker inspect --format 'exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' "$api")
echo "$termination"
[[ "$termination" == 'exit=0 oom=false' ]]
