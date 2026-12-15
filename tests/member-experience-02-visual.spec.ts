import {expect,test} from "@playwright/test";

test("ME 02: shell sintético responsivo e estados",async({page})=>{
 for(const width of [320,390,768,1280,1600]){
  await page.setViewportSize({width,height:900});
  await page.goto("/visual-test/member-experience-02");
  await expect(page.getByRole("heading",{name:/(Bom dia|Boa tarde|Boa noite), Ana/})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`docs/evidence/member-experience-02/home-${width}.png`,fullPage:true});
 }
 await page.setViewportSize({width:390,height:844});
 for(const view of ["tour","multi","pending","error","loading"]){
  await page.goto(`/visual-test/member-experience-02?view=${view}`);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(view==="tour")await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({path:`docs/evidence/member-experience-02/${view}-390.png`,fullPage:true});
 }
 await page.goto("/visual-test/member-experience-02");
 await page.keyboard.press("Tab");
 await expect(page.locator(":focus")).toHaveAttribute("href","#conteudo-comunidade");
 await expect.poll(()=>page.locator(":focus").evaluate(element=>getComputedStyle(element).outlineStyle)).not.toBe("none");
 const targets=await page.locator(".community-nav-mobile a, .community-button").evaluateAll(elements=>elements.map(element=>{const rect=element.getBoundingClientRect();return Math.min(rect.width,rect.height)}));
 expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
 await page.emulateMedia({reducedMotion:"reduce"});
 await expect(page.locator(".community-button").first()).toHaveCSS("transition-duration","0s");
 await page.evaluate(()=>{document.body.style.zoom="200%";});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:"docs/evidence/member-experience-02/zoom-200-390.png",fullPage:true});
});
