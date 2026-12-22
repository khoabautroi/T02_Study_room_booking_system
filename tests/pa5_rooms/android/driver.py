"""W3C client for a dedicated Android emulator running Expo Go."""

import base64
import os
import re
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET
from contextlib import contextmanager
from pathlib import Path

import httpx
from qa_runtime import write_json


class Droid:
    def __init__(self, args):
        if not re.fullmatch(r"emulator-[0-9]+", args.device):
            raise ValueError(
                "Use a dedicated Android emulator. Physical devices are not supported."
            )
        sdk = os.getenv("ANDROID_HOME") or os.getenv("ANDROID_SDK_ROOT")
        binary = "adb.exe" if os.name == "nt" else "adb"
        self.exe = Path(sdk) / "platform-tools" / binary if sdk else shutil.which("adb")
        if not self.exe or not Path(self.exe).is_file():
            raise RuntimeError("Set ANDROID_HOME or add adb to PATH.")
        self.args = args
        self.out = args.out
        self.id = None

    def adb(self, *args):
        return subprocess.check_output(
            [str(self.exe), "-s", self.args.device, *args],
            encoding="utf8",
            errors="replace",
            timeout=55,
        ).strip()

    def check_device(self):
        actual = self.adb("emu", "avd", "name").splitlines()[0].strip()
        if actual != self.args.avd:
            raise RuntimeError("Emulator name does not match --avd.")
        if self.adb("shell", "date", "+%z") != "+0700":
            raise RuntimeError("Use a dedicated emulator with the library time zone (UTC+7).")

    @contextmanager
    def session(self):
        self.check_device()
        caps = {
            "platformName": "Android",
            "appium:automationName": "UiAutomator2",
            "appium:udid": self.args.device,
            "appium:deviceName": self.args.avd,
            "appium:noReset": True,
            "appium:autoLaunch": False,
            "appium:newCommandTimeout": 300,
            "appium:adbExecTimeout": 90000,
            "appium:uiautomator2ServerInstallTimeout": 100000,
            "appium:uiautomator2ServerLaunchTimeout": 110000,
        }
        with httpx.Client(
            base_url=f"http://127.0.0.1:{self.args.appium_port}", trust_env=False, timeout=180
        ) as web:
            self.web = web
            resp = web.post(
                "/session", json={"capabilities": {"alwaysMatch": caps, "firstMatch": [{}]}}
            )
            resp.raise_for_status()
            result = resp.json()["value"]
            self.id = result["sessionId"]
            port = f"tcp:{self.args.metro_port}"
            created = False
            try:
                dev = result["capabilities"]
                write_json(
                    self.out / "android-device.json",
                    {
                        k: dev[k]
                        for k in (
                            "platformName",
                            "automationName",
                            "platformVersion",
                            "deviceApiLevel",
                            "deviceScreenSize",
                            "deviceScreenDensity",
                        )
                        if k in dev
                    },
                )
                self.call(
                    "POST",
                    "/appium/settings",
                    {"settings": {"waitForIdleTimeout": 350, "waitForSelectorTimeout": 550}},
                )
                mappings = [
                    line.split()[-2:] for line in self.adb("reverse", "--list").splitlines()
                ]
                if [port, port] not in mappings:
                    self.adb("reverse", "--no-rebind", port, port)
                    created = True
                yield self
            finally:
                try:
                    if created:
                        self.adb("reverse", "--remove", port)
                finally:
                    web.delete("/session/" + self.id).raise_for_status()

    def open(self):
        link = f"exp://127.0.0.1:{self.args.metro_port}"
        self.adb(
            "shell",
            "am",
            "start",
            "-W",
            "-a",
            "android.intent.action.VIEW",
            "-d",
            link,
            "host.exp.exponent",
        )

    def set_clock(self, instant):
        self.check_device()
        self.adb("shell", "settings", "put", "global", "auto_time", "0")
        self.adb("shell", "cmd", "alarm", "set-time", str(int(instant.timestamp() * 1000)))
        actual = int(self.adb("shell", "date", "+%s"))
        if abs(actual - int(instant.timestamp())) >= 12:
            raise RuntimeError("The dedicated QA emulator must allow setting its test clock.")

    @contextmanager
    def test_clock(self):
        self.check_device()
        mode = self.adb("shell", "settings", "get", "global", "auto_time")
        start = int(self.adb("shell", "date", "+%s"))
        before = time.monotonic()
        try:
            yield
        finally:
            self.check_device()
            try:
                restored = int((start + time.monotonic() - before) * 1000)
                self.adb("shell", "cmd", "alarm", "set-time", str(restored))
            finally:
                if mode == "null":
                    self.adb("shell", "settings", "delete", "global", "auto_time")
                else:
                    self.adb("shell", "settings", "put", "global", "auto_time", mode)

    def call(self, verb, path, data=None):
        res = self.web.request(verb, "/session/" + self.id + path, json=data)
        v = res.json()["value"]
        if not res.is_success:
            raise RuntimeError(str(v.get("message", v))[:330])
        return v

    def mobile(self, what, data):
        return self.call("POST", "/execute/sync", {"script": "mobile: " + what, "args": [data]})

    def source(self):
        return self.call("GET", "/source")

    def nodes(self):
        tree = ET.fromstring(self.source())
        return [
            x.attrib
            for x in tree.iter()
            if x.get("bounds") and x.get("displayed", "true") == "true"
        ]

    def snap(self, name, xml=True):
        p = self.out / name
        p.parent.mkdir(exist_ok=True, parents=True)
        p.with_suffix(".png").write_bytes(base64.b64decode(self.call("GET", "/screenshot")))
        if xml:
            p.with_suffix(".xml").write_text(self.source(), encoding="utf8")

    def labels(self):
        return [
            (x.get("content-desc") or x.get("text"), x.get("bounds"))
            for x in self.nodes()
            if x.get("content-desc") or x.get("text")
        ]

    def tap(self, x, y):
        self.mobile("clickGesture", {"x": x, "y": y})
        time.sleep(0.30)

    def click(self, node):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", node["bounds"]))
        self.tap((x1 + x2) // 2, (y1 + y2) // 2)

    def find(self, want, timeout=6):
        limit = time.monotonic() + timeout
        while True:
            nodes = self.nodes()
            for n in nodes:
                if any(
                    (want(v) if callable(want) else v == want)
                    for v in [n.get("content-desc", ""), n.get("text", "")]
                ):
                    return n
            if time.monotonic() > limit:
                raise AssertionError("UI element missing: " + str(want)[:90])
            time.sleep(0.22)

    def press(self, want, timeout=6):
        self.click(self.find(want, timeout))

    def scroll(self, down=True, amount=0.58):
        size = self.call("GET", "/window/rect")
        width, height = size["width"], size["height"]
        self.mobile(
            "swipeGesture",
            {
                "left": int(width * 0.09),
                "top": int(height * 0.2),
                "width": int(width * 0.78),
                "height": int(height * 0.62),
                "direction": "up" if down else "down",
                "percent": amount,
                "speed": 1400,
            },
        )
        time.sleep(0.55)
