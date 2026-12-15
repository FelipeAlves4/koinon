import {expect,test,type Page} from "@playwright/test";
const org="11111111-1111-4111-8111-111111111111",password=process.env.E2E_PASSWORD;
async function login(page:Page,email:string,next:string){
 await page.goto(`/login?next=${next}`);
 await page.getByRole("textbox",{name:"E-mail"}).fill(email);
 await page.getByLabel("Senha").fill(password!);
 await page.getByRole("button",{name:"Entrar com segurança"}).click();
 await expect.poll(()=>new URL(page.url()).pathname).toBe(next);
}
test("ME 03: rascunho, publicação, avisos, notificações e arquivo",async({browser},info)=>{
 test.setTimeout(180000);
 if(!password)throw new Error("Pilha Auth descartável necessária");
 const manager=await browser.newPage(),member=await browser.newPage();
 await manager.setViewportSize({width:390,height:900});
 await member.setViewportSize({width:390,height:900});
 await login(manager,"manager-alpha@koinon.invalid","/area");
 await login(member,"member-alpha@koinon.invalid","/comunidade");
 await member.goto(`/comunidade/avisos?org=${org}`);
 await expect(member.getByRole("heading",{name:"Nenhum aviso por enquanto"})).toBeVisible();
 await member.screenshot({path:info.outputPath("me03-empty-390.png"),fullPage:true});
 await manager.goto(`/area/avisos?org=${org}`);
 await expect(manager.getByRole("heading",{name:"Avisos da comunidade"}).first()).toBeVisible();
 for(const width of [320,390,768,1280,1600]){
  await manager.setViewportSize({width,height:900});
  await expect.poll(()=>manager.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await manager.screenshot({path:info.outputPath(`me03-manager-${width}.png`),fullPage:true});
 }
 await manager.setViewportSize({width:390,height:900});
 await manager.getByRole("textbox",{name:"Título"}).fill("Aviso sintético da comunidade");
 await manager.getByRole("textbox",{name:"Conteúdo"}).fill("Encontro de teste para validar a publicação de comunicados internos.");
 await manager.getByRole("button",{name:"Salvar rascunho"}).click();
 await expect(manager.getByText("Rascunho salvo.")).toBeVisible();
 await expect(manager.getByText("Prévia · rascunho")).toBeVisible();
 await manager.screenshot({path:info.outputPath("me03-preview-390.png"),fullPage:true});
 await member.reload();
 await expect(member.getByRole("heading",{name:"Nenhum aviso por enquanto"})).toBeVisible();
 await manager.getByRole("button",{name:"Publicar aviso"}).click();
 await manager.getByRole("dialog").getByRole("button",{name:"Confirmar publicar aviso"}).click();
 await expect(manager.getByText("Aviso publicado.")).toBeVisible();
 await member.reload();
 await expect(member.getByRole("link",{name:/Aviso sintético da comunidade/})).toBeVisible();
 await expect(member.getByRole("link",{name:/Notificações, 1 não lidas/})).toBeVisible();
 for(const width of [320,390,768,1280,1600]){
  await member.setViewportSize({width,height:900});
  await expect(member.getByRole("heading",{name:"Avisos"})).toBeVisible();
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`me03-announcements-${width}.png`),fullPage:true});
 }
 await member.setViewportSize({width:390,height:900});
 await member.getByRole("link",{name:/Aviso sintético da comunidade/}).click();
 await expect(member.getByRole("heading",{name:"Aviso sintético da comunidade"})).toBeVisible();
 await expect(member.getByRole("status")).toContainText("Leitura registrada.");
 for(const width of [320,390,768,1280,1600]){
  await member.setViewportSize({width,height:900});
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`me03-detail-${width}.png`),fullPage:true});
 }
 await member.setViewportSize({width:390,height:900});
 await member.goto(`/comunidade/notificacoes?org=${org}`);
 await expect(member.getByRole("heading",{name:"Notificações"})).toBeVisible();
 await expect(member.getByText(/· Lida$/)).toBeVisible();
 for(const width of [320,390,768,1280,1600]){
  await member.setViewportSize({width,height:900});
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`me03-notifications-${width}.png`),fullPage:true});
 }
 await member.setViewportSize({width:390,height:900});
 await member.goto(`/comunidade?org=${org}`);
 await expect(member.getByRole("heading",{name:/(Bom dia|Boa tarde|Boa noite), Visitante/})).toBeVisible();
 await expect(member.getByRole("link",{name:/Aviso sintético da comunidade/})).toBeVisible();
 for(const width of [320,390,768,1280,1600]){
  await member.setViewportSize({width,height:900});
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`me03-home-${width}.png`),fullPage:true});
 }
 await member.setViewportSize({width:390,height:900});
 await manager.getByRole("button",{name:"Arquivar aviso"}).click();
 await manager.getByRole("dialog").getByRole("button",{name:"Confirmar arquivar aviso"}).click();
 await expect(manager.getByText("Aviso arquivado.")).toBeVisible();
 await member.goto(`/comunidade/notificacoes?org=${org}`);
 await expect(member.getByText("Aviso indisponível")).toBeVisible();
 await expect(member.getByRole("link",{name:"Abrir aviso"})).toHaveCount(0);
 await member.screenshot({path:info.outputPath("me03-archived-390.png"),fullPage:true});
 await manager.close();await member.close();
});
