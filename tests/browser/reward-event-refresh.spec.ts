import { test, expect } from './request-diagnostics';
import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreRewardPage } from '../../lib/pulls/rewardTrackerPage';

for (const theme of ['dark','light']) {
  test(`reward cards and sanity amounts use canonical routes (${theme})`, async ({page}, info) => {
    await page.addInitScript(theme => localStorage.setItem('theme',theme), theme);
    await page.goto('/free-op?view=stages');
    await expect(page).toHaveURL(/\/reward-tracker\?view=stages/);
    // The bundled fallback predates welfare rows; exercise the current release shape.
    await page.route('**/reward-tracker?view=stages', async route => {
      const response=await route.fetch(); const html=await response.text();
      const match=/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html)!;
      const data=JSON.parse(match[1]);
      data.props.pageProps = restoreRewardPage(unpackPageProps(data.props.pageProps));
      const props=data.props.pageProps;
      props.now=Date.now()-300_000;
      props.freeRewards=[...props.freeRewards,{id:'qa:gladiia',group:'Welfare operators',name:'Gladiia · Record Restoration: 15 stars',event:'Under Tides',source:'trail',forecast:false,startAt:Date.now()-120_000,
        href:'/events/%5BSide%20Story%5D%20Under%20Tides',rewards:[{id:'char_474_glady',name:'Gladiia',rarity:6,count:1}]}];
      props.rewardIcons.char_474_glady='/six-star-icons/Gladiia - Base.webp';
      await route.fulfill({response,body:html.replace(match[1],JSON.stringify(data).replace(/</g,'\\u003c'))});
    });
    await page.reload();
    const welfare=page.getByRole('list',{name:'Welfare operators to claim',exact:true});
    const card=welfare.locator('.free-op-welfare-card').first();
    await expect(card).toBeVisible();
    await expect(card).toHaveCSS('border-top-width','1px');
    expect(await card.evaluate(el=>getComputedStyle(el).borderTopColor)).not.toBe('rgba(0, 0, 0, 0)');
    await expect(card.locator('.rarity-frame')).toHaveCSS('border-top-width','2px');
    await expect(card.locator('.selector-score')).toHaveCSS('position','absolute');
    await expect(card.locator('.selector-score')).toHaveText('+3');
    await expect(card.locator('.selector-howto')).toHaveAttribute('href',/^\/events\//);
    const stage=page.locator('.pulls-past-row').first();
    await expect(stage.locator('.pulls-reward-amount[title="Originite Prime"]')).toBeVisible();
    await expect(stage.locator('.pulls-reward-amount[title="Sanity"] img')).toHaveAttribute('src',/sanity\.webp/);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(process.env.ARKPEDIA_QA_CAPTURE)await page.screenshot({path:`${process.env.ARKPEDIA_QA_CAPTURE}/reward-refresh-${theme}-${info.project.name}.png`,fullPage:true});
  });

  test(`Relaunch Anchor official guide opens full-size images (${theme})`, async ({page},info) => {
    await page.addInitScript(theme => localStorage.setItem('theme',theme), theme);
    await page.goto('/events/%5BReclamation%20Algorithm%5D%20Relaunch%20Anchor#overview');
    await expect(page.locator('.event-mode-gallery img')).toHaveCount(8);
    await expect(page.getByRole('link',{name:'Mechanics post ↗',exact:true})).toHaveClass('ghost');
    const panel=page.getByRole('button',{name:'Enlarge Rebuilding New Rhodes Island',exact:true});
    await panel.scrollIntoViewIfNeeded();
    await expect.poll(()=>panel.locator('img').evaluate((image: HTMLImageElement)=>image.naturalWidth),{timeout:20000}).toBe(1920);
    await panel.click();
    const zoom=page.getByRole('dialog',{name:'Rebuilding New Rhodes Island artwork',exact:true});
    await expect(zoom).toBeVisible();
    await expect.poll(()=>zoom.locator('img').first().evaluate((image: HTMLImageElement)=>image.naturalWidth),{timeout:20000}).toBe(1920);
    await page.keyboard.press('Escape');
    await expect(zoom).not.toBeVisible();
    await expect(panel).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(process.env.ARKPEDIA_QA_CAPTURE)await page.screenshot({path:`${process.env.ARKPEDIA_QA_CAPTURE}/anchor-refresh-${theme}-${info.project.name}.png`});
  });

  test(`Desktop Chibis project shows real companion models (${theme})`, async ({page},info) => {
    await page.addInitScript(theme => localStorage.setItem('theme',theme), theme);
    await page.goto('/community/projects');
    const art=page.locator('.community-project-art-chibis');
    await expect(art.locator('canvas[data-framed="true"]')).toHaveCount(2,{timeout:20000});
    await expect(art.locator('.community-project-mark')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(process.env.ARKPEDIA_QA_CAPTURE)await page.screenshot({path:`${process.env.ARKPEDIA_QA_CAPTURE}/chibis-refresh-${theme}-${info.project.name}.png`});
  });
}

test('guide artwork escapes a filtered section and fits above the controls on short screens', async ({page, isMobile}) => {
  const size = isMobile ? { width: 844, height: 320 } : { width: 1226, height: 547 };
  await page.setViewportSize(size);
  // Exercise the same viewer on the baseline release, which predates grouped guides.
  await page.goto('/events/%5BReclamation%20Algorithm%5D%20Relaunch%20Anchor#overview');
  const section = page.locator('[data-event-section="overview"]');
  // Grouped guides have a glass panel. Its backdrop filter contains fixed descendants.
  await section.evaluate(element => { element.style.backdropFilter = 'blur(5px)'; });
  const button = section.locator('.event-mode-image').last();
  await button.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await button.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // A stable scrollbar gutter can narrow the viewport available to fixed elements.
  const viewport = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position: fixed; inset: 0';
    document.body.append(probe);
    const { width, height } = probe.getBoundingClientRect();
    probe.remove();
    return { width, height };
  });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
  const image = dialog.locator('.skin-zoom-image');
  await image.evaluate((img: HTMLImageElement) => img.decode());
  await expect(image).toHaveCSS('object-fit', 'contain');
  const bounds = (await image.boundingBox())!;
  const controls = (await dialog.locator('.skin-zoom-controls').boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(controls.y + 1);
  expect(controls.y + controls.height).toBeLessThanOrEqual(viewport.height + 1);
  const position = dialog.locator('.skin-zoom-position');
  await expect(position).toHaveText('8 / 8');
  // A click in the artwork leaves the keyboard target on the body.
  await image.click();
  await page.keyboard.press('ArrowRight');
  await expect(position).toHaveText('1 / 8');
  await page.keyboard.press('ArrowLeft');
  await expect(position).toHaveText('8 / 8');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(position).toHaveText('1 / 8');
  await dialog.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(position).toHaveText('8 / 8');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
});

