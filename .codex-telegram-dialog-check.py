from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(r"D:\Wasla")
screenshot_file = root / ".codex-telegram-dialog-check.png"
mobile_screenshot_file = root / ".codex-telegram-dialog-check-mobile.png"

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    context_options = {
        "locale": "ar-SA",
        "viewport": {"width": 1440, "height": 1000},
    }
    context = browser.new_context(**context_options)
    page = context.new_page()
    console_errors = []
    page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)

    page.goto("http://127.0.0.1:5000/telegram-dialog-preview.html", wait_until="networkidle", timeout=60_000)
    print(f"URL={page.url}")
    dialog = page.get_by_role("dialog", name="إرسال ملخص الطلبات عبر تيليجرام")
    dialog.wait_for(state="visible", timeout=15_000)
    dialog.get_by_role("button", name="معاينة 3 مستلم").click()
    dialog.get_by_text("راجع الحالات ذات الصفر").wait_for(state="visible", timeout=15_000)
    dialog.screenshot(path=str(screenshot_file))
    print("DIALOG_VISIBLE=True")
    print(f"RADIO_COUNT={dialog.get_by_role('radio').count()}")
    print(f"DEFAULT_DATE_SEGMENTS={dialog.get_by_role('spinbutton').count()}")
    print(f"ZERO_WARNING_COUNT={dialog.get_by_text('راجع الحالات ذات الصفر').count()}")
    page.set_viewport_size({"width": 390, "height": 844})
    dialog.screenshot(path=str(mobile_screenshot_file))
    print(f"MOBILE_DIALOG_WIDTH={round(dialog.bounding_box()['width'])}")
    print(f"CONSOLE_ERRORS={len(console_errors)}")
    for error in console_errors[:5]:
        print(f"CONSOLE_ERROR={error}")
    browser.close()
