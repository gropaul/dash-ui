import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures';
import { openApp, expectAppReady, createProject, goToConnections, waitForPersist } from './utils';

const REMOTE_DATABASE = 'https://raw.githubusercontent.com/gropaul/dash-ui/main/test/data/sources.duckdb';

test.describe('Connections', () => {
  test('a database is attached by its path, and mistakes are shown in the dialog', async ({ app: page, appOrigin, appApi }, testInfo) => {
    test.setTimeout(120_000);
    // The browser's DuckDB cannot read the machine's files.
    const database = testInfo.project.metadata.target === 'web'
      ? REMOTE_DATABASE
      : path.resolve('test/data/sources.duckdb');
    let sameName = `${REMOTE_DATABASE}?copy`;
    if (testInfo.project.metadata.target !== 'web') {
      sameName = testInfo.outputPath('sources.duckdb');
      fs.copyFileSync(database, sameName);
    }

    await openApp(page, appOrigin, appApi);
    await createProject(page, 'E2E Connections');
    await goToConnections(page);

    const dialog = page.getByRole('dialog', { name: 'Attach Database' });
    const attach = async (value: string) => {
      await dialog.getByRole('textbox', { name: 'Path or URL' }).fill(value);
      await dialog.getByRole('button', { name: 'Attach', exact: true }).click();
    };

    // A mistyped path is an error, not a new empty database.
    await page.getByRole('button', { name: 'Attach', exact: true }).click();
    await attach('/nowhere/typo.duckdb');
    await expect(dialog.getByRole('alert')).toHaveText('There is no file at /nowhere/typo.duckdb');

    await attach(database);
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText('sources', { exact: true })).toBeVisible();
    await expect(page.getByText('typo', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Attach', exact: true }).click();
    await attach(sameName);
    await expect(dialog.getByRole('alert')).toContainText('A database named "sources" is already attached');
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await waitForPersist(page);
    await page.reload();
    await expectAppReady(page);
    await expect(page.getByText('sources', { exact: true })).toBeVisible();
  });

  test('connecting again while a project is open opens it again', async ({ app: page, appOrigin, appApi }, testInfo) => {
    test.skip(testInfo.project.metadata.target === 'electron', 'the desktop app has one engine and no other to connect to');

    await openApp(page, appOrigin, appApi);
    await createProject(page, 'E2E Reconnect');

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Connections' }).click();
    await settings.getByRole('button', { name: 'Connect', exact: true }).click();

    await expectAppReady(page);
    await expect(page.getByRole('button', { name: 'Show the files of E2E Reconnect' })).toBeVisible();
  });
});
