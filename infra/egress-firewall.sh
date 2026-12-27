#!/usr/bin/env bash
set -euo pipefail

# Host-level outbound egress restriction reference (run with sudo on production VM).
# Blocks arbitrary outbound connections from the backend host except DNS + allowlisted SaaS APIs.

ALLOWED_HOSTS=(
  "api.razorpay.com"
  "oauth2.googleapis.com"
  "www.googleapis.com"
  "generativelanguage.googleapis.com"
  "smtp.gmail.com"
)

echo "Applying strict outbound egress rules (dry-run print; review before applying with sudo)..."
echo "iptables -N PGPILOT_EGRESS 2>/dev/null || iptables -F PGPILOT_EGRESS"
echo "iptables -A PGPILOT_EGRESS -o lo -j ACCEPT"
echo "iptables -A PGPILOT_EGRESS -m state --state ESTABLISHED,RELATED -j ACCEPT"
echo "iptables -A PGPILOT_EGRESS -p udp --dport 53 -j ACCEPT"

for host in "${ALLOWED_HOSTS[@]}"; do
  ips=$(getent ahostsv4 "$host" | awk '{print $1}' | sort -u || true)
  for ip in $ips; do
    echo "iptables -A PGPILOT_EGRESS -d $ip -p tcp -m multiport --dports 443,587 -j ACCEPT  # $host"
  done
done

# Block cloud metadata SSRF targets explicitly
echo "iptables -A PGPILOT_EGRESS -d 169.254.169.254 -j DROP"
echo "iptables -A PGPILOT_EGRESS -j REJECT --reject-with icmp-port-unreachable"
