"""Mobile Chromium regression for both real Penalty pages.

Run with: python tests/penalty-browser.py
Uses Playwright with the local Chromium executable. By default, Battle uses a
local in-memory RTDB double across two real browser contexts; --live-firebase
opts in to a real throwaway game room without changing Firebase configuration.
"""
import argparse
import copy
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--live-firebase", action="store_true")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
client = {"viewport": {"width": 375, "height": 740}, "has_touch": True, "is_mobile": True, "service_workers": "block"}
state = {".info/connected": True}

def mock(context, uid):
    def compare_and_set(_, path, old, val):
        if state.get(path) != old:
            return False
        state[path] = copy.deepcopy(val)
        return True
    context.expose_binding("fakeRead", lambda _, path: copy.deepcopy(state.get(path)))
    context.expose_binding("fakeCAS", compare_and_set)
    modules = {
        "app": "export const initializeApp = config=>config;",
        "auth": f"export const getAuth=()=>({{}});export const signInAnonymously=async()=>({{user:{{uid:'{uid}'}}}});",
        "database": """export const getDatabase=()=>({});export const ref=(_,path)=>path;
export async function get(path){const v=await fakeRead(path);return {val:()=>v}}
export function onValue(path,cb,err){
  let active=true,old;
  const poll=async()=>{if(!active)return;try{const v=await fakeRead(path),t=JSON.stringify(v);if(active&&t!==old){old=t;cb({val:()=>v})}}catch(e){if(active)err?.(e)}};
  poll();const h=setInterval(poll,45);return ()=>{active=false;clearInterval(h)};
}
export async function runTransaction(path,fn){
 for(let tries=0;tries<25;tries++){
   const before=await fakeRead(path), v=fn(before);
   if(v===undefined)return {committed:false};
   if(await fakeCAS(path,before,v))return {committed:true};
 }
 throw Error('RTDB double transaction retry limit');
}
""",
    }
    context.route("https://www.gstatic.com/firebasejs/**/firebase-*.js", lambda r: r.fulfill(
        status=200, headers={"access-control-allow-origin": "*"}, content_type="text/javascript",
        body=modules[r.request.url.rsplit("-", 1)[-1].removesuffix(".js")]))

