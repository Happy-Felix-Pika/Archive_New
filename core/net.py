"""Адреса того, хто звертається."""
import ipaddress

from flask import request


def client_ip() -> str:
    """Заголовкам проксі віримо, лише коли запит справді прийшов від проксі
    (локальна адреса): інакше будь-хто підставив би в них що завгодно."""
    remote = request.remote_addr or ""
    try:
        ip = ipaddress.ip_address(remote)
        behind_proxy = ip.is_private or ip.is_loopback
    except ValueError:
        behind_proxy = False
    if behind_proxy:
        fwd = (request.headers.get("CF-Connecting-IP")
               or (request.headers.get("X-Forwarded-For") or "").split(",")[-1].strip())
        if fwd:
            return fwd[:64]
    return remote[:64]
