import type { ContractStatus } from '@prisma/client';

export interface ChatContract {
  id: number;
  buildingId: number;
  status: ContractStatus;
  startDate: Date;
  movedInAt: Date | null;
  endedAt: Date | null;
  room: { code: string };
}

interface TenancyEvent {
  at: number;
  contract: ChatContract;
  started: boolean;
}

// CHAT-50: replay occupancy so the chosen building survives overlapping contracts,
// renewals and periods in which the account has no chat. Process simultaneous
// move-ins and ends together so a same-building renewal cannot trigger a transfer.
export function currentChatBuilding(
  contracts: readonly ChatContract[],
  existingBuildingId: number | undefined,
) {
  const events: TenancyEvent[] = [];
  for (const contract of contracts) {
    if (contract.status !== 'ACTIVE' && contract.status !== 'ENDED') continue;
    const start = (contract.movedInAt ?? contract.startDate).getTime();
    if (contract.status === 'ENDED' && (!contract.endedAt || contract.endedAt.getTime() <= start)) continue;
    events.push({ at: start, contract, started: true });
    if (contract.status === 'ENDED' && contract.endedAt) {
      events.push({ at: contract.endedAt.getTime(), contract, started: false });
    }
  }
  events.sort((a, b) => a.at - b.at || a.contract.id - b.contract.id);

  const active = new Map<number, ChatContract>();
  let buildingId: number | undefined;
  let transferredAt: number | undefined;
  for (let i = 0; i < events.length;) {
    const at = events[i].at;
    while (i < events.length && events[i].at === at) {
      const { contract, started } = events[i++];
      if (started) active.set(contract.id, contract);
      else active.delete(contract.id);
    }
    if ([...active.values()].some(contract => contract.buildingId === buildingId)) continue;
    const next = active.values().next().value;
    if (next) {
      if (buildingId !== undefined) transferredAt = at;
      buildingId = next.buildingId;
    }
  }

  const holds = contracts.filter(contract => contract.status === 'HOLD')
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime() || a.id - b.id);
  buildingId ??= existingBuildingId ?? holds[0]?.buildingId;
  const contract = [...active.values()].find(item => item.buildingId === buildingId)
    ?? holds.find(item => item.buildingId === buildingId);
  return { buildingId, transferredAt, contract };
}