with sync_playwright() as pw:
    executable = os.environ.get("CHROMIUM", "/usr/bin/chromium")
    proxy_url = os.environ.get("HTTPS_PROXY") if args.live_firebase else None
    proxy = {"server": proxy_url, "bypass": "127.0.0.1,localhost"} if proxy_url else None
    browser = pw.chromium.launch(executable_path=executable, args=["--no-sandbox"], proxy=proxy)
    solo = browser.new_context(**client).new_page()
    errors = []
    solo.on("pageerror", lambda e: errors.append(str(e)))
    solo.goto(base + "/hub.html")
    solo.locator('a[href="penalty.html"]').click()
    expect(solo.get_by_text("Penalty 1: choose your target")).to_be_visible()
    expect(solo.get_by_role("button", name="SHOOT", exact=True)).to_be_disabled()
    expect(solo.get_by_role("button", name="Sound: off")).to_be_visible()
    solo.get_by_role("button", name="Sound: off").click()
    expect(solo.get_by_role("button", name="Sound: on")).to_be_visible()
    solo.reload()
    expect(solo.get_by_role("button", name="Sound: on")).to_be_visible()
    solo.get_by_role("button", name="Sound: on").click()
    expect(solo.get_by_role("button", name="Sound: off")).to_be_visible()
    solo.get_by_role("button", name="End game").click()
    expect(solo.get_by_text("End this shootout and show the current score?")).to_be_visible()
    solo.get_by_role("button", name="Keep playing").click()
    expect(solo.get_by_text("End this shootout and show the current score?")).not_to_be_visible()
    solo.evaluate("Math.random=()=>0")
    solo.get_by_role("button", name="Top left").click()
    solo.get_by_role("button", name="SHOOT", exact=True).click()
    expect(solo.get_by_role("button", name="SAVE", exact=True)).to_be_visible()
    expect(solo.get_by_role("button", name="Top left (likely shot)")).to_be_visible()
    solo.get_by_role("button", name="Top left (likely shot)").click()
    solo.get_by_role("button", name="SAVE", exact=True).click()
    expect(solo.locator("#message")).to_have_text("MISSED!")
    expect(solo.get_by_role("button", name="SHOOT", exact=True)).to_be_visible()
    # Different controlled rolls: CPU shoots center, does not miss, and is saved.
    solo.evaluate("Math.random=()=>0.4")
    solo.get_by_role("button", name="Top left").click()
    solo.get_by_role("button", name="SHOOT", exact=True).click()
    expect(solo.get_by_role("button", name="SAVE", exact=True)).to_be_visible()
    solo.get_by_role("button", name="Bottom left").click()
    solo.get_by_role("button", name="SAVE", exact=True).click()
    expect(solo.locator("#message")).to_have_text("SAVED!")
    # Ending while the shot animation is running must cancel its delayed callback.
    solo.get_by_role("button", name="End game").click()
    solo.get_by_role("button", name="End shootout").click()
    expect(solo.locator("#message")).to_contain_text("Shootout ended")
    solo.wait_for_timeout(1200)
    expect(solo.locator("#message")).to_contain_text("Shootout ended")
    expect(solo.get_by_role("link", name="Return to main menu")).to_be_visible()
    solo.get_by_role("button", name="Play again").click()
    expect(solo.locator("#score")).to_have_text("ALBION 0 – 0 RIVALS")
    expect(solo.get_by_role("button", name="End game")).to_be_visible()
    # Five tied rounds continue to sudden death; the first unmatched goal ends it.
    solo.clock.install()
    solo.evaluate("Math.random=()=>.99")
    for kick in range(6):
        solo.get_by_role("button", name="Top left").click()
        solo.get_by_role("button", name="SHOOT", exact=True).click()
        solo.clock.fast_forward(1200)
        if kick == 5:
            expect(solo.locator("#message")).to_contain_text("Sudden death")
            solo.evaluate("Math.random=()=>0")
        solo.get_by_role("button", name="Top left", exact=True).click()
        solo.get_by_role("button", name="SAVE", exact=True).click()
        solo.clock.fast_forward(1200)
    expect(solo.locator("#message")).to_have_text("ALBION WIN!")
    expect(solo.locator("#score")).to_have_text("ALBION 6 – 5 RIVALS")
    assert solo.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print("Solo: hub entry, mobile layout, mute, CPU miss/save, end/cancel, delayed callback, replay, natural winner and sudden death passed.")

    host_ctx, guest_ctx = [browser.new_context(ignore_https_errors=True, **client) for _ in range(2)]
    battle_base = base
    if not args.live_firebase:
        mock(host_ctx, "test-host")
        mock(guest_ctx, "test-guest")
    else:
        # Firebase Auth protects the registered GitHub Pages origin. Overlay
        # only our candidate documents in the two isolated test contexts.
        # Nothing gets published or intercepted on another person's device.
        battle_base = "https://seagulls32.github.io/ALBION-QUIZ"
        def candidate(route):
            filename = route.request.url.split("?", 1)[0].rsplit("/", 1)[-1]
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=(root / filename).read_bytes())
        for context in [host_ctx, guest_ctx]:
            context.route(battle_base + "/hub.html", candidate)
            context.route(battle_base + "/penalty-multi.html*", candidate)
    host, guest = host_ctx.new_page(), guest_ctx.new_page()
    for page in [host,guest]: page.on("pageerror", lambda e: errors.append(str(e)))
    host.goto(battle_base + "/hub.html")
    host.locator('a[href^="penalty-multi.html"]').click()
    host.get_by_role("textbox", name="Nickname").fill("Test Host")
    try:
        host.get_by_role("button", name="Create room").click(timeout=15000)
    except Exception as exc:
        raise AssertionError(f"Room create unavailable: connection={host.locator('#connection').inner_text()!r}; page error={host.locator('#error').inner_text()!r}; script errors={errors}") from exc
    expect(host.locator("#status")).to_have_text("Waiting for opponent")
    host.get_by_role("button", name="Share room").click()
    expect(host.get_by_role("textbox", name="Invite link")).to_be_visible()
    link = host.get_by_role("textbox", name="Invite link").input_value()
    room = link.rsplit("=",1)[-1]
    assert len(room)==6 and room.isdigit(), link
    guest.goto(link)
    expect(guest.get_by_role("textbox", name="Six-digit room code")).to_have_value(room)
    guest.get_by_role("textbox", name="Nickname").fill("Test Guest")
    guest.get_by_role("button", name="Join room").click(timeout=15000)
    expect(host.locator("#score")).to_have_text("Test Host 0 – 0 Test Guest")
    for page, action in [(host,"SHOOT"),(guest,"SAVE")]:
        page.get_by_role("button", name="Top left").click()
        page.get_by_role("button", name=action, exact=True).click()
    for page in [host,guest]:
        expect(page.get_by_role("button", name="Next penalty")).to_be_enabled(timeout=15000)
    assert host.locator("#score").inner_text() == guest.locator("#score").inner_text()
    host.get_by_role("button", name="Next penalty").click()
    expect(guest.get_by_role("button", name="SHOOT", exact=True)).to_be_visible()
    expect(host.get_by_role("button", name="SAVE", exact=True)).to_be_visible()
    guest.get_by_role("button", name="End game").click()
    guest.get_by_role("button", name="Keep playing").click()
    expect(host.get_by_role("button", name="End game")).to_be_visible()
    guest.get_by_role("button", name="End game").click()
    guest.get_by_role("button", name="End shootout").click()
    for page in [host,guest]:
        expect(page.locator("#status")).to_have_text("Game ended")
    host.get_by_role("button", name="Rematch").click()
    expect(guest.locator("#score")).to_have_text("Test Host 0 – 0 Test Guest")
    guest.reload()
    guest.get_by_role("button", name="Resume room").click(timeout=15000)
    expect(guest.locator("#score")).to_have_text("Test Host 0 – 0 Test Guest")
    host.get_by_role("button", name="End game").click()
    host.get_by_role("button", name="End shootout").click()
    expect(guest.locator("#status")).to_have_text("Game ended")
    assert guest.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print("Battle: hub entry, invite, separate identities, both choices, synchronized scoring, next, end/cancel, rematch and reload resume passed.")
