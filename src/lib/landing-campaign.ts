/** Parâmetros de campanha que, na raiz, indicam tráfego da landing comercial (que agora vive em /igrejas). */
const CAMPAIGN_KEY = /^(utm_[a-z0-9_]+|gclid|gbraid|wbraid|fbclid|msclkid|ttclid|ref|campanha)$/i;

type Params = Record<string, string | string[] | undefined>;

export function isCampaignVisit(params: Params): boolean {
  return Object.keys(params).some(key => CAMPAIGN_KEY.test(key));
}

/** Mantém todos os parâmetros recebidos ao mandar a visita para a landing comercial. */
export function landingUrlWith(params: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  const text = query.toString();
  return text ? `/igrejas?${text}` : "/igrejas";
}
