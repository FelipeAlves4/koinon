import {expect,test} from "@playwright/test";

test("daily scripture card reflows and remains legible on narrow and wide screens",async({page},testInfo)=>{
 await page.goto("/visual-test/member-experience-03?view=home");
 await expect(page.getByRole("heading",{name:"Versículo do dia"})).toBeVisible();
 await expect(page.getByText("Texto de demonstração sintético; não é um versículo bíblico.")).toBeVisible();
 await expect(page.getByText("Fixture sintética")).toBeVisible();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:900});
  await expect(page.getByRole("heading",{name:"Versículo do dia"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  if(width===320||width===1280)await page.screenshot({path:testInfo.outputPath(`daily-scripture-${width}.png`),fullPage:true});
 }
 await expect(page.getByRole("button",{name:"Compartilhar versículo"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Copiar versículo"})).toBeVisible();
 await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
 await page.getByRole("button",{name:"Copiar versículo"}).click();
 await expect(page.getByRole("status").filter({hasText:"Versículo copiado."})).toBeVisible();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain("Fixture sintética");
});

test("daily scripture shows safe unavailable and not-yet-approved states",async({page})=>{
 await page.goto("/visual-test/member-experience-03?view=scripture-unavailable");
 await expect(page.getByText("Leitura diária em preparação")).toBeVisible();
 await expect(page.getByText("Uma tradução autorizada será disponibilizada aqui quando a fonte estiver aprovada.")).toBeVisible();
 await page.goto("/visual-test/member-experience-03?view=scripture-error");
 await expect(page.getByText("Leitura diária indisponível")).toBeVisible();
 await expect(page.getByText("Não foi possível consultar a tradução autorizada agora. Tente novamente mais tarde.")).toBeVisible();
});
