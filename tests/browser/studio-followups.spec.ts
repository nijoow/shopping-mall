import { test, expect, state } from './fixtures';

test('the latest engraving is acknowledged before leaving and stays on the saved design', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/studio/runner?new=1');
  const engraving = page.getByLabel('각인', { exact: true });
  const status = page.locator('.save-status');
  await engraving.fill('FIRST');
  await expect(status).toHaveText('저장 완료');

  await engraving.fill('LATEST');
  await expect(status).not.toHaveText('저장 완료');
  await page.getByRole('link', { name: '내 디자인', exact: true }).click();
  await expect(page).toHaveURL('/designs');

  const [design] = (await state(page)).designs;
  expect(design.config.engraving).toBe('LATEST');
  await page.locator('a.design-image').click();
  await expect(engraving).toHaveValue('LATEST');
});

test('opening a share and refreshing its editor uses one edited copy', async ({
  page,
  browser,
}) => {
  await page.goto('/studio/runner?new=1');
  await page.getByLabel('각인', { exact: true }).fill('SOURCE');
  await expect(page.locator('.save-status')).toHaveText('저장 완료');
  await page.getByRole('button', { name: '공유', exact: true }).click();
  const link = page.getByRole('textbox', { name: /공유 링크/ });
  await expect(link).toHaveValue(/\/share\//);

  const guest = await browser.newContext();
  try {
    const copy = await guest.newPage();
    await copy.goto(await link.inputValue());
    const studio = copy.getByRole('link', { name: '내 디자인으로 만들기' });
    const sourcePath = await studio.getAttribute('href');
    await studio.click();
    const engraving = copy.getByLabel('각인', { exact: true });
    await expect(engraving).toHaveValue('SOURCE');
    expect((await state(copy)).designs).toHaveLength(0);
    await engraving.fill('GUEST');
    await expect(copy.locator('.save-status')).toHaveText('저장 완료');
    const [saved] = (await state(copy)).designs;
    await copy.reload();
    await expect(engraving).toHaveValue('GUEST');
    await expect(copy.locator('.save-status')).toHaveText('저장 완료');
    await copy.goto(new URL(sourcePath!, copy.url()).href);
    await expect(engraving).toHaveValue('GUEST');
    await expect(copy.locator('.save-status')).toHaveText('저장 완료');
    expect((await state(copy)).designs.map(d => d.id)).toEqual([saved.id]);
  } finally {
    await guest.close();
  }
});

test('Korean item search ranks item-category matches above mentions in descriptions', async ({
  page,
}) => {
  const headings = page.locator('.product-grid h3');
  await page.goto('/shop/all?q=' + encodeURIComponent('가방'));
  await expect(headings).toHaveText(['DAILY CROSSBODY']);
  await page.goto('/shop/all?q=' + encodeURIComponent(' 스니커즈 '));
  await expect(headings.first()).toHaveText('FORM RUNNER');
  await expect(headings.nth(1)).toHaveText('EVERYDAY LOW');
});

test('the selected preset photo matches product, direct checkout and submitted order', async ({
  page,
}) => {
  await page.goto('/product/runner');
  await page.getByRole('button', { name: 'PHOTO', exact: true }).click();
  const productPhoto = page.locator('.product-stage img');
  await expect(productPhoto).toHaveAttribute('src', /runner-v2\.png/);
  await page.getByRole('button', { name: 'NIGHT', exact: true }).click();
  const night = /runner-v2-night\.webp/;
  await expect(productPhoto).toHaveAttribute('src', night);
  await expect
    .poll(() =>
      productPhoto.evaluate(img => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: '270', exact: true }).click();
  await page
    .getByRole('button', { name: '바로 주문하기', exact: true })
    .click();
  await expect(page.locator('.checkout-lines .cart-photo img')).toHaveAttribute(
    'src',
    night,
  );
  await page.getByTestId('checkout-submit').click();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9-]+$/);
  expect((await state(page)).orders[0].items[0]).toMatchObject({
    image: '/editorial/runner-v2-night.webp',
    config: { colors: { upper: '#343639', panel: '#1b1d20' } },
  });
});

test('a visit with no design edits does not create a saved design', async ({
  page,
}) => {
  let saveRequests = 0;
  page.on('request', request => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/demo' &&
      request.postDataJSON()?.op === 'design.save'
    )
      saveRequests += 1;
  });
  await page.goto('/studio/runner?preset=night');
  await expect(page.getByTestId('studio')).toBeVisible();
  // Model readiness is not a design change; wait through the old debounce window.
  await expect(page.getByTestId('product-viewer')).toHaveAttribute(
    'data-loaded',
    'true',
  );
  await page.waitForTimeout(1300);
  await page.getByRole('link', { name: '내 디자인', exact: true }).click();
  await expect(page).toHaveURL('/designs');
  expect((await state(page)).designs).toHaveLength(0);
  expect(saveRequests).toBe(0);
});
