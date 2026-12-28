// seed: test/seed.shared.spec.ts
// Runs on both runtimes (web + electron); see test/fixtures.ts.
import { test } from './fixtures';
import {
  openApp,
  createProjectWithQuery,
  selectResultView,
  setChartColumn,
  expectBarChartVisible,
  expectSql,
  expectRowCount,
  expectPersistsAcrossReloadReopenAndUrl,
} from './utils';

test.describe('Project persistence', () => {
  test('a bar chart persists across reload, navigation, and direct URL', async ({ app: page, appOrigin, appApi }) => {
    test.setTimeout(90_000);

    await openApp(page, appOrigin, appApi);
    const ctx = await createProjectWithQuery(page, {
      projectName: 'E2E Persist Test',
      queryName: 'Range Query',
      sql: 'SELECT * FROM range(10)',
    });

    // The query ran: 10 rows (range 0..9).
    await expectRowCount(page, 10);

    // Turn it into a bar chart of the single "range" column.
    await page.getByRole('tab', { name: 'View' }).click();
    await selectResultView(page, 'Chart');
    await setChartColumn(page, 'X-Axis', 'range');
    await setChartColumn(page, 'Y-Axis', 'range');
    await expectBarChartVisible(page);

    // The SQL and the bar chart survive reload, reopen, and direct URL.
    await expectPersistsAcrossReloadReopenAndUrl(page, ctx, async (p) => {
      await expectSql(p, 'SELECT * FROM range(10)');
      await expectBarChartVisible(p);
    });
  });
});
