import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AgentToolRegistry, DeterministicProvider, KoinonAgent } from './koinon-agent';

describe('KoinonAgent', () => {
  const registry = new AgentToolRegistry().register({ name: 'create_person', description: 'Cria uma pessoa', parameters: z.object({ name: z.string().min(1) }), permissions: ['people:write'], requiresConfirmation: true, execute: async () => ({ ok: true, message: 'Pessoa criada' }) });
  const agent = new KoinonAgent(new DeterministicProvider(), registry);
  it('valida confirmação, permissão e argumentos antes de executar', async () => {
    await expect(agent.execute({ organizationId: 'org', channel: 'web', tool: 'create_person', arguments: { name: 'Maria' }, grantedPermissions: ['people:write'], confirmed: false })).resolves.toMatchObject({ ok: false });
    await expect(agent.execute({ organizationId: 'org', channel: 'web', tool: 'create_person', arguments: { name: 'Maria' }, grantedPermissions: [], confirmed: true })).rejects.toThrow('Permissão');
    await expect(agent.execute({ organizationId: 'org', channel: 'web', tool: 'create_person', arguments: { name: 'Maria' }, grantedPermissions: ['people:write'], confirmed: true })).resolves.toMatchObject({ ok: true });
  });
});
