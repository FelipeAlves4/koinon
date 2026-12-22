import {expect,test} from "@playwright/test";

const scriptureOrg="11111111-1111-4111-8111-111111111111";
const e2ePassword=process.env.E2E_PASSWORD;

test("daily scripture card reflows and remains legible on narrow and wide screens",async({page},testInfo)=>{
 await page.goto("/visual-test/member-experience-03?view=home");
 await expect(page.getByRole("heading",{name:"Versículo do dia"})).toBeVisible();
 await expect(page.getByText("Texto de demonstração sintético; não é um versículo bíblico.")).toBeVisible();
 await expect(page.getByText("Fixture sintética")).toBeVisible();
 const credits=page.locator(".daily-scripture-credit-details");
 await expect(credits.getByText("Crédito de demonstração sintético.")).toBeHidden();
 await credits.locator("summary").click();
 await expect(credits.getByText("Crédito de demonstração sintético.")).toBeVisible();
 await expect(credits.getByRole("link",{name:"Licença e origem da tradução"})).toHaveAttribute("href","https://example.invalid/licenca");
 await credits.locator("summary").click();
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
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain("Crédito de demonstração sintético.");
});

test("manager card keeps full credits available by keyboard without crowding the verse",async({page})=>{
 await page.goto("/visual-test/dashboard");
 const credits=page.locator(".work-verse .daily-scripture-credit-details");
 await expect(credits.locator("summary")).toBeVisible();
 await expect(credits.getByText("Crédito de demonstração sintético.")).toBeHidden();
 await credits.locator("summary").focus();
 await page.keyboard.press("Enter");
 await expect(credits.getByText("Crédito de demonstração sintético.")).toBeVisible();
 await page.setViewportSize({width:320,height:800});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test("manager and member credits remain usable in light and dark themes",async({page},testInfo)=>{
 for(const [surface,url] of [["gestor","/visual-test/dashboard"],["membro","/visual-test/member-experience-03?view=home"]]){
  for(const colorScheme of ["light","dark"] as const){
   await page.emulateMedia({colorScheme});
   for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:900});
    await page.goto(url);
    const card=page.locator(".daily-scripture-card");
    const credits=card.locator(".daily-scripture-credit-details");
    await expect(card.getByRole("heading",{name:"Versículo do dia"})).toBeVisible();
    await expect(credits.locator("summary")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await credits.locator("summary").click();
    await expect(credits.getByText("Crédito de demonstração sintético.")).toBeVisible();
    if(width===390||width===1280)await card.screenshot({path:testInfo.outputPath(`${surface}-${colorScheme}-${width}.png`)});
   }
  }
 }
});

test("daily scripture shows safe unavailable and not-yet-approved states",async({page})=>{
 await page.goto("/visual-test/member-experience-03?view=scripture-unavailable");
 await expect(page.getByText("Leitura diária em preparação")).toBeVisible();
 await expect(page.getByText("Uma tradução autorizada será disponibilizada aqui quando a fonte estiver aprovada.")).toBeVisible();
 await page.goto("/visual-test/member-experience-03?view=scripture-error");
 await expect(page.getByText("Leitura diária indisponível")).toBeVisible();
 await expect(page.getByText("Não foi possível consultar a tradução autorizada agora. Tente novamente mais tarde.")).toBeVisible();
});

test("digital Bible reading preview keeps the community theme under system dark mode",async({page},testInfo)=>{
 await page.goto("/visual-test/member-experience-04");
 await expect(page.getByRole("heading",{name:"Bíblia digital"})).toBeVisible();
 await expect(page.getByText(/Não contém NVI ou outro texto bíblico/)).toBeVisible();
 await expect(page.getByRole("heading",{name:"Salmos 23"})).toBeVisible();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  if(width===390){await page.getByRole("heading",{name:"Salmos 23"}).scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath("scripture-reader-390.png")});}
  if(width===1280)await page.screenshot({path:testInfo.outputPath("scripture-reader-1280.png"),fullPage:true});
 }
 const communityBackground=await page.locator(".community-app").evaluate(el=>getComputedStyle(el).backgroundColor);
 const readerBackground=await page.locator(".scripture-reading").evaluate(el=>getComputedStyle(el).backgroundColor);
 await page.emulateMedia({colorScheme:"dark"});
 await expect.poll(()=>page.locator(".community-app").evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(communityBackground);
 await expect.poll(()=>page.locator(".scripture-reading").evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(readerBackground);
 await expect(page.getByText("Fixture sintética",{exact:true}).first()).toBeVisible();
});

test("Bible reader does not expose chapter content without a resolvable member context",async({page})=>{
 await page.goto("/comunidade/biblia?org=11111111-1111-4111-8111-111111111111");
 if(!page.url().includes("/login"))await expect(page.locator(".community-state[role=alert]")).toBeVisible();
 await expect(page.getByText("Tradução:")).toHaveCount(0);
 await expect(page.getByRole("heading",{name:"Bíblia digital"})).toHaveCount(0);
});

