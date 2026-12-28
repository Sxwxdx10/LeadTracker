import { test } from '@playwright/test';
test('picture', async ({ page }) => {
  const context = await page.context().browser()!.newContext({ viewport: { width: 390, height: 640 }, deviceScaleFactor: 3 });
  const phone = await context.newPage();
  await phone.setContent('<style>body{font:17px/1.6 sans-serif;width:390px;margin:0;padding:16px}h1{font-size:28px;margin:12px 0}p{margin:10px 0}</style><h1>Ada Martin</h1><p>message appeler vidéo courriel</p><p>mobile</p><p>+33 6 12 34 56 78</p><p>courriel</p><p>ada.martin@example.com</p>');
  const image = await phone.screenshot({ clip: { x: 0, y: 0, width: 280, height: 270 } });
  console.log('PIC ' + test.info().project.name + ' ' + image.toString('base64'));
});
