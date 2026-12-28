#!/bin/sh
# Runs at container start (the Nginx image executes everything in /docker-entrypoint.d/).
# Writes the /api/ rule, so one image fits both environments:
#   local: BACKEND_UPSTREAM=http://backend:3000 -> Nginx forwards /api/ to the backend
#   AWS:   BACKEND_UPSTREAM is not set          -> the load balancer routes /api/ itself
set -eu

# ".inc", not ".conf": Nginx loads every *.conf here at the top level, where a
# "location" block is not allowed. default.conf includes this file in the right place.
output=/etc/nginx/conf.d/api-proxy.inc

if [ -z "${BACKEND_UPSTREAM:-}" ]; then
  echo "BACKEND_UPSTREAM is not set: /api/ proxy disabled"
  # Without this rule /api/ would receive index.html, which hides routing mistakes.
  echo 'location /api/ { return 404; }' > "$output"
  exit 0
fi

# DNS server of this container (Docker's internal DNS), taken from the system settings.
resolver=$(awk '$1 == "nameserver" { print $2; exit }' /etc/resolv.conf)

echo "Proxying /api/ to $BACKEND_UPSTREAM"

# In the text below, \$name is an Nginx variable and $name is filled in by this script.
cat > "$output" <<EOF
location /api/ {
  # Nginx normally looks up a host name once, at startup, and would keep using the old
  # address after the backend container is recreated. Putting the address in a variable
  # makes it look the name up again, at most every 10 seconds.
  resolver $resolver valid=10s;
  set \$backend_upstream $BACKEND_UPSTREAM;
  proxy_pass \$backend_upstream;

  # Tell the backend about the original request; otherwise it only sees Nginx.
  proxy_set_header Host \$http_host;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto \$scheme;

  # Fail quickly when the backend is down.
  proxy_connect_timeout 5s;
}
EOF
