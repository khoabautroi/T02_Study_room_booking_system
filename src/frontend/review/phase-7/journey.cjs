const assert = require("node:assert/strict");
const path = require("node:path");

async function journey(page, size) {
  const button = name => page.getByRole("button", {name, exact: true});
  const tab = name => page.getByRole("tab", {name, exact: true});
  const exact = name => page.getByText(name, {exact: true});
  const field = name => page.getByLabel(name, {exact: true});
  const click = name => button(name).click();
  const room = number => page.getByRole("button", {name: new RegExp("^Phòng " + number + ", tầng")});
  const shot = name => page.screenshot({path: path.join(__dirname, name + "-" + size.width + ".png")});
  const student = "24120001@student.hcmus.edu.vn";
  const send = async email => { await field("Email trường").fill(email); await click("Lấy mã OTP"); };
  const verify = async () => {
    const code = (await page.getByText(/^Mã thử nghiệm:/).textContent()).slice(-6);
    await field("Mã OTP (6 chữ số)").fill(code);
    await click("Xác minh");
  };
  const studentLogout = async () => { await tab("Hồ sơ").click(); await click("Đăng xuất"); };
  const back = () => click("Trở lại");
  // Exercise real touch events in the same Chrome session used for the mobile viewports.
  const touchSession = await page.context().newCDPSession(page);
  const swipe = async (dx, dy = 0, startY = 96) => {
    const send = (type, x, y) => touchSession.send("Input.dispatchTouchEvent", {
      type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    });
    await send("touchStart", 32, startY);
    for (let step = 1; step <= 10; step++) {
      await send("touchMove", 32 + dx * step / 10, startY + dy * step / 10);
    }
    await send("touchEnd");
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const assertInViewport = async locator => {
    const box = await locator.boundingBox();
    const {width, height} = page.viewportSize();
    assert.ok(box && box.x >= -1 && box.x + box.width <= width + 1 &&
      box.y >= 23 && box.y + box.height <= height - 19, JSON.stringify(box));
    return box;
  };
  const checkIconControl = async locator => {
    const box = await locator.boundingBox();
    assert.ok(box && box.width >= 48 && box.height >= 48, JSON.stringify(box));
    assert.ok(await locator.locator('[aria-hidden="true"] svg').count() > 0, "Expected a decorative icon");
  };
  await room("101").waitFor();
  await assertInViewport(exact("StudySpace"));
  for (const name of ["Khám phá", "Lịch đặt", "Thông báo", "Hồ sơ"]) await checkIconControl(tab(name));
  await checkIconControl(button("Tìm phòng"));
  const searchBox = await assertInViewport(button("Tìm phòng"));
  const tabBar = await page.getByRole("tablist").boundingBox();
  assert.ok(searchBox.y + searchBox.height <= tabBar.y, "Navigation obscures the search button");
  await assertInViewport(tab("Lịch đặt"));
  assert.equal(await tab("Khám phá").getAttribute("aria-selected"), "true");
  await shot("home");

  // Hold the older reply until a search with stricter criteria has finished.
  await page.evaluate(() => window.review.delayNextSearch());
  const before = await page.evaluate(() => window.review.searches);
  await button("Tìm phòng").evaluate(el => { el.click(); el.click(); el.click(); });
  await exact("Đang tìm phòng…").waitFor();
  await page.waitForFunction(() => window.review.searchWaiting);
  assert.equal(await page.evaluate(() => window.review.searches), before + 1);
  await page.getByRole("button", {name: /Bộ lọc/}).click();
  await click("10 chỗ");
  await click("Tìm phòng");
  const empty = page.getByText(/^Chưa có phòng trống/);
  await empty.waitFor();
  await page.evaluate(() => window.review.releaseSearch());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await empty.isVisible());
  await click("Xóa bộ lọc"); await click("Bảng trắng"); await click("Tìm phòng");
  await room("101").click(); await page.getByRole("alert").filter({hasText: "Không tải được lịch phòng mẫu."}).waitFor();
  assert.ok(await button("Tiếp tục đặt phòng").isDisabled());
  await checkIconControl(button("Thử lại"));
  await click("Thử lại"); await exact("Còn trống").waitFor();
  await swipe(30);
  await swipe(18, -90, 315);
  await checkIconControl(button("Về kết quả"));
  const backBox = await assertInViewport(button("Về kết quả"));
  assert.ok(backBox.y > size.height / 2);
  await click("Về kết quả");
  await page.getByRole("button", {name: /Bộ lọc \(1\)/}).click();
  assert.equal(await button("Bảng trắng").getAttribute("aria-pressed") ?? await button("Bảng trắng").getAttribute("aria-selected"), "true");
  await room("101").click(); await click("Tiếp tục đặt phòng"); await send(student);
  assert.equal(await page.evaluate(() => window.review.studentHolds()), 0);
  await field("Mã OTP (6 chữ số)").fill("000000"); await click("Xác minh");
  await page.getByRole("alert").filter({hasText: "Mã chưa đúng"}).waitFor(); await click("Hủy đăng nhập");
  await exact("Còn trống").waitFor(); await click("Tiếp tục đặt phòng"); await send(student); await verify();
  await exact("14/12/2026 · 09:00 – 10:00").waitFor();
  assert.equal(await page.evaluate(() => window.review.studentHolds()), 1);
  await swipe(180);
  await click("Tiếp tục nhập");
  assert.equal(await page.evaluate(() => window.review.studentHolds()), 1);
  const visibility = value => page.evaluate(state => {
    Object.defineProperty(document, "visibilityState", {configurable: true, value: state});
    document.dispatchEvent(new Event("visibilitychange"));
  }, value);
  await visibility("hidden");
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(new Date(now + 180000)); await visibility("visible");
  await page.getByLabel(/^Còn (11[6-9]|120) giây giữ chỗ$/).waitFor();
  await visibility("hidden"); await page.clock.setSystemTime(new Date(now + 300100)); await visibility("visible");
  await exact("Đã hết 5 phút giữ chỗ. Hãy kiểm tra lịch phòng rồi chọn lại.").waitFor();
  assert.equal(await page.evaluate(() => window.review.studentHolds()), 0);
  await click("Tiếp tục đặt phòng");
  await page.setViewportSize({width: size.width, height: size.height - 230});
  const row = n => field("MSSV thành viên " + n);
  await row(2).fill("24120001");
  await page.getByRole("alert").filter({hasText: "MSSV bị trùng."}).first().waitFor();
  assert.ok(await button("Xác nhận đặt phòng").isDisabled());
  for (const n of [2, 3, 4]) { await row(n).fill("2412000" + n); }
  await row(4).scrollIntoViewIfNeeded(); await assertInViewport(row(4));
  await page.setViewportSize(size);
  await button("Xác nhận đặt phòng").evaluate(el => { el.click(); el.click(); });
  const receipt = await page.getByText(/^Mã đặt phòng · SS-N/).textContent();
  const bookingId = receipt.split(" · ")[1];
  await page.evaluate(() => window.review.addHistory());
  await click("Xem lịch đặt của tôi");
  await exact("Đang tải lịch đặt…").waitFor();
  await exact("Tải dữ liệu mẫu chưa thành công.").waitFor(); await click("Thử lại");
  await room("101").waitFor(); await shot("bookings");
  assert.equal(await tab("Lịch đặt").getAttribute("aria-selected"), "true");
  await room("101").click(); await exact("Người tạo · 24120001").waitFor();
  await exact("24120002").waitFor(); await click("Hủy lịch đặt");
  await page.getByText(/^Còn dưới 24 giờ/).waitFor(); await page.keyboard.press("Escape");
  await exact(bookingId + " · Đã xác nhận").waitFor(); await back();
  await tab("Lịch sử").click();
  // Scroll the actual FlatList viewport, including virtualized rows.
  const oldest = page.getByRole("button", {name: /04\/11\/2026.*Đã kết thúc/});
  const scroll = await page.getByRole("button", {name: /^Phòng /}).first().evaluateHandle(el => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (["auto", "scroll"].includes(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
    }
    throw Error("Không tìm thấy danh sách cuộn");
  });
  for (let i = 0; i < 50 && !await oldest.count(); i++) {
    await scroll.evaluate(el => el.scrollBy(0, el.clientHeight));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  }
  await oldest.scrollIntoViewIfNeeded();
  const bottom = await assertInViewport(oldest), nav = await assertInViewport(tab("Lịch đặt"));
  assert.ok(bottom.y + bottom.height <= nav.y + 1);
  await oldest.click(); await exact("QA-40 · Đã kết thúc").waitFor(); assert.equal(await button("Sửa lịch đặt").count(), 0);
  await back(); await studentLogout();

  await click("Đăng nhập"); await send("thuthu@hcmus.edu.vn"); await verify();
  await exact("Bảng điều hành thư viện").waitFor(); await shot("admin");
  await checkIconControl(button("Thêm phòng"));
  await checkIconControl(button("Quản lý lịch đặt"));
  await click("Quản lý lịch đặt"); await field("Mã lịch, MSSV hoặc số phòng").fill(bookingId);
  await exact("1 lịch đặt").waitFor(); await click("Mở lịch " + bookingId);
  await click("Hủy lịch đặt"); await click("Xác nhận hủy"); await exact(bookingId + " · Đã hủy").waitFor();
  await back(); assert.equal(await field("Mã lịch, MSSV hoặc số phòng").inputValue(), bookingId);
  await click("Bảng điều hành");
  await click("Phòng 201, tầng 2");
  await shot("admin-room");
  const tools = await Promise.all(["Sửa thông tin phòng", "Khóa phòng", "Xóa phòng"].map(name => button(name).boundingBox()));
  assert.ok(tools.every(box => box.height >= 48 && Math.abs(box.y - tools[0].y) < 1));
  await click("Sửa thông tin phòng");
  await swipe(180);
  await click("Xóa phòng");
  await swipe(180);
  await button("Xóa phòng").waitFor();
  await click("Lập lịch bảo trì");
  for (const label of ["Ngày bắt đầu (YYYY-MM-DD)", "Ngày kết thúc (YYYY-MM-DD)"]) await field(label).fill("2026-12-14");
  await field("Giờ bắt đầu (HH:mm)").fill("10:00"); await field("Giờ kết thúc (HH:mm)").fill("11:00");
  await field("Lý do bảo trì").fill("Sửa đèn trần"); await click("Khẩn cấp"); await click("Kiểm tra xung đột");
  await exact("Booking SS-301 · 24120001").waitFor();
  await button("Quay lại chỉnh sửa").waitFor();
  await swipe(180);
  assert.equal(await field("Lý do bảo trì").inputValue(), "Sửa đèn trần");
  await click("Kiểm tra xung đột"); await click("Xác nhận đóng phòng");
  await exact("Đã lưu lịch bảo trì.").waitFor(); await back(); await click("Đăng xuất");
  await room("101").waitFor();
  await tab("Lịch đặt").click(); await send(student); await verify();
  await tab("Lịch sử").click(); await page.getByRole("button", {name: /^Phòng 101, tầng 1, 14\/12\/2026, .*Đã hủy$/}).click();
  await exact(bookingId + " · Đã hủy").waitFor();
  await tab("Thông báo").click();
  await exact("Bảo trì khẩn cấp · Phòng 201").waitFor(); await exact("Tầng 2 · 14/12/2026 · 10:00 – 11:00").waitFor();
  for (const label of ["Đã xác nhận đặt phòng", "Đã hủy lịch đặt", "Sắp đến giờ đặt phòng"]) {
    const message = exact(label + " · Phòng 101");
    await message.waitFor(); assert.equal(await message.count(), 1);
  }
  const lastNotice = page.getByText(/^Ghi nhận trong bản mẫu/).last();
  await lastNotice.scrollIntoViewIfNeeded();
  const lastBox = await assertInViewport(lastNotice), noticeNav = await assertInViewport(tab("Thông báo"));
  assert.ok(lastBox.y + lastBox.height <= noticeNav.y);
  await studentLogout(); await tab("Lịch đặt").click(); await send("24120003@student.hcmus.edu.vn"); await verify();
  await tab("Lịch sử").click(); await exact("Chưa có lịch đặt trước đây.").waitFor();
  assert.equal(await button("Quản lý lịch đặt").count(), 0);
  await tab("Thông báo").click(); await exact("Đã hủy lịch đặt · Phòng 101").waitFor();
  assert.equal(await exact("Bảo trì khẩn cấp · Phòng 201").count(), 0);
  await touchSession.detach();
}
module.exports = {journey};
