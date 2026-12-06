"""Browser regression for the weekly challenge. Run against a local static server."""
import os
from datetime import datetime
from playwright.sync_api import expect, sync_playwright

base = os.environ.get("ALBION_TEST_URL", "http://127.0.0.1:8765").rstrip("/")
assert base.startswith(("http://127.0.0.1:", "http://localhost:"))

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"), args=["--no-sandbox"])
    for date, game, selector, end_button, result in [
        ("2026-12-15T10:00:00Z", "Who Am I?", "#who-clues .who-clue", "#who-end-game", "0/30"),
        ("2026-12-01T10:00:00Z", "Albion Top Ten", "#question", "#end", "0/10"),
        ("2026-12-08T10:00:00Z", "Starting XI", "#heading", "#end-game", "0/11"),
    ]:
        left, right = [browser.new_context(viewport={"width": 360, "height": 780}, service_workers="block") for _ in range(2)]
        try:
            pages = [left.new_page(), right.new_page()]
            for page in pages:
                page.add_init_script("""
                    Object.defineProperty(navigator,'share',{value:undefined});
                    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.scoreCopy=text}}});
                """)
                page.on("dialog", lambda dialog: dialog.accept())
                page.clock.set_fixed_time(datetime.fromisoformat(date))
                page.goto(base + "/hub.html")
                expect(page.locator("#weekly-challenge small")).to_contain_text(game)
                page.locator("#weekly-challenge").click()
                expect(page.locator(".challenge-panel")).to_be_visible()
                expect(page.locator(selector).first).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            player, friend = pages
            assert player.locator(selector).first.inner_text() == friend.locator(selector).first.inner_text()
            player.locator(end_button).click()
            expect(player.locator(".challenge-panel [role=status]")).to_contain_text(result)
            player.get_by_role("button", name="Share score").click()
            copied = player.evaluate("window.scoreCopy")
            assert result in copied and player.url in copied
            assert "challenge=" in copied and "Answer:" not in copied
        finally:
            left.close()
            right.close()
    browser.close()
print("PASS: all three weekly games, matching challenges on independent mobile profiles, and spoiler-free score sharing.")
