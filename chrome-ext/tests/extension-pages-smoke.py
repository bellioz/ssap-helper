#!/usr/bin/env python3
"""Real-extension smoke test for options.html and popup.html over CDP.

Launches Edge/Chromium with --load-extension (remote debugging port written to
the temp profile), drives options.html and popup.html in the real extension
context, checks switch persistence via chrome.storage, verifies the disabled
master switch leaves a realoem.com fixture untouched, and reports JSON probe
results from the local smoke server. Exits non-zero on any failure.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import socket
import struct
import subprocess
import sys
import time
import urllib.request
from pathlib import Path


class WSError(Exception):
    pass


class CDPError(Exception):
    pass


class WebSocket:
    def __init__(self, url: str, timeout: float = 15.0):
        if not url.startswith("ws://"):
            raise WSError(f"unsupported websocket url: {url}")
        hostport, _, path = url[5:].partition("/")
        path = "/" + path
        if ":" in hostport:
            host, port_s = hostport.rsplit(":", 1)
            port = int(port_s)
        else:
            host, port = hostport, 80
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)
        self.buf = b""
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        request = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ).encode("ascii")
        self.sock.sendall(request)
        while b"\r\n\r\n" not in self.buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise WSError("connection closed during websocket handshake")
            self.buf += chunk
        head, self.buf = self.buf.split(b"\r\n\r\n", 1)
        status = head.split(b"\r\n", 1)[0]
        if b" 101 " not in status:
            raise WSError(f"websocket handshake failed: {status!r}")

    def _read_exact(self, count: int) -> bytes:
        while len(self.buf) < count:
            chunk = self.sock.recv(max(4096, count - len(self.buf)))
            if not chunk:
                raise WSError("websocket closed")
            self.buf += chunk
        out, self.buf = self.buf[:count], self.buf[count:]
        return out

    def _send_frame(self, opcode: int, payload: bytes = b"") -> None:
        header = bytearray([0x80 | opcode])
        length = len(payload)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header += struct.pack("!H", length)
        else:
            header.append(0x80 | 127)
            header += struct.pack("!Q", length)
        mask = os.urandom(4)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def send_text(self, text: str) -> None:
        self._send_frame(0x1, text.encode("utf-8"))

    def recv_text(self) -> str:
        chunks = []
        message_opcode = None
        while True:
            first, second = self._read_exact(2)
            fin = bool(first & 0x80)
            opcode = first & 0x0F
            masked = bool(second & 0x80)
            length = second & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._read_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._read_exact(8))[0]
            mask = self._read_exact(4) if masked else None
            payload = self._read_exact(length)
            if mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x9:
                self._send_frame(0xA, payload)
                continue
            if opcode == 0xA:
                continue
            if opcode == 0x8:
                raise WSError("websocket close frame")
            if opcode in (0x1, 0x2):
                message_opcode = opcode
                chunks = [payload]
            elif opcode == 0x0:
                chunks.append(payload)
            else:
                continue
            if fin:
                if message_opcode == 0x1:
                    return b"".join(chunks).decode("utf-8")
                chunks = []
                message_opcode = None

    def close(self) -> None:
        try:
            self._send_frame(0x8, b"")
        except Exception:
            pass
        try:
            self.sock.close()
        except Exception:
            pass


class CDP:
    def __init__(self, ws_url: str):
        self.ws = WebSocket(ws_url)
        self.seq = 0
        self.errors: list[str] = []

    def _record_event(self, msg: dict) -> None:
        method = msg.get("method")
        params = msg.get("params") or {}
        if method == "Runtime.exceptionThrown":
            details = params.get("exceptionDetails") or {}
            exc = details.get("exception") or {}
            text = exc.get("description") or details.get("text") or "uncaught exception"
            self.errors.append(f"exception: {text}")
        elif method == "Runtime.consoleAPICalled" and params.get("type") in ("error", "assert"):
            args = params.get("args") or []
            parts = []
            for arg in args:
                value = arg.get("value", arg.get("description", ""))
                parts.append(str(value))
            self.errors.append(f"console.{params.get('type')}: {' '.join(parts)}")

    def send(self, method: str, params: dict | None = None, timeout: float = 15.0):
        self.seq += 1
        req_id = self.seq
        message = {"id": req_id, "method": method}
        if params:
            message["params"] = params
        self.ws.send_text(json.dumps(message))
        old_timeout = self.ws.sock.gettimeout()
        self.ws.sock.settimeout(timeout)
        deadline = time.time() + timeout
        try:
            while time.time() < deadline:
                data = json.loads(self.ws.recv_text())
                if data.get("id") == req_id:
                    if "error" in data:
                        raise CDPError(f"{method}: {data['error']}")
                    return data.get("result") or {}
                self._record_event(data)
            raise WSError(f"timeout waiting for {method}")
        except socket.timeout as exc:
            raise WSError(f"timeout waiting for {method}") from exc
        finally:
            self.ws.sock.settimeout(old_timeout)

    def evaluate(self, expression: str, await_promise: bool = False, timeout: float = 10.0):
        result = self.send(
            "Runtime.evaluate",
            {
                "expression": expression,
                "returnByValue": True,
                "awaitPromise": await_promise,
            },
            timeout=timeout,
        )
        if "exceptionDetails" in result:
            details = result["exceptionDetails"]
            exc = details.get("exception") or {}
            text = exc.get("description") or details.get("text") or "evaluation failed"
            raise CDPError(f"evaluate: {text}")
        return (result.get("result") or {}).get("value")

    def close(self) -> None:
        self.ws.close()


class Checker:
    def __init__(self):
        self.failed = 0

    def check(self, name: str, condition: bool, detail: str = "") -> None:
        if condition:
            print(f"[OK]   pages: {name}")
        else:
            self.failed += 1
            print(f"[FAIL] pages: {name} {detail}")


def http_json(port: int, path: str):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(f"http://127.0.0.1:{port}{path}", timeout=5) as response:
        return json.loads(response.read().decode("utf-8"))


def extension_id_from_profile(profile: Path, extension: Path):
    wanted = os.path.normcase(os.path.normpath(str(extension)))
    for name in ("Secure Preferences", "Preferences"):
        prefs = profile / "Default" / name
        if not prefs.exists():
            continue
        try:
            data = json.loads(prefs.read_text(encoding="utf-8"))
        except Exception:
            continue
        settings = (data.get("extensions") or {}).get("settings") or {}
        for ext_id, info in settings.items():
            path = info.get("path") if isinstance(info, dict) else ""
            if path and os.path.normcase(os.path.normpath(path)) == wanted:
                return ext_id
    return ""


def compute_extension_id(extension: Path) -> str:
    path = os.path.normpath(os.path.abspath(str(extension)))
    digest = hashlib.sha256(path.encode("utf-16-le")).hexdigest()[:32]
    return "".join(chr(ord("a") + int(ch, 16)) for ch in digest)


def wait_for_extension_id(profile: Path, extension: Path, timeout: float = 15.0) -> str:
    deadline = time.time() + timeout
    while time.time() < deadline:
        ext_id = extension_id_from_profile(profile, extension)
        if ext_id:
            return ext_id
        time.sleep(0.1)
    return compute_extension_id(extension)


def wait_for(expression: str, desc: str, timeout: float = 10.0):
    def runner(cdp: CDP):
        deadline = time.time() + timeout
        last = ""
        while time.time() < deadline:
            try:
                value = cdp.evaluate(expression)
                if value:
                    return value
            except Exception as exc:
                last = str(exc)
            time.sleep(0.1)
        raise RuntimeError(f"timeout waiting for {desc} ({expression}): {last}")

    return runner


def navigate(cdp: CDP, url: str, ready: str, timeout: float = 10.0) -> None:
    # Mark the old document so the ready expression cannot match it before the
    # new navigation commits, even when navigating to the same URL.
    try:
        cdp.evaluate("window.__ssapSmokeOld = true")
    except Exception:
        pass
    cdp.send("Page.navigate", {"url": url})
    wait_for(f"!window.__ssapSmokeOld && ({ready})", f"page {url}", timeout)(cdp)


def storage_get(cdp: CDP, key: str):
    return cdp.evaluate(
        "new Promise(function (resolve) { chrome.storage.sync.get(null, function (s) { "
        f"resolve(s[{json.dumps(key)}]); }}); }})",
        await_promise=True,
    )


def wait_storage(cdp: CDP, key: str, expected, timeout: float = 8.0) -> None:
    deadline = time.time() + timeout
    last = "<unset>"
    while time.time() < deadline:
        try:
            value = storage_get(cdp, key)
            last = repr(value)
            if value == expected:
                return
        except Exception as exc:
            last = str(exc)
        time.sleep(0.1)
    raise RuntimeError(f"timeout waiting for storage {key}=={expected!r}, got {last}")


def click(cdp: CDP, element_id: str) -> None:
    cdp.evaluate(
        "(function () { var el = document.getElementById("
        f"{json.dumps(element_id)}); if (!el) throw new Error('missing element ' + "
        f"{json.dumps(element_id)}); el.click(); return true; }})()"
    )


def read_result(results_dir: Path, name: str, timeout: float = 12.0):
    path = results_dir / f"{name}.json"
    deadline = time.time() + timeout
    while time.time() < deadline:
        if path.exists():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                pass
        time.sleep(0.1)
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", required=True)
    parser.add_argument("--extension", required=True)
    parser.add_argument("--port", required=True, type=int)
    parser.add_argument("--results-dir", required=True)
    parser.add_argument("--profile", required=True)
    parser.add_argument("--log-dir", required=True)
    args = parser.parse_args()

    extension = Path(args.extension).resolve()
    results_dir = Path(args.results_dir)
    profile = Path(args.profile)
    log_dir = Path(args.log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    profile.mkdir(parents=True, exist_ok=True)

    manifest = json.loads((extension / "manifest.json").read_text(encoding="utf-8"))
    settings = json.loads((extension / "settings.json").read_text(encoding="utf-8"))
    version_label = "v" + str(manifest.get("version", ""))

    stdout_path = log_dir / "pages-stdout.txt"
    stderr_path = log_dir / "pages-stderr.txt"
    stdout_file = open(stdout_path, "wb")
    stderr_file = open(stderr_path, "wb")
    args_line = [
        args.browser,
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--remote-debugging-port=0",
        "--remote-allow-origins=*",
        f"--user-data-dir={profile}",
        f"--disable-extensions-except={extension}",
        f"--load-extension={extension}",
        "--host-resolver-rules=MAP www.realoem.com 127.0.0.1, MAP dec.vin 127.0.0.1, MAP bimmer.work 127.0.0.1",
        "--enable-logging=stderr",
        "about:blank",
    ]
    proc = subprocess.Popen(args_line, stdout=stdout_file, stderr=stderr_file)
    cdp = None
    checker = Checker()
    try:
        port_file = profile / "DevToolsActivePort"
        deadline = time.time() + 20.0
        while not port_file.exists():
            if proc.poll() is not None:
                raise RuntimeError("browser exited before DevTools port file appeared")
            if time.time() > deadline:
                raise RuntimeError("DevToolsActivePort was not written")
            time.sleep(0.1)
        lines = port_file.read_text(encoding="utf-8").splitlines()
        debug_port = int(lines[0].strip())

        ext_id = wait_for_extension_id(profile, extension)
        if not ext_id:
            raise RuntimeError("could not determine unpacked extension id")

        targets = []
        for _ in range(50):
            try:
                targets = http_json(debug_port, "/json/list")
            except Exception:
                targets = []
            if any(t.get("type") == "page" and t.get("webSocketDebuggerUrl") for t in targets):
                break
            time.sleep(0.1)
        pages = [t for t in targets if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]
        if not pages:
            raise RuntimeError("no debuggable page target found")
        cdp = CDP(pages[0]["webSocketDebuggerUrl"])
        cdp.send("Runtime.enable")
        cdp.send("Page.enable")

        base = f"chrome-extension://{ext_id}"
        options_url = base + "/options.html"
        popup_url = base + "/popup.html"
        tabs = settings.get("tabs") or []
        defaults = settings.get("defaults") or {}
        expected_titles = "|".join(tab.get("title", tab.get("id", "")) for tab in tabs)
        expected_switch_ids = []
        expected_site_ids = []
        expected_site_titles = []
        for tab in tabs:
            if tab.get("masterKey"):
                expected_switch_ids.append(tab["masterKey"])
                expected_site_ids.append(tab["masterKey"])
                expected_site_titles.append(tab.get("title", tab.get("id", "")))
            for section in tab.get("sections") or []:
                for row in section.get("rows") or []:
                    if row.get("key"):
                        expected_switch_ids.append(row["key"])

        # 1. Options page in the real extension.
        navigate(cdp, options_url, "document.querySelectorAll('#tabs .tab').length === " + str(len(tabs)))
        wait_for("document.getElementById('master').checked === true", "options defaults rendered", 8)(cdp)
        checker.check(
            "options: version label",
            cdp.evaluate("document.getElementById('ver').textContent") == version_label,
            str(cdp.evaluate("document.getElementById('ver').textContent")),
        )
        titles = cdp.evaluate(
            "Array.prototype.map.call(document.querySelectorAll('#tabs .tab'), function (b) { return b.textContent; }).join('|')"
        )
        checker.check("options: site tabs match settings.json", titles == expected_titles, str(titles))
        panels = cdp.evaluate("document.querySelectorAll('#panels .tab-panel').length")
        checker.check("options: one panel per tab", panels == len(tabs), str(panels))
        switch_check = cdp.evaluate(
            "(function () { var ids = " + json.dumps(expected_switch_ids) + ";"
            " var defaults = " + json.dumps(defaults) + ";"
            " for (var i = 0; i < ids.length; i++) {"
            "   var el = document.getElementById(ids[i]);"
            "   if (!el || !el.checked || el.disabled) return ids[i];"
            " } return 'ok'; })()"
        )
        checker.check("options: every switch rendered and on by default", switch_check == "ok", str(switch_check))
        checker.check(
            "options: theme toggle rendered light by default",
            cdp.evaluate(
                "!!document.getElementById('theme') && document.documentElement.getAttribute('data-theme') === 'light' && !document.getElementById('theme').checked"
            ),
        )
        checker.check(
            "options: reset button disabled at defaults",
            cdp.evaluate("!!document.getElementById('reset') && document.getElementById('reset').disabled === true"),
        )
        checker.check(
            "options: reset button sits in header next to theme toggle",
            cdp.evaluate(
                "(function () {"
                " var r = document.getElementById('reset');"
                " var t = document.getElementById('theme');"
                " if (!r || !t) return false;"
                " var rc = r.closest('.head-controls');"
                " return !!rc && rc === t.closest('.head-controls') && rc.closest('.head') !== null;"
                " })()"
            ),
        )

        click(cdp, "tab-decvin")
        checker.check(
            "options: tab click switches panels",
            cdp.evaluate(
                "document.getElementById('tab-decvin').getAttribute('aria-selected') === 'true' &&"
                " document.getElementById('panel-decvin').hidden === false &&"
                " document.getElementById('panel-realoem').hidden === true"
            ),
        )
        navigate(cdp, options_url + "?tab=bimmerwork", "document.querySelectorAll('#tabs .tab').length === " + str(len(tabs)))
        wait_for(
            "document.getElementById('tab-bimmerwork').getAttribute('aria-selected') === 'true' &&"
            " document.getElementById('panel-bimmerwork').hidden === false &&"
            " document.getElementById('panel-realoem').hidden === true",
            "options ?tab=bimmerwork selects tab",
            8,
        )(cdp)
        checker.check("options: ?tab=bimmerwork selects initial tab", True)

        # 2. Switch change persists through chrome.storage and page reload.
        navigate(cdp, options_url, "document.querySelectorAll('#tabs .tab').length === " + str(len(tabs)))
        wait_for("document.getElementById('clean').checked === true", "clean default on", 8)(cdp)
        click(cdp, "clean")
        wait_for("document.getElementById('clean').checked === false", "clean unchecked in UI")(cdp)
        wait_storage(cdp, "clean", False)
        checker.check("options: clean toggle written to chrome.storage", True)
        wait_for("document.getElementById('reset').disabled === false", "reset enabled after change", 8)(cdp)
        checker.check("options: reset button enabled after change", True)
        navigate(cdp, options_url, "document.querySelectorAll('#tabs .tab').length === " + str(len(tabs)))
        wait_for("document.getElementById('clean').checked === false", "clean persisted after reload", 8)(cdp)
        checker.check("options: clean toggle persists after reload", True)

        # 3. Master off, checked on a real fixture with real content scripts.
        click(cdp, "master")
        wait_for("document.getElementById('master').checked === false", "master unchecked in UI")(cdp)
        wait_storage(cdp, "master", False)
        wait_for(
            "document.getElementById('clean').disabled === true &&"
            " document.getElementById('realoem_master').disabled === true",
            "options disable switches when master is off",
            8,
        )(cdp)
        checker.check("options: master off disables site switches", True)

        fixture_off = f"http://www.realoem.com:{args.port}/bmw/enUS/showparts-disabled.html"
        navigate(cdp, fixture_off, "document.readyState === 'complete'")
        off_result = read_result(results_dir, "showparts-off", 12)
        checker.check("disabled page: result received", off_result is not None)
        if off_result:
            checker.check(
                "disabled page: gate ready with css/catalog off",
                off_result.get("ready") == "on"
                and off_result.get("css") == "off"
                and off_result.get("catalog") == "off",
                json.dumps(off_result, ensure_ascii=False),
            )
            checker.check(
                "disabled page: ads and styles stay off",
                off_result.get("slot") != "none"
                and off_result.get("cloaked") != "none"
                and off_result.get("styles") is False,
                json.dumps(off_result, ensure_ascii=False),
            )
            checker.check(
                "disabled page: content script skipped",
                off_result.get("ssap") == "undefined"
                and off_result.get("links") == 1
                and off_result.get("spans") == 0
                and off_result.get("btns") == 0
                and off_result.get("yes") == 0,
                json.dumps(off_result, ensure_ascii=False),
            )

        # 4. Popup reflects stored master state and can re-enable it.
        navigate(cdp, popup_url, "!!document.getElementById('master') && document.getElementById('ver').textContent.length > 0")
        wait_for("document.getElementById('master').checked === false", "popup reads master off", 8)(cdp)
        checker.check(
            "popup: controls and version rendered",
            cdp.evaluate("document.getElementById('ver').textContent") == version_label
            and cdp.evaluate("!!document.getElementById('settings') && !!document.getElementById('generations')"),
        )
        checker.check(
            "popup: Escape invokes window.close",
            cdp.evaluate(
                "(function () {"
                " var original = window.close;"
                " var patched = false;"
                " var calls = 0;"
                " var stub = function () { calls++; };"
                " try { window.close = stub; patched = window.close === stub; } catch (e) {}"
                " if (!patched) {"
                "   try { Object.defineProperty(window, 'close', { configurable: true, writable: true, value: stub });"
                "         patched = window.close === stub; } catch (e) {}"
                " }"
                " if (patched) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));"
                " var ok = patched && calls === 1;"
                " try { window.close = original; } catch (e) {}"
                " return ok;"
                " })()"
            ),
        )
        checker.check(
            "popup: master off shows hint",
            cdp.evaluate("document.getElementById('hint').textContent.length > 0"),
        )
        checker.check(
            "popup: quick site switches render disabled under master off",
            cdp.evaluate(
                "(function () {"
                " var box = document.getElementById('site-switches');"
                " var inputs = Array.prototype.slice.call(box.querySelectorAll('input.switch'));"
                " var names = Array.prototype.map.call(box.querySelectorAll('.site-switch-name'),"
                "   function (el) { return el.textContent; }).join('|');"
                f" return inputs.map(function (i) {{ return i.id; }}).join('|') === {json.dumps('|'.join(expected_site_ids))} &&"
                f" names === {json.dumps('|'.join(expected_site_titles))} &&"
                " box.classList.contains('is-off') && box.getAttribute('role') === 'group' &&"
                f" inputs.length === {len(expected_site_ids)} && inputs.every(function (i) {{ return i.disabled; }});"
                " })()"
            ),
        )
        click(cdp, "master")
        wait_for("document.getElementById('master').checked === true", "popup master on")(cdp)
        wait_storage(cdp, "master", True)
        checker.check("popup: master toggle writes chrome.storage", True)
        checker.check(
            "popup: hint clears when master is on",
            cdp.evaluate("document.getElementById('hint').textContent === ''"),
        )
        wait_for(
            "Array.prototype.every.call(document.querySelectorAll('#site-switches input.switch'),"
            " function (i) { return !i.disabled && i.checked; })",
            "popup site switches enabled",
            8,
        )(cdp)
        checker.check(
            "popup: master on re-enables site switches",
            cdp.evaluate("!document.getElementById('site-switches').classList.contains('is-off')"),
        )
        click(cdp, "realoem_master")
        wait_storage(cdp, "realoem_master", False)
        wait_for(
            "!document.getElementById('realoem_master').checked &&"
            " document.getElementById('decvin_master').checked &&"
            " document.getElementById('bimmerwork_master').checked &&"
            " document.getElementById('hint').textContent.indexOf('realoem.com') !== -1",
            "popup realoem quick switch",
            8,
        )(cdp)
        checker.check("popup: quick site switch persists and shows hint", True)

        navigate(cdp, options_url, "document.querySelectorAll('#tabs .tab').length === " + str(len(tabs)))
        wait_for(
            "document.getElementById('master').checked === true &&"
            " document.getElementById('clean').checked === false &&"
            " document.getElementById('realoem_master').checked === false",
            "options reflects popup master, clean and site changes",
            8,
        )(cdp)
        checker.check("options: picks up popup master change and saved clean off", True)
        checker.check(
            "options: quick realoem switch disables only its features",
            cdp.evaluate(
                "document.querySelector('#panel-realoem .site-features').classList.contains('is-off') &&"
                " document.getElementById('clean').disabled === true &&"
                " document.querySelector('#panel-decvin .site-features').classList.contains('is-off') === false &&"
                " document.getElementById('decvin_search').disabled === false"
            ),
        )

        # 5. Reset restores defaults in storage and UI.
        reset_label = cdp.evaluate("document.getElementById('reset').textContent")
        normal_hint = cdp.evaluate("document.getElementById('hint').textContent")
        click(cdp, "reset")
        wait_for("document.getElementById('reset').classList.contains('is-confirm')", "reset armed", 8)(cdp)
        checker.check(
            "options: first reset click only asks for confirmation",
            storage_get(cdp, "clean") is False
            and cdp.evaluate("document.getElementById('reset').disabled === false")
            and cdp.evaluate("document.getElementById('hint').textContent.length > 0"),
        )
        time.sleep(3.2)
        wait_for(
            "!document.getElementById('reset').classList.contains('is-confirm') &&"
            f" document.getElementById('reset').textContent === {json.dumps(reset_label)} &&"
            " document.getElementById('reset').disabled === false &&"
            f" (document.getElementById('hint').textContent === '' || document.getElementById('hint').textContent === {json.dumps(normal_hint)})",
            "reset confirmation expires after timeout",
            12,
        )(cdp)
        checker.check(
            "options: reset confirmation expires after 3 s without changes",
            storage_get(cdp, "clean") is False,
        )
        click(cdp, "reset")
        wait_for("document.getElementById('reset').classList.contains('is-confirm')", "reset armed again", 8)(cdp)
        click(cdp, "reset")
        wait_storage(cdp, "clean", True)
        wait_for(
            "document.getElementById('master').checked === true &&"
            " document.getElementById('clean').checked === true &&"
            " document.getElementById('reset').disabled === true &&"
            " !document.getElementById('reset').classList.contains('is-confirm')",
            "reset completes",
            8,
        )(cdp)
        reset_check = cdp.evaluate(
            "(function () { var ids = " + json.dumps(expected_switch_ids) + ";"
            " for (var i = 0; i < ids.length; i++) {"
            "   var el = document.getElementById(ids[i]);"
            "   if (!el || !el.checked || el.disabled) return ids[i];"
            " } return 'ok'; })()"
        )
        checker.check("options: reset restores all defaults", reset_check == "ok", str(reset_check))
        checker.check(
            "options: reset shows confirmation hint",
            cdp.evaluate("document.getElementById('hint').textContent.length > 0"),
        )

        # 6. Generations reference page in the real extension.
        generations_url = base + "/generations.html"
        navigate(cdp, generations_url, "document.querySelectorAll('#gen-rows .gen-row').length > 0")
        wait_for(
            "document.querySelectorAll('#gen-rows .gen-row').length === 443 &&"
            " document.querySelectorAll('#gen-rows .gen-group').length === 173",
            "generations dataset rendered",
            10,
        )(cdp)
        checker.check(
            "generations: dataset rendered and counted",
            "443" in (cdp.evaluate("document.getElementById('gen-count').textContent") or ""),
        )
        checker.check(
            "generations: version label",
            cdp.evaluate("document.getElementById('gen-ver').textContent") == version_label,
            str(cdp.evaluate("document.getElementById('gen-ver').textContent")),
        )
        checker.check(
            "generations: year selector populated for 1975-2026",
            cdp.evaluate(
                "(function () { var o = document.getElementById('gen-year').options;"
                " return o.length === 53 && o[0].value === '' && o[1].value === '2026' &&"
                " o[o.length - 1].value === '1975'; })()"
            ),
        )
        checker.check(
            "generations: search shortcut focuses input",
            cdp.evaluate(
                "(function () { var s = document.getElementById('gen-search');"
                " s.blur();"
                " var ev = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });"
                " document.body.dispatchEvent(ev);"
                " return document.activeElement === s && ev.defaultPrevented &&"
                " s.getAttribute('aria-keyshortcuts') === '/ Control+K'; })()"
            ),
        )

        # Search, clear, empty state and reset filters.
        cdp.evaluate(
            "(function () { var el = document.getElementById('gen-search');"
            " el.value = 'G05'; el.dispatchEvent(new Event('input', { bubbles: true })); })()"
        )
        g05_count = cdp.evaluate("window.SSAP_GENERATIONS.visibleCount()")
        checker.check(
            "generations: search G05 filters rows",
            0 < (g05_count or 0) < 443 and
            "443" in (cdp.evaluate("document.getElementById('gen-count').textContent") or "") and
            cdp.evaluate("!document.getElementById('gen-search-clear').hidden") and
            cdp.evaluate("document.querySelectorAll('#gen-rows .gen-group[hidden]').length > 0"),
            str(g05_count),
        )
        checker.check(
            "generations: search highlights visible matches only",
            cdp.evaluate(
                "(function () {"
                " var marks = document.querySelectorAll('#gen-rows .roe-dv-match');"
                " var hidden = document.querySelectorAll('#gen-rows [hidden] .roe-dv-match');"
                " return marks.length > 0 && hidden.length === 0 &&"
                " Array.prototype.some.call(marks, function (m) { return m.textContent.toUpperCase() === 'G05'; });"
                " })()"
            ),
        )
        click(cdp, "gen-search-clear")
        wait_for("window.SSAP_GENERATIONS.visibleCount() === 443", "search clear", 8)(cdp)
        checker.check(
            "generations: clear search restores rows",
            cdp.evaluate("document.getElementById('gen-search').value === '' && document.getElementById('gen-search-clear').hidden === true"),
        )
        checker.check(
            "generations: clear search removes highlights",
            cdp.evaluate("document.querySelectorAll('#gen-rows .roe-dv-match').length === 0"),
        )
        cdp.evaluate(
            "(function () { var el = document.getElementById('gen-search');"
            " el.value = 'zzzz'; el.dispatchEvent(new Event('input', { bubbles: true })); })()"
        )
        wait_for("window.SSAP_GENERATIONS.visibleCount() === 0", "empty search result", 8)(cdp)
        checker.check(
            "generations: empty state shown and reset restores rows",
            cdp.evaluate("document.getElementById('gen-empty').hidden === false"),
        )
        click(cdp, "gen-reset")
        wait_for("window.SSAP_GENERATIONS.visibleCount() === 443", "reset filters", 8)(cdp)
        checker.check(
            "generations: reset filters clears input and empty state",
            cdp.evaluate("document.getElementById('gen-search').value === '' && document.getElementById('gen-empty').hidden === true"),
        )

        # Year and series chips.
        cdp.evaluate(
            "(function () { var el = document.getElementById('gen-year');"
            " el.value = '2010'; el.dispatchEvent(new Event('change', { bubbles: true })); })()"
        )
        year_count = cdp.evaluate("window.SSAP_GENERATIONS.visibleCount()")
        checker.check(
            "generations: year filter narrows rows",
            0 < (year_count or 0) < 443 and
            str(year_count) in (cdp.evaluate("document.getElementById('gen-count').textContent") or ""),
            str(year_count),
        )
        cdp.evaluate(
            "(function () { var el = document.getElementById('gen-year');"
            " el.value = ''; el.dispatchEvent(new Event('change', { bubbles: true })); })()"
        )
        wait_for("window.SSAP_GENERATIONS.visibleCount() === 443", "year clear", 8)(cdp)
        cdp.evaluate("document.querySelector('.gen-chip[data-series=\"X\"]').click()")
        series_count = cdp.evaluate("window.SSAP_GENERATIONS.visibleCount()")
        checker.check(
            "generations: series chip filters rows",
            0 < (series_count or 0) < 443 and
            cdp.evaluate(
                "document.querySelector('.gen-chip[data-series=\"X\"]').classList.contains('is-active') &&"
                " document.querySelector('.gen-chip[data-series=\"X\"]').getAttribute('aria-pressed') === 'true' &&"
                " document.querySelector('.gen-chip[data-series=\"all\"]').classList.contains('is-active') === false"
            ),
            str(series_count),
        )
        cdp.evaluate("document.querySelector('.gen-chip[data-series=\"all\"]').click()")
        wait_for("window.SSAP_GENERATIONS.visibleCount() === 443", "series clear", 8)(cdp)

        # Metric/imperial units and theme toggle.
        metric_power = cdp.evaluate("document.querySelector('.gen-power').textContent")
        checker.check(
            "generations: metric units by default",
            cdp.evaluate("document.getElementById('gen-units').getAttribute('aria-pressed') === 'false'")
            and "\u041d\u00b7\u043c" in (metric_power or "")
            and "lb-ft" not in (metric_power or ""),
            str(metric_power),
        )
        click(cdp, "gen-units")
        wait_for(
            "document.getElementById('gen-units').getAttribute('aria-pressed') === 'true'",
            "imperial units enabled",
            8,
        )(cdp)
        imperial_power = cdp.evaluate("document.querySelector('.gen-power').textContent")
        checker.check(
            "generations: imperial units switch power text",
            "lb-ft" in (imperial_power or "")
            and "\u041d\u00b7\u043c" not in (imperial_power or "")
            and cdp.evaluate("localStorage.getItem('ssap.bmw.units') === 'imperial'"),
            str(imperial_power),
        )
        click(cdp, "gen-units")
        wait_for(
            "document.getElementById('gen-units').getAttribute('aria-pressed') === 'false'",
            "metric units restored",
            8,
        )(cdp)
        checker.check(
            "generations: metric units restore original text",
            cdp.evaluate("document.querySelector('.gen-power').textContent") == metric_power
            and cdp.evaluate("localStorage.getItem('ssap.bmw.units') === 'metric'"),
        )

        checker.check(
            "generations: theme starts light",
            cdp.evaluate(
                "document.documentElement.getAttribute('data-theme') === 'light' && !document.getElementById('theme').checked"
            ),
        )
        click(cdp, "theme")
        wait_for(
            "document.documentElement.getAttribute('data-theme') === 'dark' && document.getElementById('theme').checked === true",
            "generations dark theme",
            8,
        )(cdp)
        wait_storage(cdp, "theme", "dark")
        checker.check(
            "generations: dark theme persisted",
            cdp.evaluate("localStorage.getItem('ssap_theme') === 'dark'"),
        )
        click(cdp, "theme")
        wait_for(
            "document.documentElement.getAttribute('data-theme') === 'light' && document.getElementById('theme').checked === false",
            "generations light theme",
            8,
        )(cdp)
        wait_storage(cdp, "theme", "light")
        checker.check("generations: theme toggles back to light", True)

        # 7. Popup "Generations BMW" button opens the page in a real new tab.
        navigate(cdp, popup_url, "!!document.getElementById('generations')")
        before_ids = {
            target.get("id")
            for target in http_json(debug_port, "/json/list")
            if target.get("type") == "page"
        }
        click(cdp, "generations")
        gen_target = None
        deadline = time.time() + 8.0
        while time.time() < deadline:
            try:
                targets = http_json(debug_port, "/json/list")
            except Exception:
                targets = []
            for target in targets:
                if (
                    target.get("type") == "page"
                    and target.get("id") not in before_ids
                    and (target.get("url") or "").startswith(generations_url)
                ):
                    gen_target = target
                    break
            if gen_target:
                break
            time.sleep(0.1)
        checker.check(
            "popup: Generations BMW button opens generations.html tab",
            gen_target is not None,
            str(targets)[:200] if not gen_target else "",
        )

        if cdp.errors:
            checker.check(
                "no console errors or uncaught exceptions",
                False,
                " | ".join(cdp.errors[:3]),
            )
        else:
            checker.check("no console errors or uncaught exceptions", True)
    except Exception as exc:
        checker.check("pages session completed", False, str(exc))
    finally:
        if cdp is not None:
            cdp.close()
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        else:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except Exception:
                proc.kill()
        stdout_file.close()
        stderr_file.close()

    if checker.failed:
        print(f"PAGES SMOKE FAILED: {checker.failed}")
        return 1
    print("PAGES SMOKE PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
