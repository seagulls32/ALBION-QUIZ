"""Opt-in real Firebase smoke test. Creates one named test room and finishes it.
Uses two independent mobile contexts and intercepts the Battle page with the local candidate.
Run: ALBION_REAL_FIREBASE=1 CHROMIUM=/path/to/chromium python tests/whoami-firebase-smoke.py
"""
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

if os.environ.get("ALBION_REAL_FIREBASE") != "1":
    raise SystemExit("Set ALBION_REAL_FIREBASE=1 to create one real temporary Firebase room.")
repo = Path(__file__).resolve().parents[1]
candidate = (repo / "multiplayer.html").read_text()
bank = json.loads(re.search(r"const people=(\[.*\]);", candidate).group(1))
origin = "https://seagulls32.github.io/ALBION-QUIZ/"
params = {'args': ['--no-sandbox']}
if os.environ.get("CHROMIUM"):
    params['executable_path'] = os.environ["CHROMIUM"]
if os.environ.get("HTTPS_PROXY"):
    params["proxy"] = {"server": os.environ["HTTPS_PROXY"]}
if os.environ.get("ALBION_TEST_IGNORE_CERT") == "1":
    params["args"].append("--ignore-certificate-errors")

with sync_playwright() as p:
    browser = p.chromium.launch(**params)
    try:
        host, guest = [browser.new_context(**p.devices[device], service_workers="block").new_page()
                       for device in ("Pixel 7", "iPhone 13")]
        for page in [host, guest]:
            page.set_default_timeout(20000)
            page.route(re.compile(re.escape(origin)+r"multiplayer\.html(?:\?.*)?$"),
                       lambda route: route.fulfill(status=200, content_type="text/html; charset=utf-8", body=candidate))
            page.on("dialog", lambda d: d.accept())
        host.goto(origin+"multiplayer.html", wait_until="domcontentloaded")
        host.locator("#nick").fill("QA Battle Host")
        host.locator("#create").click()
        expect(host.locator("#roomtitle")).to_have_text(re.compile(r"^Room [A-Z2-9]{6}$"), timeout=20000)
        expect(host.locator("#start")).to_be_disabled()
        host.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})")
        host.locator("#copy-invite").click()
        invite = host.evaluate("window.copied")
        code = host.locator("#roomtitle").inner_text().split()[-1]
        assert invite == f"{origin}multiplayer.html?room={code}"
        guest.goto(invite, wait_until="domcontentloaded")
        expect(guest.locator("#code")).to_have_value(code)
        guest.locator("#nick").fill("QA Battle Guest")
        guest.locator("#join").click()
        expect(host.locator("#scores")).to_contain_text("QA Battle Guest", timeout=20000)
        host.locator("#start").click()
        expect(guest.locator("#status")).to_have_text("Footballer 1 of 6", timeout=20000)
        guest.locator("#next").click()
        clues = guest.locator("#clues li").all_inner_texts()
        matches = [row for row in bank if row["clues"][:len(clues)] == clues]
        assert len(clues) == 2 and len(matches) == 1
        guest.locator("#guess").fill(matches[0]["answers"][0])
        guest.locator("#guess").press("Enter")
        expect(host.locator("#scores")).to_contain_text("QA Battle Guest — 4 pts", timeout=20000)
        host.locator("#pass").click()
        expect(guest.locator("#status")).to_have_text("Footballer 2 of 6", timeout=20000)
        host.locator("#end").click()
        expect(guest.locator("#status")).to_have_text("Final results", timeout=20000)
        expect(guest.locator("#scores")).to_contain_text("QA Battle Guest — 4 pts")
        print("PASS: real Firebase anonymous host/guest in separate contexts; candidate invite copied and room joined; host start; guest Enter submitted four points visible to host; both advanced; host End Game finished room.")
    except Exception:
        for page in (host, guest):
            try:
                print("Page status:", page.locator("#status").text_content(timeout=1000),
                      "error:", page.locator("#error").text_content(timeout=1000))
            except Exception:
                pass
        raise
    finally:
        # A failed run can still leave a room in the lobby; finish it via the ordinary host control.
        try:
            if host.locator("#end").is_visible() and host.locator("#end").is_enabled():
                host.locator("#end").click(timeout=1500)
                expect(host.locator("#status")).to_have_text("Final results", timeout=3000)
        except Exception:
            pass
        browser.close()
