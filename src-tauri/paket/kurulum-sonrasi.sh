#!/bin/sh
# Terazi izni bilgisayarı yeniden başlatmadan geçerli olsun.
set -e
if [ "$1" = "configure" ] && command -v udevadm >/dev/null 2>&1; then
    udevadm control --reload || true
    udevadm trigger --subsystem-match=tty || true
fi
exit 0
