# AUTH-01C.2 · Validador Firebase com certificados X.509

- **Causa raiz (confirmada na homologação real, mesmo token):** o endpoint do Google devolve certificados X.509; `FirebaseIdTokenValidator` entregava o PEM do certificado ao PyJWT, que espera chave pública. Validador original: `InvalidKeyError` ("Could not parse the provided public key"), convertido em `AuthenticationError` e HTTP 401. Com a chave extraída do certificado: OK.
- **Por que os testes não pegaram:** `test_firebase_auth.py` usava chave pública RSA em PEM, nunca um certificado.
- **Vermelho (`red.txt`):** com certificado X.509 sintético, `test_x509_certificate_from_google_endpoint_verifies_a_valid_token` e `test_certificate_rotation_loads_the_new_key_when_the_kid_is_unknown` falham com `InvalidKeyError`.
- **Correção:** `_rsa_public_key` extrai a chave RSA (>= 2048 bits) do certificado (ou aceita PEM de chave pública, compatível com o teste antigo) ao carregar o conjunto; o cache guarda as chaves já extraídas; entrada ilegível é descartada e um conjunto sem chave utilizável é recusado. Assinatura RS256, issuer, audience, exp, sub, auth_time e role não mudaram.
- **Verde (`green.txt`):** 8 testes de `test_firebase_auth.py`, incluindo certificado malformado (sem vazar token nem PEM), assinatura de outra chave, `kid` desconhecido e rotação (nova chave carregada, chave aposentada rejeitada).
