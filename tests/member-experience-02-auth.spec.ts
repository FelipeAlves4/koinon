import {expect,test,type Page} from "@playwright/test";

const alpha="11111111-1111-4111-8111-111111111111",beta="22222222-2222-4222-8222-222222222222";
const password=process.env.E2E_PASSWORD;

async function login(page:Page,email:string,next:string){
 await page.goto(`/login?next=${next}`);
 await page.getByRole("textbox",{name:"E-mail"}).fill(email);
 await page.getByLabel("Senha").fill(password!);
 await page.getByRole("button",{name:"Entrar com segurança"}).click();
 await expect.poll(()=>new URL(page.url()).pathname).toBe(next.split("?")[0]);
}
async function invite(manager:Page,org:string){
 await manager.goto(`/area/membros?org=${org}`);
 await manager.getByRole("button",{name:"Criar convite válido por 7 dias"}).click();
 const code=await manager.locator("code").filter({hasText:"/convite/"}).first().textContent();
 const slug=code?.match(/\/convite\/([A-Za-z0-9_-]{22})/)?.[1];
 expect(slug).toBeTruthy();return slug!;
}
async function approve(manager:Page,org:string,requestedName:string,personName:string){
 await manager.goto(`/area/membros?org=${org}`);
 const card=manager.locator("article").filter({hasText:requestedName});
 await expect(card).toBeVisible();
 await manager.getByLabel("Buscar Pessoa existente pelo nome").fill(personName);
 await manager.getByRole("button",{name:"Buscar"}).click();
 const found=manager.locator("article").filter({hasText:requestedName});
 await found.getByLabel("Verificação").selectOption("in_person");
 await found.getByLabel("Pessoa existente").selectOption({label:personName});
 await found.getByRole("button",{name:"Aprovar vínculo"}).click();
 await expect(manager.locator("article").filter({hasText:requestedName})).toHaveCount(0);
}

