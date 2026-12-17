import { test, expect } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { createMediaHarness } from './support/media-harness.js';
import { screenshotPath } from './support/artifacts.js';

const sizes = [
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [768, 1024],
  [390, 844],
];
const name = 'Gà chiên Karaage với gừng tươi';
const intro =
  'Gà ướp gừng và xì dầu, áo một lớp bột mỏng rồi chiên theo từng mẻ. Dọn cùng lát chanh khi còn nóng.';
const emails = [];
let kitchen, category, photo;
test.beforeAll(async () => {
  kitchen = await createMediaHarness();
  const key = randomUUID();
  category = await kitchen.catalog.models.Category.create({
    name: 'Bếp gia đình ' + key.slice(0, 5),
    slug: 'community-' + key,
  });
  // CI stays offline. The visual run can supply the seed dish's local reference photograph.
  photo = await sharp(
    process.env.RECIPE_TEST_PHOTO || {
      create: { width: 640, height: 420, channels: 3, background: '#b09a7e' },
    },
  )
    .resize({ width: 800 })
    .png()
    .toBuffer();
});
test.afterAll(async () => {
  if (!kitchen) return;
  try {
    const ids = (
      await kitchen.identity.models.User.find({ email: { $in: emails } })
    ).map((u) => u._id);
    await Promise.all([
      kitchen.recipes.social.models.Feedback.deleteMany({
        userId: { $in: ids },
      }),
      ...[
        kitchen.recipes.social.models.MealPlan,
        kitchen.recipes.social.models.ShoppingList,
      ].map((model) => model.deleteMany({ ownerId: { $in: ids } })),
      kitchen.recipes.social.models.Collection.deleteMany({
        ownerId: { $in: ids },
      }),
      kitchen.recipes.social.models.Follow.deleteMany({
        followerId: { $in: ids },
      }),
      kitchen.recipes.social.models.Notification.deleteMany({
        recipientId: { $in: ids },
      }),
      kitchen.recipes.Favorite.deleteMany({ userId: { $in: ids } }),
      kitchen.recipes.Bookmark.deleteMany({ userId: { $in: ids } }),
      kitchen.db.connection.models.Comment.deleteMany({
        authorId: { $in: ids },
      }),
    ]);
    expect((await kitchen.cleanupOwned(emails)).status).toBe('verified');
    await category?.deleteOne();
  } finally {
    await kitchen.close();
  }
});
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const label = (page, name) => page.getByLabel(name, { exact: true });
async function account(page, displayName) {
  await kitchen.route(page);
  const email = 'community-' + randomUUID() + '@example.test',
    password = randomBytes(18).toString('base64url');
  emails.push(email);
  await page.goto('/auth/register');
  await page.getByLabel('Tên hiển thị').fill(displayName);
  await page.getByLabel('Email').first().fill(email);
  await label(page, 'Mật khẩu *').fill(password);
  await label(page, 'Xác nhận mật khẩu *').fill(password);
  await btn(page, 'Tạo tài khoản').click();
  await expect(
    page.getByText('Đã tạo tài khoản.', { exact: false }),
  ).toBeVisible();
  await page.goto('/auth/login?returnTo=/my/recipes');
  await page.getByLabel('Email').first().fill(email);
  await label(page, 'Mật khẩu *').fill(password);
  await btn(page, 'Đăng nhập').click();
  await expect(page).toHaveURL(/\/my\/recipes$/);
  return { email, password };
}
async function capture(page, screen, widths = sizes) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    if (screen === 'rating')
      await page
        .locator('.recipe-reviews')
        .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    if (screen === 'comments')
      await page
        .locator('.comment-section')
        .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      )
      .toBe(true);
    await page.evaluate(async () => {
      const visible = [...document.images].filter((img) => {
        const b = img.getBoundingClientRect();
        return (
          b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight
        );
      });
      await Promise.all(visible.map((img) => img.decode().catch(() => {})));
    });
    await page.screenshot({
      path: screenshotPath(screen + '-' + width + '.png'),
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
async function addPhoto(page, title) {
  const region = page.getByRole('region', { name: title, exact: true });
  await region.locator('input[type=file]').setInputFiles({
    name: 'recipe.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  await expect(region.locator('img[src^="blob:"]')).toBeVisible();
  await btn(region, 'Tải ' + title.toLowerCase()).click();
  await expect(
    region.getByText('Ảnh đã tải lên dạng tạm.', { exact: false }),
  ).toBeVisible();
}
async function makeRecipe(page, reader) {
  await page.goto('/my/recipes/new');
  await label(page, 'Tên công thức').fill(name);
  await label(page, 'Mô tả').fill(intro);
  await label(page, 'Danh mục').selectOption(category.id);
  await label(page, 'Độ khó').selectOption('medium');
  for (const [field, value] of [
    ['Chuẩn bị (phút)', '35'],
    ['Nấu (phút)', '15'],
    ['Khẩu phần', '3'],
  ])
    await label(page, field).fill(value);
  for (const [i, food, amount] of [
    [1, 'Thịt gà', '500'],
    [2, 'Gừng tươi', '15'],
  ]) {
    await btn(page, 'Thêm nguyên liệu').click();
    await label(page, 'Tên nguyên liệu ' + i).fill(food);
    await label(page, 'Định lượng ' + i).fill(amount);
    await label(page, 'Đơn vị ' + i).fill('g');
  }
  for (const [i, text] of [
    [1, 'Ướp gà cùng gừng trong 25 phút.'],
    [2, 'Áo bột rồi chiên từng mẻ đến khi chín.'],
  ]) {
    await btn(page, 'Thêm bước nấu').click();
    await label(page, 'Hướng dẫn bước ' + i).fill(text);
  }
  await addPhoto(page, 'Ảnh bìa');
  await page.getByText('Thời gian và ảnh bước 1', { exact: true }).click();
  await addPhoto(page, 'Ảnh bước 1');
  const preview = page.getByRole('complementary', {
    name: 'Xem trước công thức',
  });
  await expect(
    preview.getByRole('heading', { name, exact: true }),
  ).toBeVisible();
  await expect(preview.getByText('Gừng tươi', { exact: true })).toBeVisible();
  await expect(preview.locator('img[src^="blob:"]')).toHaveCount(2);
  await page.evaluate(() => scrollTo(0, 0));
  await capture(page, 'editor-live');
  const previewWrites = [];
  const track = (req) => {
    if (req.method() !== 'GET' && req.url().includes('/api/'))
      previewWrites.push(req.url());
  };
  page.on('request', track);
  await btn(page, 'Xem trước toàn màn hình').click();
  const dialog = page.getByRole('dialog', { name: 'Xem trước toàn màn hình' });
  await expect(dialog.getByText(intro, { exact: true })).toBeVisible();
  await capture(page, 'full-detail');
  await btn(dialog, 'Bài viết').click();
  await expect(dialog.getByText(name, { exact: true })).toBeVisible();
  await capture(page, 'full-post');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  page.off('request', track);
  expect(previewWrites).toEqual([]);
  await btn(page, 'Tạo bản nháp').click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(label(page, 'Tên công thức')).toHaveValue(name);
  const id = page.url().match(/recipes\/([a-f0-9]{24})/)[1];
  const ownerData = await page.evaluate(
    async (id) => (await (await fetch('/api/v1/me/recipes/' + id)).json()).data,
    id,
  );
  expect(ownerData.status).toBe('draft');
  expect(
    await reader.evaluate(
      async ({ id, image }) => [
        (await fetch('/api/v1/me/recipes/' + id)).status,
        (await fetch(image)).status,
        (
          await (
            await fetch('/api/v1/me/recipe-interactions?recipeIds=' + id)
          ).json()
        ).data,
      ],
      { id, image: ownerData.coverImageUrl },
    ),
  ).toEqual([404, 404, []]);
  await page.goto('/my/recipes?tab=draft');
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await capture(page, 'library-drafts');
  await page.goto('/my/recipes/' + id + '/edit');
  await btn(page, 'Xuất bản').click();
  await btn(page, 'Xác nhận').click();
  const link = page.getByRole('link', {
    name: 'Xem công thức công khai',
    exact: true,
  });
  await expect(link).toBeVisible();
  return { id, href: await link.getAttribute('href') };
}

const read = (page, path) =>
  page.evaluate(async (path) => {
    const response = await fetch('/api/v1' + path, { cache: 'no-store' });
    const json = await response.json();
    return { status: response.status, ...json };
  }, path);
async function verifyPublishedEditing(page, reader, id, href, author) {
  const editor = '/my/recipes/' + id + '/edit';
  await reader.goto(href);
  await btn(reader, 'Lưu').click();
  await expect(btn(reader, 'Đã lưu')).toHaveAttribute('aria-pressed', 'true');
  const original = (await read(reader, href)).data;
  const second = await page.context().newPage();
  await kitchen.route(second);
  try {
    await second.goto(editor);
    await expect(label(second, 'Tên công thức')).toHaveValue(name);
    const updated = 'Karaage ướp sả chanh';
    await label(page, 'Tên công thức').fill(updated);
    await label(page, 'Mô tả').fill(intro + ' Thêm chút sả băm.');
    await label(page, 'Tên nguyên liệu 2').fill('Gừng và sả');
    await expect(
      page
        .getByRole('complementary', { name: 'Xem trước công thức' })
        .getByText(updated, { exact: true }),
    ).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await capture(page, 'published-edit');
    expect((await read(reader, href)).data.title).toBe(name);
    await btn(page, 'Cập nhật công thức').click();
    await expect(
      page.getByText('Đã cập nhật công thức công khai.', { exact: true }),
    ).toBeVisible();
    await reader.reload();
    await expect(
      reader.getByRole('heading', { name: updated, level: 1 }),
    ).toBeVisible();
    const current = (await read(reader, href)).data;
    expect(current).toMatchObject({
      recipeId: id,
      slug: original.slug,
      publishedAt: original.publishedAt,
      author: original.author,
      coverImageUrl: original.coverImageUrl,
      interactionSummary: { favoriteCount: 1, commentCount: 2 },
    });
    expect(
      (await read(reader, '/recipes?q=karaage+sa+chanh')).data.map(
        (r) => r.recipeId,
      ),
    ).toContain(id);
    await label(second, 'Tên công thức').fill('Nội dung từ tab thứ hai');
    await btn(second, 'Cập nhật công thức').click();
    await expect(
      second.getByRole('heading', { name: 'Bản trên máy chủ' }),
    ).toBeVisible();
    await second.setViewportSize({ width: 1440, height: 900 });
    await second
      .locator('.conflict-review')
      .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await second.screenshot({
      path: screenshotPath('editor-conflict-1440.png'),
    });
    await expect(label(second, 'Tên công thức')).toHaveValue(
      'Nội dung từ tab thứ hai',
    );
    await expect(btn(second, 'Cập nhật công thức')).toBeDisabled();
    expect((await read(reader, href)).data.title).toBe(updated);
  } finally {
    await second.close();
  }
  // A visibility transition keeps local work and never grants readers access to draft media.
  await label(page, 'Mô tả').fill(intro + ' Rắc hành lá khi dọn.');
  await btn(page, 'Ngừng xuất bản').click();
  await expect(page.getByText(/tạm ẩn khỏi cộng đồng/)).toBeVisible();
  await btn(page, 'Xác nhận').click();
  // The second browser tab rotated the anti-CSRF cookie; recover without reloading the draft or replaying the write.
  await expect(btn(page, 'Xác nhận lại phiên')).toBeVisible();
  await btn(page, 'Xác nhận lại phiên').click();
  await btn(page, 'Ngừng xuất bản').click();
  await btn(page, 'Xác nhận').click();
  await expect(btn(page, 'Lưu bản nháp')).toBeVisible();
  await expect(label(page, 'Mô tả')).toHaveValue(
    intro + ' Rắc hành lá khi dọn.',
  );
  expect((await read(reader, href)).status).toBe(404);
  expect(
    await reader.evaluate(
      async (url) => (await fetch(url)).status,
      original.coverImageUrl,
    ),
  ).toBe(404);
  for (const path of [
    '/me/bookmarks',
    '/me/favorites',
    author + '/recipes',
    '/recipes?category=' + category.id,
    '/me/recipe-interactions?recipeIds=' + id,
  ]) {
    const result = await read(reader, path);
    expect(result.status).toBe(200);
    expect(result.data.map((r) => r.recipeId)).not.toContain(id);
  }
  await addPhoto(page, 'Ảnh bìa');
  await btn(page, 'Lưu bản nháp').click();
  await expect(
    page.getByText('Đã lưu bản nháp.', { exact: true }),
  ).toBeVisible();
  await btn(page, 'Xuất bản').click();
  await btn(page, 'Xác nhận').click();
  await expect(
    page.getByText('Máy chủ xác nhận đã xuất bản.', { exact: true }),
  ).toBeVisible();
  const restored = (await read(reader, href)).data;
  expect(restored).toMatchObject({
    recipeId: id,
    slug: original.slug,
    publishedAt: original.publishedAt,
    interactionSummary: { favoriteCount: 1, commentCount: 2 },
  });
  expect(restored.coverImageUrl).not.toBe(original.coverImageUrl);
  expect(
    await reader.evaluate(
      async (url) => (await fetch(url)).status,
      restored.coverImageUrl,
    ),
  ).toBe(200);
  expect(
    await reader.evaluate(
      async (url) => (await fetch(url)).status,
      original.coverImageUrl,
    ),
  ).toBe(404);
  expect(
    (await read(reader, '/me/recipe-interactions?recipeIds=' + id)).data,
  ).toEqual([{ recipeId: id, saved: true, favorited: true }]);
  await reader.reload();
  await expect(btn(reader, 'Đã lưu')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    reader.getByText('Cảm ơn hướng dẫn ướp gà!', { exact: true }),
  ).toBeVisible();
}
test('Community, independent personal libraries and owner replies persist for two cooks', async ({
  page,
  browser,
}) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const reader = await context.newPage();
  try {
    const ownerAccount = await account(page, 'An Nguyễn');
    await account(reader, 'Minh Trần');
    const ownerId = (await read(page, '/auth/me')).data.id;
    await reader.goto('/users/' + ownerId);
    await btn(reader, 'Theo dõi tác giả').click();
    await expect(btn(reader, 'Bỏ theo dõi')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const { id, href } = await makeRecipe(page, reader);
    await kitchen.recipes.social.network.worker.runOnce({ limit: 100 });
    await reader.goto('/following');
    await expect(
      reader.getByRole('heading', { name, exact: true }),
    ).toBeVisible();
    await reader.screenshot({ path: screenshotPath('following-1440.png') });
    await reader.getByRole('button', { name: /^Thông báo/ }).click();
    const popover = reader.getByRole('dialog', { name: 'Thông báo gần đây' });
    await expect(
      popover.getByText('Tác giả bạn theo dõi đã đăng công thức.'),
    ).toBeVisible();
    await popover.getByRole('link', { name: 'Xem tất cả thông báo' }).click();
    await expect(
      reader.getByText('Tác giả bạn theo dõi đã đăng công thức.'),
    ).toBeVisible();
    await capture(reader, 'notifications');
    await reader.getByRole('link', { name: /^Chưa đọc/ }).click();
    await expect(
      reader.getByText('Tác giả bạn theo dõi đã đăng công thức.'),
    ).toBeVisible();
    await reader.getByRole('link', { name: 'Tất cả', exact: true }).click();
    await btn(reader, 'Đánh dấu tất cả đã đọc').click();
    await expect(reader.getByText('Đã đọc', { exact: true })).toBeVisible();
    await reader.getByRole('link', { name: /^Chưa đọc/ }).click();
    await expect(
      reader.getByRole('heading', { name: 'Bạn đã đọc hết thông báo' }),
    ).toBeVisible();
    const feed = '/recipes?view=posts&category=' + category.id;
    await reader.goto(feed);
    const post = reader
      .locator('article')
      .filter({ has: reader.getByText(name, { exact: true }) })
      .first();
    await expect(post).toBeVisible();
    await capture(reader, 'community');
    await btn(post, 'Thích').click();
    await expect(btn(post, 'Đã thích')).toHaveAttribute('aria-pressed', 'true');
    await reader.goto('/');
    const featured = reader.locator(
      'section[aria-labelledby="featured-recipes"]',
    );
    await expect(
      featured.getByRole('heading', { name: 'Công thức nổi bật', exact: true }),
    ).toBeVisible();
    await expect(
      featured.getByRole('link', { name, exact: true }),
    ).toBeVisible();
    await reader.goto(feed);
    await expect(btn(post, 'Đã thích')).toHaveAttribute('aria-pressed', 'true');
    await btn(post, 'Lưu').click();
    await expect(btn(post, 'Đã lưu')).toHaveAttribute('aria-pressed', 'true');
    await post.getByRole('button', { name: /bình luận/i }).click();
    const comment = 'Có thể ướp gà từ tối hôm trước không?';
    // The test transport drops the response only after the real API has committed.
    await reader.evaluate(() => {
      const send = window.fetch.bind(window);
      window.fetch = async (url, init) => {
        const response = await send(url, init);
        if (
          init?.method === 'POST' &&
          String(url).endsWith('/comments') &&
          response.status === 201
        ) {
          window.fetch = send;
          throw new TypeError('Lost response');
        }
        return response;
      };
    });
    const keys = [];
    reader.on('request', (req) => {
      if (req.method() === 'POST' && req.url().endsWith('/comments'))
        keys.push(req.headers()['idempotency-key']);
    });
    await label(post, 'Nội dung bình luận').fill(comment);
    await btn(post, 'Gửi bình luận').click();
    await expect(post.getByText(/Chưa xác nhận được lần gửi/)).toBeVisible();
    const toggle = post.locator('.recipe-interactions button[aria-expanded]');
    await toggle.click();
    await toggle.click();
    await expect(label(post, 'Nội dung bình luận')).toHaveValue(comment);
    await btn(post, 'Gửi bình luận').click();
    await expect(label(post, 'Nội dung bình luận')).toHaveValue('');
    await expect(
      post.locator('.comment-text').filter({ hasText: comment }),
    ).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(
      await kitchen.db.connection.models.Comment.countDocuments({
        recipeId: id,
        content: comment,
      }),
    ).toBe(1);
    await reader.goto(href);
    await expect(btn(reader, 'Đã thích')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(btn(reader, 'Đã lưu')).toHaveAttribute('aria-pressed', 'true');
    await expect(reader.getByText(comment, { exact: true })).toBeVisible();
    await expect(
      reader.getByRole('link', { name: 'Chỉnh sửa công thức', exact: true }),
    ).toHaveCount(0);
    await capture(reader, 'detail');
    await btn(reader, 'Tăng khẩu phần').click();
    await expect(
      reader.locator('.ingredients li').filter({ hasText: 'Gừng tươi' }),
    ).toContainText('20 g');
    await reader
      .locator('section.ingredients')
      .screenshot({ path: screenshotPath('scaled-ingredients.png') });
    await btn(reader, 'Về 3 người').click();
    await expect(
      reader.locator('.ingredients li').filter({ hasText: 'Gừng tươi' }),
    ).toContainText('15 g');
    const ratings = reader.getByRole('region', { name: 'Đánh giá công thức' });
    await ratings.getByRole('radio', { name: '4 sao' }).check();
    await ratings
      .getByLabel('Nhận xét (không bắt buộc)')
      .fill('Gừng rất thơm.');
    await btn(ratings, 'Lưu đánh giá').click();
    await expect(ratings.getByText('Đã lưu đánh giá.')).toBeVisible();
    await reader.reload();
    await expect(ratings.getByRole('radio', { name: '4 sao' })).toBeChecked();
    await expect(
      ratings.getByText('Gừng rất thơm.', { exact: true }),
    ).toBeVisible();
    await ratings.getByRole('radio', { name: '5 sao' }).focus();
    await reader.keyboard.press('Space');
    await btn(ratings, 'Lưu đánh giá').click();
    await expect(ratings.getByText('5/5', { exact: true })).toBeVisible();
    await ratings.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await capture(reader, 'rating');
    reader.once('dialog', (d) => d.accept());
    await btn(ratings, 'Xóa đánh giá').click();
    await expect(
      ratings.getByText('Chưa có đánh giá', { exact: true }),
    ).toBeVisible();
    await expect(btn(reader, 'Đã thích')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(btn(reader, 'Đã lưu')).toHaveAttribute('aria-pressed', 'true');
    await page.goto(href);
    await expect(btn(page, 'Sửa')).toHaveCount(0);
    await btn(page, 'Trả lời').click();
    const reply = 'Mình thường ướp trước rồi để trong ngăn mát.';
    await label(page, 'Nội dung phản hồi').fill(reply);
    await btn(page, 'Gửi phản hồi').click();
    await reader.reload();
    await reader.getByRole('button', { name: /Xem 1 phản hồi/i }).click();
    await expect(reader.getByText(reply, { exact: true })).toBeVisible();
    await btn(reader, 'Sửa').click();
    await label(reader, 'Nội dung chỉnh sửa').fill('Cảm ơn hướng dẫn ướp gà!');
    await btn(reader, 'Lưu thay đổi').click();
    await expect(
      reader.getByText('Cảm ơn hướng dẫn ướp gà!', { exact: true }),
    ).toBeVisible();
    await reader
      .getByRole('heading', { name: 'Bình luận', exact: true })
      .scrollIntoViewIfNeeded();
    await capture(reader, 'comments');
    const author = await page.locator('.detail-author a').getAttribute('href');
    for (const [who, tab] of [
      [reader, 'saved'],
      [reader, 'favorites'],
      [page, 'published'],
    ]) {
      await who.goto('/my/recipes?tab=' + tab);
      await who.reload();
      await expect(who.getByText(name, { exact: true }).first()).toBeVisible();
      await capture(who, 'library-' + tab);
    }
    await reader.goto(href);
    await btn(reader, 'Đã thích').click();
    await expect(btn(reader, 'Thích')).toHaveAttribute('aria-pressed', 'false');
    await reader.goto('/my/recipes?tab=saved');
    await expect(reader.getByText(name, { exact: true }).first()).toBeVisible();
    await reader.goto(href);
    await btn(reader, 'Thích').click();
    await expect(btn(reader, 'Đã thích')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await btn(reader, 'Đã lưu').click();
    await expect(btn(reader, 'Lưu')).toHaveAttribute('aria-pressed', 'false');
    await reader.goto('/my/recipes?tab=favorites');
    await expect(reader.getByText(name, { exact: true }).first()).toBeVisible();
    await reader.goto(author);
    await expect(reader.getByText(name, { exact: true }).first()).toBeVisible();
    await capture(reader, 'author');
    await reader.goto('/my/recipes/' + id + '/edit');
    expect((await read(reader, '/me/recipes/' + id)).status).toBe(404);
    await expect(label(reader, 'Tên công thức')).toHaveCount(0);
    await page.goto('/my/recipes?tab=published');
    await page
      .locator('.owner-list li')
      .filter({ hasText: name })
      .getByRole('button', { name: 'Sao chép' })
      .click();
    await page
      .getByRole('dialog')
      .screenshot({ path: screenshotPath('clone-confirmation.png') });
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Tạo bản sao' })
      .click();
    await expect(page).toHaveURL(/my\/recipes\/[a-f0-9]{24}\/edit$/);
    const copyId = page.url().split('/').at(-2);
    expect(copyId).not.toBe(id);
    expect((await read(page, '/me/recipes/' + copyId)).data).toMatchObject({
      title: name,
      status: 'draft',
      coverImageAssetId: null,
    });
    await page.goto('/my/recipes/' + id + '/edit');
    await expect(label(page, 'Tên công thức')).toHaveValue(name);
    await verifyPublishedEditing(page, reader, id, href, author);
    reader.once('dialog', (dialog) => dialog.accept());
    await btn(reader, 'Xóa').click();
    await expect(
      reader.getByText('Chưa có bình luận nào.', { exact: true }),
    ).toBeVisible();
    expect((await read(reader, href)).data.interactionSummary).toMatchObject({
      commentCount: 0,
      favoriteCount: 1,
    });
    await reader.goto('/account');
    await btn(reader, 'Đăng xuất').click();
    await expect(reader).toHaveURL(/\/$/);
    await reader.goto(href);
    const signIn = reader.getByRole('link', { name: 'Đăng nhập để thích' });
    await expect(signIn).toBeVisible();
    await signIn.focus();
    await capture(reader, 'guest-actions', [
      [1440, 900],
      [390, 844],
    ]);
    await signIn.click();
    await reader.getByLabel('Email').first().fill(ownerAccount.email);
    await label(reader, 'Mật khẩu *').fill(ownerAccount.password);
    await btn(reader, 'Đăng nhập').click();
    await expect(btn(reader, 'Thích')).toHaveAttribute('aria-pressed', 'false');
    await expect(btn(reader, 'Lưu')).toHaveAttribute('aria-pressed', 'false');
    // Hold only the test transport to verify private loading/error feedback and manual recovery.
    const savedRoute = '**/api/v1/me/bookmarks?*';
    let unblock;
    const barrier = new Promise((resolve) => {
      unblock = resolve;
    });
    await reader.route(savedRoute, async (route) => {
      await barrier;
      await route.abort('failed');
    });
    await reader.goto('/my/recipes?tab=saved');
    await expect(
      reader.getByText('Đang tải công thức…', { exact: true }),
    ).toBeVisible();
    await capture(reader, 'library-loading', [[1440, 900]]);
    unblock();
    await expect(reader.getByRole('button', { name: /Thử lại/ })).toBeVisible();
    await capture(reader, 'library-error', [[1440, 900]]);
    await reader.unroute(savedRoute);
    await reader.getByRole('button', { name: /Thử lại/ }).click();
    await expect(
      reader.getByRole('heading', { name: /chưa lưu/i }),
    ).toBeVisible();
    await capture(reader, 'library-empty', [
      [1440, 900],
      [390, 844],
    ]);
  } finally {
    await context.close();
  }
});

test('Collections persist order, share only visible recipes and revoke the share on delete', async ({
  page,
  browser,
}) => {
  const { email } = await account(page, 'Người giữ bộ sưu tập');
  const user = await kitchen.identity.models.User.findOne({ email });
  const actor = { user },
    dishes = [];
  const cover = await kitchen.media.service.uploadImage(
    actor,
    { buffer: photo, mime: 'image/png' },
    'recipe_cover',
    randomUUID(),
  );
  for (const title of ['Canh bí đỏ', 'Cơm gừng']) {
    const draft = await kitchen.recipes.service.create(
      actor,
      {
        title,
        ...(title === 'Cơm gừng'
          ? { coverImageAssetId: String(cover._id) }
          : {}),
        description: 'Món ăn gia đình dễ chuẩn bị.',
        categoryId: category.id,
        difficulty: 'easy',
        servings: 2,
        prepMinutes: 5,
        cookMinutes: 10,
        ingredients: [{ name: 'Gừng', quantity: 1, order: 1 }],
        steps: [{ order: 1, instruction: 'Nấu chín và dùng nóng.' }],
      },
      randomUUID(),
    );
    dishes.push(
      await kitchen.recipes.publication.publish(actor, draft._id, {
        version: draft.version,
      }),
    );
  }
  await page
    .getByRole('navigation', { name: 'Không gian nấu ăn' })
    .getByRole('link', { name: 'Bộ sưu tập', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Tạo bộ sưu tập đầu tiên' }),
  ).toBeVisible();
  await capture(page, 'collections-empty');
  await btn(page, 'Tạo bộ sưu tập').click();
  const createDialog = page.getByRole('dialog');
  await label(createDialog, 'Tên bộ sưu tập mới').fill('Bữa cơm nhà');
  const createCalls = [];
  await page.route('**/api/v1/me/collections', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    createCalls.push({
      key: route.request().headers()['idempotency-key'],
      body: route.request().postData(),
    });
    if (createCalls.length > 1) return route.fallback();
    const response = await route.fetch({
      url: 'http://127.0.0.1:' + kitchen.port + '/api/v1/me/collections',
    });
    expect(response.status()).toBe(201);
    await route.abort('failed');
  });
  await btn(createDialog, 'Tạo bộ sưu tập').click();
  await expect(btn(createDialog, 'Kiểm tra yêu cầu')).toBeVisible();
  await btn(createDialog, 'Đóng').click();
  await page
    .getByRole('navigation', { name: 'Không gian nấu ăn' })
    .getByRole('link', { name: 'Thực đơn tuần', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Không gian nấu ăn' })
    .getByRole('link', { name: 'Bộ sưu tập', exact: true })
    .click();
  await btn(page, 'Kiểm tra yêu cầu').click();
  await expect.poll(() => createCalls.length).toBe(2);
  expect(createCalls[1]).toEqual(createCalls[0]);
  expect(
    await kitchen.recipes.social.models.Collection.countDocuments({
      ownerId: user._id,
    }),
  ).toBe(1);
  await expect(
    page.getByRole('heading', { name: 'Bữa cơm nhà', level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/my\/collections\/[a-f0-9]{24}$/);
  const ownerUrl = page.url();
  for (const dish of dishes) {
    await page.goto('/recipes/' + dish.slug);
    await btn(page, 'Thêm vào bộ sưu tập').click();
    await btn(page.getByRole('dialog'), 'Bữa cơm nhà').click();
    await expect(
      page.getByText('Đã có món trong bộ sưu tập “Bữa cơm nhà”.'),
    ).toBeVisible();
  }
  await page.goto(ownerUrl);
  await btn(page, 'Lên · Cơm gừng').click();
  await page
    .getByText('Chỉnh sửa thông tin bộ sưu tập', { exact: true })
    .click();
  await label(page, 'Quyền xem').selectOption('public');
  await label(page, 'Mô tả').fill('Hai món cho bữa tối.');
  await btn(page, 'Lưu thay đổi').click();
  const share = page.getByRole('link', { name: 'Mở trang chia sẻ công khai' });
  await expect(share).toBeVisible();
  const guest = await browser.newPage();
  try {
    await kitchen.route(guest);
    await guest.goto(await share.getAttribute('href'));
    await expect(guest.locator('.recipe-card h3')).toHaveText([
      'Cơm gừng',
      'Canh bí đỏ',
    ]);
    await capture(page, 'collections');
    await page
      .getByRole('link', { name: 'Bộ sưu tập của tôi', exact: true })
      .click();
    await expect(page.getByRole('link', { name: 'Bữa cơm nhà' })).toBeVisible();
    await expect(page.getByText('Công khai · 2 công thức')).toBeVisible();
    const coverImage = page.locator('.collection-thumbnail img.recipe-image');
    await expect(coverImage).toHaveAttribute(
      'src',
      /\/api\/v1\/recipes\/.+\/images\//,
    );
    await expect
      .poll(() => coverImage.evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0);
    await capture(page, 'collections-populated');
    await page.getByRole('link', { name: 'Bữa cơm nhà' }).click();
    await page
      .getByText('Chỉnh sửa thông tin bộ sưu tập', { exact: true })
      .click();
    const collectionId = new URL(ownerUrl).pathname.split('/').at(-1);
    await kitchen.recipes.social.models.Collection.updateOne(
      { _id: collectionId },
      { $set: { description: 'Thay đổi từ phiên khác' }, $inc: { version: 1 } },
    );
    await label(page, 'Mô tả').fill('Nội dung đang soạn');
    await btn(page, 'Lưu thay đổi').click();
    await expect(btn(page, 'Tải lại bản trên máy chủ')).toBeVisible();
    await expect(label(page, 'Mô tả')).toHaveValue('Nội dung đang soạn');
    await expect(btn(page, 'Lưu thay đổi')).toBeDisabled();
    await btn(page, 'Tải lại bản trên máy chủ').click();
    await expect(label(page, 'Mô tả')).toHaveValue('Nội dung đang soạn');
    await btn(page, 'Dùng bản trên máy chủ').click();
    await expect(label(page, 'Mô tả')).toHaveValue('Thay đổi từ phiên khác');
    await kitchen.recipes.Recipe.updateOne(
      { _id: dishes[1]._id },
      { moderationStatus: 'hidden' },
    );
    await guest.reload();
    await expect(guest.locator('.recipe-card h3')).toHaveText(['Canh bí đỏ']);
    await page.reload();
    await btn(page, 'Bỏ · Món không còn công khai').click();
    await btn(page, 'Lưu thay đổi').click();
    await expect(page.locator('.collection-items li')).toHaveCount(1);
    await expect(btn(page, 'Lưu thay đổi')).toBeDisabled();
    page.once('dialog', (dialog) => dialog.accept());
    await btn(page, 'Xóa bộ sưu tập').click();
    await expect(page).toHaveURL(/\/my\/collections$/);
    const revoked = guest.waitForResponse(
      (r) =>
        r.url().endsWith('/api/v1/collections/' + collectionId) &&
        r.status() === 404,
    );
    await guest.reload();
    await revoked;
    await expect(
      guest.getByRole('heading', { name: 'Bữa cơm nhà' }),
    ).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test('Cooking workspace saves meals, copies a week and resyncs a shopping snapshot without losing manual purchases', async ({
  page,
}) => {
  const { email } = await account(page, 'Đầu bếp đi chợ');
  const user = await kitchen.identity.models.User.findOne({ email });
  await kitchen.recipes.service.create(
    { user },
    {
      title: 'Canh bí',
      servings: 2,
      ingredients: [{ name: 'Bí đỏ', quantity: 500, unit: 'g', order: 1 }],
    },
    randomUUID(),
  );
  const week = '/my/meal-plans?week=2026-12-28';
  await page.goto('/my/shopping-lists');
  await expect(
    page.getByRole('link', { name: 'Đi đến thực đơn tuần' }),
  ).toBeVisible();
  await capture(page, 'shopping-list-empty');
  await page.goto('/account');
  await btn(page, 'Tổng quan bếp của tôi').click();
  await expect(
    page.getByRole('listitem').filter({
      has: page.getByRole('link', { name: 'Công thức', exact: true }),
    }),
  ).toHaveText('Công thức1');
  await page.goto('/my/recipes');
  await page
    .getByRole('navigation', { name: 'Không gian nấu ăn' })
    .getByRole('link', { name: 'Thực đơn tuần' })
    .click();
  await page.goto(week);
  const meal = (tab) => btn(tab, 'Sửa Canh bí · Thứ Hai · Bữa tối');
  async function adjust(tab, count) {
    await meal(tab).click();
    await label(tab.getByRole('dialog'), 'Khẩu phần').fill(String(count));
    await btn(tab, 'Áp dụng thay đổi món').click();
  }
  async function addMeal() {
    await btn(page, 'Thêm món · Thứ Hai · Bữa tối').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nguồn công thức').selectOption('own');
    await dialog.getByRole('button', { name: /^Canh bí/ }).click();
    await label(dialog, 'Khẩu phần').fill('4');
    await btn(dialog, 'Thêm vào thực đơn').click();
  }
  await addMeal();
  await addMeal();
  await expect(meal(page)).toHaveCount(2);
  await meal(page).first().click();
  await page
    .getByRole('combobox', { name: 'Ngày', exact: true })
    .selectOption('6');
  await page
    .getByRole('combobox', { name: 'Bữa', exact: true })
    .selectOption('snack');
  await btn(page, 'Áp dụng thay đổi món').click();
  await btn(page, 'Sửa Canh bí · Chủ nhật · Bữa phụ').click();
  await btn(page, 'Bỏ món khỏi bữa').click();
  await expect(meal(page)).toHaveCount(1);
  page.once('dialog', (dialog) => dialog.dismiss());
  await btn(page, 'Tuần sau').click();
  await expect(page).toHaveURL(/week=2026-12-28$/);
  await btn(page, 'Lưu thực đơn').click();
  await expect(btn(page, 'Tạo danh sách đi chợ')).toBeEnabled();
  await page.reload();
  await expect(meal(page)).toContainText('4 khẩu phần');
  await capture(page, 'meal-planner');
  await page.setViewportSize({ width: 390, height: 844 });
  await btn(page, 'Chủ nhật 03/01').click();
  await expect(btn(page, 'Thêm món · Chủ nhật · Bữa sáng')).toBeVisible();
  await expect(meal(page)).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  const second = await page.context().newPage();
  try {
    await kitchen.route(second);
    await second.goto(week);
    await adjust(second, 5);
    await btn(second, 'Lưu thực đơn').click();
    await expect(btn(second, 'Tạo danh sách đi chợ')).toBeEnabled();
  } finally {
    await second.close();
  }
  await adjust(page, 6);
  await btn(page, 'Lưu thực đơn').click();
  await expect(btn(page, 'Tải lại bản trên máy chủ')).toBeVisible();
  await expect(meal(page)).toContainText('6 khẩu phần');
  await btn(page, 'Tải lại bản trên máy chủ').click();
  await expect(meal(page)).toContainText('6 khẩu phần');
  await btn(page, 'Dùng bản trên máy chủ').click();
  await expect(meal(page)).toContainText('5 khẩu phần');
  await adjust(page, 4);
  await btn(page, 'Lưu thực đơn').click();
  await expect(btn(page, 'Tạo danh sách đi chợ')).toBeEnabled();
  await btn(page, 'Tuần sau').click();
  await btn(page, 'Sao chép tuần trước').click();
  await btn(page, 'Xác nhận sao chép').click();
  await expect(meal(page)).toContainText('4 khẩu phần');
  await btn(page, 'Tuần trước').click();
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      const response = await send(url, init);
      if (
        init?.method === 'POST' &&
        String(url).endsWith('/me/shopping-lists') &&
        response.status === 201
      ) {
        window.fetch = send;
        throw new TypeError('Lost generation response');
      }
      return response;
    };
  });
  const keys = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().endsWith('/me/shopping-lists'))
      keys.push(req.headers()['idempotency-key']);
  });
  await btn(page, 'Tạo danh sách đi chợ').click();
  await expect(btn(page, 'Kiểm tra yêu cầu')).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await btn(page, 'Tuần sau').click();
  await btn(page, 'Tuần trước').click();
  await btn(page, 'Kiểm tra yêu cầu').click();
  await expect(page.getByRole('checkbox', { name: 'Bí đỏ' })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect(
    await kitchen.recipes.social.models.ShoppingList.countDocuments({
      ownerId: user._id,
    }),
  ).toBe(1);
  const listUrl = page.url();
  await btn(page, 'Thêm mặt hàng').click();
  await label(page, 'Tên mặt hàng').fill('Trà xanh');
  await btn(page, 'Lưu mặt hàng').click();
  await page.getByRole('checkbox', { name: 'Trà xanh' }).click();
  await expect(page.getByText(/Đã mua 1\/2 mục/)).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Trà xanh' })).toBeChecked();
  await page.goto(week);
  await adjust(page, 6);
  await btn(page, 'Lưu thực đơn').click();
  await expect(btn(page, 'Tạo danh sách đi chợ')).toBeEnabled();
  await page.goto(listUrl);
  await btn(page, 'Xem trước đồng bộ').click();
  await expect(page.getByText(/Tăng lượng · Bí đỏ/)).toBeVisible();
  await btn(page, 'Áp dụng thay đổi').click();
  await expect(page.getByRole('checkbox', { name: 'Trà xanh' })).toBeChecked();
  await capture(page, 'shopping-list');
  await btn(page, 'Lưu trữ danh sách').click();
  await expect(btn(page, 'Mở lại danh sách')).toBeVisible();
  await page.goto('/my/shopping-lists?status=archived');
  await expect(
    page.getByRole('link', { name: /Đi chợ tuần.*Đã mua 1\/2 mục/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Đang sử dụng' }).click();
  await expect(
    page.getByRole('link', { name: 'Đi đến thực đơn tuần' }),
  ).toBeVisible();
});

test('Recommendation discovery filters real ingredients and time, switches consent and deletes feedback', async ({
  page,
}) => {
  const { email } = await account(page, 'Người tìm món');
  const user = await kitchen.identity.models.User.findOne({ email });
  const dish = await kitchen.recipes.service.create(
    { user },
    {
      title: 'Canh gừng thử bếp',
      description: 'Món canh nấu với gừng.',
      categoryId: category.id,
      difficulty: 'easy',
      servings: 2,
      prepMinutes: 5,
      cookMinutes: 10,
      ingredients: [
        { name: 'Gừng tươi', quantity: 10, unit: 'g', order: 1 },
        { name: 'Đậu phụ', quantity: 200, unit: 'g', order: 2 },
      ],
      steps: [{ order: 1, instruction: 'Nấu chín và dùng nóng.' }],
    },
    randomUUID(),
  );
  await kitchen.recipes.publication.publish({ user }, dish._id, {
    version: dish.version,
  });
  await page.goto('/recipes');
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Gợi ý theo nguyên liệu' })
    .click();
  async function filter(minutes) {
    await label(page, 'Nguyên liệu đang có').fill('Gừng tươi');
    await label(page, 'Danh mục').selectOption(category.id);
    await label(page, 'Tổng thời gian tối đa (phút)').fill(String(minutes));
    await btn(page, 'Tìm món phù hợp').click();
  }
  await filter(10);
  await expect(page.getByText(/Chưa có món đáp ứng/)).toBeVisible();
  await filter(20);
  await expect(page.getByText('Cần thêm: Đậu phụ')).toBeVisible();
  await expect(btn(page, 'Không quan tâm')).toHaveCount(0);
  await page.getByRole('link', { name: 'Cài đặt cá nhân hóa' }).click();
  const consent = page.getByRole('checkbox', {
    name: /Cho phép dùng danh mục/,
  });
  await consent.check();
  await btn(page, 'Lưu thay đổi').click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu thay đổi tài khoản.' }),
  ).toBeVisible();
  await page.goto('/recommendations');
  await filter(20);
  await expect(page.getByText('Cần thêm: Đậu phụ')).toBeVisible();
  await capture(page, 'recommendations');
  await btn(page, 'Không quan tâm').click();
  await expect(page.getByText(/Chưa có món đáp ứng/)).toBeVisible();
  await btn(page, 'Quản lý phản hồi').click();
  await btn(page, 'Xóa phản hồi').click();
  await expect(page.getByText('Cần thêm: Đậu phụ')).toBeVisible();
  await page.getByRole('link', { name: 'Cài đặt cá nhân hóa' }).click();
  await consent.uncheck();
  await btn(page, 'Khẩu vị và nguyên liệu').click();
  await page.getByRole('checkbox', { name: 'Ăn chay', exact: true }).check();
  await btn(page, 'Lưu thay đổi').click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu thay đổi tài khoản.' }),
  ).toBeVisible();
  await page.goto('/recommendations');
  await expect(
    page.getByRole('heading', { name: 'Món gợi ý', exact: true }),
  ).toBeVisible();
  await filter(20);
  await expect(page.getByText(/Chưa có món đáp ứng/)).toBeVisible();
  await page.getByRole('link', { name: 'Cài đặt cá nhân hóa' }).click();
  await btn(page, 'Khẩu vị và nguyên liệu').click();
  const vegetarian = page.getByRole('checkbox', {
    name: 'Ăn chay',
    exact: true,
  });
  await expect(vegetarian).toBeChecked();
  await vegetarian.uncheck();
  await btn(page, 'Lưu thay đổi').click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu thay đổi tài khoản.' }),
  ).toBeVisible();
  await page.goto('/recommendations');
  await filter(20);
  await expect(page.getByText('Cần thêm: Đậu phụ')).toBeVisible();
});

test('QA-005 selects a public recipe by its complete Vietnamese title', async ({
  page,
}) => {
  const { email } = await account(page, 'Bếp cá');
  const user = await kitchen.identity.models.User.findOne({ email });
  const title = 'Cá chẽm nướng gói giấy với chanh và dầu ô liu';
  const draft = await kitchen.recipes.service.create(
    { user },
    {
      title,
      description: intro,
      categoryId: category.id,
      difficulty: 'easy',
      servings: 2,
      prepMinutes: 10,
      cookMinutes: 20,
      ingredients: [{ name: 'Cá chẽm', quantity: 500, unit: 'g', order: 1 }],
      steps: [{ order: 1, instruction: 'Bọc cá và nướng trong lò.' }],
    },
    randomUUID(),
  );
  await kitchen.recipes.publication.publish({ user }, draft._id, {
    version: draft.version,
  });
  await page.goto('/my/meal-plans?week=2026-12-28');
  await btn(page, 'Thêm món · Thứ Hai · Bữa tối').click();
  const dialog = page.getByRole('dialog');
  await label(dialog, 'Tên món').fill('x'.repeat(161));
  await btn(dialog, 'Tìm món').click();
  await expect(dialog.getByRole('alert')).toContainText('160');
  await label(dialog, 'Tên món').fill(title);
  const response = page.waitForResponse(
    (r) => new URL(r.url()).searchParams.get('q') === title,
  );
  await btn(dialog, 'Tìm món').click();
  expect((await response).status()).toBe(200);
  await dialog.getByRole('button', { name: new RegExp(title) }).click();
  await btn(dialog, 'Thêm vào thực đơn').click();
  await expect(
    btn(page, 'Sửa ' + title + ' · Thứ Hai · Bữa tối'),
  ).toBeVisible();
});