test('guide swipes wrap at fitted scale and pan when enlarged', async ({page, isMobile}) => {
  test.skip(!isMobile, 'Uses the touch-enabled Chromium project');
  await page.goto('/events/%5BReclamation%20Algorithm%5D%20Relaunch%20Anchor#overview');
  await page.locator('.event-mode-image').first().tap();
  const dialog = page.getByRole('dialog');
  const position = dialog.locator('.skin-zoom-position');
  const reset = dialog.getByRole('button', { name: 'Reset' });
  await expect(position).toHaveText('1 / 8');
  const session = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize()!;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...xs: number[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((dx, id) => ({ id, x: width / 2 + dx, y: height / 2 })) });
  const swipe = async () => {
    await touch('touchStart', -70);
    await touch('touchMove', 70);
    await touch('touchEnd');
  };
  await swipe();
  await expect(position).toHaveText('8 / 8');
  await touch('touchStart', -30, 30);
  await touch('touchMove', -90, 90);
  await touch('touchEnd');
  await expect(reset).toBeEnabled();
  const image = dialog.locator('.skin-zoom-image');
  const transform = () => image.evaluate(el => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return { scale: matrix.a, x: matrix.e, y: matrix.f };
  });
  const zoom = await transform();
  expect(zoom.scale).toBeGreaterThan(1);
  await swipe();
  await expect.poll(async () => (await transform()).x).toBeGreaterThan(zoom.x);
  await expect(position).toHaveText('8 / 8');

  // Keep the tap on the same Chromium input session as the pinch and pan.
  // Let Chromium sequence finger down and up after the pan has rendered.
  const box = (await reset.boundingBox())!;
  await session.send('Input.synthesizeTapGesture', {
    x: box.x + box.width / 2, y: box.y + box.height / 2, gestureSourceType: 'touch', tapCount: 1,
  });
  await expect(reset).toBeDisabled();
  await expect.poll(transform).toEqual({ scale: 1, x: 0, y: 0 });
  await touch('touchStart', -70);
  await touch('touchMove', 70);
  await touch('touchCancel');
  await expect(position).toHaveText('8 / 8');
  await swipe();
  await expect(position).toHaveText('7 / 8');
});
