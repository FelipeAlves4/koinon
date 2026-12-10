import {expect,test} from "@playwright/test";

test("protótipo sintético mantém leitura e navegação em quatro larguras",async({page},info)=>{
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  await page.goto("/visual-test/comunidade");
  await expect(page.getByRole("heading",{name:"Olá, Ana."})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath(`community-${width}.png`),fullPage:true});
 }
 await page.getByRole("link",{name:"Pendente"}).click();
 await expect(page.getByRole("heading",{name:"Aguardando aprovação"})).toBeVisible();
 await page.getByRole("link",{name:"Duas igrejas"}).click();
 await expect(page.getByRole("combobox",{name:"Igreja"})).toBeVisible();
});
