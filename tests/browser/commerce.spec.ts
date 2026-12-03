import { readFile } from 'node:fs/promises';
import type { Route } from '@playwright/test';
import {
  test,
  expect,
  state,
  modelLoaded,
  noHorizontalOverflow,
  visibleControlWithinViewport,
} from './fixtures';

const studioName = 'BROWSER LOW 3';

test('normal clothing order: keyboard size selection, mobile checkout and immutable order', async ({
  page,
}) => {
  await page.goto('/product/field-jacket');
  await expect(
    page.getByRole('heading', { name: 'FIELD JACKET', exact: true }),
  ).toBeVisible();
  await noHorizontalOverflow(page); // 1440 desktop
  const buy = page.getByRole('button', { name: '바로 주문하기', exact: true });
  await buy.click(); // Required-option failure must move focus to the first size.
  const sizes = page.getByRole('group', { name: '사이즈 선택', exact: true });
  await expect(sizes.getByRole('button').first()).toBeFocused();
  const medium = sizes.getByRole('button', { name: 'M', exact: true });
  await medium.focus();
  await page.keyboard.press('Enter');
  await expect(medium).toHaveAttribute('aria-pressed', 'true');
  await page
    .getByRole('button', { name: '장바구니 담기', exact: true })
    .click();
  await expect.poll(async () => (await state(page)).cart.length).toBe(1);
  await buy.click();
  await expect(page).toHaveURL(/\/checkout\?buy=/);
  await page.reload();
  await expect(page.getByTestId('checkout-submit')).toContainText('189,000');
  await page.setViewportSize({ width: 390, height: 844 });
  await noHorizontalOverflow(page);
  await expect(page.getByText('배송비 포함 합계')).toBeVisible();
  await expect(page.locator('.checkout-mobile-total strong')).toContainText(
    '189,000',
  );
  await visibleControlWithinViewport(page, page.getByTestId('checkout-submit'));
  const before = await state(page);
  expect(before.cart).toHaveLength(1);
  expect(before.cart[0]).toMatchObject({
    productId: 'field-jacket',
    size: 'M',
    quantity: 1,
    config: null,
  });
  await page.getByTestId('checkout-submit').click();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9-]+$/);
  await expect(
    page.getByText(
      '주문 확정 · 모의 결제 주문이며 실제 배송은 진행되지 않습니다.',
      { exact: true },
    ),
  ).toBeVisible();
  await noHorizontalOverflow(page);
  const after = await state(page);
  expect(after.cart).toEqual(
    before.cart.map(line => ({ ...line, stock: line.stock - 1 })),
  );
  expect(after.orders[0].total).toBe(189000);
  expect(after.orders).toHaveLength(1);
  expect(after.orders[0].items[0]).toMatchObject({
    productId: 'field-jacket',
    size: 'M',
    quantity: 1,
    config: null,
  });
  await page.reload();
  expect((await state(page)).orders[0].id).toBe(after.orders[0].id);
  await page.goto('/my-page');
  await expect(page.getByRole('heading', { name: /^내 공간/ })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /로그인|로그아웃/ }),
  ).toHaveCount(0);
  await expect(page.locator('a[href*="/auth/"]')).toHaveCount(0);
  const visitor = await state(page);
  expect(visitor.workspaceId).toBe(after.workspaceId);
  expect(visitor.orders[0].id).toBe(after.orders[0].id);
  expect(visitor).not.toHaveProperty('signedIn');
  expect(visitor).not.toHaveProperty('name');
  await noHorizontalOverflow(page);
  await page.goto(`/orders/${after.orders[0].id}`);
  for (const label of [
    '출고 준비로 진행',
    '배송 중으로 진행',
    '배송 완료로 진행',
  ])
    await page.getByRole('button', { name: label, exact: true }).click();
  await expect(
    page.getByRole('button', { name: '주문 취소', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: '전체 주문 반품 신청' }).click();
  const returnDialog = page.getByRole('alertdialog', {
    name: '전체 주문 반품',
    exact: true,
  });
  await returnDialog.getByRole('button', { name: '확인', exact: true }).click();
  await page
    .getByRole('button', { name: '회수 완료 · 모의 환불', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: /^ORDER REFUNDED/ }),
  ).toBeVisible();
  const refunded = (await state(page)).orders[0];
  expect(refunded.items).toEqual(after.orders[0].items);
  expect(refunded.total).toBe(after.orders[0].total);
  expect(refunded.events.map(event => event.status)).toEqual([
    'CONFIRMED',
    'PREPARING',
    'SHIPPED',
    'DELIVERED',
    'RETURN_REQUESTED',
    'REFUNDED',
  ]);
});

