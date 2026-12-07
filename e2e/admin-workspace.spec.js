import { test, expect, firefox } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccountHarness } from './support/account-harness.js';
import { screenshotPath, writeVerification } from './support/artifacts.js';
import { adminRoutes } from '../frontend/src/app/registry.js';

test.use({ locale: 'vi-VN' });
const sizes = [
  [1920, 1080],
  [1440, 900],
  [1280, 800],
  [768, 1024],
  [390, 844],
];
async function checkWidth(page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
// Sample the opaque surfaces used by navigation, labels, status text and actions.
async function checkTextContrast(page) {
  const samples = await page
    .locator(
      'h1:visible, .ops-nav-group a:visible, .ops-heading p:visible, .ops-status:visible, .ops-profile small:visible, .ops-content .button:visible, .admin-auth-card .button:visible',
    )
    .evaluateAll((nodes) => {
      function luminance(css) {
        const [r, g, b] = css
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((channel) => {
            const v = channel / 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
        return r * 0.2126 + g * 0.7152 + b * 0.0722;
      }
      return nodes
        .filter((el) => !el.disabled)
        .map((el) => {
          let parent = el,
            background = 'rgba(0, 0, 0, 0)';
          while (parent && background === 'rgba(0, 0, 0, 0)') {
            background = getComputedStyle(parent).backgroundColor;
            parent = parent.parentElement;
          }
          const a = luminance(getComputedStyle(el).color),
            b = luminance(background);
          return {
            label: el.textContent.trim(),
            ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          };
        });
    });
  expect(samples.length).toBeGreaterThan(0);
  for (const { label, ratio } of samples)
    expect(ratio, label).toBeGreaterThanOrEqual(4.5);
  return Math.min(...samples.map((sample) => sample.ratio));
}
// Firefox stores site zoom in the disposable browser profile's content preferences.
async function verifyZoom(kitchen, cookies) {
  const profile = await mkdtemp(join(tmpdir(), 'recipe-ops-zoom-'));
  let context;
  try {
    context = await firefox.launchPersistentContext(profile, {
      viewport: null,
    });
    await context.pages()[0].goto('data:text/html,<title>Recipe Hub</title>');
    await context.close();
    context = null;
    const db = new DatabaseSync(join(profile, 'content-prefs.sqlite'));
    try {
      db.exec(
        "INSERT INTO groups(name) VALUES ('127.0.0.1'); INSERT INTO settings(name) VALUES ('browser.content.full-zoom'); INSERT INTO prefs(groupID,settingID,value) SELECT groups.id,settings.id,2.0 FROM groups,settings WHERE groups.name='127.0.0.1' AND settings.name='browser.content.full-zoom'",
      );
    } finally {
      db.close();
    }
    context = await firefox.launchPersistentContext(profile, {
      viewport: null,
      locale: 'vi-VN',
      baseURL: 'http://127.0.0.1:5175',
    });
    const page = context.pages()[0];
    await kitchen.route(page);
    for (const route of [
      '/admin/login',
      ...adminRoutes.map((r) => r.pattern),
    ]) {
      if (route === '/admin') await context.addCookies(cookies);
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(route);
      await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2);
      await checkWidth(page);
    }
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
}
test('WO12 admin login, direct routes and responsive workspace', async ({
  page,
}) => {
  test.setTimeout(180000);
  const kitchen = await createAccountHarness();
  const suffix = randomUUID().slice(0, 8);
  const password = randomUUID();
  const emails = ['linh', 'nam'].map(
    (name) => name + '-' + suffix + '@example.test',
  );
  const fixtures = [];
  async function keep(model, input) {
    const doc = await model.create(input);
    fixtures.push(doc);
    return doc;
  }
  try {
    await kitchen.route(page);
    const { User } = kitchen.identity.models;
    for (const [i, email] of emails.entries())
      await kitchen.identity.auth.register({
        email,
        password,
        displayName: ['Minh Linh', 'Hoàng Nam'][i],
      });
    const admin = await User.findOneAndUpdate(
      { email: emails[0] },
      { role: 'admin' },
      { returnDocument: 'after' },
    );
    const member = await User.findOne({ email: emails[1] });
    const cat = await keep(kitchen.catalog.models.Category, {
      name: 'Món gia đình',
      slug: 'mon-gia-dinh-' + suffix,
    });
    await keep(kitchen.catalog.models.Ingredient, {
      name: 'Gừng ' + suffix,
      aliases: ['Gừng ta ' + suffix],
      defaultUnit: 'g',
    });
    for (const title of [
      'Canh bí đỏ nấu tôm',
      'Gà kho gừng',
      'Rau củ hấp sả',
    ]) {
      const draft = await kitchen.recipes.service.create(
        { user: member },
        {
          title,
          description: 'Món ăn cho bữa cơm gia đình.',
          categoryId: cat.id,
          difficulty: 'easy',
          servings: 2,
          prepMinutes: 5,
          cookMinutes: 10,
          ingredients: [{ name: 'Gừng', quantity: 1, order: 1 }],
          steps: [{ order: 1, instruction: 'Nấu chín và dùng nóng.' }],
        },
        randomUUID(),
      );
      fixtures.push(draft);
      await kitchen.recipes.publication.publish({ user: member }, draft._id, {
        version: draft.version,
      });
      await keep(kitchen.db.connection.models.Review, {
        userId: admin.id,
        recipeId: draft.id,
        rating: 4,
        content: 'Hướng dẫn dễ làm, lượng gừng vừa đủ cho bữa tối.',
      });
      await keep(kitchen.db.connection.models.Report, {
        reporterId: admin.id,
        targetType: 'recipe',
        targetId: draft.id,
        reason: 'other',
        details: 'Vui lòng kiểm tra nguồn nội dung.',
      });
    }
    await keep(kitchen.identity.models.AuditLog, {
      actorId: admin.id,
      action: 'user_status_change',
      targetType: 'user',
      targetId: member.id,
      reason: 'Đã đối chiếu thông tin tài khoản.',
      before: { status: 'suspended' },
      after: { status: 'active' },
      outcome: 'applied',
      requestId: randomUUID(),
    });
    const capture = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: screenshotPath(name + '.png'),
        animations: 'disabled',
      });
    };
    const contrast = {};
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/login');
    await expect(
      page.getByRole('heading', { name: 'Cổng quản trị' }),
    ).toBeVisible();
    contrast['/admin/login'] = await checkTextContrast(page);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await checkWidth(page);
      if ([390, 1440].includes(width)) await capture('login-' + width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByLabel('Email *', { exact: true }).fill(emails[0]);
    await page.getByLabel('Mật khẩu *', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    for (const r of adminRoutes) {
      await page.goto(r.pattern);
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(
        page
          .getByRole('navigation', { name: 'Quản trị', exact: true })
          .getByRole('link', { name: r.title, exact: true }),
      ).toHaveAttribute('aria-current', 'page');
      await page.reload();
      await page.waitForLoadState('networkidle');
      contrast[r.pattern] = await checkTextContrast(page);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await checkWidth(page);
        if ([1440, 390].includes(width))
          await capture((r.pattern.split('/')[2] || 'dashboard') + '-' + width);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await writeVerification('contrast.json', JSON.stringify(contrast, null, 2));
    await page.goto('/admin/reviews');
    const row = page
      .getByRole('row')
      .filter({ hasText: 'Canh bí đỏ nấu tôm' })
      .filter({ hasText: 'Minh Linh' })
      .first();
    const reason = 'Đã kiểm tra đánh giá trong bộ dữ liệu thử.';
    await row.getByRole('button', { name: 'Ẩn đánh giá' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Lý do quyết định').fill(reason);
    const endpoint = '**/api/v1/admin/reviews/*/moderation';
    const review = fixtures.find(
      (doc) => doc.constructor.modelName === 'Review',
    );
    await review.constructor.updateOne(
      { _id: review._id },
      { $inc: { version: 1 } },
    );
    await dialog.getByRole('button', { name: 'Xác nhận quyết định' }).click();
    await expect(
      page.getByText('Đánh giá đã thay đổi.', { exact: false }),
    ).toBeVisible();
    await row.getByRole('button', { name: 'Ẩn đánh giá' }).click();
    await expect(dialog.getByLabel('Lý do quyết định')).toHaveValue(reason);
    const attempts = [];
    await page.route(endpoint, async (route) => {
      attempts.push([
        route.request().headers()['idempotency-key'],
        route.request().postData(),
      ]);
      if (attempts.length === 1) {
        const url = new URL(route.request().url());
        url.port = String(kitchen.port);
        const committed = await route.fetch({ url: url.href });
        expect(committed.status()).toBe(200);
        return route.abort('connectionreset');
      }
      return route.fallback();
    });
    await dialog.getByRole('button', { name: 'Xác nhận quyết định' }).click();
    await dialog.getByRole('button', { name: 'Kiểm tra lại yêu cầu' }).click();
    await expect(row).toContainText('Đã ẩn');
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    expect(attempts[0][0]).toBeTruthy();
    await page.unroute(endpoint);
    await kitchen.identity.models.AuditLog.deleteMany({
      actorId: admin.id,
      targetId: review.id,
      action: 'review_moderation',
    });
    const readUsers = '**/api/v1/admin/users?*';
    let unblock;
    const delay = new Promise((resolve) => {
      unblock = resolve;
    });
    await page.route(readUsers, async (route) => {
      await delay;
      await route.fulfill({
        status: 503,
        json: {
          success: false,
          error: { code: 'UNAVAILABLE', message: 'fixture' },
        },
      });
    });
    await page.goto('/admin/users');
    await expect(page.getByText('Đang tải dữ liệu…')).toBeVisible();
    unblock();
    await expect(page.getByText('Chưa tải được dữ liệu')).toBeVisible();
    await page.unroute(readUsers);
    await page.getByRole('button', { name: /Thử lại/i }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByLabel('Tên hoặc email bắt đầu bằng').fill('zzzz' + suffix);
    await page.getByRole('button', { name: 'Tìm tài khoản' }).click();
    await expect(page.getByText('Không có kết quả phù hợp.')).toBeVisible();
    await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
    await verifyZoom(kitchen, await page.context().cookies());
    await page.goto('/admin/users');
    await page.getByLabel('Vai trò', { exact: true }).selectOption('admin');
    await page.getByRole('link', { name: 'Xem website' }).click();
    const menu = page.getByRole('button', { name: 'Minh Linh', exact: true });
    await menu.click();
    const entry = page.getByRole('link', {
      name: 'Quản trị hệ thống',
      exact: true,
    });
    await expect(
      page
        .getByRole('navigation', { name: 'Điều hướng tài khoản' })
        .getByRole('link', { name: 'Quản trị hệ thống', exact: true }),
    ).toHaveCount(1);
    await expect(entry).toHaveAttribute('href', '/admin/users');
    await entry.click();
    await expect(page.getByLabel('Vai trò', { exact: true })).toHaveValue(
      'admin',
    );
    await page.goBack();
    await expect(menu).toBeVisible();
    await page.goForward();
    await expect(
      page.getByRole('heading', { name: 'Quản lý tài khoản' }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    const open = page.getByRole('button', { name: 'Mở điều hướng quản trị' });
    await open.focus();
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog', { name: 'Điều hướng quản trị' });
    await expect(drawer).toBeVisible();
    await capture('drawer-390');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await page.emulateMedia({
      forcedColors: 'active',
      reducedMotion: 'reduce',
    });
    await open.click();
    await expect(
      drawer.getByRole('link', { name: 'Tài khoản', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await drawer.getByRole('link', { name: 'Xem website' }).click();
    await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Điều hướng', exact: true })
      .getByRole('link', { name: 'Quản trị hệ thống' })
      .click();
    await page.emulateMedia({
      forcedColors: 'none',
      reducedMotion: 'no-preference',
    });
    await expect(page).toHaveURL(/\/admin\/users$/);
    const second = await page.context().newPage();
    await kitchen.route(second);
    await second.goto('/admin/reviews');
    await expect(
      second.getByRole('heading', { name: 'Kiểm duyệt đánh giá' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(second).toHaveURL(
      /\/admin\/login\?returnTo=%2Fadmin%2Freviews/,
    );
    await second.close();
    await page.goto('/auth/login');
    await page.getByLabel('Email *', { exact: true }).fill(emails[1]);
    await page.getByLabel('Mật khẩu *', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByRole('button', { name: 'Hoàng Nam', exact: true }).click();
    await expect(
      page.getByRole('link', { name: 'Quản trị hệ thống' }),
    ).toHaveCount(0);
    await page.goto('/admin/users');
    await expect(
      page.getByRole('heading', { name: 'Không có quyền quản trị' }),
    ).toBeVisible();
  } finally {
    for (const doc of fixtures.reverse())
      await doc.constructor.deleteOne({ _id: doc._id });
    for (const email of emails) await kitchen.cleanup(email);
    await kitchen.close();
  }
});