test("ME 02: shell, perfil, tour persistente e troca de igreja",async({browser},info)=>{
 test.setTimeout(180000);
 if(!password)throw new Error("Pilha Auth descartável necessária");
 const member=await browser.newPage(),manager=await browser.newPage();
 // A locator must never spend the entire test budget waiting for a click/fill.
 // Preserve the overall 180s gate; report the specific failing operation and phase.
 for(const page of [member,manager]){
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(35_000);
 }
 const phase=(label:string)=>console.info(`[ME02] ${label}`);
 await member.setViewportSize({width:390,height:844});
 phase("1. login do gestor e tutorial");
 await login(manager,"manager-alpha@koinon.invalid","/area");
 const managerTour=manager.getByRole("dialog",{name:"Pessoas"});
 await expect(managerTour).toBeVisible();
 await managerTour.getByRole("button",{name:"Avançar"}).click();
 await expect(manager.getByRole("dialog",{name:"Cuidado Pastoral"})).toContainText("2 de");
 await manager.reload();
 await expect(manager.getByRole("dialog",{name:"Cuidado Pastoral"})).toBeVisible();
 await manager.getByRole("dialog",{name:"Cuidado Pastoral"}).getByRole("button",{name:"Pular"}).click();
 await expect(manager.getByRole("dialog")).toHaveCount(0);
 await manager.locator(".area-user-menu summary").click();
 await manager.getByRole("button",{name:"Reiniciar tutorial"}).click();
 await expect(manager.getByRole("dialog",{name:"Pessoas"})).toBeVisible();
 await manager.getByRole("dialog",{name:"Pessoas"}).getByRole("button",{name:"Pular"}).click();
 phase("2. convite e aprovação na igreja Alfa");
 const slugA=await invite(manager,alpha);
 await login(member,"member-alpha@koinon.invalid",`/convite/${slugA}`);
 await member.getByLabel("Seu nome").fill("Visitante Alfa Dois");
 await member.getByRole("button",{name:"Solicitar acesso"}).click();
 await expect(member.getByRole("heading",{name:"Aguardando aprovação"})).toBeVisible();
 await member.screenshot({path:info.outputPath("me02-pending-390.png"),fullPage:true});
 await approve(manager,alpha,"Visitante Alfa Dois","Visitante Alfa Dois");
 await member.goto(`/comunidade?org=${alpha}`);
 await expect(member.getByRole("heading",{name:/(Bom dia|Boa tarde|Boa noite), Visitante/})).toBeVisible();
 phase("3. tutorial do membro e persistência");
 const tour=member.getByRole("dialog");
 await expect(tour).toBeVisible();
 await member.screenshot({path:info.outputPath("me02-tour-390.png"),fullPage:true});
 await tour.getByRole("button",{name:"Avançar"}).click();
 await expect(tour).toContainText("2 de 4");
 await member.reload();
 await expect(member.getByRole("dialog")).toContainText("2 de 4");
 await member.getByRole("dialog").getByRole("button",{name:"Voltar"}).click();
 await expect(member.getByRole("dialog")).toContainText("1 de 4");
 await member.getByRole("dialog").getByRole("button",{name:"Pular"}).click();
 await expect(member.getByRole("dialog")).toHaveCount(0);
 await member.reload();
 await expect(member.getByRole("dialog")).toHaveCount(0);
 phase("4. perfil, reinício e restauração de foco");
 await member.getByRole("navigation",{name:"Navegação da comunidade"}).last().getByRole("link",{name:"Perfil"}).click();
 await expect(member.getByRole("heading",{name:"Meu perfil"})).toBeVisible();
 await expect(member.getByText("member-alpha@koinon.invalid")).toBeVisible();
 await expect(member.getByRole("region",{name:"Identidade do membro"}).getByText("Visitante Alfa Dois")).toBeVisible();
 await member.getByRole("button",{name:"Reiniciar tutorial"}).click();
 await expect(member.getByRole("dialog")).toBeVisible();
 await member.keyboard.press("Escape");
 await expect(member.getByRole("dialog")).toHaveCount(0);
 await expect.poll(()=>member.evaluate(()=>document.activeElement instanceof HTMLElement&&document.activeElement!==document.body&&!document.activeElement.closest(".community-tour"))).toBe(true);
 await member.goto(`/comunidade/perfil?org=${alpha}`);
 await member.getByRole("button",{name:"Reiniciar tutorial"}).click();
 for(let step=0;step<3;step++)await member.getByRole("dialog").getByRole("button",{name:"Avançar"}).click();
 await member.getByRole("dialog").getByRole("button",{name:"Concluir"}).click();
 await expect(member.getByRole("dialog")).toHaveCount(0);
 await member.reload();
 await expect(member.getByRole("dialog")).toHaveCount(0);
 phase("5. reflow de home e perfil");
 for(const width of [320,390,768,1280,1600]){
  await member.setViewportSize({width,height:900});
  await expect(member.getByRole("heading",{name:/(Bom dia|Boa tarde|Boa noite), Visitante/})).toBeVisible();
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`me02-home-${width}.png`),fullPage:true});
  await member.goto(`/comunidade/perfil?org=${alpha}`);
  await expect(member.getByRole("heading",{name:"Meu perfil"})).toBeVisible();
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`me02-profile-${width}.png`),fullPage:true});
  await member.goto(`/comunidade?org=${alpha}`);
 }
 await member.setViewportSize({width:390,height:844});
 phase("6. convite Beta e troca de igreja");
 const slugB=await invite(manager,beta);
 await member.goto(`/convite/${slugB}`);
 await member.getByLabel("Seu nome").fill("Visitante Beta Um");
 await member.getByRole("button",{name:"Solicitar acesso"}).click();
 await expect(member).toHaveURL(/\/comunidade\?status=pending/);
 await approve(manager,beta,"Visitante Beta Um","Visitante Beta Um");
 await member.goto(`/comunidade?org=${beta}`);
 await expect(member.getByText("Comunidade Beta Sintética").first()).toBeVisible();
 await expect(member.getByText("Visitante Alfa Dois")).toHaveCount(0);
 await member.screenshot({path:info.outputPath("me02-multi-390.png"),fullPage:true});
 await member.getByLabel("Trocar igreja").selectOption(alpha);
 await member.getByRole("button",{name:"Abrir"}).click();
 await expect.poll(()=>new URL(member.url()).searchParams.get("org")).toBe(alpha);
 await expect(member.getByText("Comunidade Alfa Sintética").first()).toBeVisible();
 await member.goto(`/comunidade?org=33333333-3333-4333-8333-333333333333`);
 await expect(member.getByRole("heading",{name:"Igreja indisponível"})).toBeVisible();
 await expect(member.getByText("Visitante Alfa Dois")).toHaveCount(0);
 await member.goto(`/comunidade?org=${beta}`);
 phase("7. revogação e logout");
 await manager.goto(`/area/membros?org=${beta}`);
 await manager.locator(".platform-card").filter({hasText:"Acessos ativos"}).getByRole("button",{name:"Revogar acesso"}).first().click();
 await manager.getByRole("dialog").getByRole("button",{name:"Revogar acesso"}).click();
 // O diálogo aberto esconde o resto da árvore acessível; espera o efeito real antes de recarregar o membro.
 await expect(manager.locator(".platform-card").filter({hasText:"Acessos revogados"}).getByRole("button",{name:"Reativar acesso"})).not.toHaveCount(0);
 await expect(manager.locator(".platform-card").filter({hasText:"Acessos ativos"}).getByRole("button",{name:"Revogar acesso"})).toHaveCount(0);
 await member.reload();
 await expect(member.getByRole("heading",{name:"Igreja indisponível"})).toBeVisible();
 await member.screenshot({path:info.outputPath("me02-revoked-390.png"),fullPage:true});
 await member.getByRole("button",{name:"Sair deste dispositivo"}).click();
 await expect(member).toHaveURL(/\/login/);
 await member.goto(`/comunidade/perfil?org=${alpha}`);
 await expect(member).toHaveURL(/\/login/);
 await manager.close();await member.close();
});
