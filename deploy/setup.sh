#!/usr/bin/env bash
# Runs on the server (Ubuntu), sent there by "Put Doom on Oracle.bat". The first run asks for the owner's email and
# password; later runs only update the Studio. Accounts, posts and videos live in the "doom_data" volume and stay.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null; then
  echo "== Installing Docker (from Ubuntu's own packages)"
  sudo apt-get update -q && sudo apt-get install -yq docker.io docker-compose-v2 docker-buildx
fi

if [ ! -f .env ]; then
  ip=$(curl -4fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
  own="${ip//./-}.sslip.io"
  echo; echo "Web name of your Studio. Press Enter for the free one: $own"
  read -rp "Name: " site; site=${site:-$own}
  read -rp "Owner's email: " email
  while :; do
    read -rsp "Owner's password (12 or more characters, not shown): " p1; echo
    read -rsp "The same password again: " p2; echo
    if [ "$p1" != "$p2" ]; then echo "The two are different."; elif [ ${#p1} -lt 12 ]; then echo "Too short."; elif [[ "$p1" == *\'* ]]; then echo "Leave out the ' sign."; else break; fi
  done
  (umask 077; { echo "SITE='$site'"; echo "DOOM_STUDIO_ADDRESSES='https://$site'"; echo "DOOM_STUDIO_PUBLIC_URL='https://$site'"
    echo "DOOM_STUDIO_ADMIN_EMAIL='$email'"; echo "DOOM_STUDIO_ADMIN_PASSWORD='$p1'"; } > .env)
fi

echo "== Building and starting. The first time takes a while: it fetches the browser, voices and models."
sudo docker compose --env-file .env up -d --build --remove-orphans
sudo docker image prune -f >/dev/null

# A backup every night at 02:30, the last seven kept.
chmod +x backup.sh
echo "30 2 * * * root $(pwd)/backup.sh >/var/log/doom-backup.log 2>&1" | sudo tee /etc/cron.d/doom-backup >/dev/null

site=$(sed -n "s/^SITE='\(.*\)'/\1/p" .env)
echo "== Waiting for the Studio"
for _ in $(seq 60); do
  if curl -fsS --max-time 5 "https://$site/api/health" >/dev/null 2>&1; then echo; echo "Doom is ready: https://$site"; exit 0; fi
  sleep 5
done
echo; echo "It does not answer at https://$site yet."
if [ "$(sudo docker inspect -f '{{.State.Health.Status}}' doom-studio-1 2>/dev/null)" = healthy ]; then
  echo "The Studio itself runs. Open ports 80 and 443 in Oracle: Networking > Virtual cloud networks > your network > Security > Ingress rules."
else echo "Its last messages:"; sudo docker compose logs --tail 30 studio; fi
exit 1
