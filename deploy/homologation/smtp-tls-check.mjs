// Prova, de dentro da rede interna e SEM credenciais, que o caminho pelo relé entrega o certificado REAL do smtp.resend.com e que a validação
// padrão (cadeia + nome) passa. Nada é desligado: rejectUnauthorized fica no padrão. Não envia usuário, senha nem mensagem.
import net from "node:net"; import tls from "node:tls";
const host = "smtp.resend.com", port = 587;
const fail = (m) => { console.log(`FALHOU ${m}`); process.exit(1); };
const sock = net.connect({ host, port, timeout: 10000 });
let buf = "", step = 0;
sock.on("timeout", () => fail("tempo esgotado (relé desligado ou sem saída?)")).on("error", e => fail(`conexão: ${e.code ?? e.message}`));
sock.on("data", d => {
  buf += d.toString();
  if (step === 0 && /^220 /m.test(buf)) { step = 1; buf = ""; sock.write("EHLO koinon-hml.invalid\r\n"); }
  else if (step === 1 && /^250 /m.test(buf)) {
    if (!/STARTTLS/i.test(buf)) fail("o servidor não anunciou STARTTLS");
    step = 2; buf = ""; sock.write("STARTTLS\r\n");
  } else if (step === 2 && /^220 /m.test(buf)) {
    step = 3; sock.removeAllListeners("data");
    const secure = tls.connect({ socket: sock, servername: host }, () => {
      const cert = secure.getPeerCertificate();
      console.log(`tls_validado=${secure.authorized} protocolo=${secure.getProtocol()} servername=${host} cn=${cert.subject?.CN} emissor=${cert.issuer?.O} validade_ate=${cert.valid_to}`);
      console.log(`nome_confere=${tls.checkServerIdentity(host, cert) === undefined}`);
      secure.end(); process.exit(secure.authorized ? 0 : 1);
    });
    secure.on("error", e => fail(`TLS: ${e.code ?? e.message}`));
  }
});
