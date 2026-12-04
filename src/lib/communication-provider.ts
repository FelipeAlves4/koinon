export type CommunicationProviderName = "simulado" | "whatsapp_cloud" | "waha";

export type CommunicationDispatch = { idempotencyKey: string; recipientId: string; body: string };
export type CommunicationDispatchResult = { providerMessageId: string; simulated: boolean };

export interface CommunicationProvider {
  send(input: CommunicationDispatch): Promise<CommunicationDispatchResult>;
}

/** The only Flow provider enabled in Sprint 2A. It never contacts a network. */
export class SimulatedCommunicationProvider implements CommunicationProvider {
  async send(input: CommunicationDispatch): Promise<CommunicationDispatchResult> {
    return { providerMessageId: `sim_${input.idempotencyKey.slice(0, 24)}`, simulated: true };
  }
}

/** Contract placeholder only: WAHA setup and QR authentication are intentionally out of scope. */
export class DisabledWahaProvider implements CommunicationProvider {
  async send(_input: CommunicationDispatch): Promise<CommunicationDispatchResult> {
    void _input;
    throw new Error("O provedor WAHA ainda não está habilitado.");
  }
}
