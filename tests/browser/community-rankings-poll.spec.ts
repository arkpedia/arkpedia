import { expect,test,type Locator,type Page,type TestInfo } from '@playwright/test';
import { readOnly } from './census-routes';
import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreStatisticsProps } from '../../lib/community/statisticsPageData';

async function setup(page:Page,theme:string,signedIn=true){
  await readOnly(page);
  await page.addInitScript(theme=>{localStorage.setItem('theme',theme);},theme);
  const user={user:{id:'poll-tester',name:'Private name'},profile:{username:'Poll tester',friendTag:null,friendServer:null},linkedProviders:['google'],linkedAccounts:[{id:'g',providerId:'google'}],revision:0,syncReviewed:true,gameSync:false,personalSync:false,historySync:false,paused:false,data:{},providers:['google','discord']};
  await page.route('**/api/cloud-account',route=>route.fulfill(signedIn?{json:user}:{status:401,json:{providers:['google']}}));
  await page.route('**/api/community/sharing',route=>route.fulfill({json:{stats:false,shareTag:false,openRequests:false,revision:0}}));
  await page.route('**/api/community/rankings?**',route=>{const query=new URL(route.request().url()).searchParams;if(query.has('stage')&&!query.get('stage'))return route.fulfill({status:503,json:{error:'An unused stage must be omitted.'}});return route.fulfill({json:{source:'daily-snapshot',capturedAt:'2026-11-06T04:17:00Z',contributors:20,replayContributors:12,replays:120,clearContributors:12,clearRecords:120,clearedStages:15,
    stageClears:[{stageId:'main_01-07',slug:'1-7',code:'1-7',name:'The Tyrant',image:'1-7.webp',clears:100},{stageId:'main_00-01',slug:'0-1',code:'0-1',name:'Collapse',image:'0-1.webp',clears:50}],
    stageCoverage:[{operator:'Thorns',stages:10},{operator:'Amiya',stages:2}],
    roster:[{operator:'Thorns',owned:18,builds:18,e2:17,m9:4,m3:[1,0,11],unraised:0,maxed:8},{operator:'Amiya',owned:20,builds:20,e2:10,m9:2,m3:[0,8,1],unraised:3,maxed:0}],
    battles:[{charId:'char_293_thorns',skill:2,squads:50,deployed:45,deployments:60,activations:90,benched:5},{charId:'char_002_amiya',skill:0,squads:30,deployed:2,deployments:2,activations:1,benched:28}]}});});
}
async function capture(page:Page,name:string,info:TestInfo){
  await page.evaluate(()=>document.fonts.ready);
  await page.locator('main img, dialog img').evaluateAll(async images=>{
    await Promise.all(images.filter(image=>{const box=image.getBoundingClientRect();return box.bottom>0&&box.top<innerHeight;}).map(image=>(image as HTMLImageElement).decode().catch(()=>{})));
  });
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  if(process.env.ARKPEDIA_QA_CAPTURE)await page.screenshot({path:`${process.env.ARKPEDIA_QA_CAPTURE}/${name}-${info.project.name}.png`,animations:'disabled'});
}
async function choose(root:Page|Locator,label:string,value:string){await root.getByRole('combobox',{name:label,exact:true}).click();await root.getByRole('option',{name:value,exact:true}).click();}
async function podiumSteps(root:Locator){
  await root.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(animation=>animation.effect?.getTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{})));});
  const steps=await root.getByRole('listitem').evaluateAll(items=>items.map(item=>{
    const rank=Number(item.getAttribute('data-rank'));
    const marker=Array.from(item.querySelectorAll('strong')).find(el=>el.textContent===`#${rank}`)!;
    const step=marker.parentElement!,box=step.getBoundingClientRect();
    return {rank,height:box.height,bottom:box.bottom,color:getComputedStyle(step).borderTopColor};
  }));
  for(const a of steps)for(const b of steps){
    expect(Math.abs(a.bottom-b.bottom)).toBeLessThan(1);
    if(a.rank<b.rank){expect(a.height-b.height).toBeGreaterThanOrEqual(24);expect(a.color).not.toBe(b.color);}
    if(a.rank===b.rank){expect(Math.abs(a.height-b.height)).toBeLessThan(1);expect(a.color).toBe(b.color);}
  }
}
for(const theme of ['dark','light']){
  test(`ownership rankings and roster sort use each operator’s sample (${theme})`,async({page},info)=>{
    await setup(page,theme,false);
    const row={operator:'Thorns',owned:1,contributors:1,builds:1,e2:1,m9:0,unraised:0,maxed:0};
    await page.route('**/api/community/rankings?**',route=>route.fulfill({json:{
      contributors:100,roster:[row,{...row,operator:'SilverAsh',contributors:100,owned:90},{...row,operator:'Exusiai',contributors:0,owned:0,builds:0,e2:0}],
      replayContributors:0,replays:0,battles:null,
    }}));
    await page.goto('/community/statistics?metric=owned&mode=relative');
    const dialog=page.getByRole('dialog',{name:'6★ ownership'});
    await expect(dialog.getByRole('listitem')).toHaveCount(2);
    const top=dialog.getByRole('listitem').first();
    await expect(top).toContainText('Thorns');
    await expect(top).toContainText('100.0%');
    await expect(top).toContainText('1 / 1 contributor');
    await expect(dialog.getByText('100 contributors total',{exact:true})).toBeVisible();
    await capture(page,`ownership-rankings-${theme}`,info);
    await page.goto('/operators?sort=community-owned');
    await expect(page.locator('main a[href*="/operators/Thorns"]').first()).toContainText('100.0% Owned');
    await expect(page.locator('main a[href*="/operators/SilverAsh"]').first()).toContainText('90.0% Owned');
  });
  test(`statistics filters, replay metrics and keyboard help (${theme})`,async({page},info)=>{
    await setup(page,theme);await page.goto('/community/statistics');await expect(page.getByRole('button',{name:'Elite 2 promotion',exact:true})).toContainText('17');await expect(page.getByRole('heading',{name:'Community statistics',exact:true})).toHaveCount(1);await expect(page.getByRole('list',{name:'Operator rankings',exact:true}).getByRole('button')).toHaveCount(6);await capture(page,`statistics-cards-roster-${theme}`,info);await page.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Relative',exact:true}).click();await expect(page.getByRole('button',{name:'Elite 2 promotion',exact:true})).toContainText('94.4%');await expect(page.getByRole('region',{name:'Community totals',exact:true}).locator('dd').last()).toHaveText('27');await expect.poll(()=>new URL(page.url()).searchParams.get('mode')).toBe('relative');await page.reload();await expect(page.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Relative',exact:true})).toHaveAttribute('aria-pressed','true');await page.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Absolute',exact:true}).click();
    const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
    const { operators } = restoreStatisticsProps(unpackPageProps(data.props.pageProps));
    const operatorKeys = [...new Set(operators.flatMap(Object.keys))].sort();
    expect(operatorKeys).toEqual(['art','charIds','className','icon','name','rarity','skillIcons','skills']);
    await page.getByRole('button',{name:'Skill mastery',exact:true}).click();const mastery=page.getByRole('dialog',{name:'Skill mastery',exact:true});
    await expect(mastery.getByRole('listitem').first()).toContainText('Thorns');await expect(mastery.getByRole('listitem').first()).toContainText('Skill 3');await expect(mastery.getByRole('listitem').first()).toContainText('11');const pair=mastery.locator('tbody tr').first().locator('td').nth(1).locator('img');await expect(pair).toHaveCount(2);expect(await pair.first().getAttribute('src')).not.toContain('skill-icons');expect(await pair.last().getAttribute('src')).toContain('skill-icons');
    await mastery.getByRole('group',{name:'Ranking order',exact:true}).getByRole('button',{name:'Ascending',exact:true}).click();await expect(mastery.getByRole('listitem').first()).toContainText('Amiya');await expect(mastery.getByRole('listitem').first()).toContainText('Skill 1');
    await mastery.getByRole('group',{name:'Ranking order',exact:true}).getByRole('button',{name:'Descending',exact:true}).click();await mastery.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Relative',exact:true}).click();await expect(mastery.getByText('61.1%',{exact:true})).toBeVisible();await capture(page,`statistics-mastery-${theme}`,info);
    await mastery.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Absolute',exact:true}).click();await page.keyboard.press('Escape');
    await expect(page.locator('time[datetime="2026-11-06T04:17:00Z"]').first()).toBeVisible();const help=page.getByRole('button',{name:'How community rankings work',exact:true});await help.focus();await help.press('Enter');await expect(page.getByRole('region',{name:'How community rankings work',exact:true})).toContainText('recorded manual');await expect(page.getByRole('region',{name:'How community rankings work',exact:true})).toContainText('Statistics update daily.');await expect(page.getByRole('region',{name:'How community rankings work',exact:true})).toContainText('stages that cannot save an auto-deploy are not included');await capture(page,`statistics-help-${theme}`,info);await page.keyboard.press('Escape');await expect(help).toBeFocused();
    await page.getByRole('tab',{name:'Operator Usage',exact:true}).click();await expect(page.getByText('Auto-deploy data only. Clears from stages that cannot save auto-deploys are not included.',{exact:true})).toBeVisible();await expect(page.getByRole('list',{name:'Operator rankings',exact:true}).getByRole('button')).toHaveCount(6);await expect(page.getByRole('button',{name:'Bench rate',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Least used in saved stages',exact:true})).toHaveCount(0);await expect(page.getByRole('region',{name:'Community totals',exact:true}).locator('dd').last()).toContainText('62');await expect(page.getByRole('button',{name:'Stage deployment',exact:true})).toContainText('45');await page.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Relative',exact:true}).click();await expect(page.getByRole('button',{name:'Stage deployment',exact:true})).toContainText('90.0%');const bench=page.getByRole('button',{name:'Bench presence',exact:true});await bench.click();let dialog=page.getByRole('dialog',{name:'Bench presence',exact:true});await expect(dialog).toBeVisible();await expect(dialog.getByText('93.3%',{exact:true})).toBeVisible();await expect(dialog.getByText('28 / 30 squad appearances',{exact:true})).toBeVisible();await dialog.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Absolute',exact:true}).click();await expect(dialog.getByText('28',{exact:true})).toBeVisible();await dialog.getByRole('group',{name:'Ranking mode',exact:true}).getByRole('button',{name:'Relative',exact:true}).click();await expect(dialog.getByRole('list',{name:'Top three results',exact:true}).getByRole('listitem').first()).toContainText('Amiya');await podiumSteps(dialog.getByRole('list',{name:'Top three results',exact:true}));await capture(page,`statistics-bench-dialog-${theme}`,info);
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(bench).toBeFocused();await capture(page,`statistics-cards-replays-${theme}`,info);
    await page.getByRole('button',{name:'Stage clears',exact:true}).click();dialog=page.getByRole('dialog',{name:'Stage clears',exact:true});
    await expect(dialog.getByRole('listitem').first()).toContainText('1-7');await expect(dialog.getByText('66.7%',{exact:true})).toBeVisible();
    await expect(dialog.getByRole('combobox',{name:'Class',exact:true})).toHaveCount(0);
    await dialog.getByRole('group',{name:'Ranking order',exact:true}).getByRole('button',{name:'Ascending',exact:true}).click();
    await expect(dialog.getByRole('listitem').first()).toContainText('0-1');await expect.poll(()=>new URL(page.url()).searchParams.get('order')).toBe('asc');
    await page.reload();dialog=page.getByRole('dialog',{name:'Stage clears',exact:true});await expect(dialog.getByRole('listitem').first()).toContainText('0-1');
    await dialog.getByRole('group',{name:'Ranking order',exact:true}).getByRole('button',{name:'Descending',exact:true}).click();await capture(page,`statistics-clears-${theme}`,info);await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Stage coverage',exact:true}).click();dialog=page.getByRole('dialog',{name:'Stage coverage',exact:true});await expect(dialog.getByText('10 / 15 distinct cleared stages',{exact:true})).toBeVisible();await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Skill activation',exact:true}).click();dialog=page.getByRole('dialog',{name:'Skill activation',exact:true});await expect(dialog.getByRole('list',{name:'Top three results',exact:true}).getByRole('listitem').first()).toContainText('Skill 3');
    const phone=info.project.name==='mobile';let filterRoot=dialog;if(phone){await dialog.getByRole('button',{name:'Filters',exact:true}).click();filterRoot=page.getByRole('dialog',{name:'Filters',exact:true});await page.keyboard.press('Escape');await expect(dialog).toBeVisible();await expect(filterRoot).toHaveCount(0);await dialog.getByRole('button',{name:'Filters',exact:true}).click();}await choose(filterRoot,'Class','Guard');await choose(filterRoot,'Rarity','6★');if(phone)await filterRoot.getByRole('button',{name:'Done',exact:true}).click();await expect(dialog.getByRole('list',{name:'Top three results',exact:true}).getByRole('listitem').first()).toContainText('98.9%');await expect(dialog.getByRole('link',{name:'Amiya',exact:true})).toHaveCount(0);if(phone)expect(await dialog.getByRole('list',{name:'Filters on',exact:true}).evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await podiumSteps(dialog.getByRole('list',{name:'Top three results',exact:true}));await capture(page,`statistics-${theme}`,info);
    await page.getByRole('searchbox',{name:'Search operators',exact:true}).fill('no-such-operator');await expect(dialog.getByText('No operators match these filters.',{exact:true})).toBeVisible();
    await expect.poll(()=>new URL(page.url()).searchParams.get('q')).toBe('no-such-operator');await page.reload();dialog=page.getByRole('dialog',{name:'Skill activation',exact:true});await expect(dialog.getByText('No operators match these filters.',{exact:true})).toBeVisible();await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect.poll(()=>new URL(page.url()).searchParams.get('metric')).toBeNull();await page.reload();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'Bench presence',exact:true})).toBeVisible();
  });
}