test('low v3: real 3D edit, PNG export, save/reopen/share, dialog keyboard and configured order', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 960 });
  const modelResponse = page.waitForResponse(
    response =>
      /\/models\/low-v3\.glb$/.test(new URL(response.url()).pathname) &&
      response.status() === 200,
  );
  await page.goto('/studio/low');
  await modelResponse;
  await expect(page.getByTestId('studio')).toBeVisible();
  await modelLoaded(page, 'low', 3);
  await page.getByTestId('design-name').fill(studioName);
  await page.getByRole('button', { name: '코발트 색상', exact: true }).click();
  await page.getByRole('button', { name: /^스웨이드/ }).click();
  await page.getByLabel('각인', { exact: true }).fill('LOW3');
  await expect
    .poll(
      async () =>
        (await state(page)).designs.find(d => d.name === studioName)?.config
          .engraving,
    )
    .toBe('LOW3');
  const saved = (await state(page)).designs.find(d => d.name === studioName)!;
  expect(saved.config).toMatchObject({
    model: 'low',
    modelVersion: 3,
    engraving: 'LOW3',
    material: 'suede',
    colors: { upper: '#315684' },
  });
  expect(saved.preview).toMatch(/^data:image\/(webp|png);base64,/);
  for (const label of ['전체', '측면', '후면', '밑창']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(
      page.getByRole('button', { name: label, exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({
      path: test.info().outputPath(`low-v3-${label}.png`),
    });
  }
  await page.getByRole('button', { name: '전체', exact: true }).click();
  const downloadEvent = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'PNG 이미지 저장', exact: true })
    .click();
  const download = await downloadEvent;
  const pngPath = test.info().outputPath('low-v3.png');
  await download.saveAs(pngPath);
  const png = await readFile(pngPath);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.length).toBeGreaterThan(1000);
  expect(png.readUInt32BE(16)).toBeGreaterThan(100);
  expect(png.readUInt32BE(20)).toBeGreaterThan(100);
  await noHorizontalOverflow(page);
  await page.getByRole('link', { name: '내 디자인', exact: true }).click();
  await expect(page).toHaveURL('/designs');
  const card = page.locator('article').filter({
    has: page.getByRole('heading', { name: studioName, exact: true }),
  });
  await expect(card).toBeVisible();
  const remove = card.getByRole('button', { name: '삭제', exact: true });
  await remove.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', {
    name: '디자인 삭제',
    exact: true,
  });
  await expect(
    dialog.getByRole('button', { name: '취소', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    dialog.getByRole('button', { name: '삭제', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    dialog.getByRole('button', { name: '취소', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  expect((await state(page)).designs.some(d => d.id === saved.id)).toBe(true);
  await card.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/studio/low\\?design=${saved.id}`));
  await modelLoaded(page, 'low', 3);
  await expect(page.getByTestId('design-name')).toHaveValue(studioName);
  await expect(page.getByLabel('각인', { exact: true })).toHaveValue('LOW3');
  await expect(
    page.getByRole('button', { name: '코발트 색상', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '공유', exact: true }).click();
  const shareLink = page.getByRole('textbox', { name: /공유 링크/ });
  await expect(shareLink).toHaveValue(/\/share\/[A-Za-z0-9_-]+$/);
  const guest = await browser.newContext();
  const sharedPage = await guest.newPage();
  await sharedPage.goto(await shareLink.inputValue());
  await expect(
    sharedPage.getByRole('heading', { name: studioName, exact: true }),
  ).toBeVisible();
  await modelLoaded(sharedPage, 'low', 3);
  await expect(sharedPage.getByText('LOW3', { exact: true })).toBeVisible();
  await guest.close();
  await page
    .getByRole('button', { name: '사이즈 · 주문', exact: true })
    .click();
  await page
    .getByRole('group', { name: '사이즈 (mm)' })
    .getByRole('button', { name: '270', exact: true })
    .click();
  await page
    .getByRole('button', { name: '이 디자인 주문하기', exact: true })
    .click();
  await expect(page).toHaveURL(/\/checkout\?buy=/);
  await page.getByTestId('checkout-submit').click();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9-]+$/);
  const ordered = (await state(page)).orders[0];
  expect(ordered.items[0].config).toEqual(saved.config);
  expect(ordered.items[0].preview).toMatch(/^data:image\/(webp|png);base64,/);
  await page.getByRole('button', { name: '주문한 3D 다시 보기' }).click();
  const preview = page.getByRole('dialog', {
    name: '주문 당시의 디자인',
    exact: true,
  });
  await expect(preview).toBeVisible();
  await modelLoaded(page, 'low', 3);
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
});

test('failed save keeps edits: network retry, real revision conflict and independent copy', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 960 });
  await page.goto('/studio/low');
  await modelLoaded(page, 'low', 3);
  const name = page.getByTestId('design-name');
  await name.fill('SAVED BEFORE FAILURE');
  await expect.poll(async () => (await state(page)).designs.length).toBe(1);
  let failSave = true;
  const intercept = async (route: Route) => {
    const request = route.request();
    const body = request.method() === 'POST' ? request.postDataJSON() : null;
    if (body?.op === 'design.save' && failSave) await route.abort('failed');
    else await route.continue();
  };
  await page.route('**/api/demo', intercept);
  await name.fill('NETWORK RECOVERY');
  const failure = page.locator(
    '[role="alert"][data-error-code="NETWORK_ERROR"]',
  );
  await expect(failure).toBeVisible();
  await expect(name).toHaveValue('NETWORK RECOVERY');
  expect((await state(page)).designs[0].name).not.toBe('NETWORK RECOVERY');
  failSave = false;
  await page.getByTestId('studio-retry').click();
  await expect(failure).toBeHidden();
  await expect
    .poll(async () => (await state(page)).designs[0].name)
    .toBe('NETWORK RECOVERY');
  await page.unroute('**/api/demo', intercept);
  let rateLimited = true;
  const limitOnce = async (route: Route) => {
    const request = route.request();
    const body = request.method() === 'POST' ? request.postDataJSON() : null;
    if (body?.op === 'design.save' && rateLimited) {
      rateLimited = false;
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        headers: { 'Retry-After': '1' },
        body: JSON.stringify({
          error: '잠시 후 다시 시도해 주세요.',
          code: 'RATE_LIMITED',
          retryAfter: 1,
        }),
      });
    } else await route.continue();
  };
  await page.route('**/api/demo', limitOnce);
  await name.fill('RATE RECOVERY');
  await expect(
    page.locator('[role="alert"][data-error-code="RATE_LIMITED"]'),
  ).toBeVisible();
  await expect(page.getByTestId('studio-retry')).toBeDisabled();
  await expect(page.getByTestId('studio-retry')).toBeEnabled();
  await page.getByTestId('studio-retry').click();
  await expect
    .poll(async () => (await state(page)).designs[0].name)
    .toBe('RATE RECOVERY');
  await page.unroute('**/api/demo', limitOnce);
  const original = (await state(page)).designs[0];
  const concurrent = await page.evaluate(async original => {
    const response = await fetch('/api/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        op: 'design.save',
        data: {
          id: original.id,
          version: original.version,
          name: 'OTHER WINDOW',
          config: original.config,
          preview: original.preview,
        },
      }),
    });
    return response.status;
  }, original);
  expect(concurrent).toBe(200);
  await name.fill('PRESERVED LOCAL COPY');
  await page.getByLabel('각인', { exact: true }).fill('LOCAL');
  const conflict = page.locator('[role="alert"][data-error-code="CONFLICT"]');
  await expect(conflict).toBeVisible();
  await expect(name).toHaveValue('PRESERVED LOCAL COPY');
  await expect(page.getByLabel('각인', { exact: true })).toHaveValue('LOCAL');
  await expect(page.getByTestId('studio-save-copy')).toBeEnabled();
  await page.getByTestId('studio-save-copy').click();
  await expect(conflict).toBeHidden();
  await expect.poll(async () => (await state(page)).designs.length).toBe(2);
  const recovered = await state(page);
  expect(recovered.designs.find(d => d.id === original.id)).toMatchObject({
    name: 'OTHER WINDOW',
    config: original.config,
  });
  const copy = recovered.designs.find(d => d.name === 'PRESERVED LOCAL COPY')!;
  expect(copy.id).not.toBe(original.id);
  expect(copy.config).toMatchObject({
    model: 'low',
    modelVersion: 3,
    engraving: 'LOCAL',
  });
  await noHorizontalOverflow(page);
  await page.getByRole('link', { name: '내 디자인', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'PRESERVED LOCAL COPY', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'PRESERVED LOCAL COPY', exact: true }),
  ).toBeVisible();
});

test('runner v2 recovers model loading and WebGL context loss without losing the draft', async ({
  page,
  pageErrors,
}) => {
  let failModel = true;
  await page.route('**/models/runner-v2.glb', async route => {
    if (failModel) {
      failModel = false;
      await route.fulfill({ status: 503, body: 'Temporary model failure' });
    } else await route.continue();
  });
  await page.goto('/studio/runner');
  const retry = page.getByRole('button', {
    name: '다시 시도',
    exact: true,
  });
  await expect(retry).toBeVisible();
  // R3F reports its renderer error before the outer DOM boundary recovers it.
  expect(pageErrors.splice(0)).toEqual([
    expect.stringMatching(/Could not load \/models\/runner-v2\.glb:.*503/),
  ]);
  await expect(
    page.getByRole('button', { name: 'PNG 이미지 저장', exact: true }),
  ).toBeDisabled();
  await retry.click();
  await modelLoaded(page, 'runner', 2);
  await page.getByTestId('design-name').fill('RUNNER RECOVERY');
  await page.getByLabel('각인', { exact: true }).fill('RUN2');
  await expect
    .poll(async () => (await state(page)).designs[0]?.config.engraving)
    .toBe('RUN2');
  for (const label of ['전체', '측면', '후면', '밑창']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.screenshot({
      path: test.info().outputPath(`runner-v2-${label}.png`),
    });
  }
  const lost = await page.locator('canvas').evaluate(canvas => {
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    extension?.loseContext();
    return !!extension;
  });
  expect(lost).toBe(true);
  await expect(retry).toBeVisible();
  expect(pageErrors.splice(0)).toEqual(['WebGL context lost']);
  await expect(
    page.getByRole('button', { name: 'PNG 이미지 저장', exact: true }),
  ).toBeDisabled();
  await retry.click();
  await modelLoaded(page, 'runner', 2);
  await expect(page.getByTestId('design-name')).toHaveValue('RUNNER RECOVERY');
  await expect(page.getByLabel('각인', { exact: true })).toHaveValue('RUN2');
  await expect(
    page.getByRole('button', { name: 'PNG 이미지 저장', exact: true }),
  ).toBeEnabled();
});

test('an invalid stored draft cannot strand the editor in a failed-save loop', async ({
  page,
}) => {
  await page.goto('/my-page');
  const visitor = await state(page);
  await page.evaluate(workspaceId => {
    localStorage.setItem(
      `nijoow:draft:${workspaceId}:low`,
      JSON.stringify({
        id: null,
        name: { invalid: true },
        version: 'broken',
        config: {
          model: 'low',
          modelVersion: 1,
          material: 'leather',
          engraving: '',
          colors: {
            upper: '#ffffff',
            panel: '#ffffff',
            sole: '#ffffff',
            laces: '#ffffff',
          },
        },
      }),
    );
  }, visitor.workspaceId);
  await page.goto('/studio/low');
  await modelLoaded(page, 'low', 3);
  await expect(page.getByTestId('design-name')).toHaveValue(
    'EVERYDAY LOW — MY EDIT',
  );
  expect((await state(page)).designs).toHaveLength(0);
  await page.getByLabel('각인', { exact: true }).fill('LOW3');
  await expect.poll(async () => (await state(page)).designs.length).toBe(1);
  expect((await state(page)).designs[0].config.modelVersion).toBe(3);
  await expect(page.locator('[role="alert"][data-error-code]')).toHaveCount(0);
});

test('two runner designs can be saved independently and the first shared with another visitor', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: '러너 편집하기', exact: true }).click();
  await modelLoaded(page, 'runner', 2);
  const palette = page.getByRole('button', { name: '코발트 색상' });
  await expect(palette).toBeInViewport({ ratio: 0.9 });
  await palette.click();
  const engraving = page.getByLabel('각인', { exact: true });
  await page.getByRole('button', { name: /^스웨이드/ }).click();
  await engraving.fill('   ');
  await expect(page.locator('.studio-purchase strong')).toContainText(
    '234,000',
  );
  await engraving.fill('FIRST');
  await page.getByRole('button', { name: '색상 초기화', exact: true }).click();
  await expect(engraving).toHaveValue('FIRST');
  await expect(page.getByRole('button', { name: /^스웨이드/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(palette).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('design-name').fill('첫 번째 러너');
  const shelf = page.getByRole('link', { name: '내 디자인', exact: true });
  await shelf.click();
  await expect(page).toHaveURL('/designs');
  const first = (await state(page)).designs[0];
  await page.getByRole('link', { name: '새 디자인', exact: true }).click();
  await expect(engraving).toHaveValue('');
  await page.getByTestId('design-name').fill('두 번째 러너');
  await engraving.fill('SECOND');
  await expect
    .poll(async () =>
      (await state(page)).designs.some(d => d.config.engraving === 'SECOND'),
    )
    .toBe(true);
  await page.reload();
  await expect(engraving).toHaveValue('SECOND');
  await shelf.click();
  await expect(page).toHaveURL('/designs');
  const designs = (await state(page)).designs;
  expect(designs).toHaveLength(2);
  expect(designs.find(d => d.id === first.id)).toMatchObject({
    name: '첫 번째 러너',
    config: first.config,
  });
  await page
    .locator('article')
    .filter({ hasText: '첫 번째 러너' })
    .getByRole('link')
    .click();
  await expect(engraving).toHaveValue('FIRST');
  await page.getByRole('button', { name: '공유', exact: true }).click();
  const link = page.getByRole('textbox', { name: /공유 링크/ });
  await expect(link).toHaveValue(/\/share\//);
  const visitor = await browser.newContext();
  try {
    const shared = await visitor.newPage();
    await shared.goto(await link.inputValue());
    await expect(
      shared.getByRole('heading', { name: '첫 번째 러너' }),
    ).toBeVisible();
    await expect(shared.getByText('FIRST', { exact: true })).toBeVisible();
    expect((await state(shared)).designs).toHaveLength(0);
  } finally {
    await visitor.close();
  }
});

test('product purchase controls recover after the visitor data fails to load', async ({
  page,
}) => {
  await page.route('**/api/demo', route =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: '일시 오류' }),
    }),
  );
  await page.goto('/product/field-jacket');
  const retry = page.getByRole('button', { name: '다시 불러오기' });
  await expect(retry).toBeVisible();
  await page.getByRole('button', { name: 'M', exact: true }).click();
  await page.unroute('**/api/demo');
  await retry.click();
  await expect(
    page.getByRole('button', { name: '바로 주문하기' }),
  ).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'M', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});