test("member reads and shares the real licensed BLIVRE catalog",async({browser},testInfo)=>{
 test.skip(!e2ePassword||process.env.SCRIPTURE_TRANSLATION_CODE!=="blivre","Requires the disposable authenticated Supabase and approved BLIVRE seed in CI.");
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.goto(`/login?next=${encodeURIComponent(`/comunidade?org=${scriptureOrg}`)}`);
 await page.getByRole("textbox",{name:"E-mail"}).fill("member-alpha@koinon.invalid");
 await page.getByLabel("Senha").fill(e2ePassword!);
 await page.getByRole("button",{name:"Entrar com segurança"}).click();
 await expect.poll(()=>new URL(page.url()).pathname).toBe("/comunidade");
 await page.goto(`/comunidade?org=${scriptureOrg}`);
 await expect(page.getByText("Bíblia Livre (BLIVRE)").first()).toBeVisible();
 const credits=page.locator(".daily-scripture-card .daily-scripture-credit-details");
 await expect(credits.getByText(/Diego Santos, Mario Sérgio e Marco Teles/)).toBeHidden();
 await credits.locator("summary").click();
 await expect(credits.getByText(/Diego Santos, Mario Sérgio e Marco Teles/)).toBeVisible();
 await credits.locator("summary").click();
 await expect(page.locator(".daily-scripture-card blockquote footer")).toBeVisible();
 await page.locator(".daily-scripture-card").screenshot({path:testInfo.outputPath("scripture-live-daily-mobile.png")});
 await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
 await page.getByRole("button",{name:"Copiar versículo"}).click();
 await expect(page.getByRole("status").filter({hasText:"Versículo copiado."})).toBeVisible();
 await expect.poll(async()=>page.evaluate(()=>navigator.clipboard.readText())).toContain("CC BY 3.0 BR");
 await expect.poll(async()=>page.evaluate(()=>navigator.clipboard.readText())).toContain("notas editoriais foram omitidos");
 await page.setViewportSize({width:1280,height:900});
 await page.screenshot({path:testInfo.outputPath("scripture-live-daily-desktop.png"),fullPage:true});
 await page.getByRole("link",{name:/Ler capítulo completo/}).click();
 await expect(page.getByRole("heading",{name:"Bíblia digital"})).toBeVisible();
 await expect(page.getByLabel("Tradução")).toHaveValue("blivre");
 await page.getByLabel("Livro").selectOption({label:"Salmos"});
 await page.getByRole("button",{name:"Abrir capítulo"}).click();
 await expect(page.getByRole("heading",{name:/^Salmos \d+$/})).toBeVisible();
 await page.getByLabel("Capítulo").selectOption("23");
 await page.getByRole("button",{name:"Abrir capítulo"}).click();
 await expect(page.getByRole("heading",{name:"Salmos 23"})).toBeVisible();
 await expect(page.locator(".scripture-verse-list > li")).toHaveCount(6);
 await expect(page.getByRole("link",{name:"Licença e origem da tradução"})).toBeVisible();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:900});
  const layout=await page.evaluate(()=>({viewport:window.innerWidth,document:document.documentElement.scrollWidth,
   overflow:[...document.querySelectorAll<HTMLElement>("body *")].filter(node=>node.getBoundingClientRect().right>window.innerWidth+1)
    .slice(0,8).map(node=>({tag:node.tagName,className:typeof node.className==="string"?node.className:"",right:Math.round(node.getBoundingClientRect().right)}))}));
  expect(layout.document,JSON.stringify({width,...layout})).toBeLessThanOrEqual(layout.viewport);
  if(width===390){await page.getByRole("heading",{name:"Salmos 23"}).scrollIntoViewIfNeeded();await page.locator(".scripture-reading").screenshot({path:testInfo.outputPath("scripture-live-reader-mobile.png")});}
 }
 await page.setViewportSize({width:1280,height:900});
 await page.screenshot({path:testInfo.outputPath("scripture-live-reader-desktop.png"),fullPage:true});
 await page.getByLabel("Buscar referência").fill("João 3:16");
 await page.getByRole("button",{name:"Buscar"}).click();
 await expect(page.getByRole("heading",{name:"João 3:16"})).toBeVisible();
 await page.getByRole("button",{name:"Salvar João 3:16 nos favoritos"}).click();
 await expect(page.getByText("Favorito atualizado.")).toBeVisible();
 await page.getByRole("link",{name:/Meus favoritos/}).click();
 await expect(page.getByRole("heading",{name:"Meus favoritos"})).toBeVisible();
 await expect(page.getByText("João 3:16",{exact:true})).toBeVisible();
 await page.close();
});
