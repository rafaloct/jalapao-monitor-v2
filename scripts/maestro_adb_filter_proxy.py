#!/usr/bin/env python3
"""Filtered ADB-server proxy: expose ONLY one serial to Maestro/dadb discovery.

Usage: adb_filter_proxy2.py <serial> [listen_port] [real_port]
Offline serials (C/D) make dadb discovery return no devices at all, so
Maestro sees neither the healthy tablet. This proxy sits between Maestro
(redirected from 5037 via LD_PRELOAD, per-process only) and the real
single-owner adb server: host:devices/track-devices are filtered to the
target serial; transport to any other serial, host:kill and
host:connect/disconnect are refused. It never runs adb connect/kill-server
and does not touch the watchdog/forwarder owner.
"""
import socket, threading, sys

SERIAL = sys.argv[1]
LISTEN = ("127.0.0.1", int(sys.argv[2]) if len(sys.argv) > 2 else 15037)
REAL = ("127.0.0.1", int(sys.argv[3]) if len(sys.argv) > 3 else 5037)


def read_exact(s, n):
    b = b""
    while len(b) < n:
        c = s.recv(n - len(b))
        if not c:
            raise ConnectionError("eof")
        b += c
    return b


def read_cmd(s):
    hdr = read_exact(s, 4)
    return read_exact(s, int(hdr.decode(), 16)).decode()


def send_cmd(s, cmd):
    s.sendall(f"{len(cmd):04x}{cmd}".encode())


def read_status(s):
    st = read_exact(s, 4).decode()
    if st != "OKAY":
        try:
            n = int(read_exact(s, 4).decode(), 16)
            msg = read_exact(s, n)
        except Exception:
            msg = b""
        return st, msg
    return st, b""


def filter_payload(payload: bytes) -> bytes:
    lines = []
    for line in payload.decode(errors="replace").splitlines():
        parts = line.replace("\t", " ").split()
        if parts and parts[0] == SERIAL:
            lines.append(line)
    return ("\n".join(lines) + "\n").encode() if lines else b""


def pipe(a, b):
    try:
        while True:
            d = a.recv(65536)
            if not d:
                break
            b.sendall(d)
    except OSError:
        pass
    finally:
        for s in (a, b):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def fail(client, msg=b"filtered"):
    client.sendall(b"FAIL" + f"{len(msg):04x}".encode() + msg)


def handle(client):
    print(f"accept {client.getpeername()}", flush=True)
    try:
        cmd = read_cmd(client)
        print(f"cmd={cmd}", flush=True)
        if cmd in ("host:devices", "host:devices-l"):
            up = socket.create_connection(REAL, timeout=10)
            send_cmd(up, cmd)
            st, _ = read_status(up)
            if st != "OKAY":
                fail(client)
                return
            n = int(read_exact(up, 4).decode(), 16)
            out = filter_payload(read_exact(up, n))
            up.close()
            client.sendall(b"OKAY" + f"{len(out):04x}".encode() + out)
            print(f"devices filtered -> {out!r}", flush=True)
            return
        if cmd in ("host:track-devices", "host:track-devices-l"):
            up = socket.create_connection(REAL, timeout=10)
            send_cmd(up, cmd)
            st, _ = read_status(up)
            if st != "OKAY":
                fail(client)
                return
            client.sendall(b"OKAY")
            while True:
                n = int(read_exact(up, 4).decode(), 16)
                out = filter_payload(read_exact(up, n))
                client.sendall(f"{len(out):04x}".encode() + out)
        if cmd.startswith("host:transport:") and cmd != "host:transport:" + SERIAL:
            fail(client, b"filtered: only target tablet exposed")
            print("refused transport", cmd, flush=True)
            return
        if cmd == "host:kill" or cmd.startswith(("host:disconnect", "host:connect")):
            fail(client, b"filtered: forbidden")
            print("refused", cmd, flush=True)
            return
        if cmd == "host:transport-any":
            cmd = "host:transport:" + SERIAL
        up = socket.create_connection(REAL, timeout=10)
        send_cmd(up, cmd)
        threading.Thread(target=pipe, args=(client, up), daemon=True).start()
        pipe(up, client)
    except Exception as e:
        print(f"error {e}", flush=True)
    finally:
        try:
            client.close()
        except OSError:
            pass


srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(LISTEN)
srv.listen(32)
print(f"listening {LISTEN} serial={SERIAL} real={REAL}", flush=True)
while True:
    c, _ = srv.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
