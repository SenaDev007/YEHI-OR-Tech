// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Fedapay } = require("fedapay") as { Fedapay: any };

/**
 * Intégration FedaPay (spec §9) — SDK officiel, sandbox par défaut.
 * STATUT confirmé par un appel API avant PAID ; le retour navigateur ne prouve rien.
 */
function init(): void {
  const key = process.env.FEDAPAY_SECRET_KEY;
  if (!key) throw new Error("FEDAPAY_SECRET_KEY manquant");
  Fedapay.apiKey.setApiKey(key);
  Fedapay.setEnvironment(process.env.FEDAPAY_ENV === "live" ? "live" : "sandbox");
}

export type Checkout = { url: string; providerRef: string };

export async function createCheckout(params: {
  description: string;
  amount: number; // XOF entier
  customer: { firstname: string; lastname?: string; email?: string; phone?: string };
  callbackUrl: string;
  metadata: Record<string, unknown>;
}): Promise<Checkout> {
  init();
  const tx = await Fedapay.Transaction.create({
    description: params.description,
    amount: params.amount,
    currency: { iso: "XOF" },
    callback_url: params.callbackUrl,
    custom_metadata: params.metadata,
  });
  const customer = params.customer.phone
    ? await Fedapay.Customer.create({
        firstname: params.customer.firstname,
        lastname: params.customer.lastname || params.customer.firstname,
        email: params.customer.email || `client-${Date.now()}@yehiortech.com`,
        phone_number: { phone: params.customer.phone, country: "BJ" },
      }).catch(() => null)
    : null;

  const url = await Fedapay.Transaction.generatePaymentUrl(tx.id, {
    ...(customer ? { customer_id: customer.id } : {}),
  });
  return { url, providerRef: String(tx.id) };
}

export async function verifyTransaction(providerRef: string): Promise<{
  status: string;
  amount: number;
  currency: string;
}> {
  init();
  const tx = await Fedapay.Transaction.retrieve(providerRef);
  const t = tx?.transaction ?? tx;
  return {
    status: String(t.status),
    amount: Number(t.amount),
    currency: t.currency?.iso || "XOF",
  };
}
