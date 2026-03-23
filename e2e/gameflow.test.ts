import { test, expect } from '@playwright/test';

test('Facilitator flow: create, join, respond, force start', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');

  await page.getByRole('link', { name: 'Create Game' }).first().click();
  const question = 'What is the meaning of life?';
  await page.getByLabel('Question').fill(question);
  await page.getByRole('button', { name: 'Create Game' }).click();

  const hostToken = (await page.locator('.code-block').first().textContent())?.trim();
  expect(hostToken).toBeTruthy();

  const inviteCode = page.locator('.invite-row code').first();
  await expect(inviteCode).toBeVisible({ timeout: 15_000 });
  const inviteUrl = (await inviteCode.textContent())?.trim();
  expect(inviteUrl).toBeTruthy();
  expect(inviteUrl).toContain('/join/');

  const playerPage = await page.context().newPage();
  await playerPage.goto(inviteUrl as string);
  await playerPage.getByLabel('Name').fill('Junior Dev');
  await playerPage.getByRole('button', { name: 'Join Game' }).click();
  await expect(playerPage.getByRole('heading', { name: 'Lens Assignment' })).toBeVisible();

  await playerPage.getByRole('button', { name: 'Write Response' }).click();
  await playerPage.getByLabel('Your Response').fill('A deliberate test response from the lens.');
  await playerPage.getByRole('button', { name: 'Submit Response' }).click();
  await expect(playerPage.getByRole('heading', { name: 'Live Lobby' })).toBeVisible();

  await page.goto('/admin');
  const adminLink = page.getByRole('link', { name: question });
  await expect(adminLink).toBeVisible({ timeout: 15_000 });
  await adminLink.click();

  await page.getByLabel('Host Token').fill(hostToken as string);
  await page.getByRole('button', { name: 'Force Start Deliberation' }).click();

  await expect(page.getByText('"status": "deliberation"')).toBeVisible({ timeout: 20_000 });
});
