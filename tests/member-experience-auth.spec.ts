import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";

const alpha="11111111-1111-4111-8111-111111111111";
const api=process.env.API_URL,anon=process.env.ANON_KEY,password=process.env.E2E_PASSWORD;
test("ME 01: conta, solicitação, revisão, isolamento e revogação",async({browser,request},info)=>{
 if(!api||!anon||!password)throw new Error("Execute com a pilha Supabase descartável do CI");
 const member=await browser.newPage(),manager=await browser.newPage();
 const email=`member-me01-${Date.now()}@koinon.invalid`;
 await manager.goto("/login");
 await manager.getByRole("textbox",{name:"E-mail"}).fill("manager-alpha@koinon.invalid");
 await manager.getByLabel("Senha").fill(password);
 await manager.getByRole("button",{name:"Entrar com segurança"}).click();
 await expect(manager).toHaveURL(/\/area(?:\?|$)/);
 await manager.goto(`/area/membros?org=${alpha}`);
 await expect(manager.getByRole("heading",{name:"Acessos de membros",level:2})).toBeVisible();
 await manager.getByRole("button",{name:"Criar convite válido por 7 dias"}).click();
 const invitation=await manager.locator("code").filter({hasText:"/convite/"}).first().textContent();
 const slug=invitation?.match(/\/convite\/([A-Za-z0-9_-]{22})/)?.[1];
 expect(slug).toBeTruthy();
 await member.goto(`/convite/${slug}`);
 await expect(member.getByRole("heading",{name:"Conheça Comunidade Alfa Sintética"})).toBeVisible();
 await member.getByLabel("E-mail").fill(email);
 await member.getByLabel("Crie uma senha").fill(password);
 await member.getByRole("button",{name:"Criar conta"}).click();
 await expect(member.getByRole("status")).toContainText("Se o cadastro foi aceito");
 const authProbe=createClient(api,anon,{auth:{persistSession:false}});
 const {error:signupError}=await authProbe.auth.signInWithPassword({email,password});
 expect(signupError,"Conta de teste deve existir antes do login visual").toBeNull();
 await member.getByRole("link",{name:"Já tenho conta · entrar"}).click();
 await member.goto(`/login?next=/convite/${slug}`);
 await member.getByRole("textbox",{name:"E-mail"}).fill(email);
 await member.getByLabel("Senha").fill(password);
 expect(await member.locator("form").first().evaluate(el=>(el as HTMLFormElement).checkValidity())).toBe(true);
 const authTraffic:{path:string;status:number}[]=[];
 const memberNavigations:string[]=[];
 member.on("response",response=>{
  if(response.request().method()==="POST"&&response.url().startsWith("http://localhost:3000"))
   authTraffic.push({path:new URL(response.url()).pathname,status:response.status()});
 });
 member.on("framenavigated",frame=>{
  if(frame===member.mainFrame())memberNavigations.push(new URL(frame.url()).pathname);
 });
 await member.getByRole("button",{name:"Entrar com segurança"}).click();
 await expect.poll(async()=>{
  const url=new URL(member.url());
  if(url.pathname===`/convite/${slug}`)return "convite";
  const form=await member.locator("form").first().evaluate(el=>({valid:(el as HTMLFormElement).checkValidity(),
   fields:[...el.querySelectorAll("input")].map(input=>({name:input.name,length:input.value.length,valid:input.checkValidity()}))})).catch(()=>null);
  return JSON.stringify({path:url.pathname,error:url.searchParams.get("error"),
   headings:await member.locator("h1").allTextContents(),form,authTraffic,memberNavigations});
 },{timeout:30000}).toBe("convite");
 await expect(member.getByRole("button",{name:"Solicitar acesso"}),
  `Convite após login: ${JSON.stringify({headings:await member.locator("h1").allTextContents(),buttons:await member.locator("button").allTextContents()})}`
 ).toBeVisible();
 await member.getByLabel("Seu nome").fill("Membro Sintético ME01");
 await member.getByRole("button",{name:"Solicitar acesso"}).click();
 await expect(member.getByRole("heading",{name:"Aguardando aprovação"})).toBeVisible();
 await member.goto("/area");
 await expect(member.getByText("Acesso pendente",{exact:true})).toBeVisible();
 await member.goto("/platform");
 await expect(member).not.toHaveURL(/\/platform/);
 await member.goto("/comunidade");
 await manager.reload();
 const card=manager.locator("article").filter({hasText:"Membro Sintético ME01"});
 await expect(card).toBeVisible();
 await manager.getByLabel("Buscar Pessoa existente pelo nome").fill("Visitante Alfa Um");
 await manager.getByRole("button",{name:"Buscar"}).click();
 const refreshed=manager.locator("article").filter({hasText:"Membro Sintético ME01"});
 await refreshed.getByLabel("Verificação").selectOption("in_person");
 await refreshed.getByLabel("Pessoa existente").selectOption({label:"Visitante Alfa Um"});
 await refreshed.getByRole("button",{name:"Aprovar vínculo"}).click();
 await member.reload();
 await expect(member.getByRole("heading",{name:/Olá, Visitante/})).toBeVisible();
 for(const width of [320,390,768,1280]){
  await member.setViewportSize({width,height:844});
  await expect.poll(()=>member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await member.screenshot({path:info.outputPath(`member-approved-${width}.png`),fullPage:true});
 }
 const client=createClient(api,anon,{auth:{persistSession:false}});
 const {data:{session},error}=await client.auth.signInWithPassword({email,password});
 expect(error).toBeNull();expect(session).toBeTruthy();
 const headers={apikey:anon,Authorization:`Bearer ${session!.access_token}`};
 for(const org of [alpha,"22222222-2222-4222-8222-222222222222"]){
  const people=await request.get(`${api}/rest/v1/people?select=id&organization_id=eq.${org}`,{headers});
  expect(people.ok()).toBe(true);expect(await people.json()).toEqual([]);
 }
 const pastoral=await request.post(`${api}/rest/v1/rpc/save_person_checked`,{headers:{...headers,"Content-Type":"application/json"},data:{p_person_id:null,p_organization_id:alpha,p_name:"Proibido",p_status:"membro",p_congregation_id:"31111111-1111-4111-8111-111111111111"}});
 expect(pastoral.ok()).toBe(false);
 const access=await manager.locator(".platform-card").filter({hasText:"Acessos ativos"}).getByRole("button",{name:"Revogar acesso"}).first();
 await access.click();
 await member.reload();
 await expect(member.getByRole("heading",{name:"Acesso revogado"})).toBeVisible();
 await member.getByRole("button",{name:"Sair deste dispositivo"}).click();
 await expect(member).toHaveURL(/\/login/);
 await member.goto("/login?next=/comunidade");
 await member.getByRole("textbox",{name:"E-mail"}).fill(email);
 await member.getByLabel("Senha").fill(password);
 await member.getByRole("button",{name:"Entrar com segurança"}).click();
 await expect(member.getByRole("heading",{name:"Acesso revogado"})).toBeVisible();
 await manager.close();await member.close();
});

test("ME 01: recuperação de senha no Auth descartável",async({page,request})=>{
 const service=process.env.SERVICE_ROLE_KEY;
 if(!api||!anon||!password||!service)throw new Error("Execute com Auth descartável e chave de teste local");
 const email=`recovery-me01-${Date.now()}@koinon.invalid`;
 const admin=createClient(api,service,{auth:{persistSession:false}});
 const {error:created}=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(created).toBeNull();
 await page.goto("/recuperar-senha");
 await page.getByLabel("E-mail").fill(email);
 await page.getByRole("button",{name:"Enviar instruções"}).click();
 await expect(page.getByRole("status")).toContainText("enviamos as instruções");
 // Open the email generated by the real SSR recovery request so its PKCE verifier
 // stays in this browser's cookies for exchangeCodeForSession.
 const mailpit="http://127.0.0.1:54324";
 let link:string|null=null;
 await expect.poll(async()=>{
  const search=await request.get(`${mailpit}/api/v1/search?query=to:${encodeURIComponent(email)}&limit=1`);
  if(!search.ok())return false;
  const messages=await search.json() as {messages?:{ID:string}[]};
  const id=messages.messages?.[0]?.ID;
  if(!id)return false;
  const detail=await request.get(`${mailpit}/api/v1/message/${id}`);
  if(!detail.ok())return false;
  const message=await detail.json() as {Text?:string};
  link=message.Text?.match(/https?:\/\/[^\s<>"']+\/auth\/v1\/verify\?[^\s<>"']+/)?.[0]??null;
  return Boolean(link);
 },{timeout:15000}).toBe(true);
 if(!link)throw new Error("Mailpit não recebeu o link de recuperação");
 await page.goto(link);
 await expect(page.getByRole("heading",{name:"Definir nova senha"})).toBeVisible();
 const newPassword=`${password}new`;
 await page.getByLabel("Nova senha").fill(newPassword);
 await page.getByRole("button",{name:"Salvar nova senha"}).click();
 await expect(page).toHaveURL(/\/login\?password=changed/);
 const client=createClient(api,anon,{auth:{persistSession:false}});
 const {error:oldError}=await client.auth.signInWithPassword({email,password});
 expect(oldError).not.toBeNull();
 const {data:login,error:loginError}=await client.auth.signInWithPassword({email,password:newPassword});
 expect(loginError).toBeNull();expect(login.session).toBeTruthy();
});
