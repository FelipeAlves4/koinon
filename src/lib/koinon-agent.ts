import { z } from 'zod';

export type AgentChannel = 'web' | 'whatsapp_cloud';
export type AgentToolResult = { ok: boolean; message: string; data?: Record<string, unknown> };
export type AgentTool<T extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  parameters: T;
  permissions: readonly string[];
  requiresConfirmation: boolean;
  execute: (input: z.infer<T>) => Promise<AgentToolResult>;
};
export type AgentDecision = { text: string; tool?: string; arguments?: unknown };
export interface IntelligenceProvider { decide(input: { message: string; context: Record<string, unknown>; tools: readonly string[] }): Promise<AgentDecision> }
export interface UsageRecorder { record(input: { organizationId: string; channel: AgentChannel; kind: 'message_received'|'message_sent'|'ai_request'|'tool_execution'|'audio_seconds'; quantity?: number }): Promise<void> }
export interface TranscriptionProvider { transcribe(input: { mimeType: string; bytes: number; durationSeconds: number; url: string }): Promise<{ text: string }> }

/** Deterministic provider used until an external model is explicitly configured. */
export class DeterministicProvider implements IntelligenceProvider { async decide(input: { message: string }): Promise<AgentDecision> { return { text: input.message.trim() } } }
export class AgentToolRegistry {
  private readonly entries = new Map<string, AgentTool>();
  register(tool: AgentTool) { if (this.entries.has(tool.name)) throw new Error(`Ferramenta duplicada: ${tool.name}`); this.entries.set(tool.name, tool); return this; }
  get(name: string) { return this.entries.get(name); }
  names() { return [...this.entries.keys()]; }
}
export class KoinonAgent {
  constructor(private readonly provider: IntelligenceProvider, private readonly tools: AgentToolRegistry, private readonly usage?: UsageRecorder) {}
  async interpret(input: { organizationId: string; channel: AgentChannel; message: string; context: Record<string, unknown> }) { await this.usage?.record({ organizationId: input.organizationId, channel: input.channel, kind: 'message_received' }); const decision = await this.provider.decide({ message: input.message, context: input.context, tools: this.tools.names() }); await this.usage?.record({ organizationId: input.organizationId, channel: input.channel, kind: 'ai_request' }); return decision; }
  async execute(input: { organizationId: string; channel: AgentChannel; tool: string; arguments: unknown; grantedPermissions: readonly string[]; confirmed: boolean }) {
    const tool = this.tools.get(input.tool); if (!tool) throw new Error('Ferramenta não permitida.');
    if (tool.requiresConfirmation && !input.confirmed) return { ok: false, message: 'Confirmação necessária.' } satisfies AgentToolResult;
    if (!tool.permissions.every(permission => input.grantedPermissions.includes(permission))) throw new Error('Permissão insuficiente.');
    const parsed = tool.parameters.safeParse(input.arguments); if (!parsed.success) throw new Error('Argumentos inválidos.');
    const result = await tool.execute(parsed.data); await this.usage?.record({ organizationId: input.organizationId, channel: input.channel, kind: 'tool_execution' }); return result;
  }
}
export const audioLimits = { maxBytes: 16 * 1024 * 1024, maxDurationSeconds: 300, retentionDays: 1 } as const;
